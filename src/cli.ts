import * as p from "@clack/prompts";
import pc from "picocolors";
import { executarColeta } from "./coleta.js";
import type { CrawlerConfig } from "./crawler.js";

export async function runCli(): Promise<void> {
  try {
    p.intro(pc.cyan("⚡ OLX Deep Scraper - TLS Impersonate Engine"));

    const url = await p.text({
      message: pc.cyan("🔍 URL da busca na OLX"),
      initialValue: "https://www.olx.com.br/estado-sp/sao-paulo-e-regiao/celulares",
      placeholder: "https://www.olx.com.br/...",
      validate: (v) => {
        if (!v || !v.trim()) return "URL não pode ser vazia";
        if (!/olx\.com\.br/i.test(v)) return "Informe uma URL válida do domínio olx.com.br";
        return undefined;
      }
    });
    if (p.isCancel(url)) {
      p.cancel("Operação cancelada pelo usuário.");
      return;
    }

    const metaRaw = await p.select({
      message: pc.cyan("📦 Meta de anúncios"),
      options: [
        { value: "50", label: "50 anúncios" },
        { value: "100", label: "100 anúncios (recomendado)" },
        { value: "250", label: "250 anúncios" },
        { value: "500", label: "500 anúncios" },
        { value: "custom", label: "Personalizado..." }
      ]
    });
    if (p.isCancel(metaRaw)) {
      p.cancel("Operação cancelada pelo usuário.");
      return;
    }

    let limite: number;
    if (metaRaw === "custom") {
      const customMeta = await p.text({
        message: "Quantos anúncios?",
        validate: (v) => (!v || !/^\d+$/.test(v.trim()) ? "Digite um número inteiro" : undefined)
      });
      if (p.isCancel(customMeta)) {
        p.cancel("Operação cancelada pelo usuário.");
        return;
      }
      limite = parseInt(customMeta, 10);
    } else {
      limite = parseInt(metaRaw, 10);
    }

    const perfil = await p.select({
      message: pc.cyan("⏳ Perfil de Delay Anti-Ban"),
      options: [
        { value: "safe", label: "Seguro (Recomendado): 1.5s – 3.0s" },
        { value: "balanced", label: "Equilibrado: 1.0s – 2.0s" },
        { value: "turbo", label: "Turbo (maior risco de rate-limit): 0.5s – 1.2s" }
      ]
    });
    if (p.isCancel(perfil)) {
      p.cancel("Operação cancelada pelo usuário.");
      return;
    }
    const delay: [number, number] =
      perfil === "safe" ? [1500, 3000] : perfil === "balanced" ? [1000, 2000] : [500, 1200];

    const outRaw = await p.text({
      message: pc.cyan("💾 Arquivo de saída"),
      initialValue: "data/anuncios_olx.json",
      placeholder: "data/anuncios_olx.json"
    });
    if (p.isCancel(outRaw)) {
      p.cancel("Operação cancelada pelo usuário.");
      return;
    }
    const caminhoExportacao = outRaw;

    const config: CrawlerConfig = {
      urlInicial: url,
      limite,
      delayMinMs: delay[0],
      delayMaxMs: delay[1],
      caminhoExportacao
    };

    await executarColeta(config);
  } catch (err) {
    p.log.error(pc.red(`Falha inesperada: ${err instanceof Error ? err.message : String(err)}`));
    throw err;
  }
}
