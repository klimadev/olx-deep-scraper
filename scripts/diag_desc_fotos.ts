import { writeFileSync } from "node:fs";

process.env.LIBCURL_IMPERSONATE_PATH ||= "D:\\dev\\lightScrap\\.libcurl\\lib\\libcurl-impersonate.dll";
const { get } = await import("impers");

const HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8",
};

const url = process.argv[2] || "https://sp.olx.com.br/sao-paulo-e-regiao/imoveis/moema-apartamento-a-venda-79-metros-2-dormitorios-suites-2-vagas-de-garagem-1529842601";
const r = await get(url, { impersonate: "chrome124", headers: HEADERS, timeout: 30000 });
const html = r.text;

// 1) todas as ocorrências de img.olx.com.br (várias resoluções)
const allImg = html.match(/https?:\/\/img\.olx\.com\.br\/[^\s"'\\]+/g) || [];
const uniqImg = [...new Set(allImg)];
console.log("Total ocorrências img.olx:", allImg.length, "| únicas:", uniqImg.length);
console.log("Amostra únicas:", uniqImg.slice(0, 10));

// 2) procura por padrões de JSON com imagens
const jsonImageKeys = html.match(/(?:imageUrl|image_urls|images|photos|pictures|media)\s*[:=]\s*(\[[^\]]*\]|"[^"]*")/gi) || [];
console.log("\nPadrões JSON de imagem (amostra 5):");
for (const k of jsonImageKeys.slice(0, 5)) console.log("  ", k.slice(0, 160));

// 3) container de descrição no HTML
const descRe = /<(div|section|p|span)[^>]*class="[^"]*(?:description|AD_DESCRIPTION|ad-description|descricao)[^"]*"[^>]*>/gi;
let dm: RegExpExecArray | null;
let n = 0;
console.log("\nContainers com classe 'description' (amostra 5):");
while ((dm = descRe.exec(html)) !== null && n < 5) { console.log("  ", dm[0].slice(0, 200)); n++; }

// 4) extrai texto de um container de descrição (pega o conteúdo até fechar tag)
function extractDescText(html: string): string | null {
  const m = html.match(/<(div|section)[^>]*class="[^"]*(?:description|AD_DESCRIPTION|ad-description|descricao)[^"]*"[^>]*>([\s\S]*?)<\/\1>/i);
  if (!m) return null;
  return m[2].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 800);
}
console.log("\nTexto extraído de container de descrição:", extractDescText(html)?.slice(0, 300));

// 5) dataLayer description em formato legado (qualquer campo com 'description' em qualquer push)
const dlDesc = html.match(/(?:description|body|adDescription|ad_description)\s*[:=]\s*"([^"]{20,})"/gi) || [];
console.log("\nCampos description/body no HTML (amostra 5):");
for (const k of dlDesc.slice(0, 5)) console.log("  ", k.slice(0, 200));

const out = { totalImgOcc: allImg.length, uniqImg, jsonImageKeys: jsonImageKeys.slice(0, 20), descContainers: n, descText: extractDescText(html), htmlLen: html.length };
writeFileSync("scripts/diag_deep.json", JSON.stringify(out, null, 2), "utf8");
console.log("\nSalvo scripts/diag_deep.json");
