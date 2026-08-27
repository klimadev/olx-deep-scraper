import * as p from "@clack/prompts";
import pc from "picocolors";
import { executarScrapingCompleto } from "./pipeline.js";
import { parseProxyUrl } from "./client.js";
import type { PipelineConfig, PipelineProgressEvent } from "./types.js";

const DELAY_PROFILES: Record<string, [number, number]> = {
  safe: [2500, 5000],
  balanced: [1500, 3000],
  turbo: [600, 1500],
};

export async function runCli(): Promise<void> {
  p.intro(pc.cyan("lightScrap — OLX Scraper"));

  const url = await p.text({
    message: pc.cyan("URL de busca OLX:"),
    initialValue: "https://www.olx.com.br/estado-sp/sao-paulo-e-regiao/celulares",
    placeholder: "https://www.olx.com.br/...",
    validate: (v) => {
      if (!v || !v.trim()) return "URL não pode ser vazia";
      if (!/olx\.com\.br/i.test(v)) return "Informe uma URL válida do domínio olx.com.br";
      return undefined;
    },
  });
  if (p.isCancel(url)) {
    p.outro("Cancelado");
    process.exit(0);
  }

  const limiteRaw = await p.text({
    message: pc.cyan("Quantidade limite de anúncios:"),
    initialValue: "50",
    placeholder: "50",
    validate: (v) => {
      if (!v || !/^\d+$/.test(v.trim())) return "Digite apenas dígitos";
      return undefined;
    },
  });
  if (p.isCancel(limiteRaw)) {
    p.outro("Cancelado");
    process.exit(0);
  }
  const limite = Number(limiteRaw);

  const tipo = await p.select({
    message: pc.cyan("Tipo de coleta:"),
    options: [
      { value: "rapida", label: "[1] Rápida (Apenas Listagem)" },
      { value: "deep", label: "[2] Completa / Deep (Listagem + Detalhes de Cada Anúncio)" },
    ],
  });
  if (p.isCancel(tipo)) {
    p.outro("Cancelado");
    process.exit(0);
  }

  const perfil = await p.select({
    message: pc.cyan("Perfil de delay anti-ban:"),
    options: [
      { value: "safe", label: "[1] Seguro (2.5s – 5.0s)" },
      { value: "balanced", label: "[2] Equilibrado (1.5s – 3.0s)" },
      { value: "turbo", label: "[3] Turbo (0.6s – 1.5s)" },
    ],
  });
  if (p.isCancel(perfil)) {
    p.outro("Cancelado");
    process.exit(0);
  }
  const [delayMinMs, delayMaxMs] = DELAY_PROFILES[perfil as keyof typeof DELAY_PROFILES];

  const caminhoExportacao = (await p.text({
    message: pc.cyan("Arquivo de saída:"),
    initialValue: "data/anuncios_olx.json",
    placeholder: "data/anuncios_olx.json",
  })) as string;
  if (p.isCancel(caminhoExportacao)) {
    p.outro("Cancelado");
    process.exit(0);
  }

  // Proxy SOCKS5 opcional (rotativo). Modo direto se recusado/omitido.
  const usarProxy = await p.confirm({
    message: "Deseja utilizar Proxy SOCKS5 (Rotativo)?",
    initialValue: false,
  });
  if (p.isCancel(usarProxy)) {
    p.outro("Cancelado");
    process.exit(0);
  }

  let proxyUrl: string | undefined;
  let proxyMasked: string | undefined;
  if (usarProxy) {
    let valido = false;
    while (!valido) {
      const proxyStr = (await p.text({
        message: "URL do Proxy SOCKS5:",
        placeholder: "socks5h://user:pass@host:port",
      })) as string | symbol;
      if (p.isCancel(proxyStr)) {
        p.outro("Cancelado");
        process.exit(0);
      }
      try {
        const parsed = parseProxyUrl(proxyStr as string);
        if (!parsed) {
          p.log.error("Proxy inválido: entrada vazia. Tente novamente.");
          continue;
        }
        proxyUrl = parsed.url;
        proxyMasked = parsed.masked;
        valido = true;
      } catch (err) {
        p.log.error(`Proxy inválido: ${(err as Error).message}`);
      }
    }
  }

  const config: PipelineConfig = {
    urlInicial: url as string,
    meta: limite,
    detalhado: tipo === "deep",
    delayMinMs,
    delayMaxMs,
    caminhoExportacao,
    proxyUrl,
  };

  const spinner = p.spinner();
  spinner.start(pc.cyan("◆ Fase 1: coletando listagem..."));

  let faseAnterior: PipelineProgressEvent["fase"] = "listagem";

  const resultado = await executarScrapingCompleto({
    ...config,
    onProgress: (e: PipelineProgressEvent) => {
      if (e.fase === "detalhes" && faseAnterior === "listagem") {
        spinner.message(pc.cyan("◆ Fase 2: enriquecendo detalhes..."));
      }
      faseAnterior = e.fase;
      const badge = proxyMasked
        ? `⏳ [Proxy Ativo: ${proxyMasked}] ${e.mensagem}`
        : e.mensagem;
      spinner.message(badge);
    },
  });

  spinner.stop(pc.green("Concluído"));

  const { estatisticas } = resultado;
  const linhas = [
    `${pc.bold("Total listado:")} ${pc.cyan(String(estatisticas.totalListagem))}`,
    config.detalhado
      ? `${pc.bold("Total enriquecido:")} ${pc.cyan(String(estatisticas.totalEnriquecidos))}`
      : `${pc.bold("Modo:")} ${pc.yellow("Rápida (sem detalhes)")}`,
    `${pc.bold("Duplicatas descartadas:")} ${pc.gray(String(estatisticas.duplicatasDescartadas))}`,
    `${pc.bold("Tempo:")} ${pc.magenta(`${(estatisticas.tempoMs / 1000).toFixed(2)}s`)} (${estatisticas.tempoMs} ms)`,
    `${pc.bold("Arquivo:")} ${pc.green(resultado.arquivoSalvo)}`,
  ];

  p.note(linhas.join("\n"), pc.bold(pc.green("✓ Scraping concluído")));
  p.outro(pc.green(`Salvo em ${resultado.arquivoSalvo}`));
}
