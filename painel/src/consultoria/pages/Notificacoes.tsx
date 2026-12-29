import { useEffect, useState } from 'react';
import { Bell, CheckCheck, GraduationCap, MessageSquare, Sparkles } from 'lucide-react';
import { membrosApi, type NotificacaoMembro } from '../api-consultoria';

function tempoRelativo(iso: string): string {
  const diffMin = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (diffMin < 1) return 'agora';
  if (diffMin < 60) return `há ${diffMin} min`;
  const h = Math.floor(diffMin / 60);
  if (h < 24) return `há ${h}h`;
  const d = Math.floor(h / 24);
  if (d === 1) return 'ontem';
  if (d < 30) return `há ${d} dias`;
  return new Date(iso).toLocaleDateString('pt-BR');
}

export function PaginaNotificacoes({
  onNavegar,
  onNaoLidas,
}: {
  onNavegar: (caminho: string, replace?: boolean) => void;
  onNaoLidas: (n: number) => void;
}) {
  const [itens, setItens] = useState<NotificacaoMembro[]>([]);
  const [naoLidas, setNaoLidas] = useState(0);
  const [carregando, setCarregando] = useState(true);
  const [marcando, setMarcando] = useState(false);

  useEffect(() => {
    let ativo = true;
    setCarregando(true);
    membrosApi
      .notificacoes()
      .then((res) => {
        if (!ativo) return;
        setItens(res.notificacoes);
        setNaoLidas(res.nao_lidas);
        onNaoLidas(res.nao_lidas);
      })
      .finally(() => { if (ativo) setCarregando(false); });
    return () => { ativo = false; };
  }, [onNaoLidas]);

  async function lerTodas() {
    setMarcando(true);
    try {
      await membrosApi.lerTodasNotificacoes();
      const agora = new Date().toISOString();
      setItens((prev) => prev.map((n) => ({ ...n, lida_em: n.lida_em || agora })));
      setNaoLidas(0);
      onNaoLidas(0);
    } finally {
      setMarcando(false);
    }
  }

  async function abrirItem(n: NotificacaoMembro) {
    if (!n.lida_em) {
      try {
        const res = await membrosApi.lerNotificacao(n.id);
        setNaoLidas(res.nao_lidas);
        onNaoLidas(res.nao_lidas);
        setItens((prev) => prev.map((x) => (x.id === n.id ? { ...x, lida_em: new Date().toISOString() } : x)));
      } catch {
        // segue mesmo se falhar marcar como lida
      }
    }
    if (n.destino_url) {
      onNavegar(n.destino_url);
    }
  }

  return (
    <div className="sl-palco k-pagina max-w-[840px]">
      <header className="k-topo">
        <div>
          <h1 className="k-titulo">Notificações</h1>
        </div>
        {naoLidas > 0 && (
          <button
            type="button"
            disabled={marcando}
            onClick={() => void lerTodas()}
            className="k-botao"
          >
            <CheckCheck className="w-4 h-4" /> Marcar todas como lidas
          </button>
        )}
      </header>

      <section className="k-grupo">
        {carregando ? (
          <div className="k-vazio">Carregando notificações…</div>
        ) : itens.length === 0 ? (
          <div className="k-vazio">
            <Bell className="w-9 h-9" strokeWidth={1.4} />
            <b>Nenhuma notificação por enquanto</b>
            <p>Quando novos cursos forem liberados ou a equipe responder você, avisaremos aqui.</p>
          </div>
        ) : (
          <div className="k-lista">
            {itens.map((n) => {
              const Icone = n.tipo === 'matricula' ? GraduationCap : n.tipo === 'comentario' ? MessageSquare : Sparkles;
              const naoLida = !n.lida_em;
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => void abrirItem(n)}
                  className="k-linha hover:bg-[var(--k-hover)] -mx-2 px-2 rounded-[14px] transition"
                >
                  <span
                    className="w-9 h-9 rounded-full grid place-items-center shrink-0"
                    style={{
                      background: naoLida ? 'color-mix(in srgb, var(--sl-acento) 14%, transparent)' : 'var(--sl-icone)',
                      color: naoLida ? 'var(--sl-acento)' : 'var(--sl-suave)',
                    }}
                  >
                    <Icone className="w-4 h-4" />
                  </span>
                  <div className="k-linha-corpo">
                    <b className={naoLida ? 'font-semibold' : 'font-normal opacity-80'}>{n.titulo}</b>
                    {n.mensagem && <small>{n.mensagem}</small>}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[12px] text-[var(--sl-suave)]">{tempoRelativo(n.criado_em)}</span>
                    {naoLida && (
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: 'var(--sl-acento)' }} />
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
