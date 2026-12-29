import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Award,
  Bookmark,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Lightbulb,
  MessageSquare,
  NotebookPen,
  PanelRightClose,
  PanelRightOpen,
  Play,
  Reply,
  Send,
  Star,
  Trash2,
} from 'lucide-react';
import { Avatar } from '../../components/Avatar';
import { membrosApi, type AnotacaoMembro, type AulaDetalheResposta, type ComentarioThread } from '../api-consultoria';
import { formatarBytes, formatarDuracaoCurta } from '../format';

const AVALIACOES = [
  { nota: 1, rotulo: 'Muito ruim' },
  { nota: 2, rotulo: 'Ruim' },
  { nota: 3, rotulo: 'Razoável' },
  { nota: 4, rotulo: 'Muito bom' },
  { nota: 5, rotulo: 'Excelente' },
];

function RenderConteudoTexto({ texto }: { texto: string }) {
  const blocos = texto.split(/\n{2,}/).filter((b) => b.trim().length > 0);
  if (!blocos.length) return null;
  return (
    <div className="mt-5 space-y-4 text-[15px] leading-relaxed text-[var(--sl-tinta)] whitespace-pre-line">
      {blocos.map((b, i) => {
        const limpo = b.trim();
        if (limpo.startsWith('## ')) {
          return (
            <h3 key={i} className="text-[19px] font-medium tracking-[-0.02em] pt-2">
              {limpo.slice(3)}
            </h3>
          );
        }
        if (limpo.startsWith('# ')) {
          return (
            <h2 key={i} className="text-[22px] font-medium tracking-[-0.025em] pt-2">
              {limpo.slice(2)}
            </h2>
          );
        }
        return <p key={i}>{limpo}</p>;
      })}
    </div>
  );
}

function tempoRelativo(iso: string): string {
  const diffMin = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (diffMin < 1) return 'agora';
  if (diffMin < 60) return `há ${diffMin} min`;
  const h = Math.floor(diffMin / 60);
  if (h < 24) return `há ${h}h`;
  const d = Math.floor(h / 24);
  if (d === 1) return 'ontem';
  if (d < 30) return `há ${d} dias`;
  return new Date(iso).toLocaleDateString('pt-BR');
}

export function PaginaAula({
  cursoSlug,
  aulaSlug,
  inicioSeg,
  onNavegar,
}: {
  cursoSlug: string;
  aulaSlug: string;
  inicioSeg?: number;
  onNavegar: (caminho: string, replace?: boolean) => void;
}) {
  const [dados, setDados] = useState<AulaDetalheResposta | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [avaliando, setAvaliando] = useState(false);
  const [favoritando, setFavoritando] = useState(false);
  const [mostrarPlaylist, setMostrarPlaylist] = useState(true);
  const [modoTeatro, setModoTeatro] = useState(false);

  // Comentários isolados por turma
  const [abaCom, setAbaCom] = useState<'recentes' | 'antigos' | 'meus'>('recentes');
  const [comentarios, setComentarios] = useState<ComentarioThread[]>([]);
  const [totalCom, setTotalCom] = useState(0);
  const [novoCom, setNovoCom] = useState('');
  const [enviandoCom, setEnviandoCom] = useState(false);
  const [respondendoId, setRespondendoId] = useState<number | null>(null);
  const [textoResp, setTextoResp] = useState('');

  // Anotações pessoais
  const [anotacoes, setAnotacoes] = useState<AnotacaoMembro[]>([]);
  const [novaNota, setNovaNota] = useState('');
  const [notaTempo, setNotaTempo] = useState('');
  const [salvandoNota, setSalvandoNota] = useState(false);

  useEffect(() => {
    let ativo = true;
    setCarregando(true);
    setRespondendoId(null);
    setTextoResp('');
    membrosApi
      .aula(cursoSlug, aulaSlug, inicioSeg)
      .then((res) => {
        if (!ativo) return;
        setDados(res);
        setTotalCom(res.total_comentarios || 0);
      })
      .catch(() => {
        if (ativo) onNavegar('/clientes', true);
      })
      .finally(() => { if (ativo) setCarregando(false); });
    return () => { ativo = false; };
  }, [cursoSlug, aulaSlug, inicioSeg, onNavegar]);

  const carregarComentarios = useCallback(async (aulaId: number, aba: 'recentes' | 'antigos' | 'meus') => {
    const res = await membrosApi.comentarios(aulaId, aba);
    setComentarios(res.comentarios);
    setTotalCom(res.total);
  }, []);

  useEffect(() => {
    if (!dados?.aula.id) return;
    void carregarComentarios(dados.aula.id, abaCom);
  }, [dados?.aula.id, abaCom, carregarComentarios]);

  useEffect(() => {
    if (!dados?.aula.id) return;
    membrosApi.anotacoes({ aula: dados.aula.id }).then((r) => setAnotacoes(r.anotacoes)).catch(() => {});
  }, [dados?.aula.id]);

  async function salvarAnotacao(e: FormEvent) {
    e.preventDefault();
    if (!dados?.aula.id || !novaNota.trim() || salvandoNota) return;
    setSalvandoNota(true);
    try {
      let seg: number | null = null;
      const t = notaTempo.trim();
      if (t) {
        const parts = t.split(':').map((x) => Number(x));
        if (parts.length === 2 && parts.every((n) => Number.isFinite(n) && n >= 0)) {
          seg = Math.floor(parts[0] * 60 + parts[1]);
        } else if (parts.length === 1 && Number.isFinite(parts[0]) && parts[0] >= 0) {
          seg = Math.floor(parts[0]);
        }
      }
      const res = await membrosApi.criarAnotacao(dados.aula.id, novaNota.trim(), seg);
      setAnotacoes((prev) => [res.anotacao, ...prev]);
      setNovaNota('');
      setNotaTempo('');
    } finally {
      setSalvandoNota(false);
    }
  }

  async function apagarAnotacao(id: number) {
    try {
      await membrosApi.excluirAnotacao(id);
      setAnotacoes((prev) => prev.filter((a) => a.id !== id));
    } catch {
      // silencioso
    }
  }

  async function alternarConcluida() {
    if (!dados || salvando) return;
    setSalvando(true);
    try {
      const nova = !dados.progresso_aula.concluida;
      const res = await membrosApi.salvarProgresso(dados.aula.id, { concluida: nova });
      setDados((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          progresso_aula: { ...prev.progresso_aula, concluida: res.concluida },
          progresso_curso: res.progresso_curso,
          certificado: res.certificado ?? prev.certificado,
          playlist: prev.playlist.map((item) =>
            item.id === prev.aula.id ? { ...item, concluida: res.concluida } : item,
          ),
        };
      });
    } finally {
      setSalvando(false);
    }
  }

  async function avaliar(nota: number) {
    if (!dados || avaliando) return;
    setAvaliando(true);
    try {
      const nova = dados.progresso_aula.avaliacao === nota ? null : nota;
      const res = await membrosApi.avaliarAula(dados.aula.id, nova);
      setDados((prev) => prev ? { ...prev, progresso_aula: { ...prev.progresso_aula, avaliacao: res.avaliacao } } : prev);
    } finally {
      setAvaliando(false);
    }
  }

  async function alternarFav() {
    if (!dados || favoritando) return;
    setFavoritando(true);
    try {
      const res = await membrosApi.alternarFavorito(dados.aula.id);
      setDados((prev) => prev ? { ...prev, favoritada: res.favoritada } : prev);
    } finally {
      setFavoritando(false);
    }
  }

  async function publicar(e: FormEvent) {
    e.preventDefault();
    if (!dados || !novoCom.trim() || enviandoCom) return;
    setEnviandoCom(true);
    try {
      await membrosApi.publicarComentario(dados.aula.id, novoCom.trim());
      setNovoCom('');
      await carregarComentarios(dados.aula.id, abaCom);
    } finally {
      setEnviandoCom(false);
    }
  }

  async function enviarResposta(e: FormEvent, parentId: number) {
    e.preventDefault();
    if (!dados || !textoResp.trim() || enviandoCom) return;
    setEnviandoCom(true);
    try {
      await membrosApi.publicarComentario(dados.aula.id, textoResp.trim(), parentId);
      setTextoResp('');
      setRespondendoId(null);
      await carregarComentarios(dados.aula.id, abaCom);
    } finally {
      setEnviandoCom(false);
    }
  }

  async function apagarComentario(id: number) {
    if (!dados || !window.confirm('Apagar este comentário?')) return;
    await membrosApi.excluirComentario(id);
    await carregarComentarios(dados.aula.id, abaCom);
  }

  if (carregando || !dados) {
    return (
      <div className="sl-palco k-pagina">
        <div className="k-grupo py-16 text-center text-sm text-[var(--sl-suave)]">
          Carregando aula…
        </div>
      </div>
    );
  }

  const ehVideo = dados.aula.tipo === 'video';
  const exibirLateral = ehVideo && mostrarPlaylist && !modoTeatro;

  return (
    <div className="sl-palco k-pagina">
      {/* Player PandaVideo/YouTube + Playlist Lateral */}
      {ehVideo && (
        <div
          className={`rounded-[28px] transition-all duration-250 ${
            modoTeatro ? 'bg-[#0b0d12] p-3 sm:p-4 shadow-2xl' : 'k-grupo !p-3 sm:!p-4'
          }`}
        >
          <div
            className={`grid gap-3.5 ${
              exibirLateral ? 'grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px]' : 'grid-cols-1'
            }`}
          >
            <div className="relative aspect-video w-full rounded-[20px] overflow-hidden bg-black">
              {dados.aula.embed_url ? (
                <iframe
                  key={dados.aula.embed_url}
                  src={dados.aula.embed_url}
                  title={dados.aula.titulo}
                  allow="accelerometer; gyroscope; autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share; fullscreen"
                  referrerPolicy="strict-origin-when-cross-origin"
                  allowFullScreen
                  className="w-full h-full border-0"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-white/60 text-sm">
                  Vídeo não configurado para esta aula.
                </div>
              )}
            </div>

            {exibirLateral && (
              <aside className="bg-[var(--sl-interno)] rounded-[20px] flex flex-col overflow-hidden max-h-[480px] lg:max-h-none lg:h-full">
                <div className="px-4 py-3 border-b border-[var(--sl-linha)] flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] uppercase tracking-[0.06em] text-[var(--sl-suave)]">
                      Módulo atual
                    </div>
                    <div className="text-[13.5px] font-medium text-[var(--sl-tinta)] truncate">
                      {dados.modulo.titulo}
                    </div>
                  </div>
                  <span className="text-[11.5px] text-[var(--sl-suave)] tabular-nums shrink-0">
                    {dados.playlist.length}
                  </span>
                </div>

                <ul className="flex-1 overflow-y-auto p-2 space-y-1">
                  {dados.playlist.map((item, idx) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => onNavegar(`/clientes/cursos/${dados.curso.slug}/aulas/${item.slug}`)}
                        aria-current={item.atual ? 'page' : undefined}
                        className={`w-full flex items-center gap-2.5 p-2.5 rounded-[14px] text-left cursor-pointer transition ${
                          item.atual
                            ? 'bg-[var(--sl-grupo)] text-[var(--sl-tinta)]'
                            : 'hover:bg-[var(--k-hover)] text-[var(--sl-tinta)]'
                        }`}
                      >
                        <span
                          className="w-7 h-7 rounded-full grid place-items-center shrink-0 text-[11px] font-semibold"
                          style={{
                            background: item.atual
                              ? 'var(--sl-acento)'
                              : item.concluida
                                ? 'color-mix(in srgb, var(--sl-ok) 15%, transparent)'
                                : 'var(--sl-icone)',
                            color: item.atual ? '#fff' : item.concluida ? 'var(--sl-ok)' : 'var(--sl-suave)',
                          }}
                        >
                          {item.concluida ? (
                            <Check className="w-3.5 h-3.5" strokeWidth={2.5} />
                          ) : item.tipo === 'video' ? (
                            <Play className="w-3 h-3 ml-0.5" />
                          ) : (
                            idx + 1
                          )}
                        </span>
                        <div className="flex-1 min-w-0">
                          <div className={`text-[13px] truncate ${item.atual ? 'font-semibold' : 'font-medium'}`}>
                            {item.titulo}
                          </div>
                          {item.tipo === 'video' && item.duracao_seg > 0 && (
                            <div className="text-[11px] text-[var(--sl-suave)] tabular-nums">
                              {formatarDuracaoCurta(item.duracao_seg)}
                            </div>
                          )}
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              </aside>
            )}
          </div>
        </div>
      )}

      {/* Barra de breadcrumb e ações */}
      <div className="k-grupo !py-3 !px-4 flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Caminho da aula" className="flex items-center gap-1.5 text-[13px] text-[var(--sl-suave)] flex-wrap min-w-0">
          <button type="button" onClick={() => onNavegar('/clientes')} className="hover:text-[var(--sl-tinta)] cursor-pointer">
            Conteúdos
          </button>
          <span>/</span>
          <button type="button" onClick={() => onNavegar(`/clientes/categorias/${dados.categoria.slug}`)} className="hover:text-[var(--sl-tinta)] cursor-pointer">
            {dados.categoria.nome}
          </button>
          <span>/</span>
          <button type="button" onClick={() => onNavegar(`/clientes/cursos/${dados.curso.slug}`)} className="hover:text-[var(--sl-tinta)] cursor-pointer truncate max-w-[200px]">
            {dados.curso.titulo}
          </button>
          <span>/</span>
          <span className="text-[var(--sl-tinta)] font-medium truncate max-w-[200px]">
            {dados.modulo.titulo}
          </span>
        </nav>

        <div className="flex items-center gap-1.5 shrink-0">
          {ehVideo && (
            <>
              <button
                type="button"
                onClick={() => { setModoTeatro(false); setMostrarPlaylist((v) => !v); }}
                title={mostrarPlaylist ? 'Ocultar playlist' : 'Mostrar playlist'}
                aria-label={mostrarPlaylist ? 'Ocultar playlist' : 'Mostrar playlist'}
                className="w-9 h-9 rounded-full bg-[var(--sl-interno)] text-[var(--sl-tinta)] grid place-items-center cursor-pointer hover:opacity-80 transition"
              >
                {mostrarPlaylist && !modoTeatro ? <PanelRightClose className="w-4 h-4" /> : <PanelRightOpen className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => setModoTeatro((v) => !v)}
                title={modoTeatro ? 'Sair do modo teatro' : 'Modo teatro'}
                aria-label={modoTeatro ? 'Sair do modo teatro' : 'Modo teatro'}
                className={`w-9 h-9 rounded-full grid place-items-center cursor-pointer transition ${
                  modoTeatro ? 'bg-[var(--sl-tinta)] text-[var(--sl-interno)]' : 'bg-[var(--sl-interno)] text-[var(--sl-tinta)] hover:opacity-80'
                }`}
              >
                <Lightbulb className="w-4 h-4" />
              </button>
            </>
          )}

          <button
            type="button"
            disabled={favoritando}
            onClick={() => void alternarFav()}
            title={dados.favoritada ? 'Remover dos favoritos' : 'Salvar nos favoritos'}
            aria-label={dados.favoritada ? 'Remover dos favoritos' : 'Salvar nos favoritos'}
            aria-pressed={dados.favoritada}
            className="w-9 h-9 rounded-full bg-[var(--sl-interno)] grid place-items-center cursor-pointer hover:opacity-80 transition"
            style={{ color: dados.favoritada ? 'var(--sl-acento)' : 'var(--sl-tinta)' }}
          >
            <Bookmark className={`w-4 h-4 ${dados.favoritada ? 'fill-current' : ''}`} />
          </button>

          <button
            type="button"
            disabled={!dados.anterior}
            onClick={() => dados.anterior && onNavegar(`/clientes/cursos/${dados.curso.slug}/aulas/${dados.anterior.slug}`)}
            title={dados.anterior ? `Anterior: ${dados.anterior.titulo}` : 'Sem aula anterior'}
            aria-label="Aula anterior"
            className="w-9 h-9 rounded-full bg-[var(--sl-interno)] text-[var(--sl-tinta)] grid place-items-center cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed hover:opacity-80 transition"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={!dados.proxima}
            onClick={() => dados.proxima && onNavegar(`/clientes/cursos/${dados.curso.slug}/aulas/${dados.proxima.slug}`)}
            title={dados.proxima ? `Próxima: ${dados.proxima.titulo}` : 'Última aula'}
            aria-label="Próxima aula"
            className="w-9 h-9 rounded-full bg-[var(--sl-interno)] text-[var(--sl-tinta)] grid place-items-center cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed hover:opacity-80 transition"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Corpo em 2 colunas */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-4 items-start">
        <div className="space-y-4 min-w-0">
          <article className="k-grupo">
            <div className="bg-[var(--sl-interno)] rounded-[22px] p-5 sm:p-7">
              <h1 className="text-[24px] sm:text-[28px] font-medium tracking-[-0.03em] leading-tight text-[var(--sl-tinta)]">
                {dados.aula.titulo}
              </h1>
              {dados.aula.descricao && (
                <p className="mt-3 text-[14.5px] leading-relaxed text-[var(--sl-suave)] whitespace-pre-line">
                  {dados.aula.descricao}
                </p>
              )}
              {dados.aula.tipo === 'texto' && dados.aula.conteudo_texto && (
                <RenderConteudoTexto texto={dados.aula.conteudo_texto} />
              )}
            </div>

            {dados.anexos.length > 0 && (
              <div className="mt-4">
                <h2 className="text-[15px] font-medium text-[var(--sl-tinta)] px-1 mb-2.5">
                  Materiais complementares
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {dados.anexos.map((ax) => (
                    <a
                      key={ax.id}
                      href={membrosApi.urlDownloadAnexo(ax.id)}
                      download={ax.nome_original}
                      className="flex items-center gap-3 p-3.5 rounded-[18px] bg-[var(--sl-interno)] hover:bg-[var(--k-hover)] transition"
                    >
                      <span
                        className="k-doc-icone !w-10 !h-11 uppercase"
                        data-tipo={ax.extensao === 'pdf' ? 'pdf' : undefined}
                      >
                        {ax.extensao}
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="text-[13.5px] font-medium text-[var(--sl-tinta)] truncate">
                          {ax.nome_original}
                        </div>
                        <div className="text-[12px] text-[var(--sl-suave)] tabular-nums">
                          {formatarBytes(ax.tamanho_bytes)}
                        </div>
                      </div>
                      <Download className="w-4 h-4 text-[var(--sl-suave)] shrink-0" />
                    </a>
                  ))}
                </div>
              </div>
            )}
          </article>

          {/* Anotações pessoais (privadas do membro) */}
          <section className="k-grupo space-y-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2.5">
                <span className="sl-cab-icone"><NotebookPen className="w-4 h-4" /></span>
                <h2 className="sl-cab-titulo">Minhas anotações ({anotacoes.length})</h2>
              </div>
              <button
                type="button"
                onClick={() => onNavegar('/clientes/anotacoes')}
                className="text-[12px] text-[var(--sl-suave)] hover:text-[var(--sl-tinta)] cursor-pointer"
              >
                Ver todas
              </button>
            </div>

            <form onSubmit={salvarAnotacao} className="bg-[var(--sl-interno)] rounded-[20px] p-4 space-y-3">
              <textarea
                className="k-textarea !min-h-[72px]"
                maxLength={5000}
                placeholder="Anote os pontos importantes desta aula (visível apenas para você)…"
                value={novaNota}
                onChange={(e) => setNovaNota(e.target.value)}
              />
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <input
                  className="k-input !h-9 w-36 text-[12.5px]"
                  placeholder="Tempo (ex: 02:30)"
                  value={notaTempo}
                  onChange={(e) => setNotaTempo(e.target.value)}
                />
                <button type="submit" disabled={salvandoNota || !novaNota.trim()} className="k-botao k-botao-escuro !h-9">
                  Salvar anotação
                </button>
              </div>
            </form>

            {anotacoes.length > 0 && (
              <div className="space-y-2.5">
                {anotacoes.map((an) => (
                  <div key={an.id} className="bg-[var(--sl-interno)] rounded-[16px] p-3.5 flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      {an.timestamp_seg !== null && an.timestamp_seg > 0 && (
                        <button
                          type="button"
                          onClick={() => onNavegar(`/clientes/cursos/${cursoSlug}/aulas/${aulaSlug}?t=${an.timestamp_seg}`)}
                          className="k-pilula !py-0.5 !text-[11px] mb-1.5 inline-flex items-center gap-1 cursor-pointer"
                          data-sem-ponto="true"
                        >
                          <Play className="w-2.5 h-2.5" /> {formatarDuracaoCurta(an.timestamp_seg)}
                        </button>
                      )}
                      <p className="m-0 text-[13.5px] whitespace-pre-wrap text-[var(--sl-tinta)]">{an.texto}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void apagarAnotacao(an.id)}
                      className="text-[var(--sl-suave)] hover:text-red-500 p-1 cursor-pointer"
                      title="Excluir anotação"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Comentários isolados por turma */}
          <section className="k-grupo space-y-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2.5">
                <span className="sl-cab-icone"><MessageSquare className="w-4 h-4" /></span>
                <h2 className="sl-cab-titulo">Comentários ({totalCom})</h2>
              </div>
              <div className="k-abas !bg-[var(--sl-interno)]">
                <button type="button" data-ativo={abaCom === 'recentes' ? 'true' : 'false'} onClick={() => setAbaCom('recentes')}>
                  Mais recentes
                </button>
                <button type="button" data-ativo={abaCom === 'antigos' ? 'true' : 'false'} onClick={() => setAbaCom('antigos')}>
                  Mais antigos
                </button>
                <button type="button" data-ativo={abaCom === 'meus' ? 'true' : 'false'} onClick={() => setAbaCom('meus')}>
                  Meus comentários
                </button>
              </div>
            </div>

            <form onSubmit={publicar} className="bg-[var(--sl-interno)] rounded-[20px] p-4 space-y-3">
              <textarea
                className="k-textarea !min-h-[84px]"
                maxLength={2400}
                placeholder="Compartilhe uma dúvida ou observação sobre esta aula…"
                value={novoCom}
                onChange={(e) => setNovoCom(e.target.value)}
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11.5px] text-[var(--sl-suave)] tabular-nums">
                  {novoCom.length}/2400
                </span>
                <button type="submit" disabled={enviandoCom || !novoCom.trim()} className="k-botao k-botao-escuro !h-9">
                  <Send className="w-3.5 h-3.5" /> Publicar
                </button>
              </div>
            </form>

            {comentarios.length === 0 ? (
              <div className="k-vazio !py-8">Nenhum comentário ainda nesta turma. Seja o primeiro!</div>
            ) : (
              <div className="space-y-3">
                {comentarios.map((th) => (
                  <article key={th.id} className="bg-[var(--sl-interno)] rounded-[20px] p-4 space-y-3">
                    <div className="flex items-start gap-3">
                      <Avatar nome={th.autor_nome} foto={th.autor_foto} tamanho={34} />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <b className="text-[13.5px] font-semibold">{th.autor_nome}</b>
                          {th.autor_tipo === 'equipe' && (
                            <span className="k-pilula !py-0.5 !text-[10.5px]" data-tom="ok" data-sem-ponto="true">
                              Equipe
                            </span>
                          )}
                          <span className="text-[12px] text-[var(--sl-suave)]">{tempoRelativo(th.criado_em)}</span>
                        </div>
                        <p className="mt-1.5 text-[14px] leading-relaxed whitespace-pre-line">{th.texto}</p>
                        <div className="mt-2 flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => {
                              setRespondendoId(respondendoId === th.id ? null : th.id);
                              setTextoResp('');
                            }}
                            className="inline-flex items-center gap-1 text-[12px] text-[var(--sl-suave)] hover:text-[var(--sl-tinta)] cursor-pointer"
                          >
                            <Reply className="w-3.5 h-3.5" /> Responder
                          </button>
                          {th.meu && (
                            <button
                              type="button"
                              onClick={() => void apagarComentario(th.id)}
                              className="inline-flex items-center gap-1 text-[12px] text-[var(--sl-suave)] hover:text-red-500 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> Apagar
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {th.respostas.length > 0 && (
                      <div className="pl-11 space-y-2.5 border-l-2 border-[var(--sl-linha)] ml-4">
                        {th.respostas.map((resp) => (
                          <div key={resp.id} className="flex items-start gap-2.5 pt-1">
                            <Avatar nome={resp.autor_nome} foto={resp.autor_foto} tamanho={28} />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <b className="text-[13px] font-semibold">{resp.autor_nome}</b>
                                {resp.autor_tipo === 'equipe' && (
                                  <span className="k-pilula !py-0.5 !text-[10px]" data-tom="ok" data-sem-ponto="true">
                                    Equipe
                                  </span>
                                )}
                                <span className="text-[11.5px] text-[var(--sl-suave)]">{tempoRelativo(resp.criado_em)}</span>
                              </div>
                              <p className="mt-1 text-[13.5px] leading-relaxed whitespace-pre-line">{resp.texto}</p>
                              {resp.meu && (
                                <button
                                  type="button"
                                  onClick={() => void apagarComentario(resp.id)}
                                  className="mt-1 inline-flex items-center gap-1 text-[11.5px] text-[var(--sl-suave)] hover:text-red-500 cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" /> Apagar
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {respondendoId === th.id && (
                      <form onSubmit={(e) => void enviarResposta(e, th.id)} className="pl-11 flex gap-2">
                        <input
                          className="k-input !h-9 flex-1 !text-[13px]"
                          autoFocus
                          maxLength={2400}
                          placeholder="Escreva sua resposta…"
                          value={textoResp}
                          onChange={(e) => setTextoResp(e.target.value)}
                        />
                        <button type="submit" disabled={enviandoCom || !textoResp.trim()} className="k-botao k-botao-escuro !h-9 !px-4">
                          Enviar
                        </button>
                      </form>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Coluna direita: Avaliação + Conclusão + Progresso */}
        <aside className="k-grupo flex flex-col gap-3">
          <div className="bg-[var(--sl-interno)] rounded-[20px] p-4">
            <div className="text-[13px] font-medium text-[var(--sl-tinta)] mb-2.5 text-center">
              Como você avalia este conteúdo?
            </div>
            <div className="flex items-center justify-center gap-1.5">
              {AVALIACOES.map((av) => {
                const selecionada = (dados.progresso_aula.avaliacao || 0) >= av.nota;
                return (
                  <button
                    key={av.nota}
                    type="button"
                    disabled={avaliando}
                    title={av.rotulo}
                    aria-label={av.rotulo}
                    onClick={() => void avaliar(av.nota)}
                    className="w-9 h-9 rounded-full grid place-items-center cursor-pointer hover:scale-110 transition disabled:opacity-60"
                    style={{
                      background: selecionada ? 'color-mix(in srgb, var(--sl-alerta) 16%, transparent)' : 'var(--k-campo)',
                      color: selecionada ? 'var(--sl-alerta)' : 'var(--sl-suave)',
                    }}
                  >
                    <Star className={`w-4 h-4 ${selecionada ? 'fill-current' : ''}`} />
                  </button>
                );
              })}
            </div>
            {dados.progresso_aula.avaliacao && (
              <div className="mt-2 text-center text-[11.5px] text-[var(--sl-suave)]">
                {AVALIACOES.find((a) => a.nota === dados.progresso_aula.avaliacao)?.rotulo}
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={salvando}
            onClick={() => void alternarConcluida()}
            className={`w-full h-12 rounded-full px-5 font-medium text-[14px] flex items-center justify-center gap-2 cursor-pointer transition disabled:opacity-60 ${
              dados.progresso_aula.concluida
                ? 'text-white'
                : 'bg-[var(--sl-tinta)] text-[var(--sl-interno)] hover:opacity-90'
            }`}
            style={dados.progresso_aula.concluida ? { backgroundColor: 'var(--sl-ok)' } : undefined}
          >
            <CheckCircle2 className="w-4 h-4" strokeWidth={2.2} />
            {dados.progresso_aula.concluida ? 'Concluído' : 'Marcar como concluído'}
          </button>

          <div className="bg-[var(--sl-interno)] rounded-[20px] p-4">
            <div className="flex items-center justify-between text-[13px] mb-2">
              <span className="text-[var(--sl-suave)]">Progresso do curso</span>
              <span
                className="font-semibold tabular-nums"
                style={{ color: dados.progresso_curso.pct >= 100 ? 'var(--sl-ok)' : 'var(--sl-tinta)' }}
              >
                {dados.progresso_curso.pct}%
              </span>
            </div>
            <div className="h-2 rounded-full bg-[var(--sl-linha)] overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${dados.progresso_curso.pct}%`,
                  backgroundColor: dados.progresso_curso.pct >= 100 ? 'var(--sl-ok)' : 'var(--sl-acento)',
                }}
              />
            </div>
            <p className="mt-2 text-[12px] text-[var(--sl-suave)] tabular-nums">
              {dados.progresso_curso.concluidas} de {dados.progresso_curso.total} aula(s) concluída(s)
            </p>
          </div>

          {dados.certificado?.codigo && (
            <button
              type="button"
              onClick={() => onNavegar('/clientes/certificados')}
              className="w-full h-11 rounded-full px-4 font-medium text-[13.5px] flex items-center justify-center gap-2 cursor-pointer text-white transition hover:opacity-90"
              style={{ backgroundColor: 'var(--sl-ok)' }}
            >
              <Award className="w-4 h-4" />
              Ver certificado emitido
            </button>
          )}

          {!ehVideo && (
            <div className="bg-[var(--sl-interno)] rounded-[20px] p-4 flex items-center gap-3 text-[13px] text-[var(--sl-suave)]">
              <FileText className="w-4 h-4 shrink-0" />
              <span>Conteúdo em texto / material de apoio</span>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
