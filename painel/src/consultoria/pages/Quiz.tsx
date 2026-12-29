import { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, ClipboardCheck, XCircle } from 'lucide-react';
import {
  ErroApi,
  membrosApi,
  type QuizDetalhe,
  type QuizRespostaEnvio,
} from '../api-consultoria';

export function PaginaQuiz({
  quizId,
  onNavegar,
}: {
  quizId: number;
  onNavegar: (caminho: string, replace?: boolean) => void;
}) {
  const [dados, setDados] = useState<QuizDetalhe | null>(null);
  const [respostas, setRespostas] = useState<Record<string, number>>({});
  const [resultado, setResultado] = useState<QuizRespostaEnvio | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    setCarregando(true);
    setResultado(null);
    setRespostas({});
    membrosApi
      .quiz(quizId)
      .then(setDados)
      .catch((err) => {
        if (err instanceof ErroApi && (err.status === 403 || err.status === 404)) {
          onNavegar('/clientes', true);
        }
      })
      .finally(() => setCarregando(false));
  }, [quizId, onNavegar]);

  async function enviar() {
    if (!dados) return;
    setErro(null);
    setEnviando(true);
    try {
      const res = await membrosApi.responderQuiz(quizId, respostas);
      setResultado(res);
      setDados((prev) =>
        prev ? { ...prev, tentativas: [res.tentativa, ...prev.tentativas].slice(0, 10) } : prev,
      );
    } catch (err) {
      setErro(err instanceof ErroApi ? err.message : 'Não foi possível enviar o quiz.');
    } finally {
      setEnviando(false);
    }
  }

  if (carregando || !dados) {
    return (
      <div className="sl-palco k-pagina">
        <div className="k-grupo py-12 text-center text-sm text-[var(--sl-suave)]">
          Carregando quiz…
        </div>
      </div>
    );
  }

  const { quiz, perguntas, tentativas } = dados;
  const todasRespondidas = perguntas.length > 0 && perguntas.every((p) => respostas[String(p.id)] !== undefined);

  return (
    <div className="sl-palco k-pagina max-w-3xl">
      <div className="flex items-center gap-2">
        <button
          type="button"
          className="k-migalha"
          onClick={() => onNavegar(`/clientes/cursos/${quiz.curso_slug}`)}
        >
          <ArrowLeft className="w-3.5 h-3.5" /> {quiz.curso_titulo}
        </button>
      </div>

      <div className="k-grupo">
        <div className="flex items-start gap-3">
          <span className="sl-cab-icone"><ClipboardCheck className="w-4 h-4" /></span>
          <div>
            <h1 className="!m-0 !text-[20px]">{quiz.titulo}</h1>
            {quiz.descricao && <p className="text-[13px] text-[var(--sl-suave)] mt-1 mb-0">{quiz.descricao}</p>}
            <p className="text-[12px] text-[var(--sl-suave)] mt-2 mb-0">
              Nota mínima para aprovação: <strong>{quiz.nota_minima}%</strong> · {perguntas.length} {perguntas.length === 1 ? 'pergunta' : 'perguntas'}
            </p>
          </div>
        </div>
      </div>

      {resultado && (
        <div
          className={`k-grupo flex items-center gap-3 ${
            resultado.tentativa.aprovado ? 'border-emerald-300 bg-emerald-50/40' : 'border-amber-300 bg-amber-50/40'
          }`}
        >
          {resultado.tentativa.aprovado ? (
            <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
          ) : (
            <XCircle className="w-6 h-6 text-amber-600 shrink-0" />
          )}
          <div>
            <div className="text-[15px] font-semibold text-[var(--sl-tinta)]">
              {resultado.tentativa.aprovado ? 'Parabéns! Você foi aprovado.' : 'Ainda não atingiu a nota mínima.'}
            </div>
            <div className="text-[13px] text-[var(--sl-suave)]">
              Você acertou {resultado.tentativa.acertos} de {resultado.tentativa.total_perguntas} ({resultado.tentativa.nota_pct}%).
            </div>
          </div>
        </div>
      )}

      {perguntas.length === 0 ? (
        <div className="k-grupo py-8 text-center text-sm text-[var(--sl-suave)]">
          Este quiz ainda não possui perguntas cadastradas.
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {perguntas.map((p, idx) => {
            const det = resultado?.detalhamento.find((d) => d.pergunta_id === p.id);
            return (
              <div key={p.id} className="k-grupo flex flex-col gap-3">
                <div className="text-[14px] font-semibold text-[var(--sl-tinta)]">
                  {idx + 1}. {p.enunciado}
                </div>
                <div className="flex flex-col gap-2">
                  {p.opcoes.map((op, opIdx) => {
                    const marcada = respostas[String(p.id)] === opIdx;
                    const ehCorreta = det && det.correta_indice === opIdx;
                    const ehErrada = det && marcada && !det.acertou;
                    return (
                      <label
                        key={opIdx}
                        className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-[13px] cursor-pointer transition ${
                          ehCorreta
                            ? 'border-emerald-500 bg-emerald-50/60'
                            : ehErrada
                              ? 'border-red-400 bg-red-50/60'
                              : marcada
                                ? 'border-[var(--sl-cafe)] bg-[var(--sl-hover)]'
                                : 'border-[var(--sl-linha)] hover:bg-[var(--sl-hover)]'
                        }`}
                      >
                        <input
                          type="radio"
                          name={`q-${p.id}`}
                          checked={marcada}
                          onChange={() => {
                            if (resultado) return;
                            setRespostas((prev) => ({ ...prev, [String(p.id)]: opIdx }));
                          }}
                          disabled={Boolean(resultado)}
                        />
                        <span className="flex-1">{op}</span>
                      </label>
                    );
                  })}
                </div>
                {det?.explicacao && (
                  <div className="text-[12px] text-[var(--sl-suave)] bg-[var(--sl-hover)] rounded-lg px-3 py-2">
                    <strong>Explicação:</strong> {det.explicacao}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {erro && <div className="k-auth-erro">{erro}</div>}

      <div className="flex justify-end gap-2">
        {resultado ? (
          <button
            type="button"
            className="k-botao k-botao-escuro"
            onClick={() => {
              setResultado(null);
              setRespostas({});
            }}
          >
            Tentar novamente
          </button>
        ) : (
          <button
            type="button"
            disabled={!todasRespondidas || enviando}
            onClick={enviar}
            className="k-botao k-botao-escuro"
          >
            {enviando ? 'Enviando…' : 'Enviar respostas'}
          </button>
        )}
      </div>

      {tentativas.length > 0 && (
        <div className="k-grupo">
          <h3 className="!m-0 !text-[14px] font-semibold mb-2">Histórico de tentativas</h3>
          <div className="flex flex-col gap-1.5 text-[13px]">
            {tentativas.map((t) => (
              <div key={t.id} className="flex items-center justify-between py-1 border-b border-[var(--sl-linha)] last:border-0">
                <span>
                  {t.acertos}/{t.total_perguntas} ({t.nota_pct}%) · {t.aprovado ? 'Aprovado' : 'Não aprovado'}
                </span>
                <span className="text-[12px] text-[var(--sl-suave)]">
                  {new Date(t.criado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
