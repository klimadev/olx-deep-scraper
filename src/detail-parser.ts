import { normalizarAnuncioUniversal } from "./normalizer.js";
import type { AnuncioCompleto } from "./types.js";

/**
 * Parsing defensivo de PDP (Product Detail Page) OLX a partir de HTML cru.
 * Sem rede: recebe HTML/string e devolve dados. Nenhuma exceção propaga.
 */

/**
 * Extrai o array `[ ... ]` iniciando em `start` (índice do `[`) usando
 * contagem de colchetes balanceada — suporta arrays/objetos aninhados dentro
 * do dataLayer (ex: `dynamicBadgeProps:[]`, `olxPay:{...}`). JSON.parse
 * tolerante a `undefined`/`NaN`/vírgulas finais. Em falha retorna [].
 */
function extrairArrayBalanceado(html: string, start: number): any[] {
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < html.length; i++) {
    const c = html[i];
    if (esc) {
      esc = false;
      continue;
    }
    if (c === "\\") {
      esc = true;
      continue;
    }
    if (c === '"') {
      inStr = !inStr;
      continue;
    }
    if (inStr) continue;
    if (c === "[") depth++;
    else if (c === "]") {
      depth--;
      if (depth === 0) {
        const slice = html.slice(start, i + 1);
        try {
          const p = JSON.parse(slice);
          return Array.isArray(p) ? p : [];
        } catch {
          try {
            const cleaned = slice
              .replace(/undefined/g, "null")
              .replace(/\bNaN\b/g, "null")
              .replace(/,(\s*[}\]])/g, "$1");
            const p2 = JSON.parse(cleaned);
            return Array.isArray(p2) ? p2 : [];
          } catch {
            return [];
          }
        }
      }
    }
  }
  return [];
}

/**
 * Captura o dataLayer do HTML. Suporta:
 *  - `window.dataLayer = [...]`  ou  `dataLayer = [...]`
 *  - múltiplos `dataLayer.push(...)`
 * Retorna [] se nada encontrar ou falhar.
 */
export function extrairDataLayer(html: string): any[] {
  if (!html || typeof html !== "string") return [];
  try {
    // `window.dataLayer = [ ... ];` — extração balanceada (suporta aninhados).
    const assignRe = /(?:window\.)?dataLayer\s*=\s*\[/g;
    let m: RegExpExecArray | null;
    while ((m = assignRe.exec(html)) !== null) {
      const start = m.index + m[0].length - 1; // aponta para o '['
      const arr = extrairArrayBalanceado(html, start);
      if (arr.length) return arr;
    }

    // fallback: múltiplos `dataLayer.push({...})`
    const pushRe = /dataLayer\.push\(\{/g;
    const collected: any[] = [];
    let pm: RegExpExecArray | null;
    while ((pm = pushRe.exec(html)) !== null) {
      const start = pm.index + pm[0].length - 1; // aponta para o '{'
      const obj = extrairObjetoBalanceado(html, start);
      if (obj !== undefined && obj !== null) collected.push(obj);
    }
    return collected;
  } catch {
    return [];
  }
}

/** Idem extrairArrayBalanceado, mas para um objeto `{ ... }` iniciando em `start`. */
function extrairObjetoBalanceado(html: string, start: number): any {
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < html.length; i++) {
    const c = html[i];
    if (esc) {
      esc = false;
      continue;
    }
    if (c === "\\") {
      esc = true;
      continue;
    }
    if (c === '"') {
      inStr = !inStr;
      continue;
    }
    if (inStr) continue;
    if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth === 0) {
        const slice = html.slice(start, i + 1);
        try {
          return JSON.parse(slice);
        } catch {
          try {
            const cleaned = slice
              .replace(/undefined/g, "null")
              .replace(/\bNaN\b/g, "null")
              .replace(/,(\s*[}\]])/g, "$1");
            return JSON.parse(cleaned);
          } catch {
            return undefined;
          }
        }
      }
    }
  }
  return undefined;
}

/**
 * Localiza o container de detalhe do anúncio. A PDP real da OLX carrega os
 * dados em `dataLayer[0].page.adDetail` (e metadados em `dataLayer[0].page.detail`).
 * Retorna { detail, entry } quando encontrar; senão tenta o formato legado
 * (entrada com `ad`/`listing`/`adId`/`listId`).
 */
function localizarAdDetail(dataLayer: any[]): { detail: any; entry: any } | null {
  for (const entry of dataLayer) {
    if (entry && entry.page && entry.page.adDetail) {
      return { detail: entry.page.adDetail, entry };
    }
  }
  const legacy = encontrarEntradaAnuncio(dataLayer);
  return legacy ? { detail: legacy, entry: legacy } : null;
}

/** Localiza a entrada do anúncio no dataLayer (formato legado). */
function encontrarEntradaAnuncio(dataLayer: any[]): any {
  let candidate: any = null;
  for (const entry of dataLayer) {
    if (!entry || typeof entry !== "object") continue;
    if (entry.ad || entry.listing || entry.adId || entry.listId) {
      candidate = entry;
    }
    if (
      typeof entry.event === "string" &&
      /ad_view|view_content|detail/i.test(entry.event)
    ) {
      return entry; // sinal forte: retorna imediatamente
    }
  }
  return candidate;
}

/**
 * Extrai a descrição do anúncio do `<meta name="description">` / `og:description`
 * do HTML da PDP. Decodifica entidades HTML e remove tags. Retorna null se ausente.
 */
function extrairDescricaoMeta(html: string): string | null {
  const re = /<meta\s+(?:property="og:description"\s+|name="(description|twitter:description)"\s+)?content="([^"]*)"/i;
  let m = html.match(/<meta\s+name="description"\s+content="([^"]*)"/i);
  if (!m) m = html.match(/<meta\s+property="og:description"\s+content="([^"]*)"/i);
  if (!m) return null;
  const dec = m[1]
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return dec || null;
}

/**
 * Extrai a DESCRIÇÃO REAL do anúncio a partir do container HTML
 * `<div class="advc-ad-description" data-section="description">` (texto
 * completo do corpo do anúncio, não o resumo de SEO do `<meta>`).
 * Procura primeiro o `<span class="advc-ad-description__lines">` (onde
 * mora o texto), com fallback para o corpo do container. Retorna null se
 * ausente.
 */
function extrairDescricaoReal(html: string): string | null {
  const m = html.match(
    /<(div|section)[^>]*class="[^"]*(?:advc-ad-description|ad-description|AD_DESCRIPTION|descricao)[^"]*"[^>]*>([\s\S]*?)<\/\1>/i,
  );
  if (!m) return null;
  let body = m[2];
  const span = body.match(
    /<span[^>]*class="[^"]*advc-ad-description__lines[^"]*"[^>]*>([\s\S]*?)<\/span>/i,
  );
  if (span) body = span[1];
  const dec = body
    .replace(/<[^>]+>/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
  return dec || null;
}

/**
 * Extrai a GALERIA COMPLETA de fotos da PDP a partir do HTML cru. A OLX
 * serve as mesmas imagens em várias resoluções/extensões (.jpg/.webp) e
 * via `<img src>`/`<img srcset>`/JSON inline — todas apontam para
 * `img.olx.com.br/images/<shard>/<id>`. Coletamos TODAS as ocorrências
 * e dedupamos pelo `<id>` da imagem (preferindo `.jpg`), devolvendo a
 * lista de URLs únicas da galeria. Retorna [] se ausente.
 */
function extrairFotosPDP(html: string): string[] {
  const re = /https?:\/\/img\.olx\.com\.br\/[^\s"'`)\\]+/gi;
  const seen = new Map<string, string>();
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const u = m[0];
    const idm = u.match(/images\/\d+\/(\d+)/);
    if (!idm) continue;
    const id = idm[1];
    if (!seen.has(id) || u.endsWith(".jpg")) seen.set(id, u);
  }
  return [...seen.values()];
}

/**
 * Orquestra o parse da PDP. Sempre retorna Partial<AnuncioCompleto> com
 * degradação graciosa: se não houver dataLayer/anúncio, devolve as bags
 * vazias + vendedor/comercial neutros (zero erros).
 */
export function parsearPDP(html: string, url: string): Partial<AnuncioCompleto> {
  const vazio: Partial<AnuncioCompleto> = {
    especificacoes: {},
    atributosTecnicos: {},
    vendedor: { nome: null, profissional: false, publicAccountId: null },
    comercial: { olxPay: false, entregaFacil: false, descontoPix: null },
  };

  try {
    const dataLayer = extrairDataLayer(html);
    if (!dataLayer.length) return { ...vazio, url };

    const found = localizarAdDetail(dataLayer);
    if (!found) return { ...vazio, url };

    // entry = dataLayer[0] (com page.detail, fonte de cep/olxPay/olxDelivery).
    const normalizado = normalizarAnuncioUniversal(found.detail, {
      entry: found.entry,
      dataLayer,
    });
    const resultado: Partial<AnuncioCompleto> = { ...normalizado, url };

    // Descrição REAL do anúncio (container HTML), com fallback p/ resumo de SEO.
    const descricaoReal = extrairDescricaoReal(html);
    const descricaoMeta = extrairDescricaoMeta(html);
    resultado.descricao = descricaoReal ?? descricaoMeta ?? null;

    // Galeria COMPLETA de fotos da PDP (todas as resoluções dedupadas por ID),
    // com fallback para a primeira imagem do OG.
    const fotosPDP = extrairFotosPDP(html);
    if (fotosPDP.length) {
      resultado.fotos = fotosPDP;
      resultado.imagemPrincipal = fotosPDP[0];
    } else {
      const og = html.match(/<meta\s+property="og:image"\s+content="([^"]*)"/i);
      if (og && og[1]) resultado.imagemPrincipal = og[1];
    }

    return resultado;
  } catch {
    return { ...vazio, url };
  }
}
