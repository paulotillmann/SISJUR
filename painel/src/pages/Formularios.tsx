// Submódulo "Formulários" dentro da área de Clientes:
// - Aba "Modelos": criar, editar, duplicar, excluir e enviar modelos reutilizáveis
// - Aba "Envios e respostas": acompanhar pendentes/respondidos/expirados, copiar link, reenviar WhatsApp, PDF e salvar em Documentos
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check, CheckCircle2, ClipboardList, Clock, Copy, Eye, Pencil, Plus, Send, ShieldAlert, Trash2,
} from 'lucide-react';
import { ErroApi } from '../lib/api';
import {
  formulariosApi, resolverLinkPublico, type EnvioFormulario, type ModeloFormulario,
} from '../lib/api-formularios';
import {
  EditorModeloFormulario, ModalEnviarFormulario, ModalRespostaFormulario, pilulaEnvio,
} from '../components/FormulariosCliente';
import {
  Busca, Chips, dataBr, Grupo, Kpi, Modal, Pagina, Pilula, Tabela, Topo, Vazio, type Coluna,
} from '../ui/kit';

const erroMsg = (e: unknown, padrao: string) => (e instanceof ErroApi ? e.message : padrao);

const btnCartaoPrimario = 'inline-flex items-center gap-1.5 rounded-full bg-[#1c2026] hover:bg-black text-white px-4 py-2 text-xs font-medium transition cursor-pointer shadow-xs disabled:opacity-50 disabled:cursor-not-allowed [html.tema-escuro_&]:bg-white [html.tema-escuro_&]:text-[#16181d] [html.tema-escuro_&]:hover:bg-neutral-200';
const btnCartaoSec = 'inline-flex items-center gap-1.5 rounded-full bg-white border border-black/[0.08] hover:border-black/25 text-[#1c2026] px-3 py-1.5 text-xs font-medium transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed [html.tema-escuro_&]:bg-white/[0.06] [html.tema-escuro_&]:border-white/10 [html.tema-escuro_&]:text-neutral-100 [html.tema-escuro_&]:hover:border-white/25';

function CartaoModeloFormulario({
  m,
  onEnviar,
  onVer,
  onEditar,
  onDuplicar,
  onExcluir,
}: {
  m: ModeloFormulario;
  onEnviar: () => void;
  onVer: () => void;
  onEditar: () => void;
  onDuplicar: () => void;
  onExcluir: () => void;
}) {
  const perguntas = m.itens.filter((i) => i.tipo !== 'texto').length;
  const selo = m.ativo ? `${perguntas} ${perguntas === 1 ? 'pergunta' : 'perguntas'}` : 'Inativo';

  return (
    <div className="flex flex-col justify-between gap-3 rounded-2xl border border-black/[0.06] bg-[#faf9f7] p-4 [html.tema-escuro_&]:border-white/10 [html.tema-escuro_&]:bg-white/[0.04]">
      <div>
        <div className="flex items-start justify-between gap-2">
          <b className="text-sm text-[#1c2026] [html.tema-escuro_&]:text-neutral-100">{m.titulo}</b>
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${
              m.ativo
                ? 'bg-white text-neutral-500 [html.tema-escuro_&]:bg-white/10 [html.tema-escuro_&]:text-neutral-300'
                : 'bg-black/[0.06] text-neutral-600 [html.tema-escuro_&]:bg-white/15 [html.tema-escuro_&]:text-neutral-300'
            }`}
          >
            {selo}
          </span>
        </div>
        {m.descricao && (
          <p className="mt-1 text-xs text-neutral-500 [html.tema-escuro_&]:text-neutral-400">{m.descricao}</p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" onClick={onEnviar} disabled={!m.ativo} className={btnCartaoPrimario}>
          <Send className="w-3.5 h-3.5" /> Enviar
        </button>
        <button type="button" onClick={onVer} className={btnCartaoSec}>
          <Eye className="w-3.5 h-3.5" /> Ver
        </button>
        <button type="button" onClick={onEditar} className={btnCartaoSec} title="Editar" aria-label={`Editar ${m.titulo}`}>
          <Pencil className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={onDuplicar} className={btnCartaoSec} title="Duplicar" aria-label={`Duplicar ${m.titulo}`}>
          <Copy className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onExcluir}
          className={`${btnCartaoSec} hover:border-red-300 hover:text-red-700 [html.tema-escuro_&]:hover:border-red-400/50 [html.tema-escuro_&]:hover:text-red-300`}
          title="Excluir"
          aria-label={`Excluir ${m.titulo}`}
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

export function PaginaFormularios({ envioInicialId }: { envioInicialId?: number | null }) {
  const [aba, setAba] = useState<'modelos' | 'envios'>(envioInicialId ? 'envios' : 'modelos');
  const [modelos, setModelos] = useState<ModeloFormulario[] | null>(null);
  const [envios, setEnvios] = useState<EnvioFormulario[] | null>(null);
  const [busca, setBusca] = useState('');
  const [filtroSituacao, setFiltroSituacao] = useState<'todos' | 'pendente' | 'respondido' | 'expirado' | 'cancelado'>('todos');
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const [editando, setEditando] = useState<{ modelo: ModeloFormulario; previa?: boolean } | 'novo' | null>(null);
  const [enviandoModelo, setEnviandoModelo] = useState<ModeloFormulario | 'livre' | null>(null);
  const [abertoId, setAbertoId] = useState<number | null>(envioInicialId ?? null);
  const [confirmarExclusao, setConfirmarExclusao] = useState<ModeloFormulario | null>(null);
  const [copiadoId, setCopiadoId] = useState<number | null>(null);

  useEffect(() => {
    if (envioInicialId) {
      setAba('envios');
      setAbertoId(envioInicialId);
    }
  }, [envioInicialId]);

  const carregar = useCallback(async () => {
    try {
      const [m, e] = await Promise.all([
        formulariosApi.listarModelos(false),
        formulariosApi.listarEnvios(),
      ]);
      setModelos(m.modelos);
      setEnvios(e.envios);
    } catch (err) {
      setErro(erroMsg(err, 'Não foi possível carregar os formulários.'));
      setModelos([]);
      setEnvios([]);
    }
  }, []);

  useEffect(() => { void carregar(); }, [carregar]);

  const listaModelos = modelos || [];
  const listaEnvios = envios || [];

  const respondidos = listaEnvios.filter((e) => e.situacao === 'respondido').length;
  const pendentes = listaEnvios.filter((e) => e.situacao === 'pendente' && !e.expirado).length;
  const naoVistos = listaEnvios.filter((e) => e.situacao === 'respondido' && !e.visto_em).length;

  const modelosFiltrados = useMemo(() => {
    const t = busca.trim().toLowerCase();
    return listaModelos.filter((m) => !t || `${m.titulo} ${m.descricao || ''}`.toLowerCase().includes(t));
  }, [listaModelos, busca]);

  const enviosFiltrados = useMemo(() => {
    const t = busca.trim().toLowerCase();
    return listaEnvios.filter((e) => {
      if (filtroSituacao === 'expirado' && !e.expirado) return false;
      if (filtroSituacao === 'pendente' && (e.situacao !== 'pendente' || e.expirado)) return false;
      if ((filtroSituacao === 'respondido' || filtroSituacao === 'cancelado') && e.situacao !== filtroSituacao) return false;
      if (!t) return true;
      return `${e.titulo} ${e.cliente_nome}`.toLowerCase().includes(t);
    });
  }, [listaEnvios, busca, filtroSituacao]);

  async function copiarLink(e: EnvioFormulario) {
    const link = resolverLinkPublico(e);
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopiadoId(e.id);
      setTimeout(() => setCopiadoId((id) => (id === e.id ? null : id)), 2000);
    } catch { /* ignora */ }
  }

  async function duplicar(m: ModeloFormulario) {
    setErro(null);
    try {
      await formulariosApi.duplicarModelo(m.id);
      setAviso(`Cópia de "${m.titulo}" criada.`);
      await carregar();
    } catch (e) { setErro(erroMsg(e, 'Não foi possível duplicar o modelo.')); }
  }

  async function excluir(m: ModeloFormulario) {
    setErro(null);
    try {
      await formulariosApi.excluirModelo(m.id);
      setConfirmarExclusao(null);
      setAviso(`Modelo "${m.titulo}" excluído.`);
      await carregar();
    } catch (e) { setErro(erroMsg(e, 'Não foi possível excluir o modelo.')); }
  }

  const colEnvios: Coluna<EnvioFormulario>[] = [
    {
      id: 'form',
      titulo: 'Formulário / Cliente',
      ordem: (e) => e.titulo,
      celula: (e) => (
        <div className="min-w-0">
          <b>
            {e.titulo}
            {e.situacao === 'respondido' && !e.visto_em && (
              <span className="ml-2 align-middle"><Pilula tom="urgente">Novo</Pilula></span>
            )}
          </b>
          <small className="block k-suave truncate">{e.cliente_nome}</small>
        </div>
      ),
    },
    {
      id: 'sit',
      titulo: 'Situação',
      ordem: (e) => e.situacao,
      celula: (e) => pilulaEnvio(e),
    },
    {
      id: 'enviado',
      titulo: 'Enviado em',
      ordem: (e) => e.enviado_em,
      celula: (e) => <span className="k-suave tabular-nums">{dataBr(e.enviado_em)}</span>,
    },
    {
      id: 'resp',
      titulo: 'Respondido em',
      ordem: (e) => e.respondido_em || '',
      celula: (e) => (
        e.respondido_em ? <span className="tabular-nums">{dataBr(e.respondido_em)}</span> : <span className="k-zero">—</span>
      ),
    },
    {
      id: 'acoes',
      titulo: '',
      classe: 'k-acao',
      celula: (e) => (
        <div className="flex items-center justify-end gap-1.5" onClick={(ev) => ev.stopPropagation()}>
          {e.situacao === 'pendente' && !e.expirado && e.caminho_publico && (
            <button type="button" className="sl-btn-claro sl-btn-mini border border-[var(--sl-linha)]" onClick={() => void copiarLink(e)}>
              {copiadoId === e.id ? <><Check className="w-3.5 h-3.5" /> Copiado</> : <><Copy className="w-3.5 h-3.5" /> Copiar link</>}
            </button>
          )}
          <button type="button" className="sl-btn-escuro sl-btn-mini" onClick={() => setAbertoId(e.id)}>
            <Eye className="w-3.5 h-3.5" /> {e.situacao === 'respondido' ? 'Ver respostas' : 'Abrir'}
          </button>
        </div>
      ),
    },
  ];

  return (
    <Pagina>
      <Topo
        titulo="Formulários"
        sub="Crie modelos reutilizáveis, gere links únicos para cada cliente e envie pelo WhatsApp."
        acoes={<>
          <button type="button" className="sl-btn-claro border border-[var(--sl-linha)]" onClick={() => setEnviandoModelo('livre')}>
            <Send className="w-4 h-4" /> Enviar para cliente
          </button>
          <button type="button" className="sl-btn-escuro" onClick={() => setEditando('novo')}>
            <Plus className="w-4 h-4" /> Novo formulário
          </button>
        </>}
      />

      {aviso && <div className="k-aviso" data-tom="ok"><Check className="w-4 h-4 mt-0.5" />{aviso}</div>}
      {erro && <div className="k-aviso" data-tom="urgente"><ShieldAlert className="w-4 h-4 mt-0.5" />{erro}</div>}

      <div className="k-grade k-g4">
        <Kpi icone={ClipboardList} rotulo="Modelos ativos" valor={listaModelos.filter((m) => m.ativo).length} nota={`${listaModelos.length} no total`}
          onClick={() => setAba('modelos')} />
        <Kpi icone={Clock} rotulo="Aguardando cliente" valor={pendentes} nota="links pendentes"
          onClick={() => { setAba('envios'); setFiltroSituacao('pendente'); }} />
        <Kpi icone={CheckCircle2} rotulo="Respondidos" valor={respondidos} nota="prontos para consulta e PDF"
          onClick={() => { setAba('envios'); setFiltroSituacao('respondido'); }} />
        <Kpi escuro icone={Eye} rotulo="Novas respostas" valor={naoVistos} tom={naoVistos ? 'urgente' : undefined}
          nota={naoVistos ? 'ainda não abertas' : 'tudo revisado'} onClick={() => { setAba('envios'); setFiltroSituacao('respondido'); }} />
      </div>

      <Chips
        valor={aba}
        onChange={(v) => { setAba(v); setBusca(''); }}
        opcoes={[
          { id: 'modelos', rotulo: `Modelos (${listaModelos.length})` },
          { id: 'envios', rotulo: `Envios e respostas (${listaEnvios.length})` },
        ]}
      />

      {aba === 'modelos' ? (
        <section className="card-superficie space-y-3 rounded-[26px] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-[#1c2026] [html.tema-escuro_&]:text-neutral-100">
              Modelos de formulário <span className="text-sm font-normal text-neutral-400">({modelosFiltrados.length})</span>
            </h2>
            <Busca valor={busca} onChange={setBusca} placeholder="Buscar por título ou descrição" />
          </div>

          {modelos === null ? (
            <div className="k-vazio">Carregando modelos…</div>
          ) : listaModelos.length === 0 ? (
            <button
              type="button"
              onClick={() => setEditando('novo')}
              className="w-full rounded-2xl border-2 border-dashed border-black/10 p-8 text-center text-sm text-neutral-500 transition hover:border-black/25 cursor-pointer [html.tema-escuro_&]:border-white/15 [html.tema-escuro_&]:text-neutral-400 [html.tema-escuro_&]:hover:border-white/30"
            >
              <ClipboardList className="mx-auto mb-2 h-7 w-7 text-neutral-500 [html.tema-escuro_&]:text-neutral-400" />
              Nenhum formulário criado ainda. Clique para montar seu primeiro questionário.
            </button>
          ) : modelosFiltrados.length === 0 ? (
            <Vazio icone={ClipboardList} titulo="Nenhum formulário encontrado">
              Tente outro termo na busca ou limpe o filtro.
            </Vazio>
          ) : (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {modelosFiltrados.map((m) => (
                <CartaoModeloFormulario
                  key={m.id}
                  m={m}
                  onEnviar={() => setEnviandoModelo(m)}
                  onVer={() => setEditando({ modelo: m, previa: true })}
                  onEditar={() => setEditando({ modelo: m })}
                  onDuplicar={() => void duplicar(m)}
                  onExcluir={() => setConfirmarExclusao(m)}
                />
              ))}
            </div>
          )}
        </section>
      ) : (
        <Grupo
          pasta
          icone={Send}
          titulo="Envios e respostas"
          meio={<Busca valor={busca} onChange={setBusca} placeholder="Buscar por formulário ou cliente" />}
          extra={
            <select className="k-select" value={filtroSituacao} onChange={(e) => setFiltroSituacao(e.target.value as typeof filtroSituacao)}>
              <option value="todos">Todas as situações</option>
              <option value="pendente">Pendentes</option>
              <option value="respondido">Respondidos</option>
              <option value="expirado">Expirados</option>
              <option value="cancelado">Cancelados</option>
            </select>
          }
        >
          {envios === null ? (
            <div className="k-vazio">Carregando envios…</div>
          ) : (
            <Tabela
              colunas={colEnvios}
              linhas={enviosFiltrados}
              chave={(e) => e.id}
              onLinha={(e) => setAbertoId(e.id)}
              reiniciarCom={`${busca}|${filtroSituacao}`}
              rotulo="envios"
              porPagina={25}
              vazio={
                <Vazio icone={Send} titulo="Nenhum envio encontrado">
                  Escolha um modelo e clique em “Enviar” para gerar o link de um cliente.
                </Vazio>
              }
            />
          )}
        </Grupo>
      )}

      {editando && (
        <EditorModeloFormulario
          modelo={editando === 'novo' ? null : editando.modelo}
          iniciarNaPrevia={editando !== 'novo' && !!editando.previa}
          onFechar={() => setEditando(null)}
          onSalvo={async (m, novo) => {
            setEditando(null);
            setAviso(novo ? `Formulário "${m.titulo}" criado.` : `Formulário "${m.titulo}" atualizado.`);
            await carregar();
          }}
        />
      )}

      {enviandoModelo && (
        <ModalEnviarFormulario
          modeloInicial={enviandoModelo === 'livre' ? null : enviandoModelo}
          onFechar={() => setEnviandoModelo(null)}
          onEnviado={async () => { await carregar(); }}
        />
      )}

      {abertoId !== null && (
        <ModalRespostaFormulario
          envioId={abertoId}
          onFechar={() => setAbertoId(null)}
          onAtualizado={carregar}
        />
      )}

      {confirmarExclusao && (
        <Modal
          titulo={`Excluir "${confirmarExclusao.titulo}"?`}
          sub="Os envios já realizados e suas respostas continuam salvos no histórico de cada cliente."
          onFechar={() => setConfirmarExclusao(null)}
          rodape={<>
            <button type="button" className="sl-btn-claro border border-[var(--sl-linha)]" onClick={() => setConfirmarExclusao(null)}>Cancelar</button>
            <button type="button" className="sl-btn-escuro" onClick={() => void excluir(confirmarExclusao)}>Excluir modelo</button>
          </>}
        >{null}</Modal>
      )}
    </Pagina>
  );
}
