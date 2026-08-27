process.env.LIBCURL_IMPERSONATE_PATH ||= "D:\\dev\\lightScrap\\.libcurl\\lib\\libcurl-impersonate.dll";
const { get } = await import("impers");
const HEADERS = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36", "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8", "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8" };

const PDP_URLS = [
  "https://sp.olx.com.br/sao-paulo-e-regiao/celulares-e-telefones/celulares/smartphone-samsung-galaxy-a15-4g-128gb-azul-1529841155",
  "https://sp.olx.com.br/sao-paulo-e-regiao/eletro/geladeiras-e-freezers/geladeira-duplex-brastemp-sem-defeito-1529841194",
];

function dump(html: string, url: string): string {
  const parts: string[] = [`=== URL: ${url} ===`, `=== LEN: ${html.length} ===\n`];
  const dlRe = /(?:window\.)?dataLayer\s*=\s*(\[[\s\S]*?\])\s*;?/g;
  let dm: RegExpExecArray | null;
  while ((dm = dlRe.exec(html)) !== null) parts.push("=== dataLayer ASSIGN ===\n" + dm[1].slice(0, 8000) + "\n");
  const pushRe = /dataLayer\.push\(([\s\S]*?)\)\s*;?/g;
  let pm: RegExpExecArray | null;
  while ((pm = pushRe.exec(html)) !== null) parts.push("=== dataLayer.push ===\n" + pm[1].slice(0, 4000) + "\n");
  for (const sym of ["window.__INITIAL_STATE__", "window.__APP_STATE__", "__APP_STATE__", "__INITIAL_STATE__"]) {
    const idx = html.indexOf(sym);
    if (idx !== -1) parts.push(`=== FOUND ${sym} @ ${idx} ===\n` + html.slice(idx, idx + 4000) + "\n");
  }
  const nd = html.match(/<script[^>]*id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (nd) parts.push("=== __NEXT_DATA__ ===\n" + nd[1].slice(0, 6000) + "\n");
  // self.__next_f pushes
  const nf = /self\.__next_f\.push\(\[1,"([\s\S]*?)"\]\)/g;
  let nm: RegExpExecArray | null; let rsc = "";
  while ((nm = nf.exec(html)) !== null) { try { rsc += JSON.parse('"' + nm[1] + '"'); } catch {} }
  parts.push(`=== RSC len ${rsc.length} ===\n`);
  // buscar tokens no RSC
  for (const t of ["adProperties", "listId", "olxPay", "zipCode", "cep", "sellerName", "publicAccountId", "advertiser", "description"]) {
    const pos = rsc.indexOf(t);
    if (pos !== -1) parts.push(`=== RSC token '${t}' @ ${pos} ===\n` + rsc.slice(pos - 200, pos + 800) + "\n");
  }
  return parts.join("\n");
}

import { writeFileSync, mkdirSync } from "node:fs";
mkdirSync("data", { recursive: true });
for (let i = 0; i < PDP_URLS.length; i++) {
  try {
    const r = await get(PDP_URLS[i], { impersonate: "chrome124", headers: HEADERS, timeout: 30000 });
    console.log("pdp", i, "status", r.statusCode, "len", r.text.length);
    const d = dump(r.text, PDP_URLS[i]);
    writeFileSync(`data/diag_pdp_${i}.txt`, d, "utf8");
    writeFileSync(`data/diag_pdp_raw_${i}.html`, r.text, "utf8");
  } catch (e) { console.error("err", PDP_URLS[i], e instanceof Error ? e.message : e); }
}
console.log("done");
