process.env.LIBCURL_IMPERSONATE_PATH ||= "D:\\dev\\lightScrap\\.libcurl\\lib\\libcurl-impersonate.dll";
const { get } = await import("impers");
const HEADERS = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36", "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8", "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8" };
import { writeFileSync } from "node:fs";

function balanced(html: string, open: string, close: string): string {
  const start = html.indexOf(open);
  if (start === -1) return "";
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < html.length; i++) {
    const c = html[i];
    if (esc) { esc = false; continue; }
    if (c === "\\") { esc = true; continue; }
    if (c === '"') { inStr = !inStr; continue; }
    if (inStr) continue;
    if (c === open) depth++;
    else if (c === close) { depth--; if (depth === 0) return html.slice(start, i + 1); }
  }
  return "";
}

function tolerantParse(s: string): any {
  try { return JSON.parse(s); } catch {
    try {
      const c = s.replace(/undefined/g, "null").replace(/\bNaN\b/g, "null").replace(/,(\s*[}\]])/g, "$1");
      return JSON.parse(c);
    } catch { return undefined; }
  }
}

const urls = [
  "https://sp.olx.com.br/sao-paulo-e-regiao/celulares-e-telefones/celulares/smartphone-samsung-galaxy-a15-4g-128gb-azul-1529841155",
  "https://sp.olx.com.br/sao-paulo-e-regiao/eletro/geladeiras-e-freezers/geladeira-duplex-brastemp-sem-defeito-1529841194",
];
for (let i = 0; i < urls.length; i++) {
  const r = await get(urls[i], { impersonate: "chrome124", headers: HEADERS, timeout: 30000 });
  const m = r.text.match(/(?:window\.)?dataLayer\s*=\s*\[/);
  if (m) {
    const full = balanced(r.text.slice(m.index), "[", "]");
    const arr = tolerantParse(full);
    if (arr) {
      writeFileSync(`data/diag_datalayer_${i}.json`, JSON.stringify(arr, null, 1), "utf8");
      console.log(`i=${i} entries=${arr.length} topKeys=`, Object.keys(arr[0] || {}));
    } else console.log(`i=${i} parse fail`);
  } else console.log(`i=${i} no dataLayer assign`);
}
