process.env.LIBCURL_IMPERSONATE_PATH ||= "D:\\dev\\lightScrap\\.libcurl\\lib\\libcurl-impersonate.dll";
const { get } = await import("impers");

const HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8",
};

const r = await get("https://www.olx.com.br/estado-sp/sao-paulo-e-regiao/celulares", { impersonate: "chrome124", headers: HEADERS, timeout: 30000 });
console.log("status", r.statusCode, "len", r.text.length);
const re = /self\.__next_f\.push\(\[1,"([\s\S]*?)"\]\)/g;
let m: RegExpExecArray | null; let out = "";
while ((m = re.exec(r.text)) !== null) { try { out += JSON.parse('"' + m[1] + '"'); } catch {} }
console.log("RSC len", out.length);
const urls = [...out.matchAll(/https:\/\/www\.olx\.com\.br\/[^\s"\\]+/g)].map((x) => x[0]);
console.log("sample urls:", [...new Set(urls)].slice(0, 10));
const htmlUrls = [...r.text.matchAll(/https:\/\/www\.olx\.com\.br\/[^\s"\\<]+/g)].map((x) => x[0]);
console.log("raw html urls sample:", [...new Set(htmlUrls)].slice(0, 10));
