import { useEffect, useState } from 'react';
import { ArrowLeft, PlayCircle } from 'lucide-react';
import { membrosApi, type CursoCard } from '../api-consultoria';
import { CardCurso } from './Vitrine';

export function PaginaCategoria({
  slug,
  filtro,
  onTrocarFiltro,
  onNavegar,
}: {
  slug: string;
  filtro: 'todos' | 'disponiveis';
  onTrocarFiltro: (f: 'todos' | 'disponiveis') => void;
  onNavegar: (caminho: string, replace?: boolean) => void;
}) {
  const [nome, setNome] = useState('');
  const [cursos, setCursos] = useState<CursoCard[]>([]);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    let ativo = true;
    setCarregando(true);
    membrosApi
      .categoria(slug, filtro)
      .then((res) => {
        if (!ativo) return;
        setNome(res.categoria.nome);
        setCursos(res.cursos);
      })
      .catch(() => {
        if (ativo) onNavegar('/clientes', true);
      })
      .finally(() => { if (ativo) setCarregando(false); });
    return () => { ativo = false; };
  }, [slug, filtro, onNavegar]);

  function abrirCurso(curso: CursoCard) {
    if (curso.bloqueado) {
      onNavegar('/clientes', true);
      return;
    }
    onNavegar(`/clientes/cursos/${curso.slug}`);
  }

  return (
    <div className="sl-palco k-pagina">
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

        <button
          type="button"
          className="k-migalha"
          onClick={() => onNavegar('/clientes')}
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Voltar ao início
        </button>
      </div>

      <section className="k-grupo">
        <div className="sl-cab mb-4">
          <h1 className="sl-cab-titulo !text-[22px]">{nome || 'Categoria'}</h1>
          {!carregando && (
            <span className="k-pilula" data-sem-ponto="true">
              {cursos.length === 1 ? '1 conteúdo' : `${cursos.length} conteúdos`}
            </span>
          )}
        </div>

        {carregando ? (
          <div className="py-12 text-center text-sm text-[var(--sl-suave)]">Carregando…</div>
        ) : cursos.length === 0 ? (
          <div className="k-vazio">
            <PlayCircle className="w-10 h-10" strokeWidth={1.4} />
            <b>Nenhum conteúdo encontrado nesta categoria</b>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {cursos.map((curso) => (
              <CardCurso key={curso.id} curso={curso} onAbrir={abrirCurso} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
