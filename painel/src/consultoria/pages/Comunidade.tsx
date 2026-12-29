import { useEffect, useState, type FormEvent } from 'react';
import { Heart, MessageSquare, Pin, Send, Trash2, Users } from 'lucide-react';
import { Avatar } from '../../components/Avatar';
import {
  ErroApi,
  membrosApi,
  type ComunidadeMembro,
  type PostComunidadeItem,
} from '../api-consultoria';

function dataRelativa(iso: string) {
  try {
    return new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  } catch {
    return iso;
  }
}

export function PaginaComunidade() {
  const [comunidades, setComunidades] = useState<ComunidadeMembro[]>([]);
  const [ativaSlug, setAtivaSlug] = useState<string>('');
  const [posts, setPosts] = useState<PostComunidadeItem[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [carregandoPosts, setCarregandoPosts] = useState(false);

  const [titulo, setTitulo] = useState('');
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const [respostaAberta, setRespostaAberta] = useState<number | null>(null);
  const [respostaTexto, setRespostaTexto] = useState('');
  const [enviandoResposta, setEnviandoResposta] = useState(false);

  useEffect(() => {
    setCarregando(true);
    membrosApi
      .comunidades()
      .then((res) => {
        setComunidades(res.comunidades);
        if (res.comunidades.length > 0) {
          setAtivaSlug((prev) => prev || res.comunidades[0].slug);
        }
      })
      .catch(() => {})
      .finally(() => setCarregando(false));
  }, []);

  useEffect(() => {
    if (!ativaSlug) return;
    setCarregandoPosts(true);
    membrosApi
      .postsComunidade(ativaSlug)
      .then((res) => setPosts(res.posts))
      .catch(() => setPosts([]))
      .finally(() => setCarregandoPosts(false));
  }, [ativaSlug]);

  async function publicar(e: FormEvent) {
    e.preventDefault();
    if (!ativaSlug || !texto.trim()) return;
    setErro(null);
    setEnviando(true);
    try {
      const res = await membrosApi.criarPostComunidade(ativaSlug, {
        titulo: titulo.trim() || undefined,
        texto: texto.trim(),
      });
      setPosts((prev) => [res.post, ...prev]);
      setTitulo('');
      setTexto('');
    } catch (err) {
      setErro(err instanceof ErroApi ? err.message : 'Não foi possível publicar.');
    } finally {
      setEnviando(false);
    }
  }

  async function curtir(postId: number) {
    try {
      const res = await membrosApi.curtirPostComunidade(postId);
      setPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, curti: res.curti, curtidas: res.curtidas } : p)),
      );
    } catch {
      // silencioso
    }
  }

  async function responder(postId: number) {
    if (!respostaTexto.trim()) return;
    setEnviandoResposta(true);
    try {
      const res = await membrosApi.responderPostComunidade(postId, respostaTexto.trim());
      setPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, respostas: [...p.respostas, res.resposta] } : p)),
      );
      setRespostaTexto('');
      setRespostaAberta(null);
    } catch {
      // silencioso
    } finally {
      setEnviandoResposta(false);
    }
  }

  async function excluir(postId: number) {
    try {
      await membrosApi.excluirPostComunidade(postId);
      setPosts((prev) => prev.filter((p) => p.id !== postId));
    } catch {
      // silencioso
    }
  }

  const comunidadeAtiva = comunidades.find((c) => c.slug === ativaSlug);

  return (
    <div className="sl-palco k-pagina">
      <div className="sl-cab">
        <div className="sl-cab-esq">
          <span className="sl-cab-icone"><Users className="w-4 h-4" /></span>
          <div>
            <h1>Comunidade</h1>
            <p className="text-[13px] text-[var(--sl-suave)]">
              Espaço de troca entre membros e equipe.
            </p>
          </div>
        </div>
      </div>

      {carregando ? (
        <div className="k-grupo py-12 text-center text-sm text-[var(--sl-suave)]">
          Carregando comunidades…
        </div>
      ) : comunidades.length === 0 ? (
        <div className="k-grupo py-12 text-center text-sm text-[var(--sl-suave)]">
          Nenhuma comunidade disponível para a sua conta no momento.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)] gap-4 items-start">
          <aside className="k-grupo flex flex-col gap-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--sl-suave)] px-2 pb-1">
              Espaços
            </div>
            {comunidades.map((cm) => {
              const ativo = cm.slug === ativaSlug;
              return (
                <button
                  key={cm.id}
                  type="button"
                  onClick={() => setAtivaSlug(cm.slug)}
                  className={`text-left px-3 py-2.5 rounded-xl transition cursor-pointer ${
                    ativo
                      ? 'bg-[var(--sl-cafe)] text-[#f1effa]'
                      : 'hover:bg-[var(--sl-hover)] text-[var(--sl-tinta)]'
                  }`}
                >
                  <div className="text-[13px] font-medium truncate">{cm.nome}</div>
                  <div className={`text-[11px] ${ativo ? 'text-[#f1effa]/75' : 'text-[var(--sl-suave)]'}`}>
                    {cm.turma_nome ? `Turma: ${cm.turma_nome}` : 'Geral'} · {cm.total_posts} publicações
                  </div>
                </button>
              );
            })}
          </aside>

          <section className="flex flex-col gap-4">
            {comunidadeAtiva && (
              <div className="k-grupo">
                <h2 className="!m-0 !text-[18px]">{comunidadeAtiva.nome}</h2>
                {comunidadeAtiva.descricao && (
                  <p className="text-[13px] text-[var(--sl-suave)] mt-1">{comunidadeAtiva.descricao}</p>
                )}
              </div>
            )}

            <form onSubmit={publicar} className="k-grupo flex flex-col gap-3">
              <input
                className="k-input"
                placeholder="Título da publicação (opcional)"
                maxLength={180}
                value={titulo}
                onChange={(e) => setTitulo(e.target.value)}
              />
              <textarea
                className="k-input min-h-[84px] resize-y"
                placeholder="Compartilhe uma dúvida, aprendizado ou experiência…"
                maxLength={5000}
                required
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
              />
              {erro && <div className="k-auth-erro">{erro}</div>}
              <div className="flex justify-end">
                <button type="submit" disabled={enviando || !texto.trim()} className="k-botao k-botao-escuro">
                  <Send className="w-3.5 h-3.5" />
                  {enviando ? 'Publicando…' : 'Publicar'}
                </button>
              </div>
            </form>

            {carregandoPosts ? (
              <div className="k-grupo py-10 text-center text-sm text-[var(--sl-suave)]">
                Carregando publicações…
              </div>
            ) : posts.length === 0 ? (
              <div className="k-grupo py-10 text-center text-sm text-[var(--sl-suave)]">
                Nenhuma publicação ainda. Seja o primeiro a compartilhar algo!
              </div>
            ) : (
              posts.map((post) => (
                <article key={post.id} className="k-grupo flex flex-col gap-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar nome={post.autor_nome} foto={post.autor_foto || undefined} tamanho={34} />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[13px] font-semibold text-[var(--sl-tinta)] truncate">
                            {post.autor_nome}
                          </span>
                          {post.autor_tipo === 'equipe' && (
                            <span className="k-pilula" data-sem-ponto="true">Equipe</span>
                          )}
                          {post.fixado && (
                            <span className="k-pilula inline-flex items-center gap-1" data-sem-ponto="true">
                              <Pin className="w-3 h-3" /> Fixado
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[var(--sl-suave)]">{dataRelativa(post.criado_em)}</div>
                      </div>
                    </div>
                    {post.meu && (
                      <button
                        type="button"
                        onClick={() => excluir(post.id)}
                        className="k-botao !p-1.5 text-[var(--sl-suave)] hover:text-red-600"
                        title="Excluir publicação"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {post.titulo && <h3 className="!m-0 !text-[16px] font-semibold">{post.titulo}</h3>}
                  <p className="text-[14px] leading-relaxed whitespace-pre-wrap text-[var(--sl-tinta)] m-0">
                    {post.texto}
                  </p>

                  <div className="flex items-center gap-3 pt-1 border-t border-[var(--sl-linha)]">
                    <button
                      type="button"
                      onClick={() => curtir(post.id)}
                      className={`inline-flex items-center gap-1.5 text-[12px] cursor-pointer ${
                        post.curti ? 'text-[var(--sl-acento)] font-semibold' : 'text-[var(--sl-suave)] hover:text-[var(--sl-tinta)]'
                      }`}
                    >
                      <Heart className="w-3.5 h-3.5" fill={post.curti ? 'currentColor' : 'none'} />
                      {post.curtidas}
                    </button>
                    <button
                      type="button"
                      onClick={() => setRespostaAberta(respostaAberta === post.id ? null : post.id)}
                      className="inline-flex items-center gap-1.5 text-[12px] text-[var(--sl-suave)] hover:text-[var(--sl-tinta)] cursor-pointer"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      {post.respostas.length} {post.respostas.length === 1 ? 'resposta' : 'respostas'}
                    </button>
                  </div>

                  {post.respostas.length > 0 && (
                    <div className="flex flex-col gap-2 pl-4 border-l-2 border-[var(--sl-linha)]">
                      {post.respostas.map((rp) => (
                        <div key={rp.id} className="text-[13px]">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-[var(--sl-tinta)]">{rp.autor_nome}</span>
                            {rp.autor_tipo === 'equipe' && (
                              <span className="k-pilula !py-0 !text-[10px]" data-sem-ponto="true">Equipe</span>
                            )}
                            <span className="text-[11px] text-[var(--sl-suave)]">{dataRelativa(rp.criado_em)}</span>
                          </div>
                          <p className="m-0 mt-0.5 text-[var(--sl-tinta)] whitespace-pre-wrap">{rp.texto}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  {respostaAberta === post.id && (
                    <div className="flex gap-2 pt-1">
                      <input
                        className="k-input flex-1"
                        placeholder="Escreva uma resposta…"
                        value={respostaTexto}
                        onChange={(e) => setRespostaTexto(e.target.value)}
                      />
                      <button
                        type="button"
                        disabled={enviandoResposta || !respostaTexto.trim()}
                        onClick={() => responder(post.id)}
                        className="k-botao k-botao-escuro"
                      >
                        Responder
                      </button>
                    </div>
                  )}
                </article>
              ))
            )}
          </section>
        </div>
      )}
    </div>
  );
}
