import { useEffect, useState } from 'react';
import { Award, Medal, Trophy } from 'lucide-react';
import { Avatar } from '../../components/Avatar';
import { membrosApi, type RankingResposta } from '../api-consultoria';

const LABELS_REGRAS: Record<string, string> = {
  aula_concluida: 'Aula concluída',
  comentario: 'Comentário em aula',
  post_comunidade: 'Publicação na comunidade',
  quiz_aprovado: 'Quiz aprovado',
  certificado: 'Certificado emitido',
};

export function PaginaRanking() {
  const [turmaId, setTurmaId] = useState<number | null>(null);
  const [dados, setDados] = useState<RankingResposta | null>(null);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    setCarregando(true);
    membrosApi
      .ranking(turmaId)
      .then(setDados)
      .catch(() => {})
      .finally(() => setCarregando(false));
  }, [turmaId]);

  const xpAtual = dados?.meu.xp_total || 0;
  const nivelAtual = dados?.meu.nivel || 1;
  const progressoNivel = xpAtual % 200;
  const pctNivel = Math.round((progressoNivel / 200) * 100);

  return (
    <div className="sl-palco k-pagina">
      <div className="sl-cab">
        <div className="sl-cab-esq">
          <span className="sl-cab-icone"><Trophy className="w-4 h-4" /></span>
          <div>
            <h1>Ranking & XP</h1>
            <p className="text-[13px] text-[var(--sl-suave)]">
              Acompanhe sua evolução e compare seu progresso dentro das suas turmas.
            </p>
          </div>
        </div>
      </div>

      {dados && (
        <div className="k-grupo flex flex-col md:flex-row md:items-center gap-5">
          <div className="flex items-center gap-3.5">
            <div className="w-14 h-14 rounded-2xl bg-[var(--sl-cafe)] text-[#f1effa] grid place-items-center shrink-0">
              <Award className="w-7 h-7" />
            </div>
            <div>
              <div className="text-[12px] text-[var(--sl-suave)]">Seu nível</div>
              <div className="text-[22px] font-semibold text-[var(--sl-tinta)] leading-tight">
                Nível {nivelAtual}
              </div>
              <div className="text-[12.5px] text-[var(--sl-suave)] tabular-nums">
                {xpAtual} XP total
                {dados.meu.posicao ? ` · #${dados.meu.posicao} no ranking` : ''}
              </div>
            </div>
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between text-[12px] text-[var(--sl-suave)] mb-1.5">
              <span>Progresso para o Nível {nivelAtual + 1}</span>
              <span className="tabular-nums">{progressoNivel} / 200 XP</span>
            </div>
            <div className="h-2.5 rounded-full bg-[var(--sl-interno)] overflow-hidden">
              <div
                className="h-full rounded-full transition-all"
                style={{ width: `${pctNivel}%`, backgroundColor: 'var(--sl-acento)' }}
              />
            </div>
          </div>
        </div>
      )}

      {dados && dados.turmas.length > 0 && (
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setTurmaId(null)}
            className={`k-chip cursor-pointer ${turmaId === null ? 'bg-[var(--sl-cafe)] text-[#f1effa] border-transparent' : ''}`}
          >
            Todas as minhas turmas
          </button>
          {dados.turmas.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTurmaId(t.id)}
              className={`k-chip cursor-pointer ${turmaId === t.id ? 'bg-[var(--sl-cafe)] text-[#f1effa] border-transparent' : ''}`}
            >
              {t.nome}
            </button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_280px] gap-4 items-start">
        <div className="k-grupo">
          {carregando ? (
            <div className="py-12 text-center text-sm text-[var(--sl-suave)]">Carregando ranking…</div>
          ) : !dados || dados.ranking.length === 0 ? (
            <div className="py-12 text-center text-sm text-[var(--sl-suave)]">
              Ainda não há participantes nesta turma.
            </div>
          ) : (
            <div className="flex flex-col divide-y divide-[var(--sl-linha)]">
              {dados.ranking.map((item) => (
                <div
                  key={item.membro_id}
                  className={`flex items-center gap-3 py-3 px-2 -mx-2 rounded-xl ${item.eu ? 'bg-[var(--sl-interno)]' : ''}`}
                >
                  <div className="w-8 text-center font-semibold text-[14px] tabular-nums shrink-0 text-[var(--sl-suave)]">
                    {item.posicao <= 3 ? (
                      <Medal
                        className="w-5 h-5 mx-auto"
                        style={{
                          color: item.posicao === 1 ? '#d97706' : item.posicao === 2 ? '#64748b' : '#b45309',
                        }}
                      />
                    ) : (
                      `#${item.posicao}`
                    )}
                  </div>
                  <Avatar nome={item.nome} foto={item.foto || undefined} tamanho={36} />
                  <div className="flex-1 min-w-0">
                    <div className="text-[14px] font-medium text-[var(--sl-tinta)] truncate">
                      {item.nome} {item.eu && <span className="k-pilula ml-1 !py-0 !text-[10px]" data-sem-ponto="true">Você</span>}
                    </div>
                    <div className="text-[12px] text-[var(--sl-suave)]">Nível {item.nivel}</div>
                  </div>
                  <div className="text-[15px] font-semibold tabular-nums text-[var(--sl-tinta)] shrink-0">
                    {item.xp_total} XP
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <aside className="k-grupo flex flex-col gap-2.5">
          <h2 className="!m-0 !text-[15px] font-semibold text-[var(--sl-tinta)]">Como ganhar XP</h2>
          {Object.entries(dados?.regras || {
            aula_concluida: 10,
            comentario: 5,
            post_comunidade: 10,
            quiz_aprovado: 50,
            certificado: 100,
          }).map(([k, v]) => (
            <div key={k} className="flex items-center justify-between text-[13px] py-1 border-b border-[var(--sl-linha)] last:border-0">
              <span className="text-[var(--sl-suave)]">{LABELS_REGRAS[k] || k}</span>
              <span className="font-semibold tabular-nums text-[var(--sl-tinta)]">+{v} XP</span>
            </div>
          ))}
        </aside>
      </div>
    </div>
  );
}
