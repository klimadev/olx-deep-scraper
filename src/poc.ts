// POC: validação de conectividade OLX via TLS Impersonation (Chrome/124)
// Define o path do libcurl-impersonate ANTES de carregar o binding nativo.
process.env.LIBCURL_IMPERSONATE_PATH ||=
  "D:\\dev\\lightScrap\\.libcurl\\lib\\libcurl-impersonate.dll";

// Import dinâmico garante que a env foi setada antes do load do native binding.
const { get } = await import("impers");

import { parseResultadoBuscaOLX } from "./parser.js";

const TARGET_URL =
  "https://www.olx.com.br/estado-sp/sao-paulo-e-regiao/celulares";
const TIMEOUT_MS = 30000;

const HEADERS: Record<string, string> = {
  Accept:
    "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
  "Accept-Language": "pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7",
  "Accept-Encoding": "gzip, deflate, br",
  "sec-fetch-dest": "document",
  "sec-fetch-mode": "navigate",
  "sec-fetch-site": "none",
  "sec-fetch-user": "?1",
  "upgrade-insecure-requests": "1",
};

function timeoutRace<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`Timeout após ${ms} ms`)),
      ms,
    );
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function runPoc(): Promise<void> {
  const t0 = performance.now();

  try {
    const r = await timeoutRace(
      get(TARGET_URL, {
        impersonate: "chrome124",
        headers: HEADERS,
        timeout: TIMEOUT_MS,
      }),
      TIMEOUT_MS + 2000,
    );

    const t1 = performance.now();
    const tempoRespostaMs = t1 - t0;

    const html = r.text;
    const tamanhoBytes = Buffer.byteLength(r.content);
    const tamanhoKB = tamanhoBytes / 1024;

    const resultado = parseResultadoBuscaOLX(html);

    console.log("=".repeat(60));
    console.log("=== RESULTADO POC - OLX TLS IMPERSONATION ===");
    console.log("=".repeat(60));
    console.log(`statusHTTP        : ${r.statusCode}`);
    console.log(`tempoRespostaMs   : ${tempoRespostaMs.toFixed(2)} ms`);
    console.log(`tamanhoKB         : ${tamanhoKB.toFixed(2)} KB`);
    console.log(`totalAnuncios     : ${resultado.totalAnuncios} (catálogo)`);
    console.log(`anunciosNaPagina  : ${resultado.anuncios.length}`);
    console.log(`paginaAtual       : ${resultado.paginaAtual}`);
    console.log(`porPagina         : ${resultado.porPagina}`);
    console.log(`totalPaginas      : ${resultado.totalPaginas}`);
    console.log(`tituloPagina      : ${resultado.tituloPagina}`);
    console.log("-".repeat(60));
    console.log("3 primeiros anúncios normalizados:");
    console.log(
      JSON.stringify(resultado.anuncios.slice(0, 3), null, 2),
    );
    console.log("=".repeat(60));

    const primeiros3 = resultado.anuncios.slice(0, 3);
    const ok =
      resultado.anuncios.length >= 40 &&
      resultado.anuncios.length <= 50 &&
      primeiros3.every(
        (a) => a.id !== undefined && a.titulo !== undefined && a.url !== undefined,
      );
    if (ok) {
      console.log("[OK] Parser validado");
    } else {
      console.log(
        `[AVISO] Parser não validado: anunciosNaPagina=${resultado.anuncios.length} (esperado 40-50), ` +
          `amostraOK=${primeiros3.every((a) => a.id !== undefined && a.titulo !== undefined && a.url !== undefined)}`,
      );
    }

    if (r.statusCode !== 200) {
      console.error(
        `[BLOQUEIO] Status HTTP != 200 (recebido ${r.statusCode}). Possível detecção/bloqueio.`,
      );
    }
  } catch (err) {
    const t1 = performance.now();
    const tempoRespostaMs = t1 - t0;
    const msg = err instanceof Error ? err.message : String(err);

    console.error("=".repeat(60));
    console.error("=== ERRO NO POC ===");
    console.error(`tempoAteErroMs    : ${tempoRespostaMs.toFixed(2)} ms`);
    console.error(`mensagem          : ${msg}`);
    if (/Timeout|abort|ETIMEDOUT/i.test(msg)) {
      console.error("[CAUSA] Provável timeout de conexão/resposta.");
    } else if (/libcurl|binding|\.dll|native/i.test(msg)) {
      console.error(
        "[CAUSA] Falha no binding nativo do libcurl-impersonate. Verifique LIBCURL_IMPERSONATE_PATH.",
      );
    } else {
      console.error("[CAUSA] Erro de rede ou outro erro de runtime.");
    }
    console.error("=".repeat(60));
    process.exitCode = 1;
  }
}

await runPoc();
