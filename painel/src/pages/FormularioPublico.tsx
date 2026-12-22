// Página pública de preenchimento de formulário/questionário (acessada pelo link único enviado ao cliente).
// Não exige login. Se o cliente tiver CPF/CNPJ cadastrado, pede os 3 primeiros dígitos antes de exibir as perguntas.
import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, Clock, Lock, Send, ShieldCheck, XCircle } from 'lucide-react';
import { ErroApi } from '../lib/api';
import { formulariosPublicoApi, type FormularioPublicoResposta, type ItemFormulario } from '../lib/api-formularios';

type RespostasMap = Record<string, string | string[] | boolean | null>;

function formatarDataHora(iso?: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function PaginaFormularioPublico({ token }: { token: string }) {
  const [dados, setDados] = useState<FormularioPublicoResposta | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erroCarga, setErroCarga] = useState<string | null>(null);

  const [prefixo, setPrefixo] = useState('');
  const [prefixoConfirmado, setPrefixoConfirmado] = useState('');
  const [verificando, setVerificando] = useState(false);
  const [erroVerificacao, setErroVerificacao] = useState<string | null>(null);

  const [respostas, setRespostas] = useState<RespostasMap>({});
  const [consentimento, setConsentimento] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erroEnvio, setErroEnvio] = useState<string | null>(null);
  const [concluido, setConcluido] = useState<{ respondido_em: string; mensagem: string } | null>(null);

  useEffect(() => {
    let ativo = true;
    setCarregando(true);
    setErroCarga(null);
    formulariosPublicoApi.carregar(token)
      .then((res) => { if (ativo) setDados(res); })
      .catch((e) => {
        if (!ativo) return;
        setErroCarga(e instanceof ErroApi ? e.message : 'Não foi possível carregar este formulário.');
      })
      .finally(() => { if (ativo) setCarregando(false); });
    return () => { ativo = false; };
  }, [token]);

  async function confirmarDocumento(e: FormEvent) {
    e.preventDefault();
    setErroVerificacao(null);
    const limpo = dados?.tipo_documento === 'CNPJ'
      ? prefixo.toUpperCase().replace(/[^A-Z0-9]/g, '')
      : prefixo.replace(/\D/g, '');
    if (limpo.length !== 3) {
      return setErroVerificacao(`Informe os 3 primeiros ${dados?.tipo_documento === 'CNPJ' ? 'caracteres' : 'dígitos'} do seu ${dados?.tipo_documento || 'CPF'}.`);
    }
    setVerificando(true);
    try {
      const res = await formulariosPublicoApi.verificar(token, limpo);
      setPrefixoConfirmado(limpo);
      setDados(res);
    } catch (err) {
      setErroVerificacao(err instanceof ErroApi ? err.message : 'Não foi possível validar o documento.');
    } finally {
      setVerificando(false);
    }
  }

  function atualizarValor(itemId: string, valor: string | string[] | boolean | null) {
    setRespostas((prev) => ({ ...prev, [itemId]: valor }));
  }

  function alternarMarcacao(itemId: string, opcao: string) {
    setRespostas((prev) => {
      const atual = Array.isArray(prev[itemId]) ? (prev[itemId] as string[]) : [];
      const prox = atual.includes(opcao) ? atual.filter((o) => o !== opcao) : [...atual, opcao];
      return { ...prev, [itemId]: prox };
    });
  }

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErroEnvio(null);
    if (!dados?.itens) return;

    for (const item of dados.itens) {
      if (item.tipo === 'texto' || !item.obrigatorio) continue;
      const v = respostas[item.id];
      const vazio = item.tipo === 'marcacao'
        ? !Array.isArray(v) || v.length === 0
        : item.tipo === 'booleano'
          ? typeof v !== 'boolean'
          : !String(v ?? '').trim();
      if (vazio) {
        return setErroEnvio(`Preencha a pergunta obrigatória: "${item.titulo}".`);
      }
    }
    if (!consentimento) {
      return setErroEnvio('Confirme a declaração de ciência e privacidade (LGPD) antes de enviar.');
    }

    setEnviando(true);
    try {
      const res = await formulariosPublicoApi.responder(token, {
        prefixo: dados.exige_documento ? prefixoConfirmado : undefined,
        respostas,
        consentimento: true,
      });
      setConcluido({ respondido_em: res.respondido_em, mensagem: res.mensagem });
    } catch (err) {
      setErroEnvio(err instanceof ErroApi ? err.message : 'Não foi possível enviar suas respostas.');
    } finally {
      setEnviando(false);
    }
  }

  function renderCampo(item: ItemFormulario, numero: number) {
    if (item.tipo === 'texto') {
      return (
        <div key={item.id} className="rounded-2xl bg-[#f7f7f5] border border-black/[0.06] px-5 py-4 space-y-1">
          {item.titulo && <h2 className="text-[15px] font-semibold text-[#15181e]">{item.titulo}</h2>}
          {item.descricao && <p className="text-[13.5px] leading-relaxed text-neutral-600 whitespace-pre-wrap">{item.descricao}</p>}
        </div>
      );
    }

    const val = respostas[item.id];

    return (
      <div key={item.id} className="rounded-2xl bg-white border border-black/[0.08] px-5 py-4 space-y-3 shadow-[0_1px_2px_rgba(21,24,30,0.03)]">
        <div className="space-y-1">
          <div className="text-[14.5px] font-semibold text-[#15181e] leading-snug">
            <span className="text-neutral-400 mr-1.5 tabular-nums">{numero}.</span>
            {item.titulo}
            {item.obrigatorio && <span className="text-red-600 ml-1" title="Obrigatório">*</span>}
          </div>
          {item.descricao && <p className="text-[13px] text-neutral-500 leading-relaxed whitespace-pre-wrap">{item.descricao}</p>}
        </div>

        {item.tipo === 'aberto' && (
          item.longo ? (
            <textarea
              className="w-full min-h-[110px] rounded-xl border border-black/[0.12] bg-[#fafafa] px-3.5 py-2.5 text-[14px] text-[#15181e] outline-none focus:border-[#15181e] focus:bg-white transition resize-y"
              placeholder="Escreva sua resposta aqui…"
              maxLength={5000}
              value={typeof val === 'string' ? val : ''}
              onChange={(e) => atualizarValor(item.id, e.target.value)}
            />
          ) : (
            <input
              type="text"
              className="w-full rounded-xl border border-black/[0.12] bg-[#fafafa] px-3.5 py-2.5 text-[14px] text-[#15181e] outline-none focus:border-[#15181e] focus:bg-white transition"
              placeholder="Digite sua resposta"
              maxLength={5000}
              value={typeof val === 'string' ? val : ''}
              onChange={(e) => atualizarValor(item.id, e.target.value)}
            />
          )
        )}

        {item.tipo === 'marcacao' && (
          <div className="space-y-2">
            {(item.opcoes || []).map((op) => {
              const marcado = Array.isArray(val) && val.includes(op);
              return (
                <label
                  key={op}
                  className={`flex items-start gap-3 rounded-xl border px-3.5 py-2.5 cursor-pointer transition text-[14px] ${
                    marcado
                      ? 'border-[#15181e] bg-[#15181e]/[0.04] text-[#15181e]'
                      : 'border-black/[0.08] bg-white text-neutral-700 hover:border-black/20'
                  }`}
                >
                  <input
                    type="checkbox"
                    className="mt-0.5 w-4 h-4 accent-[#15181e] shrink-0"
                    checked={marcado}
                    onChange={() => alternarMarcacao(item.id, op)}
                  />
                  <span>{op}</span>
                </label>
              );
            })}
          </div>
        )}

        {item.tipo === 'selecao' && (
          (item.opcoes || []).length > 6 ? (
            <select
              className="w-full rounded-xl border border-black/[0.12] bg-[#fafafa] px-3.5 py-2.5 text-[14px] text-[#15181e] outline-none focus:border-[#15181e] focus:bg-white transition"
              value={typeof val === 'string' ? val : ''}
              onChange={(e) => atualizarValor(item.id, e.target.value || null)}
            >
              <option value="">Selecione uma opção…</option>
              {(item.opcoes || []).map((op) => <option key={op} value={op}>{op}</option>)}
            </select>
          ) : (
            <div className="space-y-2">
              {(item.opcoes || []).map((op) => {
                const escolhido = val === op;
                return (
                  <label
                    key={op}
                    className={`flex items-start gap-3 rounded-xl border px-3.5 py-2.5 cursor-pointer transition text-[14px] ${
                      escolhido
                        ? 'border-[#15181e] bg-[#15181e]/[0.04] text-[#15181e]'
                        : 'border-black/[0.08] bg-white text-neutral-700 hover:border-black/20'
                    }`}
                  >
                    <input
                      type="radio"
                      name={`campo-${item.id}`}
                      className="mt-0.5 w-4 h-4 accent-[#15181e] shrink-0"
                      checked={escolhido}
                      onChange={() => atualizarValor(item.id, op)}
                    />
                    <span>{op}</span>
                  </label>
                );
              })}
            </div>
          )
        )}

        {item.tipo === 'booleano' && (
          <div className="grid grid-cols-2 gap-2.5">
            {([
              { valor: true, rotulo: item.estilo === 'sim_nao' ? 'Sim' : 'Verdadeiro' },
              { valor: false, rotulo: item.estilo === 'sim_nao' ? 'Não' : 'Falso' },
            ]).map((op) => {
              const ativo = val === op.valor;
              return (
                <button
                  key={String(op.valor)}
                  type="button"
                  onClick={() => atualizarValor(item.id, op.valor)}
                  aria-pressed={ativo}
                  className={`rounded-xl border px-4 py-3 text-[14px] font-medium transition cursor-pointer ${
                    ativo
                      ? 'border-[#15181e] bg-[#15181e] text-white'
                      : 'border-black/[0.1] bg-[#fafafa] text-[#15181e] hover:border-black/25'
                  }`}
                >
                  {op.rotulo}
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f5f5f3] text-[#15181e] px-4 py-8 md:py-12">
      <div className="max-w-2xl mx-auto space-y-5">
        {carregando ? (
          <div className="rounded-3xl bg-white border border-black/[0.06] p-10 text-center text-neutral-500 text-sm shadow-sm">
            Carregando formulário…
          </div>
        ) : erroCarga ? (
          <div className="rounded-3xl bg-white border border-black/[0.06] p-10 text-center space-y-3 shadow-sm">
            <XCircle className="w-10 h-10 text-red-500 mx-auto" />
            <h1 className="text-lg font-semibold">Link indisponível</h1>
            <p className="text-sm text-neutral-500 max-w-md mx-auto">{erroCarga}</p>
          </div>
        ) : concluido ? (
          <div className="rounded-3xl bg-white border border-black/[0.06] p-10 text-center space-y-3 shadow-sm">
            <CheckCircle2 className="w-11 h-11 text-emerald-600 mx-auto" />
            <p className="text-xs uppercase tracking-[0.08em] text-neutral-400 font-medium">{dados?.escritorio}</p>
            <h1 className="text-xl font-semibold">Respostas enviadas!</h1>
            <p className="text-sm text-neutral-600 max-w-md mx-auto">{concluido.mensagem}</p>
            <p className="text-xs text-neutral-400">Registrado em {formatarDataHora(concluido.respondido_em)}</p>
          </div>
        ) : dados?.estado === 'respondido' ? (
          <div className="rounded-3xl bg-white border border-black/[0.06] p-10 text-center space-y-3 shadow-sm">
            <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
            <p className="text-xs uppercase tracking-[0.08em] text-neutral-400 font-medium">{dados.escritorio}</p>
            <h1 className="text-lg font-semibold">Formulário já respondido</h1>
            <p className="text-sm text-neutral-500">
              Recebemos suas respostas para <strong>{dados.titulo}</strong>
              {dados.respondido_em ? ` em ${formatarDataHora(dados.respondido_em)}` : ''}.
            </p>
          </div>
        ) : dados?.estado === 'expirado' ? (
          <div className="rounded-3xl bg-white border border-black/[0.06] p-10 text-center space-y-3 shadow-sm">
            <Clock className="w-10 h-10 text-amber-600 mx-auto" />
            <p className="text-xs uppercase tracking-[0.08em] text-neutral-400 font-medium">{dados.escritorio}</p>
            <h1 className="text-lg font-semibold">Link expirado</h1>
            <p className="text-sm text-neutral-500">
              O prazo para preencher <strong>{dados.titulo}</strong> encerrou. Solicite um novo link ao escritório.
            </p>
          </div>
        ) : dados?.estado === 'cancelado' ? (
          <div className="rounded-3xl bg-white border border-black/[0.06] p-10 text-center space-y-3 shadow-sm">
            <XCircle className="w-10 h-10 text-neutral-400 mx-auto" />
            <p className="text-xs uppercase tracking-[0.08em] text-neutral-400 font-medium">{dados.escritorio}</p>
            <h1 className="text-lg font-semibold">Formulário cancelado</h1>
            <p className="text-sm text-neutral-500">Este link foi desativado pelo escritório.</p>
          </div>
        ) : dados?.estado === 'verificacao' ? (
          <div className="rounded-3xl bg-white border border-black/[0.06] p-7 md:p-9 space-y-6 shadow-sm">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-[#f5f5f3] border border-black/[0.06] px-3 py-1 text-[11px] font-medium uppercase tracking-[0.07em] text-neutral-500">
                <Lock className="w-3.5 h-3.5" /> {dados.escritorio}
              </div>
              <h1 className="text-2xl font-semibold tracking-tight">Olá, {dados.primeiro_nome}!</h1>
              <p className="text-sm text-neutral-600 leading-relaxed">
                O escritório <strong>{dados.escritorio}</strong> enviou o formulário <strong>“{dados.titulo}”</strong>.
                Para proteger suas informações, confirme os <strong>3 primeiros {dados.tipo_documento === 'CNPJ' ? 'caracteres' : 'dígitos'} do seu {dados.tipo_documento || 'CPF'}</strong>.
              </p>
            </div>

            <form onSubmit={confirmarDocumento} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-neutral-500 mb-1.5">
                  3 primeiros {dados.tipo_documento === 'CNPJ' ? 'caracteres do CNPJ' : 'dígitos do CPF'}
                </label>
                <input
                  type="text"
                  inputMode={dados.tipo_documento === 'CNPJ' ? 'text' : 'numeric'}
                  maxLength={3}
                  autoFocus
                  placeholder={dados.tipo_documento === 'CNPJ' ? 'Ex.: 12A' : 'Ex.: 123'}
                  value={prefixo}
                  onChange={(e) => {
                    const v = dados.tipo_documento === 'CNPJ'
                      ? e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3)
                      : e.target.value.replace(/\D/g, '').slice(0, 3);
                    setPrefixo(v);
                  }}
                  className="w-36 text-center text-2xl tracking-[0.35em] font-mono rounded-xl border border-black/[0.15] bg-[#fafafa] px-4 py-3 outline-none focus:border-[#15181e] focus:bg-white transition"
                />
              </div>

              {erroVerificacao && (
                <div className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-sm text-red-700">
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                  <span>{erroVerificacao}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={verificando}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-full bg-[#15181e] text-white px-6 py-3 text-sm font-semibold hover:bg-neutral-800 disabled:opacity-50 transition cursor-pointer"
              >
                {verificando ? 'Verificando…' : 'Acessar formulário'}
              </button>
            </form>
          </div>
        ) : dados ? (
          <>
            <header className="rounded-3xl bg-white border border-black/[0.06] p-7 space-y-2 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#f5f5f3] border border-black/[0.06] px-3 py-1 text-[11px] font-medium uppercase tracking-[0.07em] text-neutral-500">
                  <ShieldCheck className="w-3.5 h-3.5" /> {dados.escritorio}
                </span>
                {dados.expira_em && (
                  <span className="text-xs text-neutral-400">
                    Disponível até {formatarDataHora(dados.expira_em)}
                  </span>
                )}
              </div>
              <p className="text-sm text-neutral-500 pt-1">Olá, {dados.primeiro_nome}!</p>
              <h1 className="text-2xl font-semibold tracking-tight leading-tight">{dados.titulo}</h1>
              {dados.descricao && (
                <p className="text-sm text-neutral-600 leading-relaxed whitespace-pre-wrap pt-1">{dados.descricao}</p>
              )}
              <p className="text-xs text-neutral-400 pt-1">Campos marcados com <span className="text-red-600">*</span> são obrigatórios.</p>
            </header>

            <form onSubmit={enviar} className="space-y-4">
              {(() => {
                let n = 0;
                return (dados.itens || []).map((item) => {
                  if (item.tipo !== 'texto') n += 1;
                  return renderCampo(item, n);
                });
              })()}

              <div className="rounded-2xl bg-white border border-black/[0.08] p-5 space-y-4 shadow-sm">
                <label className="flex items-start gap-3 cursor-pointer text-[13.5px] leading-relaxed text-neutral-700">
                  <input
                    type="checkbox"
                    className="mt-1 w-4 h-4 accent-[#15181e] shrink-0"
                    checked={consentimento}
                    onChange={(e) => setConsentimento(e.target.checked)}
                  />
                  <span>
                    Declaro que estou ciente e concordo com o tratamento das informações fornecidas por mim para o atendimento
                    jurídico realizado pelo escritório <strong>{dados.escritorio}</strong>, nos termos da LGPD (Lei nº 13.709/2018).
                    <span className="text-red-600 ml-1">*</span>
                  </span>
                </label>

                {erroEnvio && (
                  <div className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-sm text-red-700">
                    <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                    <span>{erroEnvio}</span>
                  </div>
                )}

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={enviando}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-full bg-[#15181e] text-white px-7 py-3 text-sm font-semibold hover:bg-neutral-800 disabled:opacity-50 transition cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    {enviando ? 'Enviando…' : 'Enviar respostas'}
                  </button>
                </div>
              </div>
            </form>
          </>
        ) : null}

        <footer className="text-center text-[11.5px] text-neutral-400 pt-2">
          Link protegido · Envio único para atendimento jurídico
        </footer>
      </div>
    </div>
  );
}
