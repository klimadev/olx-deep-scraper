# ⚡ lightScrap — OLX Deep Scraper (Next.js RSC Engine + TLS Impersonation)

Scraper de anúncios públicos da OLX Brasil (olx.com.br) baseado em coleta HTTP pura com emulação de fingerprint TLS e decodificação do stream React Server Components — sem navegador headless.

`TypeScript` · `ESM` · `Zero-Browser` · `RSC Parser` · `TLS Impersonation`

---

## Visão Geral

O `lightScrap` coleta dados públicos de classificados da OLX usando uma arquitetura diferente da abordagem tradicional baseada em Puppeteer/Playwright/Chromium:

- **Coleta HTTP pura** via pacote `impers` (wrapper do `libcurl-impersonate`, binding nativo via `koffi`), que emula o fingerprint TLS de um **Chrome 124** real (assinaturas JA3/JA4). Isso permite que a requisição se apresente como um navegador legítimo no nível da negociação TLS.
- **Parsing do stream React Server Components (RSC)** retornado pela OLX (aplicação Next.js). O HTML traz os dados serializados em chamadas `self.__next_f.push([1,"..."])`; a engine reconstitui esses chunks e extrai a lista de anúncios.
- **Sem browser headless**: não há download nem execução de Chromium, o que reduz consumo de recursos e dependências pesadas.

> **Enquadramento**: trata-se de uma ferramenta de coleta de dados públicos voltada a pesquisa e estudo. Veja a seção **Uso Responsável** ao final.

---

## Parser RSC Moderno

A OLX serve suas páginas de busca como uma aplicação Next.js. Os dados dos anúncios chegam embaralhados em fragmentos de texto dentro do HTML:

```html
<script>self.__next_f.push([1,"<conteudo RSC escapado>"])</script>
```

O módulo `src/parser.ts` implementa a seguinte pipeline:

1. **`extrairChunksRSC(html)`** — varre o HTML com a regex `/self\.__next_f\.push\(\[1,"([\s\S]*?)"\]\)/g`, desserializa cada string escapada via `JSON.parse('"' + grupo + '"')` e concatena tudo em um único blob RSC.
2. **`extrairAdsArray(rsc)`** — localiza o marcador `"ads":[` e extrai o array JSON completo usando um algoritmo próprio de **balanced-braces / balanced-brackets** (conta `[`/`]` e `{`/`}` respeitando strings e escapes), suportando objetos aninhados em `images`, `locationDetails` e `properties`.
3. **`extrairMetadados(rsc)`** — extrai `totalOfAds`, `pageSize`, `pageIndex` e `pageTitle` (tolerando números com ou sem aspas no JSON) para compor a paginação.
4. **`normalizarAnuncio(ad)`** — mapeia cada elemento bruto para o contrato `AnuncioItem`, convertendo timestamp de epoch em segundos para milissegundos e legível em pt-BR.
5. **`parseResultadoBuscaOLX(html)`** — orquestra o fluxo, **descarta itens de publicidade** (`advertisingId`) e anúncios sem `listId`, retornando um `ResultadoBuscaOLX` (nunca lança exceções: em falha retorna totais zerados).

---

## Interface CLI / TUI

Ao executar em um terminal interativo (TTY), o `lightScrap` abre um menu guiado via **`@clack/prompts`** com cores de **`picocolors`**:

1. **URL da busca** na OLX (validada contra o domínio `olx.com.br`).
2. **Meta de anúncios** (50 / 100 recomendado / 250 / 500 / personalizado).
3. **Perfil de Delay Anti-Ban**:
   - `safe` (recomendado): 1500–3000 ms
   - `balanced`: 1000–2000 ms
   - `turbo` (maior risco de rate-limit): 500–1200 ms
4. **Arquivo de saída** (padrão `data/anuncios_olx.json`).

Durante a coleta é exibido um spinner com progresso por página e, ao fim, um resumo (total coletado, tempo, tamanho do arquivo).

### Modo Headless (env vars)

Quando executado sem TTY (`npm start` em pipe/CI), o programa lê as variáveis de ambiente abaixo (veja **Variáveis de Ajuste**). Isso permite integração com scripts e agendadores sem interação.

---

## Pré-requisitos

- **Node.js 18+** recomendado (projeto é ESM, usa `tsx` para execução direta de TypeScript).
- **Dependência nativa `libcurl-impersonate`** (binding via `koffi`, fornecido pelo pacote `impers`). É necessário fornecer o caminho da biblioteca nativa (DLL/SO) através da variável de ambiente:

  ```bash
  export LIBCURL_IMPERSONATE_PATH="C:/caminho/para/libcurl-impersonate.dll"
  ```

  O projeto mantém um cache local da biblioteca em **`.libcurl/`** (não versionado — veja `.gitignore`). Se a variável não estiver definida, o código assume o caminho local `.libcurl/lib/libcurl-impersonate.dll` (Windows) como fallback.

- Nenhum segredo ou `.env` está hardcoded no repositório.

---

## Guia Rápido de Instalação & Uso

```bash
# 1. Instalar dependências (inclui o binding nativo do impers)
npm install

# 2. Definir o caminho da biblioteca nativa libcurl-impersonate
export LIBCURL_IMPERSONATE_PATH="/caminho/para/libcurl-impersonate.so"

# 3. Executar a interface interativa (CLI/TUI)
npm start

# 4. Validar conectividade e parser (POC, 1 página)
npm run poc
```

### Modo headless via env vars

```bash
export LIBCURL_IMPERSONATE_PATH="/caminho/para/libcurl-impersonate.so"
export OLX_URL="https://www.olx.com.br/estado-sp/sao-paulo-e-regiao/celulares"
export OLX_LIMITE="100"
export OLX_DELAY_MIN="1500"
export OLX_DELAY_MAX="3000"
export OLX_OUTPUT="data/anuncios_olx.json"

npm start   # detecta não-TTY e usa as env vars acima
```

---

## Schema de Exportação

Arquivo de saída: **`data/anuncios_olx.json`** (padrão via CLI/env `OLX_OUTPUT`). Cada objeto segue o contrato `AnuncioItem` definido em `src/types.ts`:

```json
[
  {
    "id": 1234567890,
    "titulo": "iPhone 13 128GB usado",
    "preco": "1499",
    "dataTimestamp": 1690000000000,
    "dataLegivel": "22/07/2023 14:30",
    "localizacao": "São Paulo",
    "cidade": "São Paulo",
    "uf": "SP",
    "bairro": "Vila Mariana",
    "url": "https://www.olx.com.br/...",
    "imagemPrincipal": "https://.../foto.jpg",
    "fotos": ["https://.../foto1.jpg", "https://.../foto2.jpg"],
    "categoria": "Celulares e Telefones",
    "profissional": false,
    "propriedades": { "Marca": "Apple", "Modelo": "iPhone 13" }
  }
]
```

Campos do `AnuncioItem`:

| Campo | Tipo | Descrição |
|-------|------|-----------|
| `id` | `number \| string` | `listId` do anúncio |
| `titulo` | `string` | Assunto/subject |
| `preco` | `string \| null` | Valor (`priceValue`/`price`) |
| `dataTimestamp` | `number \| null` | Epoch em ms |
| `dataLegivel` | `string \| null` | Data formatada pt-BR |
| `localizacao` | `string \| null` | Localização geral |
| `cidade` | `string \| null` | Município (`locationDetails.municipality`) |
| `uf` | `string \| null` | Unidade federativa |
| `bairro` | `string \| null` | Bairro (`neighbourhood`) |
| `url` | `string` | URL do anúncio |
| `imagemPrincipal` | `string \| null` | Primeira foto (`images[0].original`) |
| `fotos` | `string[]` | Lista de URLs de fotos |
| `categoria` | `string \| null` | Nome da categoria |
| `profissional` | `boolean` | Anúncio de loja/profissional |
| `propriedades` | `Record<string, string>` | Atributos (`properties[].name/value`) |

> Nota: o `src/crawler.ts` possui um fallback interno de caminho de saída `data/anuncios.json` caso `caminhoExportacao` não seja informado; na prática, CLI e modo headless usam `data/anuncios_olx.json`.

---

## Variáveis de Ajuste & Jitter

Configurações de anti-bloqueio e limites (modo headless):

| Env Var | Padrão | Descrição |
|---------|--------|-----------|
| `OLX_URL` | `https://www.olx.com.br/estado-sp/sao-paulo-e-regiao/celulares` | URL inicial da busca |
| `OLX_LIMITE` | `150` | Meta de anúncios a coletar |
| `OLX_DELAY_MIN` | `1500` | Atraso mínimo entre páginas (ms) |
| `OLX_DELAY_MAX` | `3000` | Atraso máximo entre páginas (ms) |
| `OLX_OUTPUT` | `data/anuncios_olx.json` | Caminho do arquivo de saída |
| `LIBCURL_IMPERSONATE_PATH` | `.libcurl/lib/libcurl-impersonate.dll` (fallback) | Caminho da biblioteca nativa TLS |

- **Jitter/paginação**: o crawler itera páginas via parâmetro `?o=N` (`buildPageUrl`) até atingir a meta ou o fim do catálogo, com **delay aleatório** (`randomInt` entre `delayMinMs` e `delayMaxMs`) entre páginas para reduzir a chance de rate-limit. Anúncios duplicados (`idsVistos`) são descartados.
- No modo TUI, os mesmos parâmetros são definidos pelo menu (meta + perfil de delay `safe`/`balanced`/`turbo`).

---

## Estrutura de Arquivos

```
src/
├── index.ts     # Entrypoint: detecta TTY e roteia para CLI ou headless (env vars)
├── cli.ts       # Menu interativo via @clack/prompts (URL, meta, delay, saída)
├── coleta.ts    # Orquestra coleta, spinner/progresso e resumo (TUI vs headless)
├── crawler.ts   # Loop de paginação, jitter, deduplicação e escrita do JSON
├── parser.ts    # Decodifica stream RSC (chunks, ads, metadados, normalização)
├── poc.ts       # Prova de conceito: valida conectividade TLS + parser (1 página)
├── types.ts     # Contratos AnuncioItem e ResultadoBuscaOLX
└── url.ts       # buildPageUrl: injeta ?o=N preservando demais parâmetros
```

---

## Uso Responsável

Esta ferramenta destina-se à coleta de **dados públicos** para fins de pesquisa e estudo. Ao utilizá-la:

- Respeite o `robots.txt` e os **Termos de Serviço** do site (olx.com.br).
- Mantenha **rate limits** conservadores (prefira o perfil de delay `safe`) e evite sobrecarregar o servidor.
- Não utilize os dados para fins ilícitos, spam ou violação de privacidade.
- Use apenas para informações publicamente acessíveis.

**Licença:** a definir.
