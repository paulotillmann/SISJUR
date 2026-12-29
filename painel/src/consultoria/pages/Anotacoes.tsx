import { useEffect, useState } from 'react';
import { Clock, NotebookPen, Play, Trash2 } from 'lucide-react';
import { membrosApi, type AnotacaoMembro } from '../api-consultoria';
import { formatarDuracaoCurta } from '../format';

export function PaginaAnotacoes({
  onNavegar,
}: {
  onNavegar: (caminho: string) => void;
}) {
  const [anotacoes, setAnotacoes] = useState<AnotacaoMembro[]>([]);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    setCarregando(true);
    membrosApi
      .anotacoes()
      .then((res) => setAnotacoes(res.anotacoes))
      .catch(() => {})
      .finally(() => setCarregando(false));
  }, []);

  async function excluir(id: number) {
    try {
      await membrosApi.excluirAnotacao(id);
      setAnotacoes((prev) => prev.filter((a) => a.id !== id));
    } catch {
      // silencioso
    }
  }

  return (
    <div className="sl-palco k-pagina">
      <div className="sl-cab">
        <div className="sl-cab-esq">
          <span className="sl-cab-icone"><NotebookPen className="w-4 h-4" /></span>
          <div>
            <h1>Minhas anotações</h1>
            <p className="text-[13px] text-[var(--sl-suave)]">
              Suas notas pessoais das aulas (visíveis apenas para você).
            </p>
          </div>
        </div>
      </div>

      {carregando ? (
        <div className="k-grupo py-12 text-center text-sm text-[var(--sl-suave)]">
          Carregando anotações…
        </div>
      ) : anotacoes.length === 0 ? (
        <div className="k-grupo py-12 text-center text-sm text-[var(--sl-suave)]">
          Você ainda não criou nenhuma anotação. Abra uma aula para registrar seus pontos principais.
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {anotacoes.map((an) => {
            const url = `/clientes/cursos/${an.curso_slug}/aulas/${an.aula_slug}${
              an.timestamp_seg && an.timestamp_seg > 0 ? `?t=${an.timestamp_seg}` : ''
            }`;
            return (
              <div key={an.id} className="k-grupo flex flex-col gap-2">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[12px] text-[var(--sl-suave)]">{an.curso_titulo}</div>
                    <button
                      type="button"
                      onClick={() => onNavegar(url)}
                      className="text-[14px] font-semibold text-[var(--sl-tinta)] hover:underline text-left cursor-pointer"
                    >
                      {an.aula_titulo}
                    </button>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {an.timestamp_seg !== null && an.timestamp_seg > 0 && (
                      <button
                        type="button"
                        onClick={() => onNavegar(url)}
                        className="k-pilula inline-flex items-center gap-1 cursor-pointer hover:opacity-80"
                        data-sem-ponto="true"
                      >
                        <Play className="w-3 h-3" /> {formatarDuracaoCurta(an.timestamp_seg)}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => excluir(an.id)}
                      className="k-botao !p-1.5 text-[var(--sl-suave)] hover:text-red-600"
                      title="Excluir anotação"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <p className="text-[14px] leading-relaxed whitespace-pre-wrap text-[var(--sl-tinta)] m-0">
                  {an.texto}
                </p>
                <div className="text-[11px] text-[var(--sl-suave)] flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  {new Date(an.atualizado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
