import { useEffect, useState, type FormEvent } from 'react';
import {
  Bookmark,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  FileText,
  Layers,
  MessageSquare,
  Play,
  Search,
} from 'lucide-react';
import { membrosApi, type BuscaResposta } from '../api-consultoria';
import { formatarDuracaoCurta } from '../format';

type TipoFiltro = 'todos' | 'cursos' | 'modulos' | 'aulas' | 'favoritos';

const FACETAS: Array<{ id: TipoFiltro; rotulo: string }> = [
  { id: 'todos', rotulo: 'Todos' },
  { id: 'cursos', rotulo: 'Cursos' },
  { id: 'modulos', rotulo: 'Módulos' },
  { id: 'aulas', rotulo: 'Aulas' },
  { id: 'favoritos', rotulo: 'Favoritos' },
];

export function PaginaBusca({
  queryInicial,
  tipoInicial,
  paginaInicial,
  onNavegar,
}: {
  queryInicial: string;
  tipoInicial: TipoFiltro;
  paginaInicial: number;
  onNavegar: (caminho: string, replace?: boolean) => void;
}) {
  const [termo, setTermo] = useState(queryInicial);
  const [dados, setDados] = useState<BuscaResposta | null>(null);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    setTermo(queryInicial);
  }, [queryInicial]);

  useEffect(() => {
    let ativo = true;
    setCarregando(true);
    membrosApi
      .buscar({ q: queryInicial, tipo: tipoInicial, pagina: paginaInicial })
      .then((res) => { if (ativo) setDados(res); })
      .catch(() => { if (ativo) setDados(null); })
      .finally(() => { if (ativo) setCarregando(false); });
    return () => { ativo = false; };
  }, [queryInicial, tipoInicial, paginaInicial]);

  function irBusca(q: string, tipo: TipoFiltro, pagina = 1) {
    const qs = new URLSearchParams();
    if (q.trim()) qs.set('q', q.trim());
    if (tipo !== 'todos') qs.set('tipo', tipo);
    if (pagina > 1) qs.set('pagina', String(pagina));
    const s = qs.toString();
    onNavegar(`/clientes/busca${s ? `?${s}` : ''}`);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    irBusca(termo, tipoInicial === 'favoritos' && termo.trim() ? 'todos' : tipoInicial, 1);
  }

  const ehFavoritos = tipoInicial === 'favoritos' && !queryInicial;

  return (
    <div className="sl-palco k-pagina">
      <header className="k-topo">
        <div>
          <h1 className="k-titulo">{ehFavoritos ? 'Favoritos' : 'Buscar conteúdos'}</h1>
        </div>
      </header>

      <form onSubmit={submit} className="k-grupo !py-3 !px-4 flex items-center gap-3 flex-wrap">
        <div className="k-busca !flex-1 !max-w-none !min-w-[220px]">
          <Search className="w-4 h-4 shrink-0" />
          <input
            placeholder="Pesquisar cursos, módulos, aulas, anexos ou falas dos vídeos…"
            value={termo}
            onChange={(e) => setTermo(e.target.value)}
          />
        </div>
        <button type="submit" className="k-botao k-botao-escuro">
          Buscar
        </button>
      </form>

      <div className="k-grade k-g-lateral">
        {/* Facetas laterais */}
        <aside className="k-lateral">
          <div className="k-lateral-grupo">Filtrar por</div>
          {FACETAS.map((f) => (
            <button
              key={f.id}
              type="button"
              data-ativo={tipoInicial === f.id ? 'true' : 'false'}
              onClick={() => irBusca(queryInicial, f.id, 1)}
            >
              {f.id === 'favoritos' && <Bookmark className="w-3.5 h-3.5" />}
              {f.rotulo}
              <span>{dados?.contagens[f.id] ?? 0}</span>
            </button>
          ))}
        </aside>

        {/* Resultados */}
        <section className="k-grupo space-y-3">
          {carregando ? (
            <div className="k-vazio">Buscando…</div>
          ) : !dados || dados.itens.length === 0 ? (
            <div className="k-vazio">
              {ehFavoritos ? (
                <>
                  <Bookmark className="w-9 h-9" strokeWidth={1.4} />
                  <b>Você ainda não favoritou nenhuma aula</b>
                  <p>Clique no ícone de marcador dentro de uma aula para salvá-la aqui.</p>
                </>
              ) : (
                <>
                  <Search className="w-9 h-9" strokeWidth={1.4} />
                  <b>Nenhum resultado encontrado</b>
                  <p>Tente outro termo ou mude o filtro ao lado.</p>
                </>
              )}
            </div>
          ) : (
            <>
              <div className="text-[12.5px] text-[var(--sl-suave)] px-1 tabular-nums">
                {dados.total} resultado(s) encontrado(s)
                {dados.q ? ` para "${dados.q}"` : ''}
              </div>

              <div className="space-y-2.5">
                {dados.itens.map((item) => (
                  <article
                    key={`${item.tipo}-${item.id}`}
                    className="bg-[var(--sl-interno)] rounded-[20px] p-4 space-y-2.5 hover:shadow-[0_10px_24px_-18px_rgba(0,0,0,0.22)] transition"
                  >
                    <button
                      type="button"
                      onClick={() => onNavegar(item.url)}
                      className="w-full flex items-start gap-3 text-left cursor-pointer"
                    >
                      <span className="w-9 h-9 rounded-full bg-[var(--sl-icone)] grid place-items-center shrink-0 mt-0.5">
                        {item.tipo === 'curso' ? (
                          <BookOpen className="w-4 h-4" />
                        ) : item.tipo === 'modulo' ? (
                          <Layers className="w-4 h-4" />
                        ) : item.subtipo === 'video' ? (
                          <Play className="w-4 h-4 ml-0.5" />
                        ) : (
                          <FileText className="w-4 h-4" />
                        )}
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="text-[12px] text-[var(--sl-suave)] truncate">
                          {item.breadcrumb}
                        </div>
                        <h3 className="text-[15.5px] font-medium text-[var(--sl-tinta)] mt-0.5">
                          {item.titulo}
                        </h3>
                        {item.descricao && (
                          <p className="text-[13px] text-[var(--sl-suave)] mt-1 line-clamp-2">
                            {item.descricao}
                          </p>
                        )}
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-[11.5px] text-[var(--sl-suave)] tabular-nums">
                          <span className="k-pilula" data-sem-ponto="true">
                            {item.tipo === 'curso' ? 'Curso' : item.tipo === 'modulo' ? 'Módulo' : item.subtipo === 'video' ? 'Vídeo' : 'Texto'}
                          </span>
                          {item.duracao_seg ? <span>{formatarDuracaoCurta(item.duracao_seg)}</span> : null}
                          {item.total_comentarios ? (
                            <span className="inline-flex items-center gap-1">
                              <MessageSquare className="w-3 h-3" /> {item.total_comentarios}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </button>

                    {/* Deep-links de transcrição */}
                    {item.trechos.length > 0 && (
                      <div className="pt-2 border-t border-[var(--sl-linha)] space-y-1.5 pl-12">
                        {item.trechos.map((tr, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => onNavegar(`${item.url}?t=${tr.inicio_seg}`)}
                            className="w-full flex items-start gap-2.5 text-left px-2.5 py-1.5 rounded-[12px] bg-[var(--k-campo)] hover:opacity-85 cursor-pointer transition text-[12.5px]"
                          >
                            <span
                              className="font-semibold tabular-nums shrink-0"
                              style={{ color: 'var(--sl-acento)' }}
                            >
                              {formatarDuracaoCurta(tr.inicio_seg) || '0:00'} →
                            </span>
                            <span className="text-[var(--sl-tinta)] line-clamp-2">{tr.texto}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </article>
                ))}
              </div>

              {dados.total_paginas > 1 && (
                <div className="flex items-center justify-between pt-2">
                  <button
                    type="button"
                    className="k-botao"
                    disabled={dados.pagina <= 1}
                    onClick={() => irBusca(queryInicial, tipoInicial, dados.pagina - 1)}
                  >
                    <ChevronLeft className="w-4 h-4" /> Anterior
                  </button>
                  <span className="text-[13px] text-[var(--sl-suave)] tabular-nums">
                    Página {dados.pagina} de {dados.total_paginas}
                  </span>
                  <button
                    type="button"
                    className="k-botao"
                    disabled={dados.pagina >= dados.total_paginas}
                    onClick={() => irBusca(queryInicial, tipoInicial, dados.pagina + 1)}
                  >
                    Próxima <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
