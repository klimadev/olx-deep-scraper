import * as p from "@clack/prompts";
import pc from "picocolors";
import { coletarAnuncios } from "./crawler.js";
import type { CrawlerConfig, CrawlerResult, CrawlerProgressEvent } from "./crawler.js";
import { statSync } from "node:fs";
import { extname } from "node:path";

export async function executarColeta(config: CrawlerConfig): Promise<CrawlerResult> {
  const inicio = Date.now();

  const isTty = process.stdout.isTTY === true;

  let s: ReturnType<typeof p.spinner> | undefined;
  if (isTty) {
    s = p.spinner();
    s.start("⏳ Iniciando coleta...");
  }

  const onProgress = (e: CrawlerProgressEvent) => {
    const msg =
      `⏳ [Pág. ${e.pagina}/${e.totalPaginas}] +${e.novosNestaPagina} anúncios | Total: ${e.totalAcumulado}/${e.meta} | Próxima pág em ${(e.delayMs / 1000).toFixed(1)}s...`;
    if (isTty && s) {
      s.message(pc.dim(msg));
    } else {
      console.log(pc.dim(msg));
    }
  };

  const result = await coletarAnuncios({ ...config, onProgress });

  const tempoDecorrido = ((Date.now() - inicio) / 1000).toFixed(1);
  const tamanhoKb = (statSync(result.arquivoSalvo).size / 1024).toFixed(1);

  if (isTty) {
    s?.stop(pc.green(`✓ Coleta concluída: ${result.totalColetado} anúncios`));

    p.note(
      [
        `${pc.cyan("Total de classificados:")} ${pc.green(String(result.totalColetado))}`,
        `${pc.cyan("Tempo total decorrido:")} ${pc.yellow(tempoDecorrido + "s")}`,
        `${pc.cyan("Tamanho do arquivo:")} ${pc.yellow(tamanhoKb + " KB")} (${pc.dim(extname(result.arquivoSalvo))})`,
        `${pc.cyan("Comando p/ visualizar:")} ${pc.dim(`cat ${result.arquivoSalvo}`)}`
      ].join("\n"),
      pc.green("📊 Resumo da Coleta")
    );

    p.outro(pc.green("✓ Processo finalizado com sucesso."));
  } else {
    const linha =
      `${pc.cyan("Total de classificados:")} ${pc.green(String(result.totalColetado))}\n` +
      `${pc.cyan("Tempo total decorrido:")} ${pc.yellow(tempoDecorrido + "s")}\n` +
      `${pc.cyan("Tamanho do arquivo:")} ${pc.yellow(tamanhoKb + " KB")} (${pc.dim(extname(result.arquivoSalvo))})\n` +
      `${pc.cyan("Comando p/ visualizar:")} ${pc.dim(`cat ${result.arquivoSalvo}`)}`;
    console.log(pc.green(`✓ Coleta concluída: ${result.totalColetado} anúncios`));
    console.log("");
    console.log(linha);
  }

  return result;
}
