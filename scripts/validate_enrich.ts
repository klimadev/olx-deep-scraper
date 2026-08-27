import { parsearPDP } from "../src/detail-parser.js";

process.env.LIBCURL_IMPERSONATE_PATH ||= "D:\\dev\\lightScrap\\.libcurl\\lib\\libcurl-impersonate.dll";
const { get } = await import("impers");
const HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8",
};
const urls = [
  "https://sp.olx.com.br/sao-paulo-e-regiao/imoveis/moema-apartamento-a-venda-79-metros-2-dormitorios-suites-2-vagas-de-garagem-1529842601",
  "https://sp.olx.com.br/sao-paulo-e-regiao/imoveis/apartamento-para-venda-em-aclimacao-com-3-quartos-sendo-3-suites-236m-1529842622",
];
for (const url of urls) {
  const r = await get(url, { impersonate: "chrome124", headers: HEADERS, timeout: 30000 });
  const d = parsearPDP(r.text, url);
  console.log("\nURL:", url);
  console.log("titulo:", d.titulo);
  console.log("descricao len:", d.descricao?.length, "| amostra:", (d.descricao || "").slice(0, 240));
  console.log("fotos count:", d.fotos?.length);
  console.log("fotos[0]:", d.fotos?.[0]);
  console.log("imagemPrincipal:", d.imagemPrincipal);
}
