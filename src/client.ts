/**
 * ============================================================================
 *  lightScrap — Factory Central de Clientes HTTP (src/client.ts)
 * ============================================================================
 *
 *  OBJETIVO
 *  Centralizar a criação de TODAS as instâncias HTTP do projeto, garantindo:
 *    - Impersonação TLS consistente (Chrome) via lib `impers` (libcurl-impersonate).
 *    - Suporte transparente a proxy SOCKS5 (resolução de DNS remota por padrão).
 *    - Timeouts e headers de navegador padronizados.
 *
 *  NOTA SOBRE A LIB
 *  O projeto usa `impers` (Node binding para libcurl-impersonate), NÃO `cuimp`.
 *  A API de funções standalone é `get/post/request(url, RequestOptions)`, e a API
 *  stateful é a classe `Session` (connection pooling + cookies). Esta factory
 *  retorna um `Session`, cuja interface `.get/.post/.request(url, RequestOptions)`
 *  é idêntica à das funções standalone — os consumidores podem migrar de
 *  `get(url, {impersonate, headers, timeout})` para `session.get(url, {headers})`
 *  sem mudar a forma das chamadas por requisição.
 *
 *  CONTRATO DE IMPORTAÇÃO DO BINDING NATIVO
 *  O binding nativo do libcurl-impersonate é carregado no momento do
 *  `import("impers")`. Ele exige `process.env.LIBCURL_IMPERSONATE_PATH` defindo
 *  ANTES desse import. Por isso esta factory usa import DINÂMICO e define a env
 *  no topo da função (mesmo padrão de `poc.ts`/`crawler.ts`/`pipeline.ts`).
 *
 *  CONTRATO DE TIMEOUT
 *  `impers` espera `timeout` em SEGUNDOS (session.js faz `TIMEOUT_MS = timeout*1000`).
 *  Esta factory recebe `timeoutMs` (milissegundos) e converte para segundos.
 *
 *  CONTRATO DE PROXY
 *  O proxy é injetado NATIVAMENTE via `SessionOptions.proxy` (suportado pela lib,
 *  aplica-se a todos os protocolos). NÃO usamos env vars — passamos a URL direto.
 *  Para SOCKS com resolução remota de DNS (evita vazamento de DNS local),
 *  usamos o esquema `socks5h://` por padrão quando o protocolo é omitido.
 *
 *  USO
 *  --------------------------------------------------------------------------
 *    const client = await criarClienteHttp({
 *      proxyUrl: "socks5h://user:pass@127.0.0.1:1080",
 *      timeoutMs: 30000,
 *      browser: "chrome-124",
 *    });
 *    const r = await client.get("https://www.olx.com.br/...", { headers });
 *    // r.statusCode, r.text, r.content
 *    await client.close();
 *
 *    // Validar/inspecionar sem criar cliente:
 *    const p = parseProxyUrl("socks5h://joao:MinhaSenh@123@proxy.exemplo.com:1080");
 *    console.log(p?.masked); // socks5h://jo***:***@proxy.exemplo.com:1080
 * ============================================================================
 */

import type { Session } from "impers";

/** Path padrão do libcurl-impersonate (DLL Windows). Respeita override via env. */
const DEFAULT_LIBCURL_PATH =
  "D:\\dev\\lightScrap\\.libcurl\\lib\\libcurl-impersonate.dll";

/** Esquemas aceitos para proxy. socks5h = resolução de DNS remota (sem vazamento). */
const PROXY_SCHEMES = new Set([
  "socks5:",
  "socks5h:",
  "socks4:",
  "socks4a:",
  "http:",
  "https:",
]);

export interface HttpClientOptions {
  /** Ex: socks5h://user:pass@host:port  (ou http(s)://... se suportado). */
  proxyUrl?: string;
  /** Timeout total da requisição, em milissegundos (convertido p/ segundos p/ impers). */
  timeoutMs?: number;
  /** Perfil de navegador para impersonação TLS. */
  browser?: "chrome-124" | "chrome-120";
}

export interface ParsedProxy {
  /** URL normalizada e segura para uso (credenciais preservadas/encoding aplicado). */
  url: string;
  host: string;
  port: number;
  /** URL com credenciais mascaradas — SEGURO para logs. */
  masked: string;
}

/**
 * Mapa do perfil de navegador (da option) para o target nativo do impers.
 * O projeto usa "chrome124" nas chamadas atuais.
 */
function mapBrowser(browser?: HttpClientOptions["browser"]): string {
  switch (browser) {
    case "chrome-120":
      return "chrome120";
    case "chrome-124":
    default:
      return "chrome124";
  }
}

/**
 * Valida e normaliza uma string de proxy.
 *
 * Regras:
 *  - Aceita URL completa: socks5://, socks5h://, socks4(a)://, http(s)://.
 *  - Se o esquema for omitido (ex: "user:pass@host:1080" ou "127.0.0.1:1080"),
 *    adiciona "socks5h://" por padrão (resolução remota de DNS).
 *  - Valida host + porta numérica (1-65535). Lança Error claro se inválido.
 *  - Suporta credenciais com caracteres especiais (decodifica %XX quando possível,
 *    preserva raw para a URL de uso real).
 *  - `masked` NUNCA expõe a senha; mostra início do usuário + "***".
 *
 * @returns ParsedProxy ou null se a entrada for vazia/undefined.
 */
export function parseProxyUrl(raw?: string): ParsedProxy | null {
  if (!raw || raw.trim() === "") return null;

  const trimmed = raw.trim();

  // Se não há esquema (nenhum "scheme:" antes do primeiro '/'), assume socks5h.
  const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed);
  const withScheme = hasScheme ? trimmed : `socks5h://${trimmed}`;

  let u: URL;
  try {
    u = new URL(withScheme);
  } catch {
    throw new Error(
      `Proxy inválido: não foi possível interpretar "${trimmed}". ` +
        `Esperado: [scheme://]user:pass@host:port (ex: socks5h://user:pass@127.0.0.1:1080).`,
    );
  }

  if (!PROXY_SCHEMES.has(u.protocol)) {
    throw new Error(
      `Proxy inválido: esquema "${u.protocol}" não suportado. ` +
        `Use socks5h://, socks5://, socks4a://, http:// ou https://.`,
    );
  }

  const host = u.hostname;
  if (!host) {
    throw new Error(`Proxy inválido: host ausente em "${trimmed}".`);
  }

  const portNum = Number(u.port);
  if (!u.port || !Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
    throw new Error(
      `Proxy inválido: porta ausente ou fora de 1-65535 em "${trimmed}".`,
    );
  }

  // Credenciais: decodifica %XX com segurança; preserva raw para a URL de uso.
  const user = decodeSafely(u.username);
  // u.password já vem decodificado pelo parser (ex: "MinhaSenh@123").
  // A URL normalizada (u.toString) re-aplica encoding quando necessário.
  const url = u.toString();

  const maskedUser = user.length <= 2 ? `${user.charAt(0) || ""}***` : `${user.slice(0, 2)}***`;
  const masked = `${u.protocol}//${maskedUser}:***@${host}:${portNum}`;

  return { url, host, port: portNum, masked };
}

/** Tenta decodificar percent-encoding; em caso de erro, retorna o valor cru. */
function decodeSafely(value: string): string {
  if (!value) return value;
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * Cria (async) um cliente HTTP impersão com proxy SOCKS5 opcional.
 *
 * @param options proxyUrl, timeoutMs, browser.
 * @returns Session do impers (connection pooling + cookies). Fechar com `.close()`.
 * @throws Error se o proxyUrl for inválido.
 */
export async function criarClienteHttp(
  options?: HttpClientOptions,
): Promise<Session> {
  // 1) Garante o path do binding nativo ANTES do import dinâmico.
  process.env.LIBCURL_IMPERSONATE_PATH ||=
    process.env.LIGHTSCRAP_LIBCURL_PATH || DEFAULT_LIBCURL_PATH;

  const { Session } = await import("impers");

  // 2) Proxy: mecanismo NATIVO do impers (SessionOptions.proxy).
  const proxy = options?.proxyUrl ? parseProxyUrl(options.proxyUrl) : null;

  // 3) Timeout: impers usa SEGUNDOS (timeout*1000 => ms). Convertemos ms -> s.
  const timeoutSeconds = Math.max(0, (options?.timeoutMs ?? 30000) / 1000);

  const session = new Session({
    impersonate: mapBrowser(options?.browser),
    timeout: timeoutSeconds,
    ...(proxy ? { proxy: proxy.url } : {}),
  });

  return session;
}

/**
 * Traduz erros de rede/proxy do impers em mensagens claras para o terminal.
 *
 *  - "Proxy authentication failed"  -> falha de autenticação SOCKS5.
 *  - "Connection refused" / "Could not resolve" / timeout do túnel -> falha de
 *    conexão ao proxy.
 *
 * NUNCA expõe a senha: usa `parseProxyUrl(proxyUrl)?.masked` para exibir o host
 * mascarado. Erros que não correspondem a proxy retornam a mensagem original.
 */
export function traduzirErroProxy(err: unknown, proxyUrl?: string): string {
  const msg = err instanceof Error ? err.message : String(err);
  const masked = parseProxyUrl(proxyUrl)?.masked;

  if (/proxy authentication failed/i.test(msg)) {
    return "❌ Falha na autenticação do proxy SOCKS5 — verifique usuário/senha.";
  }

  if (
    /connection refused|could not (resolve|connect)|econnrefused|etimedout|timeout/i.test(
      msg,
    )
  ) {
    const alvo = masked ? ` (${masked})` : "";
    return `❌ Não foi possível conectar ao proxy SOCKS5${alvo} — verifique host/porta ou se o proxy está online.`;
  }

  return msg;
}

/** Re-exporta o tipo de resposta para conveniência dos consumidores. */
export type { Session };
