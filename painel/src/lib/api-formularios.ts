import { api, ErroApi } from './api';

export type TipoItemFormulario = 'texto' | 'aberto' | 'marcacao' | 'selecao' | 'booleano';

export interface ItemFormulario {
  id: string;
  tipo: TipoItemFormulario;
  titulo: string | null;
  descricao: string | null;
  obrigatorio: boolean;
  /** só para tipo === 'aberto' */
  longo?: boolean;
  /** só para tipo === 'marcacao' | 'selecao' */
  opcoes?: string[];
  /** só para tipo === 'booleano' */
  estilo?: 'verdadeiro_falso' | 'sim_nao';
}

export interface ModeloFormulario {
  id: number;
  titulo: string;
  descricao: string | null;
  itens: ItemFormulario[];
  ativo: boolean;
  criado_por_nome?: string | null;
  total_envios?: number;
  total_respondidos?: number;
  criado_em: string;
  atualizado_em: string;
}

export type SituacaoEnvioFormulario = 'pendente' | 'respondido' | 'cancelado';

export interface EnvioFormulario {
  id: number;
  modelo_id: number | null;
  cliente_id: number;
  cliente_nome: string;
  cliente_tipo_pessoa: 'PF' | 'PJ';
  cliente_telefone: string | null;
  cliente_whatsapp_autorizado: boolean;
  cliente_tem_documento: boolean;
  titulo: string;
  descricao: string | null;
  situacao: SituacaoEnvioFormulario;
  expirado: boolean;
  enviado_em: string;
  expira_em: string | null;
  respondido_em: string | null;
  consentiu_em: string | null;
  visto_em: string | null;
  whatsapp_mensagem_id: number | null;
  whatsapp_enviado_em: string | null;
  whatsapp_erro: string | null;
  documento_arquivo_id: number | null;
  criado_por_nome: string | null;
  criado_em: string;
  total_perguntas: number;
  link: string | null;
  caminho_publico: string | null;
  itens_snapshot?: ItemFormulario[];
  respostas?: Record<string, string | string[] | boolean | null> | null;
}

export interface RespostaWhatsappEnvio {
  enviado: boolean;
  erro: string | null;
  mensagem_id?: number;
  conversa_id?: number;
}

export interface StatusWhatsappFormularios {
  conectado: boolean;
  numero: string | null;
  nome: string | null;
  erro: string | null;
}

export interface FormularioPublicoResposta {
  estado: 'verificacao' | 'aberto' | 'respondido' | 'cancelado' | 'expirado';
  escritorio: string;
  primeiro_nome: string;
  titulo: string;
  descricao?: string | null;
  itens?: ItemFormulario[];
  exige_documento?: boolean;
  tipo_documento?: 'CPF' | 'CNPJ';
  expira_em?: string | null;
  respondido_em?: string | null;
}

/** Garante link absoluto no navegador mesmo quando RITO_URL_PUBLICA não está definida (ex.: dev local). */
export function resolverLinkPublico(envio: Pick<EnvioFormulario, 'link' | 'caminho_publico'>): string | null {
  if (envio.link && /^https?:\/\//i.test(envio.link)) return envio.link;
  const rel = envio.caminho_publico || envio.link;
  if (!rel) return null;
  return `${window.location.origin}${rel.startsWith('/') ? rel : `/${rel}`}`;
}

export const formulariosApi = {
  statusWhatsapp: () => api<StatusWhatsappFormularios>('/api/formularios/whatsapp-status'),

  listarModelos: (ativos = false) =>
    api<{ modelos: ModeloFormulario[] }>(`/api/formularios/modelos${ativos ? '?ativos=1' : ''}`),
  obterModelo: (id: number) => api<{ modelo: ModeloFormulario }>(`/api/formularios/modelos/${id}`),
  criarModelo: (dados: { titulo: string; descricao?: string | null; itens: ItemFormulario[]; ativo?: boolean }) =>
    api<{ modelo: ModeloFormulario }>('/api/formularios/modelos', { method: 'POST', body: dados }),
  atualizarModelo: (id: number, dados: Partial<{ titulo: string; descricao: string | null; itens: ItemFormulario[]; ativo: boolean }>) =>
    api<{ modelo: ModeloFormulario }>(`/api/formularios/modelos/${id}`, { method: 'PATCH', body: dados }),
  excluirModelo: (id: number) =>
    api<{ ok: boolean; id: number }>(`/api/formularios/modelos/${id}`, { method: 'DELETE' }),
  duplicarModelo: (id: number) =>
    api<{ modelo: ModeloFormulario }>(`/api/formularios/modelos/${id}/duplicar`, { method: 'POST', body: {} }),

  listarEnvios: (filtros: { cliente?: number; modelo?: number; situacao?: string } = {}) => {
    const q = new URLSearchParams();
    if (filtros.cliente) q.set('cliente', String(filtros.cliente));
    if (filtros.modelo) q.set('modelo', String(filtros.modelo));
    if (filtros.situacao && filtros.situacao !== 'todos') q.set('situacao', filtros.situacao);
    const qs = q.toString();
    return api<{ envios: EnvioFormulario[] }>(`/api/formularios/envios${qs ? `?${qs}` : ''}`);
  },
  obterEnvio: (id: number) => api<{ envio: EnvioFormulario }>(`/api/formularios/envios/${id}`),
  criarEnvio: (dados: {
    modelo_id: number;
    cliente_id: number;
    validade_dias?: number | null;
    enviar_whatsapp?: boolean;
    mensagem_whatsapp?: string;
  }) => api<{ envio: EnvioFormulario; whatsapp: RespostaWhatsappEnvio | null }>('/api/formularios/envios', { method: 'POST', body: dados }),
  enviarWhatsapp: (id: number, mensagem_whatsapp?: string) =>
    api<{ envio: EnvioFormulario; whatsapp: RespostaWhatsappEnvio }>(`/api/formularios/envios/${id}/enviar-whatsapp`, {
      method: 'POST',
      body: mensagem_whatsapp ? { mensagem_whatsapp } : {},
    }),
  cancelarEnvio: (id: number) =>
    api<{ envio: EnvioFormulario }>(`/api/formularios/envios/${id}/cancelar`, { method: 'POST', body: {} }),
  marcarVisto: (id: number) =>
    api<{ ok: boolean; id: number; visto_em: string }>(`/api/formularios/envios/${id}/visto`, { method: 'POST', body: {} }),
  salvarComoDocumento: (id: number) =>
    api<{ documento: { id: number; titulo: string; nome_arquivo: string }; ja_existia: boolean }>(
      `/api/formularios/envios/${id}/salvar-documento`,
      { method: 'POST', body: {} },
    ),
  urlPdf: (id: number) => `/api/formularios/envios/${id}/pdf`,
};

async function fetchPublico<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: {
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init?.headers || {}),
      },
    });
  } catch {
    throw new ErroApi('Sem conexão com o servidor. Tente novamente em instantes.', 0);
  }
  const dados = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ErroApi(dados?.erro || 'Não foi possível carregar o formulário.', res.status, dados);
  }
  return dados as T;
}

export const formulariosPublicoApi = {
  carregar: (token: string) =>
    fetchPublico<FormularioPublicoResposta>(`/api/publico/formularios/${encodeURIComponent(token)}`),
  verificar: (token: string, prefixo: string) =>
    fetchPublico<FormularioPublicoResposta>(`/api/publico/formularios/${encodeURIComponent(token)}/verificar`, {
      method: 'POST',
      body: JSON.stringify({ prefixo }),
    }),
  responder: (token: string, dados: {
    prefixo?: string;
    respostas: Record<string, string | string[] | boolean | null>;
    consentimento: boolean;
  }) =>
    fetchPublico<{ ok: boolean; respondido_em: string; mensagem: string }>(
      `/api/publico/formularios/${encodeURIComponent(token)}/responder`,
      { method: 'POST', body: JSON.stringify(dados) },
    ),
};
