import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Lock, Play, PlayCircle } from 'lucide-react';
import { membrosApi, type CursoCard, type VitrineResposta } from '../api-consultoria';
import { formatarDuracaoTotal } from '../format';

export function CardCurso({ curso, onAbrir }: { curso: CursoCard; onAbrir: (c: CursoCard) => void }) {
  return (
    <button
      type="button"
      onClick={() => onAbrir(curso)}
      className="group text-left bg-[var(--sl-interno)] rounded-[22px] overflow-hidden border border-[var(--sl-linha)] flex flex-col transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_14px_30px_-18px_rgba(0,0,0,0.28)] cursor-pointer w-full"
    >
      <div className="relative aspect-[2/1] w-full overflow-hidden bg-[var(--sl-cafe)]">
        {curso.thumbnail_url ? (
          <img
            src={curso.thumbnail_url}
            alt={curso.titulo}
            loading="lazy"
            className={`w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03] ${
              curso.bloqueado ? 'opacity-65 grayscale-[25%]' : ''
            }`}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[var(--sl-cafe)] to-[var(--sl-cafe-2)] text-[#f1effa]/70">
            <PlayCircle className="w-10 h-10 opacity-75" strokeWidth={1.4} />
          </div>
        )}

        {curso.bloqueado && (
          <span
            aria-label="Conteúdo bloqueado"
            className="absolute top-3 right-3 w-8 h-8 rounded-full bg-white text-[#16181d] shadow-md flex items-center justify-center"
          >
            <Lock className="w-3.5 h-3.5" strokeWidth={2.2} />
          </span>
        )}

        {!curso.bloqueado && curso.total_aulas > 0 && (
          <div className="absolute left-0 right-0 bottom-0 h-1 bg-black/25">
            <div
              className="h-full transition-all duration-300"
              style={{
                width: `${curso.progresso_pct}%`,
                backgroundColor: curso.progresso_pct >= 100 ? 'var(--sl-ok)' : 'var(--sl-acento)',
              }}
            />
          </div>
        )}
      </div>

      <div className="p-4 flex-1 flex flex-col">
        <h3 className="text-[15px] font-medium leading-snug tracking-[-0.015em] text-[var(--sl-tinta)] line-clamp-2">
          {curso.titulo}
        </h3>
        {curso.descricao && (
          <p className="mt-1.5 text-[12.5px] leading-relaxed text-[var(--sl-suave)] line-clamp-2">
            {curso.descricao}
          </p>
        )}
        <div className="mt-auto pt-3 flex items-center justify-between gap-2 text-[11.5px] text-[var(--sl-suave)] tabular-nums">
          <span>
            {curso.total_aulas === 1 ? '1 conteúdo' : `${curso.total_aulas} conteúdos`}
            {curso.duracao_total_seg > 0 ? ` · ${formatarDuracaoTotal(curso.duracao_total_seg)}` : ''}
          </span>
          {!curso.bloqueado && curso.progresso_pct > 0 && (
            <span
              className="font-medium"
              style={{ color: curso.progresso_pct >= 100 ? 'var(--sl-ok)' : 'var(--sl-acento)' }}
            >
              {curso.progresso_pct}%
            </span>
          )}
        </div>
      </div>
    </button>
  );
}

function CarrosselCategoria({
  nome,
  slug,
  cursos,
  onAbrirCategoria,
  onAbrirCurso,
}: {
  nome: string;
  slug: string;
  cursos: CursoCard[];
  onAbrirCategoria: (slug: string) => void;
  onAbrirCurso: (c: CursoCard) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  function rolar(dir: -1 | 1) {
    const el = ref.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(300, el.clientWidth * 0.8), behavior: 'smooth' });
  }

  return (
    <section className="k-grupo">
      <div className="sl-cab mb-4">
        <h2 className="sl-cab-titulo">{nome}</h2>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onAbrirCategoria(slug)}
            className="k-chip !h-8 !px-3 !text-[12.5px]"
          >
            Ver todos <span>{cursos.length}</span>
          </button>
          {cursos.length > 3 && (
            <>
              <button
                type="button"
                onClick={() => rolar(-1)}
                aria-label="Anterior"
                className="w-8 h-8 rounded-full bg-[var(--sl-interno)] text-[var(--sl-tinta)] grid place-items-center cursor-pointer hover:opacity-80 transition"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => rolar(1)}
                aria-label="Próximo"
                className="w-8 h-8 rounded-full bg-[var(--sl-interno)] text-[var(--sl-tinta)] grid place-items-center cursor-pointer hover:opacity-80 transition"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </>
          )}
        </div>
      </div>

      <div
        ref={ref}
        className="flex gap-3.5 overflow-x-auto snap-x snap-mandatory pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {cursos.map((curso) => (
          <div
            key={curso.id}
            className="snap-start shrink-0 w-[270px] sm:w-[290px] lg:w-[calc((100%-42px)/4)] flex"
          >
            <CardCurso curso={curso} onAbrir={onAbrirCurso} />
          </div>
        ))}
      </div>
    </section>
  );
}

export function PaginaVitrine({
  filtro,
  onTrocarFiltro,
  onNavegar,
}: {
  filtro: 'todos' | 'disponiveis';
  onTrocarFiltro: (f: 'todos' | 'disponiveis') => void;
  onNavegar: (caminho: string, replace?: boolean) => void;
}) {
  const [dados, setDados] = useState<VitrineResposta | null>(null);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    let ativo = true;
    setCarregando(true);
    membrosApi
      .vitrine(filtro)
      .then((res) => { if (ativo) setDados(res); })
      .catch(() => { if (ativo) setDados({ filtro, continuar: null, categorias: [] }); })
      .finally(() => { if (ativo) setCarregando(false); });
    return () => { ativo = false; };
  }, [filtro]);

  function abrirCurso(curso: CursoCard) {
    // Regra aprovada: clicar em curso bloqueado redireciona silenciosamente para /clientes.
    if (curso.bloqueado) {
      onNavegar('/clientes', true);
      return;
    }
    onNavegar(`/clientes/cursos/${curso.slug}`);
  }

  return (
    <div className="sl-palco k-pagina">
      {/* Chips Início / Disponíveis */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="k-abas" role="tablist" aria-label="Filtro de conteúdos">
          <button
            type="button"
            role="tab"
            aria-selected={filtro === 'todos'}
            data-ativo={filtro === 'todos' ? 'true' : 'false'}
            onClick={() => onTrocarFiltro('todos')}
          >
            Início
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filtro === 'disponiveis'}
            data-ativo={filtro === 'disponiveis' ? 'true' : 'false'}
            onClick={() => onTrocarFiltro('disponiveis')}
          >
            Disponíveis
          </button>
        </div>
      </div>

      {/* Hero "Continuar assistindo" (card café/escuro no estilo Radar) */}
      {dados?.continuar && (
        <section className="sl-card sl-tribuna !p-6 sm:!p-7">
          <div className="flex flex-col md:flex-row md:items-center gap-6">
            <div className="flex-1 min-w-0">
              <div className="inline-flex items-center gap-2 text-[12px] px-3 py-1 rounded-full bg-white/10 text-[#f1effa]/85">
                <span className="sl-sessao" />
                Continuar assistindo
              </div>
              <h1 className="mt-3 text-[24px] sm:text-[30px] font-medium tracking-[-0.03em] leading-tight text-white">
                {dados.continuar.curso_titulo}
              </h1>
              <p className="mt-1.5 text-[14px] text-[#eeecfa]/70 truncate">
                {dados.continuar.aula_titulo}
              </p>
              <div className="mt-4 max-w-md flex items-center gap-3">
                <div className="flex-1 h-1.5 rounded-full bg-white/15 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{ width: `${dados.continuar.progresso_pct}%`, backgroundColor: 'var(--sl-acento)' }}
                  />
                </div>
                <span className="text-[12.5px] font-medium text-[#f1effa]/80 tabular-nums">
                  {dados.continuar.progresso_pct}%
                </span>
              </div>
              <div className="mt-5">
                <button
                  type="button"
                  onClick={() => {
                    const c = dados.continuar!;
                    const qs = c.posicao_seg > 0 ? `?t=${c.posicao_seg}` : '';
                    onNavegar(`/clientes/cursos/${c.curso_slug}/aulas/${c.aula_slug}${qs}`);
                  }}
                  className="sl-btn-escuro"
                >
                  <Play className="w-4 h-4 fill-current" />
                  Continuar aula
                </button>
              </div>
            </div>

            {dados.continuar.thumbnail_url && (
              <div className="hidden md:block w-[280px] aspect-[2/1] rounded-[18px] overflow-hidden ring-1 ring-white/15 shrink-0 shadow-2xl">
                <img
                  src={dados.continuar.thumbnail_url}
                  alt={dados.continuar.curso_titulo}
                  className="w-full h-full object-cover"
                />
              </div>
            )}
          </div>
        </section>
      )}

      {carregando ? (
        <div className="k-grupo py-16 text-center text-sm text-[var(--sl-suave)]">
          Carregando conteúdos…
        </div>
      ) : !dados || dados.categorias.length === 0 ? (
        <div className="k-grupo">
          <div className="k-vazio">
            <PlayCircle className="w-10 h-10" strokeWidth={1.4} />
            <b>Nenhum conteúdo disponível ainda</b>
            <p>Quando a equipe liberar seus treinamentos, eles aparecerão aqui.</p>
          </div>
        </div>
      ) : (
        dados.categorias.map((cat) => (
          <CarrosselCategoria
            key={cat.id}
            nome={cat.nome}
            slug={cat.slug}
            cursos={cat.cursos}
            onAbrirCategoria={(s) => onNavegar(`/clientes/categorias/${s}`)}
            onAbrirCurso={abrirCurso}
          />
        ))
      )}
    </div>
  );
}
