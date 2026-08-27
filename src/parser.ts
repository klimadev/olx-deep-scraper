import type { AnuncioItem, ResultadoBuscaOLX } from "./types.js";

/**
 * Extrai e concatena todas as strings RSC de um HTML cru da OLX.
 * Cada `self.__next_f.push([1,"<RSC>"])` carrega um pedaço da árvore. O 2º
 * elemento do push vem escapado; JSON.parse('"'+group+'"') desescapa aspas.
 */
export function extrairChunksRSC(html: string): string {
  const re = /self\.__next_f\.push\(\[1,"([\s\S]*?)"\]\)/g;
  let m: RegExpExecArray | null;
  let out = "";
  while ((m = re.exec(html)) !== null) {
    try {
      out += JSON.parse('"' + m[1] + '"');
    } catch {
      // chunk malformado: ignora e segue
    }
  }
  return out;
}

/**
 * Localiza `"ads":[` no RSC e extrai o array JSON completo usando
 * balanced-braces (conta chaves/colchetes, suporta objetos aninhados em
 * images / locationDetails / properties). Retorna [] se não achar/quebrar.
 */
export function extrairAdsArray(rsc: string): any[] {
  const idx = rsc.indexOf('"ads":[');
  if (idx === -1) return [];
  const start = idx + '"ads":'.length; // aponta para o '['
  if (rsc[start] !== "[") return [];

  let depth = 0;
  let inStr = false;
  let escape = false;
  for (let i = start; i < rsc.length; i++) {
    const c = rsc[i];
    if (escape) {
      escape = false;
      continue;
    }
    if (c === "\\") {
      escape = true;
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
        const raw = rsc.slice(start, i + 1);
        try {
          const parsed = JSON.parse(raw);
          return Array.isArray(parsed) ? parsed : [];
        } catch {
          return [];
        }
      }
    }
  }
  return [];
}

/**
 * Extrai metadados de busca do RSC. Os valores vêm como STRING no JSON
 * (ex: `"totalOfAds":"4101583"`), mas há ocorrências sem aspas ao redor
 * do número; a regex tolera ambos. Converte para number/string.
 */
export function extrairMetadados(rsc: string): {
  totalOfAds: number;
  pageSize: number;
  pageIndex: number;
  pageTitle: string;
} {
  const num = (field: string, fallback: number): number => {
    const m = rsc.match(new RegExp(`"${field}":"?(\\d+)"?`));
    const v = m ? Number(m[1]) : fallback;
    return Number.isFinite(v) ? v : fallback;
  };

  const titleMatch = rsc.match(/"pageTitle":"((?:[^"\\]|\\.)*)"/);
  const pageTitle = titleMatch
    ? titleMatch[1].replace(/\\"/g, '"').replace(/\\\\/g, "\\")
    : "";

  return {
    totalOfAds: num("totalOfAds", 0),
    pageSize: num("pageSize", 0),
    pageIndex: num("pageIndex", 0),
    pageTitle,
  };
}

/**
 * Mapeia um elemento bruto do array `ads` para AnuncioItem.
 * Retorna null se não houver listId (marcador de publicidade / ruído).
 * dataTimestamp é convertido de segundos (epoch OLX) para milissegundos.
 */
export function normalizarAnuncio(ad: any): AnuncioItem | null {
  if (!ad || ad.listId === undefined || ad.listId === null) return null;

  const ts = ad.date ? ad.date * 1000 : null;
  const dataLegivel = ad.date
    ? new Intl.DateTimeFormat("pt-BR", {
        dateStyle: "short",
        timeStyle: "short",
      }).format(new Date(ad.date * 1000))
    : null;

  return {
    id: ad.listId,
    titulo: ad.subject ?? "",
    preco: ad.priceValue ?? ad.price ?? null,
    dataTimestamp: ts,
    dataLegivel,
    localizacao: ad.location ?? null,
    cidade: ad.locationDetails?.municipality ?? null,
    uf: ad.locationDetails?.uf ?? null,
    bairro: ad.locationDetails?.neighbourhood ?? null,
    url: ad.url ?? "",
    imagemPrincipal: ad.images?.[0]?.original ?? null,
    fotos: (ad.images ?? []).map((i: any) => i.original).filter(Boolean),
    categoria: ad.categoryName ?? null,
    profissional: Boolean(ad.professionalAd),
    propriedades: Object.fromEntries(
      (ad.properties ?? []).map((p: any) => [p.name, String(p.value)]),
    ),
  };
}

/**
 * Orquestra o parse completo de uma busca OLX:
 * chunks RSC -> metadados + ads -> descarta publicidade (advertisingId) ->
 * normaliza anúncios reais -> monta ResultadoBuscaOLX.
 * Nunca lança: em caso de falha retorna totais 0 e anuncios:[].
 */
export function parseResultadoBuscaOLX(html: string): ResultadoBuscaOLX {
  const vazio: ResultadoBuscaOLX = {
    totalAnuncios: 0,
    paginaAtual: 0,
    porPagina: 0,
    totalPaginas: 0,
    tituloPagina: "",
    anuncios: [],
  };

  try {
    const rsc = extrairChunksRSC(html);
    const metadados = extrairMetadados(rsc);
    const ads = extrairAdsArray(rsc);

    const anuncios = ads
      .filter((el) => el && !el.advertisingId && el.listId !== undefined)
      .map(normalizarAnuncio)
      .filter((a): a is AnuncioItem => a !== null);

    const { totalOfAds, pageSize, pageIndex, pageTitle } = metadados;
    const totalPaginas =
      pageSize > 0 ? Math.ceil(totalOfAds / pageSize) : 0;

    return {
      totalAnuncios: totalOfAds,
      paginaAtual: pageIndex,
      porPagina: pageSize,
      totalPaginas,
      tituloPagina: pageTitle,
      anuncios,
    };
  } catch {
    return vazio;
  }
}
