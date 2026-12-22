// Componentes reutilizáveis de Formulários/Questionários:
// - EditorModeloFormulario: cria/edita modelos com blocos informativos e os 4 tipos de campos
// - ModalEnviarFormulario: gera link único e opcionalmente envia pelo módulo interno de WhatsApp
// - ModalRespostaFormulario: visualiza envio/respostas, baixa PDF, salva em Documentos, copia link / reenvia
// - SecaoFormulariosDoCliente: resumo compacto dentro da ficha de cada cliente
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlignLeft, ArrowDown, ArrowUp, Check, CheckSquare, ClipboardList, Copy, Download, Eye,
  FileCheck2, FolderPlus, ListChecks, MessageCircle, Plus, Send, ShieldAlert, ToggleLeft, Trash2, Type, XCircle,
} from 'lucide-react';
import { clientesApi, ErroApi, type Cliente } from '../lib/api';
import {
  formulariosApi, resolverLinkPublico,
  type EnvioFormulario, type ItemFormulario, type ModeloFormulario, type StatusWhatsappFormularios, type TipoItemFormulario,
} from '../lib/api-formularios';
import { SeletorCliente } from './SeletorCliente';
import { Campo, dataBr, Modal, Pilula } from '../ui/kit';

const erroMsg = (e: unknown, padrao: string) => (e instanceof ErroApi ? e.message : padrao);

const novoId = (tipo: string) => `${tipo}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

export const ROTULO_TIPO_CAMPO: Record<TipoItemFormulario, string> = {
  texto: 'Texto informativo',
  aberto: 'Campo aberto',
  marcacao: 'Marcação (múltipla)',
  selecao: 'Seleção (única)',
  booleano: 'Verdadeiro / Falso',
};

export function pilulaEnvio(e: EnvioFormulario) {
  if (e.situacao === 'respondido') return <Pilula tom="ok">Respondido</Pilula>;
  if (e.situacao === 'cancelado') return <Pilula tom="suave">Cancelado</Pilula>;
  if (e.expirado) return <Pilula tom="alerta">Expirado</Pilula>;
  return <Pilula>Pendente</Pilula>;
}

function formatarDataHora(iso?: string | null) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

// ============================================================================
// Editor de Modelo de Formulário
// ============================================================================
export function EditorModeloFormulario({ modelo, iniciarNaPrevia = false, onFechar, onSalvo }: {
  modelo: ModeloFormulario | null;
  iniciarNaPrevia?: boolean;
  onFechar: () => void;
  onSalvo: (m: ModeloFormulario, novo: boolean) => void | Promise<void>;
}) {
  const [titulo, setTitulo] = useState(modelo?.titulo || '');
  const [descricao, setDescricao] = useState(modelo?.descricao || '');
  const [ativo, setAtivo] = useState(modelo?.ativo ?? true);
  const [itens, setItens] = useState<ItemFormulario[]>(() => (
    modelo?.itens?.length ? modelo.itens.map((i) => ({ ...i, opcoes: i.opcoes ? [...i.opcoes] : undefined })) : []
  ));
  const [previa, setPrevia] = useState(iniciarNaPrevia);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  function adicionarItem(tipo: TipoItemFormulario) {
    const base: ItemFormulario = {
      id: novoId(tipo),
      tipo,
      titulo: tipo === 'texto' ? 'Orientações' : '',
      descricao: '',
      obrigatorio: tipo !== 'texto',
    };
    if (tipo === 'aberto') base.longo = false;
    if (tipo === 'booleano') base.estilo = 'verdadeiro_falso';
    if (tipo === 'marcacao' || tipo === 'selecao') base.opcoes = ['Opção 1', 'Opção 2'];
    setItens((prev) => [...prev, base]);
  }

  function atualizarItem(idx: number, patch: Partial<ItemFormulario>) {
    setItens((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  }

  function mover(idx: number, dir: -1 | 1) {
    const alvo = idx + dir;
    if (alvo < 0 || alvo >= itens.length) return;
    setItens((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(alvo, 0, item);
      return copy;
    });
  }

  function remover(idx: number) {
    setItens((prev) => prev.filter((_, i) => i !== idx));
  }

  function duplicarItem(idx: number) {
    setItens((prev) => {
      const orig = prev[idx];
      const copia: ItemFormulario = { ...orig, id: novoId(orig.tipo), opcoes: orig.opcoes ? [...orig.opcoes] : undefined };
      const copy = [...prev];
      copy.splice(idx + 1, 0, copia);
      return copy;
    });
  }

  function atualizarOpcao(idxItem: number, idxOp: number, valor: string) {
    setItens((prev) => prev.map((it, i) => {
      if (i !== idxItem) return it;
      const opcoes = [...(it.opcoes || [])];
      opcoes[idxOp] = valor;
      return { ...it, opcoes };
    }));
  }

  function adicionarOpcao(idxItem: number) {
    setItens((prev) => prev.map((it, i) => {
      if (i !== idxItem) return it;
      const n = (it.opcoes?.length || 0) + 1;
      return { ...it, opcoes: [...(it.opcoes || []), `Opção ${n}`] };
    }));
  }

  function removerOpcao(idxItem: number, idxOp: number) {
    setItens((prev) => prev.map((it, i) => {
      if (i !== idxItem) return it;
      return { ...it, opcoes: (it.opcoes || []).filter((_, k) => k !== idxOp) };
    }));
  }

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    if (!titulo.trim()) return setErro('Informe o título do formulário.');
    if (!itens.some((i) => i.tipo !== 'texto')) return setErro('Adicione pelo menos uma pergunta ao formulário.');

    const limpos: ItemFormulario[] = [];
    for (let i = 0; i < itens.length; i++) {
      const it = itens[i];
      if (it.tipo === 'texto') {
        if (!it.titulo?.trim() && !it.descricao?.trim()) return setErro(`O bloco informativo ${i + 1} precisa de título ou texto.`);
        limpos.push({ id: it.id, tipo: 'texto', titulo: it.titulo?.trim() || null, descricao: it.descricao?.trim() || null, obrigatorio: false });
        continue;
      }
      if (!it.titulo?.trim()) return setErro(`Informe o texto da pergunta ${i + 1}.`);
      const base: ItemFormulario = {
        id: it.id,
        tipo: it.tipo,
        titulo: it.titulo.trim(),
        descricao: it.descricao?.trim() || null,
        obrigatorio: it.obrigatorio,
      };
      if (it.tipo === 'aberto') base.longo = !!it.longo;
      if (it.tipo === 'booleano') base.estilo = it.estilo || 'verdadeiro_falso';
      if (it.tipo === 'marcacao' || it.tipo === 'selecao') {
        const ops = (it.opcoes || []).map((o) => o.trim()).filter(Boolean);
        if (!ops.length) return setErro(`Adicione ao menos uma opção na pergunta "${base.titulo}".`);
        base.opcoes = ops;
      }
      limpos.push(base);
    }

    setSalvando(true);
    try {
      if (modelo) {
        const r = await formulariosApi.atualizarModelo(modelo.id, {
          titulo: titulo.trim(),
          descricao: descricao.trim() || null,
          itens: limpos,
          ativo,
        });
        await onSalvo(r.modelo, false);
      } else {
        const r = await formulariosApi.criarModelo({
          titulo: titulo.trim(),
          descricao: descricao.trim() || null,
          itens: limpos,
          ativo,
        });
        await onSalvo(r.modelo, true);
      }
    } catch (err) {
      setErro(erroMsg(err, 'Não foi possível salvar o formulário.'));
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Modal
      titulo={previa && modelo ? modelo.titulo : modelo ? 'Editar formulário' : 'Novo formulário ou questionário'}
      sub={previa
        ? 'Pré-visualização de como o formulário será apresentado ao cliente.'
        : 'Adicione textos informativos e os campos que o cliente deverá responder. O modelo pode ser enviado a qualquer cliente.'}
      onFechar={onFechar}
      largura={780}
    >
      <form onSubmit={salvar} className="k-form">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="flex items-center gap-2 text-[13px] k-suave">
            <input type="checkbox" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} />
            Modelo ativo para novos envios
          </label>
          <button
            type="button"
            className="sl-btn-claro sl-btn-mini border border-[var(--sl-linha)]"
            onClick={() => setPrevia((p) => !p)}
          >
            <Eye className="w-3.5 h-3.5" /> {previa ? 'Voltar ao editor' : 'Pré-visualizar'}
          </button>
        </div>

        {!previa ? (
          <>
            <Campo rotulo="Título do formulário">
              <input
                className="k-input"
                value={titulo}
                onChange={(e) => setTitulo(e.target.value)}
                placeholder="Ex.: Questionário trabalhista inicial"
                autoFocus
              />
            </Campo>
            <Campo rotulo="Texto de apresentação (opcional)">
              <textarea
                className="k-textarea"
                rows={2}
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
                placeholder="Explicação exibida no topo quando o cliente abrir o link."
              />
            </Campo>

            <div className="space-y-3">
              <div className="text-[12.5px] font-medium k-suave">Campos e blocos informativos ({itens.length})</div>
              {itens.length === 0 && (
                <div className="rounded-2xl border border-dashed border-[var(--sl-linha)] p-6 text-center text-[13px] k-suave">
                  Use os botões abaixo para adicionar textos informativos ou perguntas.
                </div>
              )}
              {itens.map((it, idx) => (
                <div key={it.id} className="rounded-2xl border border-[var(--sl-linha)] bg-black/[0.015] [html.tema-escuro_&]:bg-white/[0.03] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Pilula semPonto>{ROTULO_TIPO_CAMPO[it.tipo]}</Pilula>
                    <div className="flex items-center gap-1">
                      <button type="button" className="sl-btn-claro sl-btn-mini" title="Mover para cima" disabled={idx === 0} onClick={() => mover(idx, -1)}>
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button type="button" className="sl-btn-claro sl-btn-mini" title="Mover para baixo" disabled={idx === itens.length - 1} onClick={() => mover(idx, 1)}>
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button type="button" className="sl-btn-claro sl-btn-mini" title="Duplicar" onClick={() => duplicarItem(idx)}>
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button type="button" className="sl-btn-claro sl-btn-mini k-texto-urgente" title="Remover" onClick={() => remover(idx)}>
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="k-form k-form-2">
                    <Campo rotulo={it.tipo === 'texto' ? 'Título do bloco (opcional)' : 'Pergunta'}>
                      <input
                        className="k-input"
                        value={it.titulo || ''}
                        onChange={(e) => atualizarItem(idx, { titulo: e.target.value })}
                        placeholder={it.tipo === 'texto' ? 'Ex.: Documentos necessários' : 'Digite a pergunta'}
                      />
                    </Campo>
                    <Campo rotulo={it.tipo === 'texto' ? 'Texto informativo' : 'Texto de ajuda (opcional)'}>
                      <input
                        className="k-input"
                        value={it.descricao || ''}
                        onChange={(e) => atualizarItem(idx, { descricao: e.target.value })}
                        placeholder={it.tipo === 'texto' ? 'Texto exibido para orientar o cliente' : 'Dica curta abaixo da pergunta'}
                      />
                    </Campo>
                  </div>

                  {it.tipo === 'aberto' && (
                    <div className="flex flex-wrap items-center gap-4 text-[13px]">
                      <label className="flex items-center gap-2">
                        <input type="checkbox" checked={!!it.longo} onChange={(e) => atualizarItem(idx, { longo: e.target.checked })} />
                        Texto longo (parágrafo)
                      </label>
                      <label className="flex items-center gap-2">
                        <input type="checkbox" checked={it.obrigatorio} onChange={(e) => atualizarItem(idx, { obrigatorio: e.target.checked })} />
                        Obrigatório
                      </label>
                    </div>
                  )}

                  {it.tipo === 'booleano' && (
                    <div className="flex flex-wrap items-center gap-4 text-[13px]">
                      <select
                        className="k-select"
                        value={it.estilo || 'verdadeiro_falso'}
                        onChange={(e) => atualizarItem(idx, { estilo: e.target.value as 'verdadeiro_falso' | 'sim_nao' })}
                      >
                        <option value="verdadeiro_falso">Rótulos: Verdadeiro / Falso</option>
                        <option value="sim_nao">Rótulos: Sim / Não</option>
                      </select>
                      <label className="flex items-center gap-2">
                        <input type="checkbox" checked={it.obrigatorio} onChange={(e) => atualizarItem(idx, { obrigatorio: e.target.checked })} />
                        Obrigatório
                      </label>
                    </div>
                  )}

                  {(it.tipo === 'marcacao' || it.tipo === 'selecao') && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[12.5px] k-suave">Opções ({it.opcoes?.length || 0})</span>
                        <label className="flex items-center gap-2 text-[13px]">
                          <input type="checkbox" checked={it.obrigatorio} onChange={(e) => atualizarItem(idx, { obrigatorio: e.target.checked })} />
                          Obrigatório
                        </label>
                      </div>
                      {(it.opcoes || []).map((op, opIdx) => (
                        <div key={opIdx} className="flex items-center gap-2">
                          <input
                            className="k-input flex-1"
                            value={op}
                            onChange={(e) => atualizarOpcao(idx, opIdx, e.target.value)}
                            placeholder={`Opção ${opIdx + 1}`}
                          />
                          <button
                            type="button"
                            className="sl-btn-claro sl-btn-mini"
                            disabled={(it.opcoes?.length || 0) <= 1}
                            onClick={() => removerOpcao(idx, opIdx)}
                            title="Remover opção"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                      <button type="button" className="sl-btn-claro sl-btn-mini border border-[var(--sl-linha)]" onClick={() => adicionarOpcao(idx)}>
                        <Plus className="w-3.5 h-3.5" /> Adicionar opção
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button type="button" className="sl-btn-claro sl-btn-mini border border-[var(--sl-linha)]" onClick={() => adicionarItem('texto')}>
                <Type className="w-3.5 h-3.5" /> Texto informativo
              </button>
              <button type="button" className="sl-btn-claro sl-btn-mini border border-[var(--sl-linha)]" onClick={() => adicionarItem('aberto')}>
                <AlignLeft className="w-3.5 h-3.5" /> Campo aberto
              </button>
              <button type="button" className="sl-btn-claro sl-btn-mini border border-[var(--sl-linha)]" onClick={() => adicionarItem('marcacao')}>
                <CheckSquare className="w-3.5 h-3.5" /> Marcação
              </button>
              <button type="button" className="sl-btn-claro sl-btn-mini border border-[var(--sl-linha)]" onClick={() => adicionarItem('selecao')}>
                <ListChecks className="w-3.5 h-3.5" /> Seleção
              </button>
              <button type="button" className="sl-btn-claro sl-btn-mini border border-[var(--sl-linha)]" onClick={() => adicionarItem('booleano')}>
                <ToggleLeft className="w-3.5 h-3.5" /> Verdadeiro / Falso
              </button>
            </div>
          </>
        ) : (
          <div className="rounded-2xl border border-[var(--sl-linha)] p-5 space-y-4">
            <div>
              <h3 className="text-lg font-semibold">{titulo || 'Sem título'}</h3>
              {descricao && <p className="text-[13.5px] k-suave whitespace-pre-wrap mt-1">{descricao}</p>}
            </div>
            {itens.map((it, idx) => (
              <div key={it.id} className="space-y-1.5 border-t border-[var(--sl-linha)] pt-3">
                {it.tipo === 'texto' ? (
                  <>
                    {it.titulo && <b className="text-[14px]">{it.titulo}</b>}
                    {it.descricao && <p className="text-[13px] k-suave whitespace-pre-wrap">{it.descricao}</p>}
                  </>
                ) : (
                  <>
                    <div className="text-[13.5px] font-medium">
                      {idx + 1}. {it.titulo || '(sem pergunta)'} {it.obrigatorio && <span className="k-texto-urgente">*</span>}
                    </div>
                    {it.descricao && <p className="text-[12.5px] k-suave">{it.descricao}</p>}
                    {it.tipo === 'aberto' && (
                      <div className="k-input opacity-60">{it.longo ? 'Resposta longa…' : 'Resposta curta…'}</div>
                    )}
                    {it.tipo === 'marcacao' && (it.opcoes || []).map((op) => (
                      <div key={op} className="text-[13px] flex items-center gap-2 k-suave"><input type="checkbox" disabled /> {op}</div>
                    ))}
                    {it.tipo === 'selecao' && (it.opcoes || []).map((op) => (
                      <div key={op} className="text-[13px] flex items-center gap-2 k-suave"><input type="radio" disabled /> {op}</div>
                    ))}
                    {it.tipo === 'booleano' && (
                      <div className="flex gap-2">
                        <Pilula semPonto>{it.estilo === 'sim_nao' ? 'Sim' : 'Verdadeiro'}</Pilula>
                        <Pilula semPonto>{it.estilo === 'sim_nao' ? 'Não' : 'Falso'}</Pilula>
                      </div>
                    )}
                  </>
                )}
              </div>
            ))}
          </div>
        )}

        {erro && <div className="k-modal-erro">{erro}</div>}
        <div className="k-modal-rodape">
          <button type="button" className="sl-btn-claro border border-[var(--sl-linha)]" onClick={onFechar}>Cancelar</button>
          <button type="submit" className="sl-btn-escuro" disabled={salvando}>
            {salvando ? 'Salvando…' : modelo ? 'Salvar alterações' : 'Criar formulário'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ============================================================================
// Modal de Envio para Cliente (gera link único + envio pelo WhatsApp interno)
// ============================================================================
export function ModalEnviarFormulario({
  modeloInicial,
  clienteInicial,
  onFechar,
  onEnviado,
}: {
  modeloInicial?: ModeloFormulario | null;
  clienteInicial?: Pick<Cliente, 'id' | 'nome' | 'cpf_cnpj' | 'telefone' | 'whatsapp_autorizado'> | null;
  onFechar: () => void;
  onEnviado: (envio: EnvioFormulario) => void | Promise<void>;
}) {
  const [modelos, setModelos] = useState<ModeloFormulario[]>([]);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [statusWa, setStatusWa] = useState<StatusWhatsappFormularios | null>(null);
  const [modeloId, setModeloId] = useState<string>(modeloInicial ? String(modeloInicial.id) : '');
  const [clienteId, setClienteId] = useState<string>(clienteInicial ? String(clienteInicial.id) : '');
  const [validadeDias, setValidadeDias] = useState<string>('15');
  const [enviarWa, setEnviarWa] = useState(false);
  const [mensagemWa, setMensagemWa] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [resultado, setResultado] = useState<{ envio: EnvioFormulario; waErro: string | null; waEnviado: boolean } | null>(null);

  useEffect(() => {
    void Promise.all([
      modeloInicial ? Promise.resolve({ modelos: [modeloInicial] }) : formulariosApi.listarModelos(true),
      clienteInicial ? Promise.resolve({ clientes: [] as Cliente[] }) : clientesApi.listar('', 'ativos', 500),
      formulariosApi.statusWhatsapp().catch(() => ({ conectado: false, numero: null, nome: null, erro: 'Não foi possível verificar o WhatsApp.' })),
    ]).then(([m, c, st]) => {
      setModelos(m.modelos);
      if (!modeloInicial && m.modelos.length === 1) setModeloId(String(m.modelos[0].id));
      setClientes(c.clientes);
      setStatusWa(st);
    });
  }, [modeloInicial, clienteInicial]);

  const clienteSelecionado = clienteInicial
    ? clienteInicial
    : clientes.find((c) => String(c.id) === clienteId) || null;
  const temDocumento = !!clienteSelecionado?.cpf_cnpj && String(clienteSelecionado.cpf_cnpj).replace(/[^A-Za-z0-9]/g, '').length >= 3;
  const temTelefone = !!clienteSelecionado?.telefone && String(clienteSelecionado.telefone).replace(/\D/g, '').length >= 10;
  const autorizadoWa = !!clienteSelecionado?.whatsapp_autorizado;
  const podeEnviarWa = !!statusWa?.conectado && autorizadoWa && temTelefone;

  useEffect(() => {
    if (!podeEnviarWa && enviarWa) setEnviarWa(false);
  }, [podeEnviarWa, enviarWa]);

  const motivoWaBloqueado = !clienteSelecionado
    ? null
    : !autorizadoWa
      ? 'O cliente ainda não autorizou avisos pelo WhatsApp (marque no cadastro dele).'
      : !temTelefone
        ? 'O cliente não possui telefone válido cadastrado.'
        : !statusWa?.conectado
          ? 'O WhatsApp interno do escritório não está conectado no momento.'
          : null;

  async function copiar(texto: string) {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch { /* ignora */ }
  }

  async function gerar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    if (!modeloId) return setErro('Escolha qual formulário enviar.');
    if (!clienteId) return setErro('Selecione o cliente destinatário.');
    const val = validadeDias.trim() ? Number(validadeDias) : null;
    if (val !== null && (!Number.isInteger(val) || val < 1 || val > 365)) {
      return setErro('A validade deve ser entre 1 e 365 dias (ou deixe em branco para sem vencimento).');
    }

    setSalvando(true);
    try {
      const r = await formulariosApi.criarEnvio({
        modelo_id: Number(modeloId),
        cliente_id: Number(clienteId),
        validade_dias: val,
        enviar_whatsapp: enviarWa && podeEnviarWa,
        mensagem_whatsapp: enviarWa && mensagemWa.trim() ? mensagemWa.trim() : undefined,
      });
      setResultado({
        envio: r.envio,
        waEnviado: !!r.whatsapp?.enviado,
        waErro: r.whatsapp && !r.whatsapp.enviado ? r.whatsapp.erro : null,
      });
      await onEnviado(r.envio);
    } catch (err) {
      setErro(erroMsg(err, 'Não foi possível gerar o link do formulário.'));
    } finally {
      setSalvando(false);
    }
  }

  if (resultado) {
    const link = resolverLinkPublico(resultado.envio) || '';
    return (
      <Modal titulo="Link gerado com sucesso" sub={`Destinatário: ${resultado.envio.cliente_nome}`} onFechar={onFechar} largura={560}>
        <div className="space-y-4">
          {resultado.waEnviado && (
            <div className="k-aviso" data-tom="ok">
              <Check className="w-4 h-4 mt-0.5" />
              Link enviado pelo módulo interno de WhatsApp.
            </div>
          )}
          {resultado.waErro && (
            <div className="k-aviso" data-tom="alerta">
              <ShieldAlert className="w-4 h-4 mt-0.5" />
              O link foi criado, mas não saiu pelo WhatsApp: {resultado.waErro}
            </div>
          )}
          <Campo rotulo="Link único do formulário">
            <div className="flex gap-2">
              <input className="k-input k-mono flex-1 text-[12.5px]" readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
              <button type="button" className="sl-btn-escuro shrink-0" onClick={() => void copiar(link)}>
                {copiado ? <><Check className="w-4 h-4" /> Copiado</> : <><Copy className="w-4 h-4" /> Copiar link</>}
              </button>
            </div>
          </Campo>
          <p className="text-[12.5px] k-suave">
            {resultado.envio.cliente_tem_documento
              ? 'Ao abrir, o cliente confirmará os 3 primeiros dígitos do CPF/CNPJ e o aceite LGPD antes de enviar.'
              : 'Este cliente não tem CPF/CNPJ cadastrado: o preenchimento será liberado diretamente pelo link único (com aceite LGPD obrigatório).'}
          </p>
          <div className="k-modal-rodape">
            <button type="button" className="sl-btn-escuro" onClick={onFechar}>Concluir</button>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      titulo="Enviar formulário ao cliente"
      sub="Cada envio gera um link único com cópia das perguntas daquele momento."
      onFechar={onFechar}
      largura={600}
    >
      <form onSubmit={gerar} className="k-form">
        {!modeloInicial && (
          <Campo rotulo="Formulário">
            <select className="k-select w-full" value={modeloId} onChange={(e) => setModeloId(e.target.value)}>
              <option value="">Escolha um modelo ativo…</option>
              {modelos.map((m) => <option key={m.id} value={String(m.id)}>{m.titulo}</option>)}
            </select>
          </Campo>
        )}
        {modeloInicial && (
          <div className="rounded-xl bg-black/[0.025] [html.tema-escuro_&]:bg-white/[0.04] px-3.5 py-2.5 text-[13.5px]">
            <span className="k-suave text-[12px] block">Formulário selecionado</span>
            <b>{modeloInicial.titulo}</b>
          </div>
        )}

        {!clienteInicial && (
          <Campo rotulo="Cliente">
            <SeletorCliente
              largo
              obrigatorio
              clientes={clientes.map((c) => ({ id: c.id, nome: c.nome, documento: c.cpf_cnpj }))}
              valor={clienteId}
              onChange={setClienteId}
            />
          </Campo>
        )}

        {clienteSelecionado && !temDocumento && (
          <div className="k-aviso" data-tom="alerta">
            <ShieldAlert className="w-4 h-4 mt-0.5" />
            Este cliente está sem CPF/CNPJ cadastrado. O link abrirá sem pedir os 3 primeiros dígitos do documento.
          </div>
        )}

        <Campo rotulo="Validade do link em dias (opcional)">
          <input
            className="k-input w-36"
            type="number"
            min={1}
            max={365}
            placeholder="Sem prazo"
            value={validadeDias}
            onChange={(e) => setValidadeDias(e.target.value)}
          />
        </Campo>

        <div className="rounded-2xl border border-[var(--sl-linha)] p-4 space-y-2.5">
          <label className={`flex items-start gap-2.5 text-[13.5px] ${podeEnviarWa ? 'cursor-pointer' : 'opacity-60'}`}>
            <input
              type="checkbox"
              className="mt-0.5"
              disabled={!podeEnviarWa}
              checked={enviarWa}
              onChange={(e) => setEnviarWa(e.target.checked)}
            />
            <span>
              <b className="flex items-center gap-1.5"><MessageCircle className="w-4 h-4" /> Enviar também pelo WhatsApp interno</b>
              <small className="block k-suave">
                {motivoWaBloqueado
                  ? `${motivoWaBloqueado} Você poderá copiar o link na próxima etapa.`
                  : 'Envia a mensagem com o link direto pela conexão interna de WhatsApp do escritório.'}
              </small>
            </span>
          </label>
          {enviarWa && podeEnviarWa && (
            <Campo rotulo="Mensagem personalizada (opcional)">
              <textarea
                className="k-textarea"
                rows={3}
                value={mensagemWa}
                onChange={(e) => setMensagemWa(e.target.value)}
                placeholder="Deixe em branco para usar o texto padrão com o nome do cliente e o link."
              />
            </Campo>
          )}
        </div>

        {erro && <div className="k-modal-erro">{erro}</div>}
        <div className="k-modal-rodape">
          <button type="button" className="sl-btn-claro border border-[var(--sl-linha)]" onClick={onFechar}>Cancelar</button>
          <button type="submit" className="sl-btn-escuro" disabled={salvando || (!modeloInicial && modelos.length === 0)}>
            <Send className="w-4 h-4" />
            {salvando ? 'Gerando…' : enviarWa ? 'Gerar e enviar' : 'Gerar link'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ============================================================================
// Modal de Detalhes e Respostas de um Envio
// ============================================================================
export function ModalRespostaFormulario({
  envioId,
  onFechar,
  onAtualizado,
}: {
  envioId: number;
  onFechar: () => void;
  onAtualizado?: () => void | Promise<void>;
}) {
  const [envio, setEnvio] = useState<EnvioFormulario | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro(null);
    try {
      const r = await formulariosApi.obterEnvio(envioId);
      setEnvio(r.envio);
      if (r.envio.situacao === 'respondido' && !r.envio.visto_em) {
        await formulariosApi.marcarVisto(envioId).catch(() => {});
        await onAtualizado?.();
      }
    } catch (e) {
      setErro(erroMsg(e, 'Não foi possível carregar este envio.'));
    } finally {
      setCarregando(false);
    }
  }, [envioId, onAtualizado]);

  useEffect(() => { void carregar(); }, [carregar]);

  async function copiarLink() {
    if (!envio) return;
    const link = resolverLinkPublico(envio);
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch { /* ignora */ }
  }

  async function reenviarWhatsapp() {
    if (!envio) return;
    setOcupado('wa'); setErro(null); setAviso(null);
    try {
      await formulariosApi.enviarWhatsapp(envio.id);
      setAviso('Link enviado pelo WhatsApp interno.');
      await carregar();
      await onAtualizado?.();
    } catch (e) {
      setErro(erroMsg(e, 'Não foi possível enviar pelo WhatsApp interno.'));
    } finally { setOcupado(null); }
  }

  async function cancelar() {
    if (!envio) return;
    setOcupado('cancelar'); setErro(null); setAviso(null);
    try {
      await formulariosApi.cancelarEnvio(envio.id);
      setAviso('Envio cancelado. O link foi desativado.');
      await carregar();
      await onAtualizado?.();
    } catch (e) {
      setErro(erroMsg(e, 'Não foi possível cancelar o envio.'));
    } finally { setOcupado(null); }
  }

  async function salvarEmDocumentos() {
    if (!envio) return;
    setOcupado('doc'); setErro(null); setAviso(null);
    try {
      const r = await formulariosApi.salvarComoDocumento(envio.id);
      setAviso(r.ja_existia ? 'Este formulário já estava salvo em Documentos do cliente.' : `Salvo em Documentos: ${r.documento.nome_arquivo}`);
      await carregar();
      await onAtualizado?.();
    } catch (e) {
      setErro(erroMsg(e, 'Não foi possível salvar em Documentos.'));
    } finally { setOcupado(null); }
  }

  const link = envio ? resolverLinkPublico(envio) : null;

  return (
    <Modal
      titulo={envio?.titulo || 'Formulário'}
      sub={envio ? `${envio.cliente_nome} · enviado em ${formatarDataHora(envio.enviado_em)}` : 'Carregando…'}
      onFechar={onFechar}
      largura={720}
    >
      {carregando ? (
        <div className="py-8 text-center k-suave text-[13.5px]">Carregando…</div>
      ) : !envio ? (
        <div className="k-modal-erro">{erro || 'Não encontrado.'}</div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {pilulaEnvio(envio)}
              {envio.respondido_em && <span className="text-[12.5px] k-suave">Respondido em {formatarDataHora(envio.respondido_em)}</span>}
              {envio.situacao === 'pendente' && envio.expira_em && (
                <span className="text-[12.5px] k-suave">Expira em {dataBr(envio.expira_em)}</span>
              )}
              {envio.whatsapp_enviado_em && <Pilula semPonto>Enviado no WhatsApp</Pilula>}
              {envio.documento_arquivo_id && <Pilula tom="ok" semPonto><FileCheck2 className="w-3 h-3 inline mr-1" />Salvo em Documentos</Pilula>}
            </div>
          </div>

          {aviso && <div className="k-aviso" data-tom="ok"><Check className="w-4 h-4 mt-0.5" />{aviso}</div>}
          {erro && <div className="k-aviso" data-tom="urgente"><ShieldAlert className="w-4 h-4 mt-0.5" />{erro}</div>}

          {envio.situacao === 'pendente' && !envio.expirado && link && (
            <Campo rotulo="Link único do cliente">
              <div className="flex gap-2">
                <input className="k-input k-mono flex-1 text-[12.5px]" readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
                <button type="button" className="sl-btn-claro border border-[var(--sl-linha)] shrink-0" onClick={() => void copiarLink()}>
                  {copiado ? <><Check className="w-4 h-4" /> Copiado</> : <><Copy className="w-4 h-4" /> Copiar</>}
                </button>
              </div>
            </Campo>
          )}

          <div className="space-y-3 max-h-[50vh] overflow-y-auto pr-1">
            {(() => {
              let num = 0;
              return (envio.itens_snapshot || []).map((it) => {
                if (it.tipo === 'texto') {
                  return (
                    <div key={it.id} className="rounded-xl bg-black/[0.025] [html.tema-escuro_&]:bg-white/[0.04] px-4 py-3">
                      {it.titulo && <b className="text-[13.5px] block">{it.titulo}</b>}
                      {it.descricao && <p className="text-[12.5px] k-suave whitespace-pre-wrap mt-0.5">{it.descricao}</p>}
                    </div>
                  );
                }
                num += 1;
                const val = envio.respostas?.[it.id];
                let textoResp = '—';
                if (envio.situacao === 'respondido') {
                  if (it.tipo === 'booleano') {
                    textoResp = val === true ? (it.estilo === 'sim_nao' ? 'Sim' : 'Verdadeiro') : val === false ? (it.estilo === 'sim_nao' ? 'Não' : 'Falso') : '(não respondido)';
                  } else if (it.tipo === 'marcacao') {
                    textoResp = Array.isArray(val) && val.length ? val.join(', ') : '(nenhuma opção marcada)';
                  } else {
                    textoResp = val ? String(val) : '(não respondido)';
                  }
                }
                return (
                  <div key={it.id} className="rounded-xl border border-[var(--sl-linha)] px-4 py-3 space-y-1">
                    <div className="text-[13px] font-medium">
                      <span className="k-suave mr-1">{num}.</span>
                      {it.titulo}
                    </div>
                    <div className="text-[13.5px] whitespace-pre-wrap k-suave">
                      {envio.situacao === 'respondido' ? <span className="text-[var(--sl-tinta)]">{textoResp}</span> : 'Aguardando resposta do cliente.'}
                    </div>
                  </div>
                );
              });
            })()}
          </div>

          {envio.consentiu_em && (
            <p className="text-[12px] k-suave">
              Aceite de ciência e privacidade (LGPD) registrado em {formatarDataHora(envio.consentiu_em)}.
            </p>
          )}

          <div className="k-modal-rodape flex-wrap">
            {envio.situacao === 'pendente' && !envio.expirado && (
              <>
                <button type="button" className="sl-btn-claro border border-[var(--sl-linha)] k-texto-urgente" disabled={!!ocupado} onClick={() => void cancelar()}>
                  <XCircle className="w-4 h-4" /> Cancelar link
                </button>
                <button type="button" className="sl-btn-claro border border-[var(--sl-linha)]" disabled={!!ocupado} onClick={() => void reenviarWhatsapp()}>
                  <MessageCircle className="w-4 h-4" /> {ocupado === 'wa' ? 'Enviando…' : 'Enviar no WhatsApp'}
                </button>
              </>
            )}
            <a
              href={formulariosApi.urlPdf(envio.id)}
              target="_blank"
              rel="noreferrer"
              className="sl-btn-claro border border-[var(--sl-linha)] inline-flex items-center gap-1.5"
            >
              <Download className="w-4 h-4" /> Baixar PDF
            </a>
            {envio.situacao === 'respondido' && (
              <button
                type="button"
                className="sl-btn-escuro"
                disabled={!!ocupado || !!envio.documento_arquivo_id}
                onClick={() => void salvarEmDocumentos()}
              >
                <FolderPlus className="w-4 h-4" />
                {envio.documento_arquivo_id ? 'Já salvo em Documentos' : ocupado === 'doc' ? 'Salvando…' : 'Salvar em Documentos'}
              </button>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}

// ============================================================================
// Seção compacta dentro da página individual do cliente (PaginaDoCliente)
// ============================================================================
export function SecaoFormulariosDoCliente({ cliente }: {
  cliente: Pick<Cliente, 'id' | 'nome' | 'cpf_cnpj' | 'telefone' | 'whatsapp_autorizado' | 'ativo'>;
}) {
  const [envios, setEnvios] = useState<EnvioFormulario[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [enviarAberto, setEnviarAberto] = useState(false);
  const [abertoId, setAbertoId] = useState<number | null>(null);

  const carregar = useCallback(async () => {
    try {
      const r = await formulariosApi.listarEnvios({ cliente: cliente.id });
      setEnvios(r.envios);
    } catch {
      setEnvios([]);
    } finally {
      setCarregando(false);
    }
  }, [cliente.id]);

  useEffect(() => { void carregar(); }, [carregar]);

  return (
    <div className="k-lista">
      <div className="flex items-center justify-between gap-2 pb-2 pt-1">
        <span className="text-[12.5px] k-suave">{envios.length} {envios.length === 1 ? 'formulário' : 'formulários'}</span>
        {cliente.ativo && (
          <button type="button" className="sl-btn-escuro sl-btn-mini" onClick={() => setEnviarAberto(true)}>
            <Send className="w-3.5 h-3.5" /> Enviar formulário
          </button>
        )}
      </div>

      {carregando ? (
        <div className="k-vazio">Carregando…</div>
      ) : envios.length === 0 ? (
        <div className="k-vazio">Nenhum formulário enviado para este cliente.</div>
      ) : (
        envios.map((e) => (
          <button key={e.id} type="button" className="k-linha k-linha-clicavel w-full text-left" onClick={() => setAbertoId(e.id)}>
            <span className="sl-mini-icone"><ClipboardList className="w-[15px] h-[15px]" strokeWidth={1.7} /></span>
            <span className="k-linha-corpo">
              <b>{e.titulo}</b>
              <small>enviado em {dataBr(e.enviado_em)}{e.respondido_em ? ` · respondido ${dataBr(e.respondido_em)}` : ''}</small>
            </span>
            {pilulaEnvio(e)}
          </button>
        ))
      )}

      {enviarAberto && (
        <ModalEnviarFormulario
          clienteInicial={cliente}
          onFechar={() => setEnviarAberto(false)}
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
    </div>
  );
}
