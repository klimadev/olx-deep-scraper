process.env.LIBCURL_IMPERSONATE_PATH ||= "D:\\dev\\lightScrap\\.libcurl\\lib\\libcurl-impersonate.dll";
const { get } = await import("impers");
const HEADERS = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36", "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8", "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8" };
const r = await get("https://www.olx.com.br/estado-sp/sao-paulo-e-regiao/celulares", { impersonate: "chrome124", headers: HEADERS, timeout: 30000 });
const re = /self\.__next_f\.push\(\[1,"([\s\S]*?)"\]\)/g;
let m: RegExpExecArray | null; let out = "";
while ((m = re.exec(r.text)) !== null) { try { out += JSON.parse('"' + m[1] + '"'); } catch {} }
const idx = out.indexOf('"ads":[');
const start = idx + '"ads":'.length;
let depth=0, inStr=false, esc=false;
for (let i=start;i<out.length;i++){ const c=out[i]; if(esc){esc=false;continue;} if(c==='\\'){esc=true;continue;} if(c==='"'){inStr=!inStr;continue;} if(inStr)continue; if(c==='['){depth++;}else if(c===']'){depth--; if(depth===0){ const raw=out.slice(start,i+1); try{const arr=JSON.parse(raw); const a=arr.find((x:any)=>x.url); console.log("FIRST AD WITH URL:", JSON.stringify(a,null,1).slice(0,1500));}catch(e){console.log("parse err",e);} break;}}}
