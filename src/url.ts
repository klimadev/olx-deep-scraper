/** Constrói a URL de uma página de resultados da OLX preservando os demais parâmetros. */
export function buildPageUrl(urlBase: string, pagina: number): string {
  const u = new URL(urlBase);
  if (pagina <= 1) {
    u.searchParams.delete("o");
  } else {
    u.searchParams.set("o", String(pagina));
  }
  return u.toString();
}
