import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Check, LifeBuoy, Send } from 'lucide-react';
import { ErroApi, membrosApi, type AtendimentoMembro } from '../api-consultoria';

const STATUS_ROTULO: Record<AtendimentoMembro['status'], { texto: string; tom: 'ok' | 'alerta' | 'suave' }> = {
  aberta: { texto: 'Em aberto', tom: 'alerta' },
  respondida: { texto: 'Respondida', tom: 'ok' },
  fechada: { texto: 'Fechada', tom: 'suave' },
};

export function PaginaAtendimento() {
  const [cursos, setCursos] = useState<Array<{ id: number; titulo: string }>>([]);
  const [itens, setItens] = useState<AtendimentoMembro[]>([]);
  const [cursoId, setCursoId] = useState('');
  const [mensagem, setMensagem] = useState('');
  const [carregando, setCarregando] = useState(true);
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const res = await membrosApi.atendimentos();
      setCursos(res.cursos_liberados);
      setItens(res.atendimentos);
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!mensagem.trim()) return;
    setAviso(null);
    setEnviando(true);
    try {
      await membrosApi.enviarAtendimento(mensagem.trim(), cursoId ? Number(cursoId) : null);
      setMensagem('');
      setCursoId('');
      setAviso({ tipo: 'ok', texto: 'Mensagem enviada para a equipe.' });
      await carregar();
    } catch (err) {
      setAviso({ tipo: 'erro', texto: err instanceof ErroApi ? err.message : 'Não foi possível enviar.' });
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="sl-palco k-pagina max-w-[840px]">
      <header className="k-topo">
        <div>
          <h1 className="k-titulo">Atendimento</h1>
        </div>
      </header>

      <form onSubmit={enviar} className="k-grupo space-y-4">
        <div className="sl-cab">
          <span className="sl-cab-icone"><LifeBuoy className="w-4 h-4" /></span>
          <h2 className="sl-cab-titulo">Nova mensagem</h2>
        </div>

        <div className="bg-[var(--sl-interno)] rounded-[22px] p-5 space-y-4">
          <label className="k-campo">
            <span>Conteúdo relacionado</span>
            <select className="k-input" value={cursoId} onChange={(e) => setCursoId(e.target.value)}>
              <option value="">Assunto geral</option>
              {cursos.map((c) => (
                <option key={c.id} value={String(c.id)}>{c.titulo}</option>
              ))}
            </select>
          </label>
          <label className="k-campo">
            <span>Mensagem</span>
            <textarea
              className="k-textarea !min-h-[120px]"
              required
              maxLength={4000}
              placeholder="Escreva sua dúvida ou solicitação para a equipe…"
              value={mensagem}
              onChange={(e) => setMensagem(e.target.value)}
            />
          </label>

          {aviso && (
            <div className="k-aviso" data-tom={aviso.tipo === 'ok' ? 'ok' : 'urgente'}>
              {aviso.tipo === 'ok' && <Check className="w-4 h-4 shrink-0" />}
              <span>{aviso.texto}</span>
            </div>
          )}

          <div className="flex justify-end">
            <button type="submit" disabled={enviando || !mensagem.trim()} className="k-botao k-botao-escuro">
              <Send className="w-4 h-4" />
              {enviando ? 'Enviando…' : 'Enviar mensagem'}
            </button>
          </div>
        </div>
      </form>

      <section className="k-grupo space-y-3">
        <h2 className="sl-cab-titulo px-1">Histórico</h2>
        {carregando ? (
          <div className="k-vazio">Carregando histórico…</div>
        ) : itens.length === 0 ? (
          <div className="k-vazio">Você ainda não enviou solicitações.</div>
        ) : (
          <div className="space-y-3">
            {itens.map((at) => {
              const st = STATUS_ROTULO[at.status];
              return (
                <article key={at.id} className="bg-[var(--sl-interno)] rounded-[20px] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-[12.5px] font-medium text-[var(--sl-suave)]">
                      {at.curso_titulo || 'Assunto geral'} · {new Date(at.criado_em).toLocaleString('pt-BR')}
                    </span>
                    <span className="k-pilula" data-tom={st.tom}>{st.texto}</span>
                  </div>
                  <p className="text-[14px] leading-relaxed text-[var(--sl-tinta)] whitespace-pre-line">
                    {at.mensagem}
                  </p>
                  {at.resposta && (
                    <div className="rounded-[14px] bg-[var(--k-campo)] p-3.5 space-y-1">
                      <div className="text-[11.5px] font-semibold text-[var(--sl-suave)]">
                        Resposta da equipe {at.respondido_em ? `· ${new Date(at.respondido_em).toLocaleString('pt-BR')}` : ''}
                      </div>
                      <p className="text-[13.5px] leading-relaxed text-[var(--sl-tinta)] whitespace-pre-line">
                        {at.resposta}
                      </p>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
