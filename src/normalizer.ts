import type { AnuncioCompleto } from "./types.js";

/**
 * Helpers de extração DEFENSIVA — nenhum deles lança exceção. Todo acesso
 * aninhado passa por safeGet / buscarContainer, e as funções de extração
 * individuais são envolvidas por try/catch no chamador.
 */

/** Lê um caminho "a.b.c" de forma segura; retorna undefined se qualquer
 *  nó for nulo/indefinido ou não for objeto. */
function safeGet(obj: any, path: string): any {
  if (obj === null || obj === undefined) return undefined;
  const parts = path.split(".");
  let cur: any = obj;
  for (const p of parts) {
    if (cur === null || cur === undefined) return undefined;
    if (typeof cur !== "object" && typeof cur !== "function") return undefined;
    cur = cur[p];
  }
  return cur;
}

/** Coerce para boolean considerando strings "true"/"1" e números 1. */
function toBool(...vals: any[]): boolean {
  for (const v of vals) {
    if (v === true) return true;
    if (v === "true") return true;
    if (v === 1 || v === "1") return true;
  }
  return false;
}

/** Coerce para string legível; objetos viram JSON. Retorna null se vazio. */
function asString(v: any): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  try {
    return JSON.stringify(v);
  } catch {
    return null;
  }
}

/** Procura um dos `keys` no objeto ou em nichos comuns (ad/listing/detail/data). */
function buscarContainer(obj: any, keys: string[]): any {
  if (!obj || typeof obj !== "object") return undefined;
  const roots = [obj, obj.ad, obj.listing, obj.detail, obj.data];
  for (const r of roots) {
    if (!r || typeof r !== "object") continue;
    for (const k of keys) {
      const v = r[k];
      if (v !== null && v !== undefined) return v;
    }
  }
  return undefined;
}

/**
 * Normaliza um container de propriedades (3 formatos possíveis):
 *  - array de {label,value} (ou {name,value}/{key,valor})
 *  - objeto {chave: valor}
 * Devolve a versão LEGÍVEL (espec) e a BRUTA tipada (tec).
 */
function formatProps(container: any): {
  espec: Record<string, string>;
  tec: Record<string, any>;
} {
  const espec: Record<string, string> = {};
  const tec: Record<string, any> = {};

  if (Array.isArray(container)) {
    for (const item of container) {
      if (!item || typeof item !== "object") continue;
      const label = item.label ?? item.name ?? item.key ?? item.chave;
      const val = item.value ?? item.val ?? item.valor;
      if (label === null || label === undefined) continue;
      const key = String(label);
      const strVal = asString(val);
      if (strVal !== null) espec[key] = strVal;
      tec[key] = val; // valor bruto, sem coerção
    }
  } else if (container && typeof container === "object") {
    for (const [k, v] of Object.entries(container)) {
      espec[k] = asString(v) ?? "";
      tec[k] = v; // valor bruto, sem coerção
    }
  }
  return { espec, tec };
}

function extrairVendedor(raw: any, fallback: any): AnuncioCompleto["vendedor"] {
  const src = raw ?? fallback;
  const seller = buscarContainer(src, ["seller", "owner", "advertiser"]);
  const s = seller ?? src;
  const nome = asString(
    safeGet(s, "name") ??
      safeGet(src, "advertiserName") ??
      safeGet(src, "sellerName"),
  );
  const profissional = toBool(
    safeGet(s, "isProfessional") ??
      safeGet(s, "isPro") ??
      safeGet(s, "professional") ??
      safeGet(src, "professionalAd"),
  );
  const publicAccountId = asString(
    safeGet(s, "publicAccountId") ??
      safeGet(s, "id") ??
      safeGet(src, "sellerId"),
  );
  return { nome, profissional, publicAccountId };
}

function extrairComercial(raw: any, fallback: any): AnuncioCompleto["comercial"] {
  const src = raw ?? fallback;
  const olxPay = toBool(
    safeGet(src, "olxPay") ??
      safeGet(src, "olx_pay") ??
      safeGet(src, "acceptsOlxPay"),
  );
  const entregaFacil = toBool(
    safeGet(src, "entregaFacil") ??
      safeGet(src, "easyDelivery") ??
      safeGet(src, "shipping") ??
      safeGet(src, "entregaFacis"),
  );
  const descontoPix = asString(
    safeGet(src, "descontoPix") ?? safeGet(src, "pixDiscount"),
  );
  return { olxPay, entregaFacil, descontoPix };
}

function extrairFotos(raw: any, fallback: any): string[] {
  const src = raw ?? fallback;
  const imgs = buscarContainer(src, ["images", "pictures", "photos", "media"]);
  if (!imgs) return [];
  const arr: any[] = Array.isArray(imgs) ? imgs : imgs.list ?? [];
  const out: string[] = [];
  for (const i of arr) {
    if (!i) continue;
    let url: any;
    if (typeof i === "string") url = i;
    else url = i.original ?? i.url ?? i.src ?? i.href ?? i.large ?? i.big ?? i.full;
    if (url) out.push(String(url));
  }
  return out;
}

function extrairCategoria(raw: any, fallback: any): AnuncioCompleto["categoria"] | null {
  const src = raw ?? fallback;
  const cat = buscarContainer(src, ["category", "categories"]);
  const c = cat ?? src;
  const principal = asString(
    safeGet(c, "name") ??
      safeGet(c, "principal") ??
      safeGet(src, "categoryName") ??
      safeGet(src, "category"),
  );
  const subcategoria = asString(
    safeGet(c, "subcategory") ??
      safeGet(c, "subCategory") ??
      safeGet(c, "subcategoria"),
  );
  const idRaw = safeGet(c, "id") ?? safeGet(src, "categoryId");
  const id = idRaw === null || idRaw === undefined ? null : Number(idRaw);
  if (principal === null && subcategoria === null && id === null) return null;
  return { principal, subcategoria, id };
}

function extrairLocalizacao(raw: any, fallback: any): AnuncioCompleto["localizacao"] | null {
  const src = raw ?? fallback;
  const loc = buscarContainer(src, ["location", "address", "locationDetails"]);
  const l = loc ?? src;
  const estado = asString(safeGet(l, "state") ?? safeGet(l, "uf") ?? safeGet(l, "estado"));
  const municipio = asString(
    safeGet(l, "municipality") ?? safeGet(l, "city") ?? safeGet(l, "cidade"),
  );
  const bairro = asString(
    safeGet(l, "neighbourhood") ?? safeGet(l, "neighborhood") ?? safeGet(l, "bairro"),
  );
  const cep = asString(
    safeGet(l, "zipCode") ?? safeGet(l, "cep") ?? safeGet(l, "postalCode"),
  );
  const ddd = asString(safeGet(l, "areaCode") ?? safeGet(l, "ddd"));
  if (estado === null && municipio === null && bairro === null && cep === null && ddd === null)
    return null;
  return { estado, municipio, bairro, cep, ddd };
}

/**
 * Schema real da PDP da OLX: `dataLayer[0].page.adDetail` carrega os campos do
 * anúncio. Os campos abaixo são "core" (identidade/localização/vendedor) e NÃO
 * são especificações — todo o resto (ex: `eletro_refrigerators_*`, `re_features`,
 * `condominio`, `rooms`...) é especificação técnica categoria-dependente.
 */
const OLX_CORE_KEYS = new Set([
  "adId", "listId", "professionalAd", "sellerName", "sellerPublicAccountId",
  "adDate", "price", "mainCategory", "subCategory", "mainCategoryID",
  "subCategoryID", "state", "municipality", "neighbourhood", "ddd",
  "brand", "model", "version", "gearbox", "subject", "region", "category",
]);

/** Rótulos amigáveis pt-BR para especificações conhecidas (fallback: prettify). */
const OLX_SPEC_LABELS: Record<string, string> = {
  real_estate_type: "Tipo de imóvel",
  condominio: "Condomínio",
  iptu: "IPTU",
  size: "Área (m²)",
  rooms: "Quartos",
  bathrooms: "Banheiros",
  garage_spaces: "Vagas de garagem",
  re_features: "Características",
  re_complex_features: "Comodidades do condomínio",
  re_types: "Padrão",
  eletro_refrigerators_brand: "Marca",
  eletro_refrigerators_condition: "Condição",
  eletro_refrigerators_type: "Tipo",
  eletro_refrigerators_voltage: "Voltagem",
};

function capitalizar(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

/** "eletro_refrigerators_brand" -> "Marca"; "rooms" -> "Rooms". */
function prettifySpecKey(k: string): string {
  const parts = k.split("_");
  let start = 0;
  if (parts.length > 1 && /^(eletro|re|veh|imov|auto|cel|info|moda)$/i.test(parts[0])) {
    start = 1;
  }
  if (parts.length - start === 1 && /[a-z]/.test(parts[start])) {
    return capitalizar(parts[start]);
  }
  return parts.slice(start).map(capitalizar).join(" ");
}

/** Formata preço OLX (em centavos) para BRL. Retorna null em falha. */
function formatarPrecoOLX(val: any): { preco: string | null; num: number | null } {
  const n = Number(val);
  if (!Number.isFinite(n)) return { preco: null, num: null };
  const reais = n / 100;
  const preco = new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(reais);
  return { preco, num: reais };
}

/**
 * Normaliza o schema específico da PDP da OLX (`page.adDetail` + `page.detail`).
 * `detail`: page.adDetail. `entry`: dataLayer[0] (onde ficam zipcode/olxPay/
 * olxDelivery em `page.detail`).
 */
function normalizarAdDetailOLX(
  detail: any,
  entry: any,
): Partial<AnuncioCompleto> {
  const resultado: Partial<AnuncioCompleto> = {};

  resultado.id = detail.listId ?? detail.adId;
  resultado.titulo = asString(detail.subject) ?? "";

  const { preco, num } = formatarPrecoOLX(detail.price);
  resultado.preco = preco;
  resultado.precoNumerico = num;

  if (detail.adDate) {
    const ts = Date.parse(String(detail.adDate).replace(" ", "T"));
    if (Number.isFinite(ts)) {
      resultado.dataTimestamp = ts;
      resultado.data = new Intl.DateTimeFormat("pt-BR", {
        dateStyle: "short",
        timeStyle: "short",
      }).format(new Date(ts));
    }
  }

  // --- especificações / atributos técnicos (campos não-core) ---
  const espec: Record<string, string> = {};
  const tec: Record<string, any> = {};
  for (const [k, v] of Object.entries(detail)) {
    if (OLX_CORE_KEYS.has(k)) continue;
    if (v === null || v === undefined || v === "") continue;
    const label = OLX_SPEC_LABELS[k] ?? prettifySpecKey(k);
    espec[label] = asString(v) ?? "";
    tec[label] = v;
  }
  if (Object.keys(espec).length) {
    resultado.especificacoes = espec;
    resultado.atributosTecnicos = tec;
  }

  // --- vendedor ---
  resultado.vendedor = {
    nome: asString(detail.sellerName) ?? null,
    profissional: toBool(detail.professionalAd),
    publicAccountId: asString(detail.sellerPublicAccountId) ?? null,
  };

  // --- localização (cep vem de page.detail) ---
  const pd = entry?.page?.detail ?? {};
  const loc = {
    estado: asString(detail.state) ?? null,
    municipio: asString(detail.municipality) ?? null,
    bairro: asString(detail.neighbourhood) ?? null,
    cep: asString(pd.zipcode) ?? null,
    ddd: asString(detail.ddd) ?? null,
  };
  if (Object.values(loc).some((v) => v !== null)) resultado.localizacao = loc;

  // --- comercial (olxPay/olxDelivery em page.detail) ---
  const olxPay = entry?.page?.detail?.olxPay;
  const olxDelivery = entry?.page?.detail?.olxDelivery;
  resultado.comercial = {
    olxPay: toBool(olxPay?.enabled, olxPay?.eligibleToOptin),
    entregaFacil: toBool(olxDelivery?.enabled),
    descontoPix: asString(olxPay?.paymentDiscount) ?? null,
  };

  // --- categoria ---
  resultado.categoria = {
    principal: asString(detail.mainCategory) ?? null,
    subcategoria: asString(detail.subCategory) ?? null,
    id: detail.subCategoryID ?? detail.mainCategoryID ?? null,
  };

  return resultado;
}

/**
 * Normaliza um anúncio completo a partir de dados crus (agnóstico a categoria).
 * `rawAdDetail`: entrada de detalhe do anúncio (ex: entrada do dataLayer com
 * ad/listing/adProperties). `rawDetail`: fallback (todo o dataLayer ou HTML já
 * parseado) para buscar campos ausentes.
 *
 * Nunca lança: campos ausentes viram null / [] / {} conforme o tipo.
 */
export function normalizarAnuncioUniversal(
  rawAdDetail: any,
  rawDetail: any,
): Partial<AnuncioCompleto> {
  const resultado: Partial<AnuncioCompleto> = {};
  try {
    // Schema específico da PDP da OLX (dataLayer page.adDetail).
    if (
      rawAdDetail &&
      typeof rawAdDetail === "object" &&
      rawAdDetail.listId !== undefined &&
      rawAdDetail.subject !== undefined
    ) {
      const entry = rawDetail?.entry ?? rawDetail ?? rawAdDetail;
      return normalizarAdDetailOLX(rawAdDetail, entry);
    }

    const propsRaw =
      buscarContainer(rawAdDetail, [
        "adProperties",
        "properties",
        "attributes",
        "specifications",
        "features",
      ]) ??
      buscarContainer(rawDetail, [
        "adProperties",
        "properties",
        "attributes",
        "specifications",
        "features",
      ]);
    const { espec, tec } = formatProps(propsRaw);
    resultado.especificacoes = espec;
    resultado.atributosTecnicos = tec;

    resultado.vendedor = extrairVendedor(rawAdDetail, rawDetail);
    resultado.comercial = extrairComercial(rawAdDetail, rawDetail);

    const fotos = extrairFotos(rawAdDetail, rawDetail);
    if (fotos.length) resultado.fotos = fotos;

    const descricao = asString(
      buscarContainer(rawAdDetail, ["description", "descricao", "body"]) ??
        safeGet(rawDetail, "description"),
    );
    if (descricao !== null) resultado.descricao = descricao;

    const categoria = extrairCategoria(rawAdDetail, rawDetail);
    if (categoria) resultado.categoria = categoria;

    const localizacao = extrairLocalizacao(rawAdDetail, rawDetail);
    if (localizacao) resultado.localizacao = localizacao;
  } catch {
    // degradação graciosa: garante as bags mínimas
    if (!resultado.especificacoes) resultado.especificacoes = {};
    if (!resultado.atributosTecnicos) resultado.atributosTecnicos = {};
    if (!resultado.vendedor)
      resultado.vendedor = { nome: null, profissional: false, publicAccountId: null };
    if (!resultado.comercial)
      resultado.comercial = { olxPay: false, entregaFacil: false, descontoPix: null };
  }
  return resultado;
}
