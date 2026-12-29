import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  Clock,
  FileText,
  Layers,
  Lock,
  Play,
  PlayCircle,
} from 'lucide-react';
import { ehErroBloqueado, membrosApi, type CursoDetalheResposta, type QuizResumo } from '../api-consultoria';
import { formatarDuracaoCurta, formatarDuracaoTotal } from '../format';

export function PaginaCurso({
  slug,
  onNavegar,
}: {
  slug: string;
  onNavegar: (caminho: string, replace?: boolean) => void;
}) {
  const [dados, setDados] = useState<CursoDetalheResposta | null>(null);
  const [quizzes, setQuizzes] = useState<QuizResumo[]>([]);
  const [abertos, setAbertos] = useState<Set<number>>(new Set());
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    let ativo = true;
    setCarregando(true);
    membrosApi
      .curso(slug)
      .then((res) => {
        if (!ativo) return;
        // Regra igual ao Memberkit: curso com 1 aula publicada abre direto o player.
        if (res.redirect_aula_slug) {
          onNavegar(`/clientes/cursos/${res.curso.slug}/aulas/${res.redirect_aula_slug}`, true);
          return;
        }
        setDados(res);
        // Abre por padrão o módulo da próxima aula não concluída (ou o primeiro módulo).
        const proxSlug = res.proxima_aula_slug;
        const modAlvo = res.modulos.find((m) => m.aulas.some((a) => a.slug === proxSlug)) || res.modulos[0];
        if (modAlvo) setAbertos(new Set([modAlvo.id]));
        membrosApi.quizzesDoCurso(slug).then((qr) => { if (ativo) setQuizzes(qr.quizzes); }).catch(() => {});
      })
      .catch((err) => {
        if (!ativo) return;
        if (ehErroBloqueado(err) || err) {
          // Redirecionamento silencioso para /clientes
          onNavegar('/clientes', true);
        }
      })
      .finally(() => { if (ativo) setCarregando(false); });
    return () => { ativo = false; };
  }, [slug, onNavegar]);

  function toggleModulo(id: number) {
    setAbertos((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  if (carregando || !dados) {
    return (
      <div className="sl-palco k-pagina">
        <div className="k-grupo py-16 text-center text-sm text-[var(--sl-suave)]">
          Carregando curso…
        </div>
      </div>
    );
  }

  const labelBotao =
    dados.progresso_pct >= 100
      ? 'Rever curso'
      : dados.aulas_concluidas > 0
        ? 'Continuar'
        : 'Começar agora';

  return (
    <div className="sl-palco k-pagina">
      <div className="flex items-center gap-2">
        <button type="button" className="k-migalha" onClick={() => onNavegar('/clientes')}>
          <ArrowLeft className="w-3.5 h-3.5" /> Conteúdos
        </button>
        <span className="text-[var(--sl-suave)] text-xs">/</span>
        <button
          type="button"
          className="k-migalha"
          onClick={() => onNavegar(`/clientes/categorias/${dados.curso.categoria.slug}`)}
        >
          {dados.curso.categoria.nome}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)] gap-4 items-start">
        {/* Coluna esquerda (sticky) */}
        <aside className="k-grupo lg:sticky lg:top-20 flex flex-col gap-4">
          <div className="aspect-[2/1] w-full rounded-[20px] overflow-hidden bg-[var(--sl-cafe)]">
            {dados.curso.thumbnail_url ? (
              <img
                src={dados.curso.thumbnail_url}
                alt={dados.curso.titulo}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[var(--sl-cafe)] to-[var(--sl-cafe-2)] text-[#f1effa]/70">
                <PlayCircle className="w-12 h-12 opacity-75" strokeWidth={1.4} />
              </div>
            )}
          </div>

          <div>
            <button
              type="button"
              onClick={() => onNavegar(`/clientes/categorias/${dados.curso.categoria.slug}`)}
              className="k-pilula mb-3 cursor-pointer hover:opacity-80"
              data-sem-ponto="true"
            >
              {dados.curso.categoria.nome}
            </button>
            <h1 className="text-[26px] font-medium tracking-[-0.03em] leading-tight text-[var(--sl-tinta)]">
              {dados.curso.titulo}
            </h1>
            {dados.curso.descricao && (
              <p className="mt-2.5 text-[14px] leading-relaxed text-[var(--sl-suave)]">
                {dados.curso.descricao}
              </p>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {dados.duracao_total_seg > 0 && (
              <span className="k-pilula" data-sem-ponto="true">
                <Clock className="w-3.5 h-3.5 opacity-70" />
                {formatarDuracaoTotal(dados.duracao_total_seg)}
              </span>
            )}
            <span className="k-pilula" data-sem-ponto="true">
              <Layers className="w-3.5 h-3.5 opacity-70" />
              {dados.total_aulas === 1 ? '1 conteúdo' : `${dados.total_aulas} conteúdos`}
            </span>
          </div>

          {/* Barra de progresso */}
          <div className="bg-[var(--sl-interno)] rounded-[18px] p-4">
            <div className="flex items-center justify-between text-[13px] mb-2">
              <span className="text-[var(--sl-suave)]">Seu progresso</span>
              <span
                className="font-semibold tabular-nums"
                style={{ color: dados.progresso_pct >= 100 ? 'var(--sl-ok)' : 'var(--sl-tinta)' }}
              >
                {dados.progresso_pct}%
              </span>
            </div>
            <div className="h-2 rounded-full bg-[var(--sl-linha)] overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${dados.progresso_pct}%`,
                  backgroundColor: dados.progresso_pct >= 100 ? 'var(--sl-ok)' : 'var(--sl-acento)',
                }}
              />
            </div>
            <div className="mt-2 text-[12px] text-[var(--sl-suave)] tabular-nums">
              {dados.aulas_concluidas} de {dados.total_aulas} concluído(s)
            </div>
          </div>

          {dados.proxima_aula_slug && (
            <button
              type="button"
              onClick={() => onNavegar(`/clientes/cursos/${dados.curso.slug}/aulas/${dados.proxima_aula_slug}`)}
              className="k-botao k-botao-escuro w-full justify-center !h-12 !text-[14.5px]"
            >
              <Play className="w-4 h-4 fill-current" />
              {labelBotao}
            </button>
          )}
          {dados.certificado?.codigo && (
            <a
              href={membrosApi.urlPdfCertificado(dados.certificado.codigo, false)}
              className="k-botao w-full justify-center !h-11 !text-[14px] text-white border-transparent"
              style={{ backgroundColor: 'var(--sl-ok)' }}
            >
              <Award className="w-4 h-4" />
              Baixar certificado
            </a>
          )}
        </aside>

        {/* Coluna direita — Módulos em acordeão */}
        <section className="k-grupo flex flex-col gap-3">
          {dados.modulos.length === 0 ? (
            <div className="k-vazio">
              <Layers className="w-9 h-9" strokeWidth={1.4} />
              <b>Nenhuma aula publicada ainda</b>
            </div>
          ) : (
            dados.modulos.map((mod) => {
              const aberto = abertos.has(mod.id);
              const concluidasMod = mod.aulas.filter((a) => a.concluida).length;
              return (
                <div key={mod.id} className="bg-[var(--sl-interno)] rounded-[22px] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => toggleModulo(mod.id)}
                    aria-expanded={aberto}
                    className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-[var(--k-hover)] transition"
                  >
                    <div className="min-w-0">
                      <h2 className="text-[16px] font-medium tracking-[-0.015em] text-[var(--sl-tinta)]">
                        {mod.titulo}
                      </h2>
                      <p className="text-[12.5px] text-[var(--sl-suave)] mt-0.5 tabular-nums">
                        {concluidasMod} de {mod.aulas.length} concluído(s)
                      </p>
                    </div>
                    <ChevronDown
                      className={`w-4 h-4 text-[var(--sl-suave)] shrink-0 transition-transform duration-200 ${
                        aberto ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {aberto && (
                    <ul className="border-t border-[var(--sl-linha)] px-2 py-2 flex flex-col gap-1">
                      {mod.aulas.map((aula) => {
                        const dripLock = Boolean(aula.bloqueada_drip);
                        const dataLib = aula.libera_em
                          ? new Date(aula.libera_em).toLocaleDateString('pt-BR')
                          : '';
                        return (
                          <li key={aula.id}>
                            <button
                              type="button"
                              disabled={dripLock}
                              onClick={() => {
                                if (dripLock) return;
                                onNavegar(`/clientes/cursos/${dados.curso.slug}/aulas/${aula.slug}`);
                              }}
                              className={`w-full flex items-center gap-3 px-3 py-3 rounded-[14px] text-left transition ${
                                dripLock ? 'opacity-65 cursor-not-allowed' : 'cursor-pointer hover:bg-[var(--k-hover)]'
                              }`}
                            >
                              <span
                                className="w-8 h-8 rounded-full grid place-items-center shrink-0"
                                style={{
                                  background: aula.concluida ? 'color-mix(in srgb, var(--sl-ok) 15%, transparent)' : 'var(--sl-icone)',
                                  color: aula.concluida ? 'var(--sl-ok)' : 'var(--sl-tinta)',
                                }}
                              >
                                {dripLock ? (
                                  <Lock className="w-3.5 h-3.5" strokeWidth={2} />
                                ) : aula.concluida ? (
                                  <CheckCircle2 className="w-4 h-4" strokeWidth={2} />
                                ) : aula.tipo === 'video' ? (
                                  <Play className="w-3.5 h-3.5 ml-0.5" strokeWidth={2} />
                                ) : (
                                  <FileText className="w-3.5 h-3.5" strokeWidth={2} />
                                )}
                              </span>
                              <span className="flex-1 min-w-0">
                                <span className="block text-[14px] font-medium text-[var(--sl-tinta)] truncate">
                                  {aula.titulo}
                                </span>
                                {dripLock && dataLib && (
                                  <span className="block text-[11.5px] text-[var(--sl-suave)]">
                                    Libera em {dataLib}
                                  </span>
                                )}
                              </span>
                              {!dripLock && aula.tipo === 'video' && aula.duracao_seg > 0 && (
                                <span className="text-[12.5px] text-[var(--sl-suave)] tabular-nums shrink-0">
                                  {formatarDuracaoCurta(aula.duracao_seg)}
                                </span>
                              )}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              );
            })
          )}

          {quizzes.length > 0 && (
            <div className="bg-[var(--sl-interno)] rounded-[22px] p-5 flex flex-col gap-3 mt-2">
              <div className="flex items-center gap-2">
                <ClipboardCheck className="w-4 h-4 text-[var(--sl-tinta)]" />
                <h2 className="text-[16px] font-medium tracking-[-0.015em] text-[var(--sl-tinta)] m-0">
                  Quizzes do curso
                </h2>
              </div>
              <div className="flex flex-col gap-2">
                {quizzes.map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => onNavegar(`/clientes/quizzes/${q.id}`)}
                    className="flex items-center justify-between gap-3 px-4 py-3 rounded-[14px] bg-[var(--sl-grupo)] hover:bg-[var(--k-hover)] transition text-left cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-[14px] font-medium text-[var(--sl-tinta)] truncate">{q.titulo}</div>
                      <div className="text-[12px] text-[var(--sl-suave)]">
                        {q.total_perguntas} pergunta(s) · Nota mínima {q.nota_minima}%
                      </div>
                    </div>
                    <span className="k-pilula shrink-0" data-tom={q.aprovado ? 'ok' : undefined} data-sem-ponto="true">
                      {q.aprovado ? `Aprovado (${q.melhor_nota}%)` : q.total_tentativas > 0 ? `Melhor: ${q.melhor_nota}%` : 'Iniciar'}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
