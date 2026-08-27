import { writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { coletarAnuncios } from "./crawler.js";
import type { CrawlerProgressEvent } from "./crawler.js";
import {
  criarClienteHttp,
  parseProxyUrl,
  traduzirErroProxy,
} from "./client.js";
import { parsearPDP } from "./detail-parser.js";
import { normalizarAnuncioUniversal } from "./normalizer.js";
import type {
  AnuncioCompleto,
  AnuncioItem,
  PipelineConfig,
  AnuncioCompletoResult,
} from "./types.js";

// Reutilizado para manter o contrato de normalização canônico disponível no
// pipeline (parsearPDP já o invoca internamente para o enriquecimento PDP).
void normalizarAnuncioUniversal;

function sleep(ms: number): Promise<void> {
  return new Promise((res) => setTimeout(res, ms));
}

function randomBetween(min: number, max: number): number {
  return Math.random() * (max - min) + min;
}

/** Extrai o valor numérico de um preço em formato pt-BR (ex: "R$ 1.234,56"). */
function parsePrecoNumerico(preco: string | null): number | null {
  if (!preco) return null;
  const m = preco.match(/[\d.,]+/);
  if (!m) return null;
  const s = m[0].replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Mapeia um AnuncioItem (listagem) para a base AnuncioCompleto. */
function mapearBase(item: AnuncioItem): AnuncioCompleto {
  return {
    id: item.id,
    titulo: item.titulo,
    preco: item.preco,
    precoNumerico: parsePrecoNumerico(item.preco),
    data: item.dataLegivel,
    dataTimestamp: item.dataTimestamp,
    url: item.url,
    imagemPrincipal: item.imagemPrincipal,
    fotos: item.fotos,
    descricao: null,
    categoria: { principal: item.categoria, subcategoria: null, id: null },
    localizacao: {
      estado: item.uf,
      municipio: item.cidade,
      bairro: item.bairro,
      cep: null,
      ddd: null,
    },
    vendedor: { nome: null, profissional: item.profissional, publicAccountId: null },
    especificacoes: { ...item.propriedades },
    atributosTecnicos: {},
    comercial: { olxPay: false, entregaFacil: false, descontoPix: null },
  };
}

/** Merge defensivo Fase 2: sobrescreve apenas campos presentes no PDP. */
function mergeDetalhe(anuncio: AnuncioCompleto, detalhe: Partial<AnuncioCompleto>): void {
  if (detalhe.especificacoes) anuncio.especificacoes = detalhe.especificacoes;
  if (detalhe.atributosTecnicos) anuncio.atributosTecnicos = detalhe.atributosTecnicos;
  if (detalhe.vendedor) anuncio.vendedor = detalhe.vendedor;
  if (detalhe.comercial) anuncio.comercial = detalhe.comercial;
  if (detalhe.descricao !== undefined) anuncio.descricao = detalhe.descricao;
  if (detalhe.fotos && detalhe.fotos.length) {
    const set = new Set([...anuncio.fotos, ...detalhe.fotos]);
    anuncio.fotos = [...set];
  }
  if (detalhe.imagemPrincipal) anuncio.imagemPrincipal = detalhe.imagemPrincipal;
  if (detalhe.categoria) anuncio.categoria = detalhe.categoria;
  if (detalhe.localizacao) anuncio.localizacao = detalhe.localizacao;
}

export async function executarScrapingCompleto(
  config: PipelineConfig,
): Promise<AnuncioCompletoResult> {
  const inicio = Date.now();

  // ---------- FASE 1 — LISTAGEM ----------
  config.onProgress?.({
    fase: "listagem",
    atual: 0,
    total: config.meta,
    mensagem: "Coletando listagem...",
  });

  const listagem = await coletarAnuncios({
    urlInicial: config.urlInicial,
    limite: config.meta,
    delayMinMs: config.delayMinMs,
    delayMaxMs: config.delayMaxMs,
    caminhoExportacao: config.caminhoExportacao,
    proxyUrl: config.proxyUrl,
    onProgress: (e: CrawlerProgressEvent) => {
      config.onProgress?.({
        fase: "listagem",
        atual: e.totalAcumulado,
        total: e.meta,
        mensagem: "Coletando listagem...",
      });
    },
  });

  const anuncios: AnuncioCompleto[] = listagem.anuncios.map(mapearBase);
  const duplicatasDescartadas = listagem.duplicatasDescartadas;

  config.onProgress?.({
    fase: "listagem",
    atual: anuncios.length,
    total: config.meta,
    mensagem: `Listagem concluída: ${anuncios.length} anúncio(s).`,
  });

  // ---------- FASE 2 — ENRIQUECIMENTO PDP ----------
  if (config.detalhado) {
    // Mesmo cliente centralizado do crawler (proxy SOCKS5 aplicado nativamente).
    const session = await criarClienteHttp({
      proxyUrl: config.proxyUrl,
      timeoutMs: 30000,
      browser: "chrome-124",
    });

    if (config.proxyUrl) {
      console.log(
        `[Pipeline] Proxy ativo (PDP): ${parseProxyUrl(config.proxyUrl)?.masked}`,
      );
    }

    for (let i = 0; i < anuncios.length; i++) {
      const anuncio = anuncios[i];
      const total = anuncios.length;

      try {
        const r = await session.get(anuncio.url, {
          impersonate: "chrome124",
          headers: {
            "Accept":
              "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
            "Accept-Language": "pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7",
            "Accept-Encoding": "gzip, deflate, br",
            "sec-fetch-dest": "document",
            "sec-fetch-mode": "navigate",
            "sec-fetch-site": "none",
            "sec-fetch-user": "?1",
            "upgrade-insecure-requests": "1",
          },
        });

        if (r.statusCode !== 200) {
          // Mantém a base não-enriquecida e segue.
          config.onProgress?.({
            fase: "detalhes",
            atual: i + 1,
            total,
            mensagem: `[Detalhes ${i + 1}/${total}] Status ${r.statusCode} — pulando: '${anuncio.titulo}'`,
          });
          continue;
        }

        const detalhe = parsearPDP(r.text, anuncio.url);
        mergeDetalhe(anuncio, detalhe);
      } catch (err) {
        // Erro de rede/WAF por anúncio: preserva base e continua o loop.
        const erroMsg = traduzirErroProxy(err, config.proxyUrl);
        config.onProgress?.({
          fase: "detalhes",
          atual: i + 1,
          total,
          mensagem: `[Detalhes ${i + 1}/${total}] Erro: '${erroMsg}' — mantendo base: '${anuncio.titulo}'`,
        });
      }

      config.onProgress?.({
        fase: "detalhes",
        atual: i + 1,
        total,
        mensagem: `[Detalhes ${i + 1}/${total}] Extraindo: '${anuncio.titulo}' | Vendedor: '${
          anuncio.vendedor.nome ?? "N/I"
        }'`,
      });

      // JITTER ANTI-BAN OBRIGATÓRIO entre requisições de detalhe.
      await sleep(randomBetween(config.delayMinMs, config.delayMaxMs));
    }
  }

  // ---------- GRAVAÇÃO FINAL ----------
  const tempoMs = Date.now() - inicio;

  const resultado: AnuncioCompletoResult = {
    anuncios,
    arquivoSalvo: config.caminhoExportacao,
    estatisticas: {
      totalListagem: anuncios.length,
      totalEnriquecidos: config.detalhado ? anuncios.length : 0,
      duplicatasDescartadas,
      tempoMs,
    },
  };

  mkdirSync(dirname(config.caminhoExportacao), { recursive: true });
  writeFileSync(
    config.caminhoExportacao,
    JSON.stringify({ anuncios, estatisticas: resultado.estatisticas }, null, 2),
    "utf-8",
  );

  return resultado;
}
