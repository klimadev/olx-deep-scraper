import { runCli } from "./cli.js";
import { executarColeta } from "./coleta.js";
import type { CrawlerConfig } from "./crawler.js";

async function main(): Promise<void> {
  if (process.stdin.isTTY) {
    await runCli();
    return;
  }
  // HEADLESS: read env vars
  const config: CrawlerConfig = {
    urlInicial: process.env.OLX_URL ?? "https://www.olx.com.br/estado-sp/sao-paulo-e-regiao/celulares",
    limite: Number(process.env.OLX_LIMITE ?? 150),
    delayMinMs: Number(process.env.OLX_DELAY_MIN ?? 1500),
    delayMaxMs: Number(process.env.OLX_DELAY_MAX ?? 3000),
    caminhoExportacao: process.env.OLX_OUTPUT ?? "data/anuncios_olx.json"
  };
  await executarColeta(config);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
