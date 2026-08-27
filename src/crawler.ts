import { writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { buildPageUrl } from "./url.js";
import { parseResultadoBuscaOLX } from "./parser.js";
import {
  criarClienteHttp,
  parseProxyUrl,
  traduzirErroProxy,
} from "./client.js";
import type { AnuncioItem } from "./types.js";

export interface CrawlerConfig {
  urlInicial: string;
  limite?: number;
  delayMinMs?: number;
  delayMaxMs?: number;
  caminhoExportacao?: string;
  /** URL do proxy SOCKS5 rotativo com autenticação. Ex: socks5h://user:pass@host:port. Omitir = modo direto (sem proxy). Senha é mascarada nos logs. */
  proxyUrl?: string;
  onProgress?: ProgressCallback;
}

export interface CrawlerResult {
  totalColetado: number;
  paginasPercorridas: number;
  duplicatasDescartadas: number;
  anuncios: AnuncioItem[];
  arquivoSalvo: string;
}

export interface CrawlerProgressEvent {
  pagina: number;
  totalPaginas: number;
  novosNestaPagina: number;
  totalAcumulado: number;
  meta: number;
  urlPagina: string;
  delayMs: number;
}

export type ProgressCallback = (event: CrawlerProgressEvent) => void;

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function sleep(ms: number): Promise<void> {
  return new Promise((res) => setTimeout(res, ms));
}

export async function coletarAnuncios(config: CrawlerConfig): Promise<CrawlerResult> {
  const limite = config.limite ?? 100;
  const delayMinMs = config.delayMinMs ?? 1200;
  const delayMaxMs = config.delayMaxMs ?? 2400;
  const caminhoExportacao = config.caminhoExportacao ?? "data/anuncios.json";

  const idsVistos = new Set<number | string>();
  const acumulados: AnuncioItem[] = [];

  let pagina = 1;
  let duplicatas = 0;
  let paginasPercorridas = 0;

  // Cliente HTTP centralizado (factory). Aplica proxy SOCKS5 nativamente quando
  // config.proxyUrl está definido; se omitido, cria cliente direto (retrocompat).
  const session = await criarClienteHttp({
    proxyUrl: config.proxyUrl,
    timeoutMs: 30000,
    browser: "chrome-124",
  });

  if (config.proxyUrl) {
    console.log(
      `[Crawler] Proxy ativo: ${parseProxyUrl(config.proxyUrl)?.masked}`,
    );
  }

  while (true) {
    const url = buildPageUrl(config.urlInicial, pagina);

    let totalPaginas = 0;
    let anunciosPagina: AnuncioItem[] = [];

    try {
      const r = await session.get(url, {
        impersonate: "chrome124",
        headers: {
          "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
          "Accept-Language": "pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7",
          "Accept-Encoding": "gzip, deflate, br",
          "sec-fetch-dest": "document",
          "sec-fetch-mode": "navigate",
          "sec-fetch-site": "none",
          "sec-fetch-user": "?1",
          "upgrade-insecure-requests": "1"
        }
      });

      if (r.statusCode !== 200) {
        console.error(`[Página ${pagina}] status ${r.statusCode} — encerrando.`);
        break;
      }

      const res = parseResultadoBuscaOLX(r.text);
      totalPaginas = res.totalPaginas;
      anunciosPagina = res.anuncios;
    } catch (err) {
      console.error(
        `[Página ${pagina}] erro de rede/WAF:`,
        traduzirErroProxy(err, config.proxyUrl),
      );
      break;
    }

    paginasPercorridas++;

    let novosNestaPagina = 0;
    for (const ad of anunciosPagina) {
      if (idsVistos.has(ad.id)) {
        duplicatas++;
        continue;
      }
      idsVistos.add(ad.id);
      acumulados.push(ad);
      novosNestaPagina++;
    }

    console.log(`[Página ${pagina}] +${novosNestaPagina} anúncios novos | Total: ${acumulados.length} / ${limite}`);

    const ultimaPagina =
      acumulados.length >= limite ||
      anunciosPagina.length === 0 ||
      pagina >= totalPaginas ||
      novosNestaPagina === 0;
    const delayMs = ultimaPagina ? 0 : randomInt(delayMinMs, delayMaxMs);

    config.onProgress?.({
      pagina,
      totalPaginas,
      novosNestaPagina,
      totalAcumulado: acumulados.length,
      meta: limite,
      urlPagina: url,
      delayMs
    });

    if (acumulados.length > limite) {
      acumulados.length = limite;
      break;
    }
    if (acumulados.length === limite) break;
    if (anunciosPagina.length === 0) break;
    if (pagina >= totalPaginas) break;
    if (novosNestaPagina === 0) break;

    pagina++;
    await sleep(randomInt(delayMinMs, delayMaxMs));
  }

  mkdirSync(dirname(caminhoExportacao), { recursive: true });
  writeFileSync(caminhoExportacao, JSON.stringify(acumulados, null, 2), "utf8");

  return {
    totalColetado: acumulados.length,
    paginasPercorridas,
    duplicatasDescartadas: duplicatas,
    anuncios: acumulados,
    arquivoSalvo: caminhoExportacao
  };
}
