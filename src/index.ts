import { runCli } from "./cli.js";
import { executarScrapingCompleto } from "./pipeline.js";
import type { PipelineConfig, PipelineProgressEvent } from "./types.js";

const DEFAULT_URL = "https://www.olx.com.br/estado-sp/sao-paulo-e-regiao/celulares";
const DEFAULT_LIMIT = 50;
const DEFAULT_OUTPUT = "data/anuncios_olx.json";
const BALANCED: [number, number] = [1500, 3000];

const KNOWN_FLAGS = ["--url", "--limit", "--deep", "--output", "--proxy"];

function parseArgs(argv: string[]): {
  url?: string;
  limit?: number;
  deep: boolean;
  output?: string;
  proxy?: string;
} {
  const out: { url?: string; limit?: number; deep: boolean; output?: string; proxy?: string } = { deep: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--url") {
      out.url = argv[++i];
    } else if (arg === "--limit") {
      const v = argv[++i];
      if (v !== undefined) out.limit = Number(v);
    } else if (arg === "--deep") {
      out.deep = true;
    } else if (arg === "--output") {
      out.output = argv[++i];
    } else if (arg === "--proxy") {
      out.proxy = argv[++i];
    }
  }
  return out;
}

function hasKnownFlag(argv: string[]): boolean {
  return argv.some((a) => KNOWN_FLAGS.includes(a));
}

function printUsage(): void {
  console.log("lightScrap — OLX Scraper (headless)");
  console.log("");
  console.log("Uso: npx tsx src/index.ts [flags]");
  console.log("");
  console.log("Flags:");
  console.log("  --url <url>       URL de busca OLX (default: " + DEFAULT_URL + ")");
  console.log("  --limit <n>       Limite de anúncios (default: " + DEFAULT_LIMIT + ")");
  console.log("  --deep            Coleta completa (listagem + detalhes)");
  console.log("  --output <path>   Arquivo de saída (default: " + DEFAULT_OUTPUT + ")");
  console.log("  --proxy <url>     Proxy SOCKS5 (ex: socks5h://user:pass@host:port)");
  console.log("                    Default via env PROXY_URL ou SOCKS5_PROXY");
  console.log("");
  console.log("Sem flags em TTY interativo: abre o menu.");
}

async function runHeadless(
  args: ReturnType<typeof parseArgs>,
): Promise<void> {
  // Resolução do proxy: flag --proxy tem prioridade; senão, env PROXY_URL/SOCKS5_PROXY.
  const proxyUrl =
    args.proxy ?? process.env.PROXY_URL ?? process.env.SOCKS5_PROXY;

  const config: PipelineConfig = {
    urlInicial: args.url ?? DEFAULT_URL,
    meta: args.limit ?? DEFAULT_LIMIT,
    detalhado: !!args.deep,
    delayMinMs: BALANCED[0],
    delayMaxMs: BALANCED[1],
    caminhoExportacao: args.output ?? DEFAULT_OUTPUT,
    proxyUrl,
    onProgress: (e: PipelineProgressEvent) => {
      if (e.fase === "listagem") {
        console.log(`[LISTAGEM ${e.atual}/${e.total}] ${e.mensagem}`);
      } else {
        console.log(`[DETALHES ${e.atual}/${e.total}] ${e.mensagem}`);
      }
    },
  };

  const inicio = Date.now();
  const resultado = await executarScrapingCompleto(config);
  const tempoMs = Date.now() - inicio;

  console.log("");
  console.log(`[RESUMO] total=${resultado.estatisticas.totalListagem} ` +
    `enriquecidos=${resultado.estatisticas.totalEnriquecidos} ` +
    `arquivo=${resultado.arquivoSalvo} tempoMs=${tempoMs}`);
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);

  if (hasKnownFlag(argv)) {
    // MODO HEADLESS
    await runHeadless(parseArgs(argv));
    return;
  }

  // MODO MENU (nenhuma flag presente)
  if (process.stdin.isTTY) {
    await runCli();
  } else {
    printUsage();
    process.exitCode = 0;
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
