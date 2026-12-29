// Clientes TypeScript separados para:
//  - Portal do Membro (`/api/membros/*`, cookie `membro_sessao`)
//  - Gestão no SISJUS (`/api/consultoria/*`, cookie `rito_sessao`)
import { ErroApi } from '../lib/api';

export { ErroApi };

async function reqJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  const metodo = String(init.method || 'GET').toUpperCase();
  const ehEscrita = !['GET', 'HEAD', 'OPTIONS'].includes(metodo);
  const temCorpo = init.body !== undefined;
  const res = await fetch(url, {
    credentials: 'same-origin',
    ...init,
    body: temCorpo ? init.body : ehEscrita ? '{}' : undefined,
    headers: {
      ...(ehEscrita || temCorpo ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers || {}),
    },
  });
  const dados = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new ErroApi(
      dados?.erro || `Erro ${res.status}`,
      res.status,
      dados?.codigo,
    );
    (err as ErroApi & { bloqueado?: boolean }).bloqueado = Boolean(dados?.bloqueado);
    throw err;
  }
  return dados as T;
}

export function ehErroBloqueado(err: unknown): boolean {
  return err instanceof ErroApi && (err.status === 403 || Boolean((err as ErroApi & { bloqueado?: boolean }).bloqueado));
}

// ==================== Tipos do Portal (/clientes) ====================
export interface MembroPerfil {
  id: number;
  nome: string;
  email: string;
  telefone: string | null;
  bio: string | null;
  cargo_profissao?: string | null;
  cidade?: string | null;
  estado?: string | null;
  perfil_publico?: boolean;
  foto: string | null;
  fuso_horario: string;
  trocar_senha: boolean;
  ultimo_acesso: string | null;
  criado_em?: string | null;
  notificacoes_nao_lidas?: number;
}

export interface CursoCard {
  id: number;
  slug: string;
  titulo: string;
  descricao: string | null;
  thumbnail_url: string | null;
  bloqueado: boolean;
  total_aulas: number;
  aulas_concluidas: number;
  progresso_pct: number;
  duracao_total_seg: number;
}

export interface CategoriaVitrine {
  id: number;
  nome: string;
  slug: string;
  cursos: CursoCard[];
}

export interface ContinuarCard {
  curso_id: number;
  curso_slug: string;
  curso_titulo: string;
  aula_slug: string;
  aula_titulo: string;
  posicao_seg: number;
  progresso_pct: number;
  thumbnail_url: string | null;
}

export interface VitrineResposta {
  filtro: 'todos' | 'disponiveis';
  continuar: ContinuarCard | null;
  categorias: CategoriaVitrine[];
}

export interface CursoDetalheResposta {
  curso: {
    id: number;
    slug: string;
    titulo: string;
    descricao: string | null;
    thumbnail_url: string | null;
    categoria: { id: number; nome: string; slug: string };
  };
  modulos: Array<{
    id: number;
    titulo: string;
    descricao: string | null;
    liberar_em_dias?: number;
    bloqueado_drip?: boolean;
    libera_em?: string | null;
    aulas: Array<{
      id: number;
      slug: string;
      titulo: string;
      tipo: 'video' | 'texto';
      duracao_seg: number;
      concluida: boolean;
      posicao_seg: number;
      bloqueada_drip?: boolean;
      libera_em?: string | null;
      dias_restantes?: number;
    }>;
  }>;
  total_aulas: number;
  aulas_concluidas: number;
  progresso_pct: number;
  duracao_total_seg: number;
  proxima_aula_slug: string | null;
  certificado?: { codigo: string; emitido_em: string; carga_horaria_min: number } | null;
  redirect_aula_slug: string | null;
}

export interface AulaDetalheResposta {
  aula: {
    id: number;
    slug: string;
    titulo: string;
    tipo: 'video' | 'texto';
    descricao: string | null;
    conteudo_texto: string | null;
    duracao_seg: number;
    embed_url: string | null;
  };
  categoria: { id: number; nome: string; slug: string };
  curso: { id: number; slug: string; titulo: string };
  modulo: { id: number; titulo: string };
  playlist: Array<{
    id: number;
    slug: string;
    titulo: string;
    tipo: 'video' | 'texto';
    duracao_seg: number;
    concluida: boolean;
    atual: boolean;
    bloqueada_drip?: boolean;
    libera_em?: string | null;
  }>;
  anexos: Array<{
    id: number;
    nome_original: string;
    extensao: string;
    tamanho_bytes: number;
  }>;
  anterior: { slug: string; titulo: string } | null;
  proxima: { slug: string; titulo: string } | null;
  progresso_aula: { concluida: boolean; posicao_seg: number; avaliacao: number | null };
  favoritada: boolean;
  turma_ativa_id: number | null;
  total_comentarios: number;
  progresso_curso: { concluidas: number; total: number; pct: number };
  certificado?: { codigo: string; emitido_em: string; carga_horaria_min: number } | null;
}

export interface CertificadoMembro {
  id: number;
  curso_id: number;
  curso_slug: string;
  curso_titulo: string;
  membro_nome: string;
  escritorio_nome: string;
  codigo: string;
  carga_horaria_min: number;
  emitido_em: string;
}

export interface CertificadoValidacaoPublica {
  valido: boolean;
  codigo: string;
  membro_nome: string;
  curso_titulo: string;
  escritorio_nome: string;
  carga_horaria_min: number;
  emitido_em: string;
  assinante: string | null;
  cargo: string | null;
}

export interface ComentarioItem {
  id: number;
  parent_id: number | null;
  turma_id: number;
  autor_tipo: 'membro' | 'equipe';
  autor_nome: string;
  autor_foto: string | null;
  meu: boolean;
  texto: string;
  criado_em: string;
}

export interface ComentarioThread extends ComentarioItem {
  respostas: ComentarioItem[];
}

export interface NotificacaoMembro {
  id: number;
  tipo: 'matricula' | 'comentario' | 'atendimento' | 'aviso' | 'certificado';
  titulo: string;
  mensagem: string | null;
  destino_url: string | null;
  lida_em: string | null;
  criado_em: string;
}

export interface AtendimentoMembro {
  id: number;
  curso_id: number | null;
  curso_titulo?: string | null;
  mensagem: string;
  status: 'aberta' | 'respondida' | 'fechada';
  resposta: string | null;
  respondido_em: string | null;
  criado_em: string;
}

export interface BuscaTrecho {
  inicio_seg: number;
  texto: string;
}

export interface BuscaItem {
  tipo: 'curso' | 'modulo' | 'aula';
  subtipo?: 'video' | 'texto';
  id: number;
  titulo: string;
  descricao: string | null;
  breadcrumb: string;
  url: string;
  thumbnail_url?: string | null;
  duracao_seg?: number;
  concluida?: boolean;
  favoritada?: boolean;
  total_comentarios?: number;
  trechos: BuscaTrecho[];
}

export interface BuscaResposta {
  q: string;
  tipo: 'todos' | 'cursos' | 'modulos' | 'aulas' | 'favoritos';
  pagina: number;
  por_pagina: number;
  total: number;
  total_paginas: number;
  contagens: { todos: number; cursos: number; modulos: number; aulas: number; favoritos: number };
  itens: BuscaItem[];
}

export interface AnotacaoMembro {
  id: number;
  curso_id: number;
  aula_id: number;
  timestamp_seg: number | null;
  texto: string;
  criado_em: string;
  atualizado_em: string;
  curso_slug?: string;
  curso_titulo?: string;
  aula_slug?: string;
  aula_titulo?: string;
}

export interface QuizResumo {
  id: number;
  curso_id: number;
  aula_id: number | null;
  aula_slug?: string | null;
  aula_titulo?: string | null;
  titulo: string;
  descricao: string | null;
  nota_minima: number;
  total_perguntas: number;
  total_tentativas: number;
  melhor_nota: number | null;
  aprovado: boolean;
}

export interface QuizDetalhe {
  quiz: {
    id: number;
    curso_id: number;
    curso_slug: string;
    curso_titulo: string;
    aula_id: number | null;
    aula_slug: string | null;
    aula_titulo: string | null;
    titulo: string;
    descricao: string | null;
    nota_minima: number;
  };
  perguntas: Array<{ id: number; enunciado: string; opcoes: string[] }>;
  tentativas: Array<{ id: number; acertos: number; total_perguntas: number; nota_pct: number; aprovado: boolean; criado_em: string }>;
}

export interface QuizRespostaEnvio {
  tentativa: { id: number; acertos: number; total_perguntas: number; nota_pct: number; aprovado: boolean; criado_em: string };
  detalhamento: Array<{ pergunta_id: number; escolhida: number | null; correta_indice: number; acertou: boolean; explicacao: string | null }>;
}

export interface ComunidadeMembro {
  id: number;
  nome: string;
  slug: string;
  descricao: string | null;
  turma_id: number | null;
  turma_nome: string | null;
  total_posts: number;
}

export interface PostRespostaItem {
  id: number;
  autor_tipo: 'membro' | 'equipe';
  autor_nome: string;
  autor_foto: string | null;
  meu: boolean;
  texto: string;
  criado_em: string;
}

export interface PostComunidadeItem {
  id: number;
  comunidade_id: number;
  autor_tipo: 'membro' | 'equipe';
  autor_nome: string;
  autor_foto: string | null;
  meu: boolean;
  titulo: string | null;
  texto: string;
  fixado: boolean;
  curtidas: number;
  curti: boolean;
  criado_em: string;
  respostas: PostRespostaItem[];
}

export interface PerfilFeedItem {
  tipo: 'aula_concluida' | 'certificado' | 'quiz_aprovado' | 'post_comunidade' | 'comentario';
  em: string;
  titulo: string;
  subtitulo: string | null;
  destino_url: string;
}

export interface PerfilCompletoResposta {
  perfil: MembroPerfil;
  turmas: Array<{ id: number; nome: string; liberado_em: string }>;
  stats: {
    cursos_liberados: number;
    aulas_concluidas: number;
    certificados: number;
    quizzes_aprovados: number;
    posts_comunidade: number;
    anotacoes: number;
    xp_total?: number;
    nivel?: number;
  };
  feed: PerfilFeedItem[];
}

export interface RankingItem {
  posicao: number;
  membro_id: number;
  nome: string;
  foto: string | null;
  xp_total: number;
  nivel: number;
  eu: boolean;
}

export interface RankingResposta {
  turma_id: number | null;
  turmas: Array<{ id: number; nome: string }>;
  regras: Record<string, number>;
  meu: { xp_total: number; nivel: number; posicao: number | null };
  ranking: RankingItem[];
}

export interface ConsRankingAdminItem {
  posicao: number;
  membro_id: number;
  nome: string;
  email: string;
  foto: string | null;
  xp_total: number;
  nivel: number;
}

export const membrosApi = {
  entrar: (email: string, senha: string) =>
    reqJson<{ membro: MembroPerfil }>('/api/membros/auth/entrar', {
      method: 'POST',
      body: JSON.stringify({ email, senha }),
    }),
  sair: () =>
    reqJson<{ ok: boolean }>('/api/membros/auth/sair', { method: 'POST', body: '{}' }),
  eu: () => reqJson<{ membro: MembroPerfil }>('/api/membros/eu'),
  atualizarPerfil: (dados: Partial<Pick<MembroPerfil, 'nome' | 'telefone' | 'bio' | 'cargo_profissao' | 'cidade' | 'estado' | 'perfil_publico' | 'foto' | 'fuso_horario'>>) =>
    reqJson<{ membro: MembroPerfil }>('/api/membros/eu', {
      method: 'PATCH',
      body: JSON.stringify(dados),
    }),
  alterarSenha: (nova: string, atual?: string) =>
    reqJson<{ ok: boolean }>('/api/membros/eu/senha', {
      method: 'POST',
      body: JSON.stringify({ nova, ...(atual ? { atual } : {}) }),
    }),
  vitrine: (filtro: 'todos' | 'disponiveis' = 'todos') =>
    reqJson<VitrineResposta>(`/api/membros/vitrine?filtro=${filtro}`),
  categoria: (slug: string, filtro: 'todos' | 'disponiveis' = 'todos') =>
    reqJson<{ categoria: { id: number; nome: string; slug: string }; filtro: string; cursos: CursoCard[] }>(
      `/api/membros/categorias/${encodeURIComponent(slug)}?filtro=${filtro}`,
    ),
  curso: (slug: string) =>
    reqJson<CursoDetalheResposta>(`/api/membros/cursos/${encodeURIComponent(slug)}`),
  aula: (cursoSlug: string, aulaSlug: string, t?: number) =>
    reqJson<AulaDetalheResposta>(
      `/api/membros/cursos/${encodeURIComponent(cursoSlug)}/aulas/${encodeURIComponent(aulaSlug)}${t && t > 0 ? `?t=${Math.floor(t)}` : ''}`,
    ),
  salvarProgresso: (aulaId: number, payload: { concluida?: boolean; posicao_seg?: number }) =>
    reqJson<{ concluida: boolean; posicao_seg: number; progresso_curso: { concluidas: number; total: number; pct: number }; certificado?: { codigo: string; emitido_em: string; carga_horaria_min: number } | null }>(
      `/api/membros/aulas/${aulaId}/progresso`,
      { method: 'POST', body: JSON.stringify(payload) },
    ),
  urlDownloadAnexo: (anexoId: number) => `/api/membros/anexos/${anexoId}/download`,

  avaliarAula: (aulaId: number, avaliacao: number | null) =>
    reqJson<{ avaliacao: number | null }>(`/api/membros/aulas/${aulaId}/avaliacao`, {
      method: 'POST', body: JSON.stringify({ avaliacao }),
    }),
  alternarFavorito: (aulaId: number) =>
    reqJson<{ favoritada: boolean }>(`/api/membros/aulas/${aulaId}/favorito`, {
      method: 'POST', body: '{}',
    }),
  comentarios: (aulaId: number, aba: 'recentes' | 'antigos' | 'meus' = 'recentes') =>
    reqJson<{ aba: string; total: number; comentarios: ComentarioThread[] }>(
      `/api/membros/aulas/${aulaId}/comentarios?aba=${aba}`,
    ),
  publicarComentario: (aulaId: number, texto: string, parentId?: number | null) =>
    reqJson<{ comentario: ComentarioThread }>(`/api/membros/aulas/${aulaId}/comentarios`, {
      method: 'POST', body: JSON.stringify({ texto, ...(parentId ? { parent_id: parentId } : {}) }),
    }),
  excluirComentario: (comentarioId: number) =>
    reqJson<{ ok: boolean }>(`/api/membros/comentarios/${comentarioId}`, { method: 'DELETE' }),
  notificacoes: () =>
    reqJson<{ nao_lidas: number; notificacoes: NotificacaoMembro[] }>('/api/membros/notificacoes'),
  lerTodasNotificacoes: () =>
    reqJson<{ ok: boolean; nao_lidas: number }>('/api/membros/notificacoes/ler-todas', { method: 'POST', body: '{}' }),
  lerNotificacao: (id: number) =>
    reqJson<{ ok: boolean; nao_lidas: number }>(`/api/membros/notificacoes/${id}/ler`, { method: 'POST', body: '{}' }),
  atendimentos: () =>
    reqJson<{ cursos_liberados: Array<{ id: number; titulo: string }>; atendimentos: AtendimentoMembro[] }>('/api/membros/atendimento'),
  enviarAtendimento: (mensagem: string, cursoId?: number | null) =>
    reqJson<{ atendimento: AtendimentoMembro }>('/api/membros/atendimento', {
      method: 'POST', body: JSON.stringify({ mensagem, ...(cursoId ? { curso_id: cursoId } : {}) }),
    }),
  buscar: (params: { q?: string; tipo?: 'todos' | 'cursos' | 'modulos' | 'aulas' | 'favoritos'; pagina?: number }) => {
    const qs = new URLSearchParams();
    if (params.q) qs.set('q', params.q);
    if (params.tipo) qs.set('tipo', params.tipo);
    if (params.pagina && params.pagina > 1) qs.set('pagina', String(params.pagina));
    const s = qs.toString();
    return reqJson<BuscaResposta>(`/api/membros/busca${s ? `?${s}` : ''}`);
  },
  certificados: () =>
    reqJson<{ certificados: CertificadoMembro[] }>('/api/membros/certificados'),
  urlPdfCertificado: (codigo: string, inline = false) =>
    `/api/membros/certificados/${encodeURIComponent(codigo)}/pdf${inline ? '?ver=1' : ''}`,
  validarCertificadoPublico: (codigo: string) =>
    reqJson<CertificadoValidacaoPublica>(`/api/publico/certificados/${encodeURIComponent(codigo)}`),

  // Anotações pessoais
  anotacoes: (params?: { aula?: number; curso?: number }) => {
    const qs = new URLSearchParams();
    if (params?.aula) qs.set('aula', String(params.aula));
    if (params?.curso) qs.set('curso', String(params.curso));
    const s = qs.toString();
    return reqJson<{ anotacoes: AnotacaoMembro[] }>(`/api/membros/anotacoes${s ? `?${s}` : ''}`);
  },
  criarAnotacao: (aulaId: number, texto: string, timestampSeg?: number | null) =>
    reqJson<{ anotacao: AnotacaoMembro }>(`/api/membros/aulas/${aulaId}/anotacoes`, {
      method: 'POST', body: JSON.stringify({ texto, timestamp_seg: timestampSeg ?? null }),
    }),
  editarAnotacao: (id: number, dados: { texto?: string; timestamp_seg?: number | null }) =>
    reqJson<{ anotacao: AnotacaoMembro }>(`/api/membros/anotacoes/${id}`, {
      method: 'PATCH', body: JSON.stringify(dados),
    }),
  excluirAnotacao: (id: number) =>
    reqJson<{ ok: boolean }>(`/api/membros/anotacoes/${id}`, { method: 'DELETE' }),

  // Quizzes
  quizzesDoCurso: (cursoSlug: string) =>
    reqJson<{ quizzes: QuizResumo[] }>(`/api/membros/cursos/${encodeURIComponent(cursoSlug)}/quizzes`),
  quiz: (id: number) => reqJson<QuizDetalhe>(`/api/membros/quizzes/${id}`),
  responderQuiz: (id: number, respostas: Record<string, number>) =>
    reqJson<QuizRespostaEnvio>(`/api/membros/quizzes/${id}/responder`, {
      method: 'POST', body: JSON.stringify({ respostas }),
    }),

  // Comunidades
  comunidades: () => reqJson<{ comunidades: ComunidadeMembro[] }>('/api/membros/comunidades'),
  postsComunidade: (slug: string) =>
    reqJson<{ comunidade: ComunidadeMembro; posts: PostComunidadeItem[] }>(
      `/api/membros/comunidades/${encodeURIComponent(slug)}/posts`,
    ),
  criarPostComunidade: (slug: string, dados: { titulo?: string; texto: string }) =>
    reqJson<{ post: PostComunidadeItem }>(`/api/membros/comunidades/${encodeURIComponent(slug)}/posts`, {
      method: 'POST', body: JSON.stringify(dados),
    }),
  responderPostComunidade: (postId: number, texto: string) =>
    reqJson<{ resposta: PostRespostaItem }>(`/api/membros/comunidades/posts/${postId}/respostas`, {
      method: 'POST', body: JSON.stringify({ texto }),
    }),
  curtirPostComunidade: (postId: number) =>
    reqJson<{ curti: boolean; curtidas: number }>(`/api/membros/comunidades/posts/${postId}/curtir`, {
      method: 'POST', body: '{}',
    }),
  excluirPostComunidade: (postId: number) =>
    reqJson<{ ok: boolean }>(`/api/membros/comunidades/posts/${postId}`, { method: 'DELETE' }),

  // Perfil completo com feed
  perfilCompleto: () => reqJson<PerfilCompletoResposta>('/api/membros/perfil'),

  // XP e Ranking por turma
  ranking: (turmaId?: number | null) =>
    reqJson<RankingResposta>(`/api/membros/ranking${turmaId ? `?turma=${turmaId}` : ''}`),
};

// ==================== Tipos da Gestão no SISJUS (#consultoria) ====================
export interface ConsResumo {
  membros_total: number;
  membros_ativos: number;
  turmas_ativas: number;
  matriculas_ativas: number;
  cursos_total: number;
  cursos_publicados: number;
  aulas_total: number;
  comentarios_total?: number;
  atendimentos_abertos?: number;
  certificados_emitidos?: number;
}

export interface ConsMembroAdmin {
  id: number;
  nome: string;
  email: string;
  telefone: string | null;
  bio?: string | null;
  ativo: boolean;
  trocar_senha: boolean;
  ultimo_acesso: string | null;
  criado_em: string;
  turmas?: Array<{ id: number; nome: string; expira_em: string | null }>;
}

export interface ConsTurma {
  id: number;
  nome: string;
  descricao: string | null;
  ativa: boolean;
  total_cursos?: number | null;
  total_membros?: number | null;
  curso_ids: number[];
}

export interface ConsCategoria {
  id: number;
  nome: string;
  slug: string;
  ordem: number;
  visivel: boolean;
  total_cursos?: number | null;
}

export interface ConsCursoResumo {
  id: number;
  categoria_id: number;
  categoria_nome: string;
  titulo: string;
  slug: string;
  descricao: string | null;
  thumbnail_url: string | null;
  publicado: boolean;
  exibir_se_bloqueado: boolean;
  ordem: number;
  total_modulos?: number | null;
  total_aulas?: number | null;
  certificado_ativo?: boolean;
  carga_horaria_min?: number | null;
  certificado_assinante?: string | null;
  certificado_cargo?: string | null;
}

export interface ConsCertificadoAdmin {
  id: number;
  codigo: string;
  membro_id: number;
  membro_nome: string;
  membro_email: string;
  curso_id: number;
  curso_titulo: string;
  carga_horaria_min: number;
  emitido_em: string;
}

export interface ConsAnexo {
  id: number;
  aula_id: number;
  nome_original: string;
  extensao: string;
  tamanho_bytes: number;
}

export interface ConsAulaAdmin {
  id: number;
  modulo_id: number;
  titulo: string;
  slug: string;
  tipo: 'video' | 'texto';
  descricao: string | null;
  conteudo_texto: string | null;
  video_provedor: string;
  video_ref: string | null;
  duracao_seg: number;
  ordem: number;
  publicada: boolean;
  total_segmentos_transcricao?: number;
  anexos: ConsAnexo[];
}

export interface ConsComentarioAdmin {
  id: number;
  parent_id: number | null;
  turma_id: number;
  turma_nome: string;
  curso_id: number;
  curso_titulo: string;
  curso_slug: string;
  aula_id: number;
  aula_titulo: string;
  aula_slug: string;
  autor_tipo: 'membro' | 'equipe';
  autor_nome: string;
  autor_email: string | null;
  texto: string;
  criado_em: string;
  respostas: ConsComentarioAdmin[];
}

export interface ConsAtendimentoAdmin {
  id: number;
  membro_id: number;
  membro_nome: string;
  membro_email: string;
  curso_id: number | null;
  curso_titulo: string | null;
  mensagem: string;
  status: 'aberta' | 'respondida' | 'fechada';
  resposta: string | null;
  respondido_em: string | null;
  respondido_por_nome: string | null;
  criado_em: string;
}

export interface ConsModuloAdmin {
  id: number;
  titulo: string;
  descricao: string | null;
  ordem: number;
  liberar_em_dias?: number;
  aulas: ConsAulaAdmin[];
}

export interface ConsQuizAdmin {
  id: number;
  curso_id: number;
  curso_titulo?: string;
  aula_id: number | null;
  aula_titulo?: string | null;
  titulo: string;
  descricao: string | null;
  nota_minima: number;
  publicado: boolean;
  total_perguntas?: number;
  total_tentativas?: number;
}

export interface ConsQuizPerguntaAdmin {
  id: number;
  quiz_id: number;
  enunciado: string;
  opcoes: string[];
  correta_indice: number;
  explicacao: string | null;
  ordem: number;
}

export interface ConsQuizTentativaAdmin {
  id: number;
  membro_id: number;
  membro_nome: string;
  membro_email: string;
  respostas: Record<string, number>;
  acertos: number;
  total_perguntas: number;
  nota_pct: number;
  aprovado: boolean;
  criado_em: string;
}

export interface ConsComunidadeAdmin {
  id: number;
  turma_id: number | null;
  turma_nome?: string | null;
  nome: string;
  slug: string;
  descricao: string | null;
  ativa: boolean;
  total_posts?: number;
}

export interface ConsPostAdmin {
  id: number;
  comunidade_id: number;
  autor_tipo: 'membro' | 'equipe';
  autor_nome: string;
  titulo: string | null;
  texto: string;
  fixado: boolean;
  total_respostas: number;
  curtidas: number;
  criado_em: string;
}

export const consultoriaAdminApi = {
  resumo: () => reqJson<{ resumo: ConsResumo }>('/api/consultoria/resumo'),

  membros: (params?: { q?: string; ativo?: string; turma?: string }) => {
    const qs = new URLSearchParams();
    if (params?.q) qs.set('q', params.q);
    if (params?.ativo) qs.set('ativo', params.ativo);
    if (params?.turma) qs.set('turma', params.turma);
    const s = qs.toString();
    return reqJson<{ membros: ConsMembroAdmin[] }>(`/api/consultoria/membros${s ? `?${s}` : ''}`);
  },
  membro: (id: number) =>
    reqJson<{
      membro: ConsMembroAdmin;
      matriculas: Array<{ id: number; turma_id: number; turma_nome: string; turma_ativa: boolean; status: string; liberado_em: string; expira_em: string | null }>;
      progresso: Array<{ curso_id: number; titulo: string; slug: string; total_aulas: number; aulas_concluidas: number; pct: number }>;
    }>(`/api/consultoria/membros/${id}`),
  criarMembro: (dados: { nome: string; email: string; telefone?: string; turma_ids?: number[] }) =>
    reqJson<{ membro: ConsMembroAdmin; senha_provisoria: string }>('/api/consultoria/membros', {
      method: 'POST', body: JSON.stringify(dados),
    }),
  editarMembro: (id: number, dados: Partial<{ nome: string; email: string; telefone: string | null; bio: string | null; ativo: boolean }>) =>
    reqJson<{ membro: ConsMembroAdmin }>(`/api/consultoria/membros/${id}`, {
      method: 'PATCH', body: JSON.stringify(dados),
    }),
  redefinirSenhaMembro: (id: number, nova?: string) =>
    reqJson<{ ok: boolean; senha_provisoria: string }>(`/api/consultoria/membros/${id}/senha`, {
      method: 'POST', body: JSON.stringify(nova ? { nova } : {}),
    }),

  turmas: () => reqJson<{ turmas: ConsTurma[] }>('/api/consultoria/turmas'),
  criarTurma: (dados: { nome: string; descricao?: string; ativa?: boolean }) =>
    reqJson<{ turma: ConsTurma }>('/api/consultoria/turmas', { method: 'POST', body: JSON.stringify(dados) }),
  editarTurma: (id: number, dados: Partial<{ nome: string; descricao: string | null; ativa: boolean }>) =>
    reqJson<{ turma: ConsTurma }>(`/api/consultoria/turmas/${id}`, { method: 'PATCH', body: JSON.stringify(dados) }),
  excluirTurma: (id: number) =>
    reqJson<{ ok: boolean }>(`/api/consultoria/turmas/${id}`, { method: 'DELETE' }),
  salvarCursosTurma: (turmaId: number, cursoIds: number[]) =>
    reqJson<{ ok: boolean; curso_ids: number[] }>(`/api/consultoria/turmas/${turmaId}/cursos`, {
      method: 'PUT', body: JSON.stringify({ curso_ids: cursoIds }),
    }),
  matriculasTurma: (turmaId: number) =>
    reqJson<{ matriculas: Array<{ id: number; turma_id: number; membro_id: number; status: string; liberado_em: string; expira_em: string | null; membro_nome: string; membro_email: string; membro_ativo: boolean }> }>(
      `/api/consultoria/turmas/${turmaId}/matriculas`,
    ),
  matricular: (turmaId: number, membroIds: number[], expiraEm?: string | null) =>
    reqJson<{ ok: boolean; total: number }>(`/api/consultoria/turmas/${turmaId}/matriculas`, {
      method: 'POST', body: JSON.stringify({ membro_ids: membroIds, expira_em: expiraEm || null }),
    }),
  revogarMatricula: (turmaId: number, membroId: number) =>
    reqJson<{ ok: boolean }>(`/api/consultoria/turmas/${turmaId}/matriculas/${membroId}`, { method: 'DELETE' }),

  categorias: () => reqJson<{ categorias: ConsCategoria[] }>('/api/consultoria/categorias'),
  criarCategoria: (dados: { nome: string; ordem?: number; visivel?: boolean }) =>
    reqJson<{ categoria: ConsCategoria }>('/api/consultoria/categorias', { method: 'POST', body: JSON.stringify(dados) }),
  editarCategoria: (id: number, dados: Partial<{ nome: string; ordem: number; visivel: boolean }>) =>
    reqJson<{ categoria: ConsCategoria }>(`/api/consultoria/categorias/${id}`, { method: 'PATCH', body: JSON.stringify(dados) }),
  excluirCategoria: (id: number) =>
    reqJson<{ ok: boolean }>(`/api/consultoria/categorias/${id}`, { method: 'DELETE' }),

  cursos: () => reqJson<{ cursos: ConsCursoResumo[] }>('/api/consultoria/cursos'),
  curso: (id: number) =>
    reqJson<{ curso: ConsCursoResumo; modulos: ConsModuloAdmin[] }>(`/api/consultoria/cursos/${id}`),
  criarCurso: (dados: { categoria_id: number; titulo: string; descricao?: string; publicado?: boolean; exibir_se_bloqueado?: boolean; ordem?: number; thumbnail_base64?: string; certificado_ativo?: boolean; carga_horaria_min?: number | null; certificado_assinante?: string | null; certificado_cargo?: string | null }) =>
    reqJson<{ curso: ConsCursoResumo }>('/api/consultoria/cursos', { method: 'POST', body: JSON.stringify(dados) }),
  editarCurso: (id: number, dados: Partial<{ categoria_id: number; titulo: string; descricao: string | null; publicado: boolean; exibir_se_bloqueado: boolean; ordem: number; thumbnail_base64: string; remover_thumbnail: boolean; certificado_ativo: boolean; carga_horaria_min: number | null; certificado_assinante: string | null; certificado_cargo: string | null }>) =>
    reqJson<{ curso: ConsCursoResumo }>(`/api/consultoria/cursos/${id}`, { method: 'PATCH', body: JSON.stringify(dados) }),
  excluirCurso: (id: number) =>
    reqJson<{ ok: boolean }>(`/api/consultoria/cursos/${id}`, { method: 'DELETE' }),

  criarModulo: (dados: { curso_id: number; titulo: string; descricao?: string; liberar_em_dias?: number }) =>
    reqJson<{ modulo: ConsModuloAdmin }>('/api/consultoria/modulos', { method: 'POST', body: JSON.stringify(dados) }),
  editarModulo: (id: number, dados: Partial<{ titulo: string; descricao: string | null; liberar_em_dias: number }>) =>
    reqJson<{ modulo: ConsModuloAdmin }>(`/api/consultoria/modulos/${id}`, { method: 'PATCH', body: JSON.stringify(dados) }),
  excluirModulo: (id: number) =>
    reqJson<{ ok: boolean }>(`/api/consultoria/modulos/${id}`, { method: 'DELETE' }),
  ordenarModulos: (cursoId: number, ids: number[]) =>
    reqJson<{ ok: boolean }>(`/api/consultoria/cursos/${cursoId}/modulos/ordenar`, {
      method: 'POST', body: JSON.stringify({ ids }),
    }),

  criarAula: (dados: { modulo_id: number; titulo: string; tipo: 'video' | 'texto'; descricao?: string; conteudo_texto?: string; video_ref?: string; duracao_seg?: number; publicada?: boolean; liberar_em_dias?: number }) =>
    reqJson<{ aula: ConsAulaAdmin }>('/api/consultoria/aulas', { method: 'POST', body: JSON.stringify(dados) }),
  editarAula: (id: number, dados: Partial<{ titulo: string; tipo: 'video' | 'texto'; descricao: string | null; conteudo_texto: string | null; video_ref: string | null; duracao_seg: number; publicada: boolean; liberar_em_dias: number }>) =>
    reqJson<{ aula: ConsAulaAdmin }>(`/api/consultoria/aulas/${id}`, { method: 'PATCH', body: JSON.stringify(dados) }),
  excluirAula: (id: number) =>
    reqJson<{ ok: boolean }>(`/api/consultoria/aulas/${id}`, { method: 'DELETE' }),
  ordenarAulas: (moduloId: number, ids: number[]) =>
    reqJson<{ ok: boolean }>(`/api/consultoria/modulos/${moduloId}/aulas/ordenar`, {
      method: 'POST', body: JSON.stringify({ ids }),
    }),

  enviarAnexo: (aulaId: number, nomeArquivo: string, conteudoBase64: string) =>
    reqJson<{ anexo: ConsAnexo }>(`/api/consultoria/aulas/${aulaId}/anexos`, {
      method: 'POST', body: JSON.stringify({ nome_arquivo: nomeArquivo, conteudo_base64: conteudoBase64 }),
    }),
  excluirAnexo: (anexoId: number) =>
    reqJson<{ ok: boolean }>(`/api/consultoria/anexos/${anexoId}`, { method: 'DELETE' }),

  transcricaoAula: (aulaId: number) =>
    reqJson<{ total_segmentos: number; segmentos: Array<{ inicio_seg: number; fim_seg: number; texto: string }> }>(
      `/api/consultoria/aulas/${aulaId}/transcricao`,
    ),
  salvarTranscricaoAula: (aulaId: number, conteudo: string) =>
    reqJson<{ ok: boolean; total_segmentos: number }>(`/api/consultoria/aulas/${aulaId}/transcricao`, {
      method: 'PUT', body: JSON.stringify({ conteudo }),
    }),

  comentarios: (params?: { curso?: string; turma?: string }) => {
    const qs = new URLSearchParams();
    if (params?.curso) qs.set('curso', params.curso);
    if (params?.turma) qs.set('turma', params.turma);
    const s = qs.toString();
    return reqJson<{ comentarios: ConsComentarioAdmin[] }>(`/api/consultoria/comentarios${s ? `?${s}` : ''}`);
  },
  responderComentario: (comentarioId: number, texto: string) =>
    reqJson<{ comentario: { id: number } }>(`/api/consultoria/comentarios/${comentarioId}/responder`, {
      method: 'POST', body: JSON.stringify({ texto }),
    }),
  excluirComentario: (comentarioId: number) =>
    reqJson<{ ok: boolean }>(`/api/consultoria/comentarios/${comentarioId}`, { method: 'DELETE' }),

  atendimentos: (status?: string) =>
    reqJson<{ atendimentos: ConsAtendimentoAdmin[] }>(
      `/api/consultoria/atendimentos${status ? `?status=${encodeURIComponent(status)}` : ''}`,
    ),
  responderAtendimento: (id: number, resposta: string) =>
    reqJson<{ atendimento: ConsAtendimentoAdmin }>(`/api/consultoria/atendimentos/${id}/responder`, {
      method: 'POST', body: JSON.stringify({ resposta }),
    }),
  fecharAtendimento: (id: number) =>
    reqJson<{ ok: boolean }>(`/api/consultoria/atendimentos/${id}/fechar`, { method: 'POST', body: '{}' }),

  certificados: (cursoId?: string) =>
    reqJson<{ certificados: ConsCertificadoAdmin[] }>(
      `/api/consultoria/certificados${cursoId ? `?curso=${encodeURIComponent(cursoId)}` : ''}`,
    ),

  quizzes: (cursoId?: number) =>
    reqJson<{ quizzes: ConsQuizAdmin[] }>(`/api/consultoria/quizzes${cursoId ? `?curso=${cursoId}` : ''}`),
  quiz: (id: number) =>
    reqJson<{ quiz: ConsQuizAdmin; perguntas: ConsQuizPerguntaAdmin[] }>(`/api/consultoria/quizzes/${id}`),
  criarQuiz: (dados: { curso_id: number; aula_id?: number | null; titulo: string; descricao?: string; nota_minima?: number; publicado?: boolean }) =>
    reqJson<{ quiz: ConsQuizAdmin }>('/api/consultoria/quizzes', { method: 'POST', body: JSON.stringify(dados) }),
  editarQuiz: (id: number, dados: Partial<{ titulo: string; descricao: string | null; nota_minima: number; publicado: boolean }>) =>
    reqJson<{ quiz: ConsQuizAdmin }>(`/api/consultoria/quizzes/${id}`, { method: 'PATCH', body: JSON.stringify(dados) }),
  excluirQuiz: (id: number) =>
    reqJson<{ ok: boolean }>(`/api/consultoria/quizzes/${id}`, { method: 'DELETE' }),
  criarPerguntaQuiz: (quizId: number, dados: { enunciado: string; opcoes: string[]; correta_indice: number; explicacao?: string }) =>
    reqJson<{ pergunta: ConsQuizPerguntaAdmin }>(`/api/consultoria/quizzes/${quizId}/perguntas`, {
      method: 'POST', body: JSON.stringify(dados),
    }),
  excluirPerguntaQuiz: (perguntaId: number) =>
    reqJson<{ ok: boolean }>(`/api/consultoria/quiz-perguntas/${perguntaId}`, { method: 'DELETE' }),
  tentativasQuiz: (quizId: number) =>
    reqJson<{
      quiz: { id: number; titulo: string; nota_minima: number };
      perguntas: Array<{ id: number; enunciado: string; opcoes: string[]; correta_indice: number }>;
      tentativas: ConsQuizTentativaAdmin[];
    }>(`/api/consultoria/quizzes/${quizId}/tentativas`),

  comunidades: () => reqJson<{ comunidades: ConsComunidadeAdmin[] }>('/api/consultoria/comunidades'),
  criarComunidade: (dados: { nome: string; descricao?: string; turma_id?: number | null; ativa?: boolean }) =>
    reqJson<{ comunidade: ConsComunidadeAdmin }>('/api/consultoria/comunidades', { method: 'POST', body: JSON.stringify(dados) }),
  editarComunidade: (id: number, dados: Partial<{ nome: string; descricao: string | null; turma_id: number | null; ativa: boolean }>) =>
    reqJson<{ comunidade: ConsComunidadeAdmin }>(`/api/consultoria/comunidades/${id}`, { method: 'PATCH', body: JSON.stringify(dados) }),
  excluirComunidade: (id: number) =>
    reqJson<{ ok: boolean }>(`/api/consultoria/comunidades/${id}`, { method: 'DELETE' }),
  postsComunidade: (id: number) =>
    reqJson<{ posts: ConsPostAdmin[] }>(`/api/consultoria/comunidades/${id}/posts`),
  fixarPostComunidade: (postId: number) =>
    reqJson<{ post: { id: number; fixado: boolean } }>(`/api/consultoria/comunidades/posts/${postId}/fixar`, { method: 'POST', body: '{}' }),
  responderPostComunidade: (postId: number, texto: string) =>
    reqJson<{ resposta: { id: number } }>(`/api/consultoria/comunidades/posts/${postId}/responder`, {
      method: 'POST', body: JSON.stringify({ texto }),
    }),
  excluirPostComunidade: (postId: number) =>
    reqJson<{ ok: boolean }>(`/api/consultoria/comunidades/posts/${postId}`, { method: 'DELETE' }),

  ranking: (turmaId?: number | null) =>
    reqJson<{ turma_id: number | null; ranking: ConsRankingAdminItem[] }>(
      `/api/consultoria/ranking${turmaId ? `?turma=${turmaId}` : ''}`,
    ),
};
