import { readFileSync } from "node:fs";
import { parsearPDP } from "../src/detail-parser.js";

const urls = [
  "https://sp.olx.com.br/sao-paulo-e-regiao/celulares-e-telefones/celulares/smartphone-samsung-galaxy-a15-4g-128gb-azul-1529841155",
  "https://sp.olx.com.br/sao-paulo-e-regiao/eletro/geladeiras-e-freezers/geladeira-duplex-brastemp-sem-defeito-1529841194",
];
for (let i = 0; i < urls.length; i++) {
  const html = readFileSync(`data/diag_pdp_raw_${i}.html`, "utf8");
  const r = parsearPDP(html, urls[i]);
  console.log(`\n===== PDP ${i} =====`);
  console.log("id:", r.id);
  console.log("titulo:", r.titulo);
  console.log("preco:", r.preco, "| num:", r.precoNumerico);
  console.log("vendedor:", JSON.stringify(r.vendedor));
  console.log("localizacao:", JSON.stringify(r.localizacao));
  console.log("comercial:", JSON.stringify(r.comercial));
  console.log("categoria:", JSON.stringify(r.categoria));
  console.log("especificacoes:", JSON.stringify(r.especificacoes));
  console.log("atributosTecnicos:", JSON.stringify(r.atributosTecnicos));
  console.log("descricao:", (r.descricao ?? "").slice(0, 120));
}
