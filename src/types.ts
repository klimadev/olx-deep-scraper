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

/** Schema híbrido universal — agnóstico a categoria. */
export interface AnuncioCompleto {
  // Núcleo universal
  id: number | string;
  titulo: string;
  preco: string | null;
  precoNumerico: number | null;
  data: string | null;
  dataTimestamp: number | null;
  url: string;
  imagemPrincipal: string | null;
  fotos: string[];
  descricao?: string | null;

  categoria: {
    principal: string | null;
    subcategoria: string | null;
    id: number | null;
  };
  localizacao: {
    estado: string | null;
    municipio: string | null;
    bairro: string | null;
    cep: string | null;
    ddd: string | null;
  };
  vendedor: {
    nome: string | null;
    profissional: boolean;
    publicAccountId: string | null;
  };
  // Property Bag universal independente de categoria
  especificacoes: Record<string, string>;
  atributosTecnicos: Record<string, any>;
  comercial: {
    olxPay: boolean;
    entregaFacil: boolean;
    descontoPix?: string | null;
  };
}

export interface PipelineProgressEvent {
  fase: 'listagem' | 'detalhes';
  atual: number;
  total: number;
  mensagem: string;
}

/** Configuração do pipeline em 2 fases. */
export interface PipelineConfig {
  urlInicial: string;
  /** Limite de anúncios a coletar na Fase 1 (listagem). */
  meta: number;
  /** Se true, executa Fase 2 (enriquecimento PDP de cada anúncio). */
  detalhado: boolean;
  /** URL do proxy SOCKS5 rotativo com autenticação. Ex: socks5h://user:pass@host:port. Omitir = modo direto (sem proxy). Senha é mascarada nos logs. */
  proxyUrl?: string;
  delayMinMs: number;
  delayMaxMs: number;
  caminhoExportacao: string;
  onProgress?: (e: PipelineProgressEvent) => void;
}

export interface AnuncioCompletoResult {
  anuncios: AnuncioCompleto[];
  arquivoSalvo: string;
  estatisticas: {
    totalListagem: number;
    totalEnriquecidos: number;
    duplicatasDescartadas: number;
    tempoMs: number;
  };
}
