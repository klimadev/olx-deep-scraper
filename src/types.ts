/** Contrato de dados representando um único anúncio extraído de uma busca. */
export interface AnuncioItem {
  id: number | string;
  titulo: string;
  preco: string | null;
  dataTimestamp: number | null;
  dataLegivel: string | null;
  localizacao: string | null;
  cidade: string | null;
  uf: string | null;
  bairro: string | null;
  url: string;
  imagemPrincipal: string | null;
  fotos: string[];
  categoria: string | null;
  profissional: boolean;
  propriedades: Record<string, string>;
}

/** Contrato de dados representando o resultado paginado de uma busca na OLX. */
export interface ResultadoBuscaOLX {
  totalAnuncios: number;
  paginaAtual: number;
  porPagina: number;
  totalPaginas: number;
  tituloPagina: string;
  anuncios: AnuncioItem[];
}
