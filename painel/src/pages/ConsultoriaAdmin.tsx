// Gestão da Área de Clientes / Consultoria dentro do SISJUS (#consultoria).
// Permite criar/gerenciar membros (senha provisória no padrão Equipe), turmas/liberações manuais,
// categorias, cursos, módulos, aulas (PandaVideo ou texto) e anexos.
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Award,
  BookOpen,
  Check,
  ClipboardCheck,
  Copy,
  ExternalLink,
  FileText,
  FolderOpen,
  GraduationCap,
  KeyRound,
  Layers,
  LifeBuoy,
  MessageSquare,
  Paperclip,
  Pencil,
  Pin,
  Play,
  Plus,
  Search,
  Send,
  Subtitles,
  Trash2,
  Trophy,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import { cargoPode, type SessaoRito } from '../lib/api';
import {
  consultoriaAdminApi,
  ErroApi,
  type ConsAtendimentoAdmin,
  type ConsCategoria,
  type ConsCertificadoAdmin,
  type ConsComentarioAdmin,
  type ConsComunidadeAdmin,
  type ConsCursoResumo,
  type ConsMembroAdmin,
  type ConsModuloAdmin,
  type ConsPostAdmin,
  type ConsQuizAdmin,
  type ConsQuizPerguntaAdmin,
  type ConsQuizTentativaAdmin,
  type ConsRankingAdminItem,
  type ConsResumo,
  type ConsTurma,
} from '../consultoria/api-consultoria';
import {
  formatarBytes,
  formatarDuracaoCurta,
  lerArquivoBase64,
  mmssParaSegundos,
  segundosParaMmss,
} from '../consultoria/format';
import { Botao, Grupo, Kpi, Modal, Pagina, Topo } from '../ui/kit';

type Aba = 'resumo' | 'membros' | 'turmas' | 'conteudo' | 'quizzes' | 'comunidades' | 'moderacao' | 'certificados' | 'ranking';

export function PaginaConsultoriaAdmin({ sessao }: { sessao: SessaoRito }) {
  const podeCriar = cargoPode(sessao, 'consultoria', 'criar');
  const podeEditar = cargoPode(sessao, 'consultoria', 'editar');
  const podeApagar = cargoPode(sessao, 'consultoria', 'apagar');

  const [aba, setAba] = useState<Aba>('resumo');
  const [resumo, setResumo] = useState<ConsResumo | null>(null);
  const [turmas, setTurmas] = useState<ConsTurma[]>([]);
  const [categorias, setCategorias] = useState<ConsCategoria[]>([]);
  const [cursos, setCursos] = useState<ConsCursoResumo[]>([]);
  const [erro, setErro] = useState<string | null>(null);

  const carregarBase = useCallback(async () => {
    setErro(null);
    try {
      const [r, t, cat, c] = await Promise.all([
        consultoriaAdminApi.resumo(),
        consultoriaAdminApi.turmas(),
        consultoriaAdminApi.categorias(),
        consultoriaAdminApi.cursos(),
      ]);
      setResumo(r.resumo);
      setTurmas(t.turmas);
      setCategorias(cat.categorias);
      setCursos(c.cursos);
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : 'Não foi possível carregar os dados da Consultoria.');
    }
  }, []);

  useEffect(() => {
    void carregarBase();
  }, [carregarBase]);

  return (
    <Pagina>
      <Topo
        titulo="Consultoria"
        acoes={
          <>
            <a
              href="/clientes"
              target="_blank"
              rel="noopener noreferrer"
              className="k-botao"
            >
              <ExternalLink className="w-4 h-4" /> Abrir Área de Clientes
            </a>
          </>
        }
      />

      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="k-abas" role="tablist">
          <button type="button" data-ativo={aba === 'resumo' ? 'true' : 'false'} onClick={() => setAba('resumo')}>
            Visão geral
          </button>
          <button type="button" data-ativo={aba === 'membros' ? 'true' : 'false'} onClick={() => setAba('membros')}>
            Membros
          </button>
          <button type="button" data-ativo={aba === 'turmas' ? 'true' : 'false'} onClick={() => setAba('turmas')}>
            Turmas e liberações
          </button>
          <button type="button" data-ativo={aba === 'conteudo' ? 'true' : 'false'} onClick={() => setAba('conteudo')}>
            Conteúdo
          </button>
          <button type="button" data-ativo={aba === 'quizzes' ? 'true' : 'false'} onClick={() => setAba('quizzes')}>
            Quizzes
          </button>
          <button type="button" data-ativo={aba === 'comunidades' ? 'true' : 'false'} onClick={() => setAba('comunidades')}>
            Comunidades
          </button>
          <button type="button" data-ativo={aba === 'moderacao' ? 'true' : 'false'} onClick={() => setAba('moderacao')}>
            Moderação e atendimento
            {(resumo?.atendimentos_abertos || 0) > 0 && (
              <span className="ml-1 min-w-[18px] px-1.5 rounded-full text-[10.5px] font-semibold text-white" style={{ backgroundColor: 'var(--sl-acento)' }}>
                {resumo?.atendimentos_abertos}
              </span>
            )}
          </button>
          <button type="button" data-ativo={aba === 'certificados' ? 'true' : 'false'} onClick={() => setAba('certificados')}>
            Certificados
          </button>
          <button type="button" data-ativo={aba === 'ranking' ? 'true' : 'false'} onClick={() => setAba('ranking')}>
            Ranking
          </button>
        </div>
      </div>

      {erro && (
        <div className="k-aviso" data-tom="urgente">
          {erro}
        </div>
      )}

      {aba === 'resumo' && (
        <AbaResumo resumo={resumo} onIrAba={setAba} />
      )}

      {aba === 'membros' && (
        <AbaMembros
          turmas={turmas}
          podeCriar={podeCriar}
          podeEditar={podeEditar}
          onMudou={carregarBase}
        />
      )}

      {aba === 'turmas' && (
        <AbaTurmas
          turmas={turmas}
          cursos={cursos}
          podeCriar={podeCriar}
          podeEditar={podeEditar}
          podeApagar={podeApagar}
          onMudou={carregarBase}
        />
      )}

      {aba === 'conteudo' && (
        <AbaConteudo
          categorias={categorias}
          cursos={cursos}
          podeCriar={podeCriar}
          podeEditar={podeEditar}
          podeApagar={podeApagar}
          onMudou={carregarBase}
        />
      )}

      {aba === 'moderacao' && (
        <AbaModeracao
          turmas={turmas}
          cursos={cursos}
          podeEditar={podeEditar}
          podeApagar={podeApagar}
          onMudou={carregarBase}
        />
      )}

      {aba === 'certificados' && (
        <AbaCertificados cursos={cursos} />
      )}

      {aba === 'quizzes' && (
        <AbaQuizzes cursos={cursos} podeCriar={podeCriar} podeApagar={podeApagar} />
      )}

      {aba === 'comunidades' && (
        <AbaComunidades turmas={turmas} podeCriar={podeCriar} podeEditar={podeEditar} podeApagar={podeApagar} />
      )}

      {aba === 'ranking' && (
        <AbaRanking turmas={turmas} />
      )}
    </Pagina>
  );
}

// ==================== ABA 1: VISÃO GERAL ====================
function AbaResumo({ resumo, onIrAba }: { resumo: ConsResumo | null; onIrAba: (a: Aba) => void }) {
  return (
    <div className="k-grade k-g4">
      <Kpi
        icone={Users}
        rotulo="Membros ativos"
        valor={resumo?.membros_ativos ?? '—'}
        nota={`${resumo?.membros_total ?? 0} cadastrado(s)`}
        onClick={() => onIrAba('membros')}
      />
      <Kpi
        icone={GraduationCap}
        rotulo="Matrículas ativas"
        valor={resumo?.matriculas_ativas ?? '—'}
        nota={`${resumo?.turmas_ativas ?? 0} turma(s) ativa(s)`}
        onClick={() => onIrAba('turmas')}
      />
      <Kpi
        icone={BookOpen}
        rotulo="Cursos publicados"
        valor={resumo?.cursos_publicados ?? '—'}
        nota={`${resumo?.cursos_total ?? 0} curso(s) no total`}
        onClick={() => onIrAba('conteudo')}
      />
      <Kpi
        icone={Award}
        rotulo="Certificados emitidos"
        valor={resumo?.certificados_emitidos ?? '—'}
        nota={`${resumo?.atendimentos_abertos ?? 0} atendimento(s) aberto(s)`}
        escuro
        onClick={() => onIrAba('certificados')}
      />
    </div>
  );
}

// ==================== MODAL: SENHA PROVISÓRIA ====================
function ModalSenhaProvisoria({
  titulo,
  email,
  senha,
  onFechar,
}: {
  titulo: string;
  email?: string;
  senha: string;
  onFechar: () => void;
}) {
  const [copiado, setCopiado] = useState(false);
  async function copiar() {
    await navigator.clipboard.writeText(senha).catch(() => {});
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  }
  return (
    <Modal
      titulo={titulo}
      sub="Esta senha provisória aparece apenas uma vez. No primeiro acesso em /clientes, a pessoa precisará criar uma nova senha."
      onFechar={onFechar}
      rodape={
        <Botao escuro onClick={onFechar}>Entendi</Botao>
      }
    >
      <div className="space-y-3">
        {email && (
          <div className="text-[13px] text-[var(--sl-suave)]">
            E-mail: <b className="text-[var(--sl-tinta)]">{email}</b>
          </div>
        )}
        <div className="flex items-center gap-2 p-3 rounded-[16px] bg-[var(--k-campo)]">
          <code className="flex-1 text-[16px] font-semibold tracking-wide select-all k-mono">{senha}</code>
          <Botao onClick={() => void copiar()} icone={copiado ? Check : Copy}>
            {copiado ? 'Copiado' : 'Copiar'}
          </Botao>
        </div>
      </div>
    </Modal>
  );
}

// ==================== ABA 2: MEMBROS ====================
function AbaMembros({
  turmas,
  podeCriar,
  podeEditar,
  onMudou,
}: {
  turmas: ConsTurma[];
  podeCriar: boolean;
  podeEditar: boolean;
  onMudou: () => Promise<void>;
}) {
  const [membros, setMembros] = useState<ConsMembroAdmin[]>([]);
  const [busca, setBusca] = useState('');
  const [filtroAtivo, setFiltroAtivo] = useState('');
  const [filtroTurma, setFiltroTurma] = useState('');
  const [carregando, setCarregando] = useState(true);

  const [novoAberto, setNovoAberto] = useState(false);
  const [novoNome, setNovoNome] = useState('');
  const [novoEmail, setNovoEmail] = useState('');
  const [novoTelefone, setNovoTelefone] = useState('');
  const [novasTurmas, setNovasTurmas] = useState<number[]>([]);
  const [salvandoNovo, setSalvandoNovo] = useState(false);
  const [erroNovo, setErroNovo] = useState<string | null>(null);

  const [senhaExibida, setSenhaExibida] = useState<{ titulo: string; email?: string; senha: string } | null>(null);
  const [detalheId, setDetalheId] = useState<number | null>(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const res = await consultoriaAdminApi.membros({
        q: busca.trim() || undefined,
        ativo: filtroAtivo || undefined,
        turma: filtroTurma || undefined,
      });
      setMembros(res.membros);
    } finally {
      setCarregando(false);
    }
  }, [busca, filtroAtivo, filtroTurma]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function criarMembro(e: FormEvent) {
    e.preventDefault();
    setErroNovo(null);
    setSalvandoNovo(true);
    try {
      const res = await consultoriaAdminApi.criarMembro({
        nome: novoNome.trim(),
        email: novoEmail.trim(),
        telefone: novoTelefone.trim() || undefined,
        turma_ids: novasTurmas,
      });
      setNovoAberto(false);
      setNovoNome('');
      setNovoEmail('');
      setNovoTelefone('');
      setNovasTurmas([]);
      setSenhaExibida({
        titulo: 'Membro criado',
        email: res.membro.email,
        senha: res.senha_provisoria,
      });
      await Promise.all([carregar(), onMudou()]);
    } catch (err) {
      setErroNovo(err instanceof ErroApi ? err.message : 'Não foi possível criar o membro.');
    } finally {
      setSalvandoNovo(false);
    }
  }

  return (
    <Grupo
      icone={Users}
      titulo="Membros"
      meio={
        <div className="k-busca">
          <Search className="w-4 h-4 shrink-0" />
          <input
            placeholder="Buscar por nome ou e-mail…"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        </div>
      }
      extra={
        <>
          <select className="k-select" value={filtroAtivo} onChange={(e) => setFiltroAtivo(e.target.value)}>
            <option value="">Todos</option>
            <option value="true">Ativos</option>
            <option value="false">Inativos</option>
          </select>
          <select className="k-select" value={filtroTurma} onChange={(e) => setFiltroTurma(e.target.value)}>
            <option value="">Todas as turmas</option>
            {turmas.map((t) => (
              <option key={t.id} value={String(t.id)}>{t.nome}</option>
            ))}
          </select>
          {podeCriar && (
            <Botao escuro icone={UserPlus} onClick={() => setNovoAberto(true)}>
              Novo membro
            </Botao>
          )}
        </>
      }
    >
      <div className="k-tabela-caixa">
        {carregando ? (
          <div className="k-vazio">Carregando membros…</div>
        ) : membros.length === 0 ? (
          <div className="k-vazio">
            <Users className="w-8 h-8" strokeWidth={1.4} />
            <b>Nenhum membro encontrado</b>
          </div>
        ) : (
          <table className="k-tabela">
            <thead>
              <tr>
                <th>Membro</th>
                <th>Turmas liberadas</th>
                <th>Último acesso</th>
                <th>Situação</th>
              </tr>
            </thead>
            <tbody>
              {membros.map((me) => (
                <tr key={me.id} data-clicavel="true" onClick={() => setDetalheId(me.id)}>
                  <td>
                    <div className="k-celula-nome">
                      <div>
                        <b>{me.nome}</b>
                        <small>{me.email}</small>
                      </div>
                    </div>
                  </td>
                  <td>
                    <div className="flex flex-wrap gap-1">
                      {(me.turmas || []).length === 0 ? (
                        <span className="k-suave text-xs">Nenhuma</span>
                      ) : (
                        me.turmas!.map((t) => (
                          <span key={t.id} className="k-pilula" data-sem-ponto="true">{t.nome}</span>
                        ))
                      )}
                    </div>
                  </td>
                  <td className="k-suave text-xs tabular-nums">
                    {me.ultimo_acesso ? new Date(me.ultimo_acesso.replace(' ', 'T')).toLocaleString('pt-BR') : 'Nunca acessou'}
                  </td>
                  <td>
                    <span className="k-pilula" data-tom={me.ativo ? 'ok' : 'suave'}>
                      {me.ativo ? 'Ativo' : 'Inativo'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {novoAberto && (
        <Modal
          titulo="Novo membro"
          sub="Uma senha provisória será gerada para o primeiro acesso em /clientes."
          onFechar={() => setNovoAberto(false)}
          rodape={
            <>
              <Botao onClick={() => setNovoAberto(false)}>Cancelar</Botao>
              <Botao escuro type="submit" form="form-novo-membro" disabled={salvandoNovo}>
                {salvandoNovo ? 'Criando…' : 'Criar membro'}
              </Botao>
            </>
          }
        >
          <form id="form-novo-membro" onSubmit={criarMembro} className="k-form">
            {erroNovo && <div role="alert" className="k-modal-erro">{erroNovo}</div>}
            <label className="k-campo">
              <span>Nome completo</span>
              <input className="k-input" required maxLength={120} value={novoNome} onChange={(e) => setNovoNome(e.target.value)} />
            </label>
            <div className="k-form k-form-2">
              <label className="k-campo">
                <span>E-mail</span>
                <input className="k-input" type="email" required maxLength={200} value={novoEmail} onChange={(e) => setNovoEmail(e.target.value)} />
              </label>
              <label className="k-campo">
                <span>Telefone (opcional)</span>
                <input className="k-input" maxLength={30} value={novoTelefone} onChange={(e) => setNovoTelefone(e.target.value)} />
              </label>
            </div>
            {turmas.length > 0 && (
              <div className="k-campo">
                <span>Liberar turmas iniciais</span>
                <div className="flex flex-wrap gap-2 mt-1">
                  {turmas.map((t) => {
                    const marcado = novasTurmas.includes(t.id);
                    return (
                      <label key={t.id} className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[var(--k-campo)] text-[13px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={marcado}
                          onChange={() => setNovasTurmas((prev) => (marcado ? prev.filter((id) => id !== t.id) : [...prev, t.id]))}
                        />
                        {t.nome}
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </form>
        </Modal>
      )}

      {detalheId !== null && (
        <ModalFichaMembro
          membroId={detalheId}
          turmas={turmas}
          podeEditar={podeEditar}
          onFechar={() => setDetalheId(null)}
          onSenhaGerada={(email, senha) => {
            setDetalheId(null);
            setSenhaExibida({ titulo: 'Nova senha provisória', email, senha });
          }}
          onMudou={async () => {
            await Promise.all([carregar(), onMudou()]);
          }}
        />
      )}

      {senhaExibida && (
        <ModalSenhaProvisoria
          titulo={senhaExibida.titulo}
          email={senhaExibida.email}
          senha={senhaExibida.senha}
          onFechar={() => setSenhaExibida(null)}
        />
      )}
    </Grupo>
  );
}

function ModalFichaMembro({
  membroId,
  turmas,
  podeEditar,
  onFechar,
  onSenhaGerada,
  onMudou,
}: {
  membroId: number;
  turmas: ConsTurma[];
  podeEditar: boolean;
  onFechar: () => void;
  onSenhaGerada: (email: string, senha: string) => void;
  onMudou: () => Promise<void>;
}) {
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [telefone, setTelefone] = useState('');
  const [ativo, setAtivo] = useState(true);
  const [matriculasAtivas, setMatriculasAtivas] = useState<Set<number>>(new Set());
  const [progresso, setProgresso] = useState<Array<{ curso_id: number; titulo: string; aulas_concluidas: number; total_aulas: number; pct: number }>>([]);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    setCarregando(true);
    consultoriaAdminApi
      .membro(membroId)
      .then((res) => {
        setNome(res.membro.nome);
        setEmail(res.membro.email);
        setTelefone(res.membro.telefone || '');
        setAtivo(res.membro.ativo);
        setMatriculasAtivas(new Set(res.matriculas.filter((m) => m.status === 'ativa').map((m) => m.turma_id)));
        setProgresso(res.progresso);
      })
      .catch((e) => setErro(e instanceof ErroApi ? e.message : 'Erro ao carregar membro.'))
      .finally(() => setCarregando(false));
  }, [membroId]);

  async function salvar() {
    setErro(null);
    setSalvando(true);
    try {
      await consultoriaAdminApi.editarMembro(membroId, {
        nome: nome.trim(),
        email: email.trim(),
        telefone: telefone.trim() || null,
        ativo,
      });
      await onMudou();
      onFechar();
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : 'Erro ao salvar.');
    } finally {
      setSalvando(false);
    }
  }

  async function alternarTurma(turmaId: number) {
    setErro(null);
    const tem = matriculasAtivas.has(turmaId);
    try {
      if (tem) {
        await consultoriaAdminApi.revogarMatricula(turmaId, membroId);
        setMatriculasAtivas((s) => { const n = new Set(s); n.delete(turmaId); return n; });
      } else {
        await consultoriaAdminApi.matricular(turmaId, [membroId]);
        setMatriculasAtivas((s) => { const n = new Set(s); n.add(turmaId); return n; });
      }
      await onMudou();
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : 'Não foi possível alterar a matrícula.');
    }
  }

  async function resetarSenha() {
    setErro(null);
    setSalvando(true);
    try {
      const res = await consultoriaAdminApi.redefinirSenhaMembro(membroId);
      await onMudou();
      onSenhaGerada(email, res.senha_provisoria);
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : 'Não foi possível redefinir a senha.');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Modal
      titulo="Ficha do membro"
      onFechar={onFechar}
      rodape={
        <>
          {podeEditar && (
            <Botao icone={KeyRound} onClick={() => void resetarSenha()} disabled={salvando}>
              Gerar nova senha
            </Botao>
          )}
          <div className="k-espaco" />
          <Botao onClick={onFechar}>Fechar</Botao>
          {podeEditar && (
            <Botao escuro onClick={() => void salvar()} disabled={salvando || carregando}>
              {salvando ? 'Salvando…' : 'Salvar'}
            </Botao>
          )}
        </>
      }
    >
      {erro && <div role="alert" className="k-modal-erro">{erro}</div>}
      {carregando ? (
        <div className="py-8 text-center text-sm text-[var(--sl-suave)]">Carregando…</div>
      ) : (
        <div className="space-y-5">
          <div className="k-form">
            <label className="k-campo">
              <span>Nome</span>
              <input className="k-input" disabled={!podeEditar} value={nome} onChange={(e) => setNome(e.target.value)} />
            </label>
            <div className="k-form k-form-2">
              <label className="k-campo">
                <span>E-mail</span>
                <input className="k-input" disabled={!podeEditar} type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
              </label>
              <label className="k-campo">
                <span>Telefone</span>
                <input className="k-input" disabled={!podeEditar} value={telefone} onChange={(e) => setTelefone(e.target.value)} />
              </label>
            </div>
            <label className="inline-flex items-center gap-2 text-[13.5px] cursor-pointer">
              <input type="checkbox" disabled={!podeEditar} checked={ativo} onChange={(e) => setAtivo(e.target.checked)} />
              <span>Acesso ativo (desmarcar encerra a sessão imediatamente)</span>
            </label>
          </div>

          <div>
            <div className="text-[12.5px] text-[var(--sl-suave)] mb-2">Turmas liberadas</div>
            {turmas.length === 0 ? (
              <div className="text-xs text-[var(--sl-suave)]">Nenhuma turma cadastrada.</div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {turmas.map((t) => {
                  const ativoTurma = matriculasAtivas.has(t.id);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      disabled={!podeEditar}
                      onClick={() => void alternarTurma(t.id)}
                      className={`k-chip !h-8 !text-[12.5px] ${!podeEditar ? 'opacity-60 cursor-not-allowed' : ''}`}
                      data-ativo={ativoTurma ? 'true' : 'false'}
                    >
                      {ativoTurma && <Check className="w-3.5 h-3.5" />}
                      {t.nome}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {progresso.length > 0 && (
            <div>
              <div className="text-[12.5px] text-[var(--sl-suave)] mb-2">Progresso nos cursos</div>
              <div className="space-y-2.5">
                {progresso.map((p) => (
                  <div key={p.curso_id} className="bg-[var(--k-campo)] rounded-[14px] px-3.5 py-2.5">
                    <div className="flex items-center justify-between text-[13px] mb-1.5">
                      <span className="font-medium truncate">{p.titulo}</span>
                      <span className="tabular-nums text-[var(--sl-suave)]">
                        {p.aulas_concluidas}/{p.total_aulas} ({p.pct}%)
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-[var(--sl-linha)] overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${p.pct}%`, backgroundColor: p.pct >= 100 ? 'var(--sl-ok)' : 'var(--sl-acento)' }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

// ==================== ABA 3: TURMAS E LIBERAÇÕES ====================
function AbaTurmas({
  turmas,
  cursos,
  podeCriar,
  podeEditar,
  podeApagar,
  onMudou,
}: {
  turmas: ConsTurma[];
  cursos: ConsCursoResumo[];
  podeCriar: boolean;
  podeEditar: boolean;
  podeApagar: boolean;
  onMudou: () => Promise<void>;
}) {
  const [selId, setSelId] = useState<number | null>(() => turmas[0]?.id ?? null);
  const [matriculas, setMatriculas] = useState<Array<{ membro_id: number; membro_nome: string; membro_email: string; expira_em: string | null }>>([]);
  const [todosMembros, setTodosMembros] = useState<ConsMembroAdmin[]>([]);
  const [novaAberta, setNovaAberta] = useState(false);
  const [novaNome, setNovaNome] = useState('');
  const [novaDesc, setNovaDesc] = useState('');
  const [matricularAberto, setMatricularAberto] = useState(false);
  const [membrosEscolhidos, setMembrosEscolhidos] = useState<number[]>([]);
  const [expiraEm, setExpiraEm] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!selId && turmas[0]) setSelId(turmas[0].id);
  }, [turmas, selId]);

  const turmaAtual = turmas.find((t) => t.id === selId) || null;

  const carregarMatriculas = useCallback(async () => {
    if (!selId) { setMatriculas([]); return; }
    const res = await consultoriaAdminApi.matriculasTurma(selId);
    setMatriculas(res.matriculas);
  }, [selId]);

  useEffect(() => {
    void carregarMatriculas();
  }, [carregarMatriculas]);

  async function criarTurma(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    try {
      const res = await consultoriaAdminApi.criarTurma({ nome: novaNome.trim(), descricao: novaDesc.trim() || undefined });
      setNovaAberta(false);
      setNovaNome('');
      setNovaDesc('');
      await onMudou();
      setSelId(res.turma.id);
    } catch (err) {
      setErro(err instanceof ErroApi ? err.message : 'Erro ao criar turma.');
    }
  }

  async function alternarCurso(cursoId: number) {
    if (!turmaAtual || !podeEditar) return;
    setErro(null);
    const atuais = new Set(turmaAtual.curso_ids || []);
    if (atuais.has(cursoId)) atuais.delete(cursoId);
    else atuais.add(cursoId);
    try {
      await consultoriaAdminApi.salvarCursosTurma(turmaAtual.id, [...atuais]);
      await onMudou();
    } catch (err) {
      setErro(err instanceof ErroApi ? err.message : 'Erro ao vincular cursos.');
    }
  }

  async function abrirMatricular() {
    const res = await consultoriaAdminApi.membros({ ativo: 'true' });
    setTodosMembros(res.membros);
    setMembrosEscolhidos([]);
    setExpiraEm('');
    setMatricularAberto(true);
  }

  async function confirmarMatricula() {
    if (!turmaAtual || !membrosEscolhidos.length) return;
    setErro(null);
    try {
      await consultoriaAdminApi.matricular(turmaAtual.id, membrosEscolhidos, expiraEm || null);
      setMatricularAberto(false);
      await Promise.all([carregarMatriculas(), onMudou()]);
    } catch (err) {
      setErro(err instanceof ErroApi ? err.message : 'Erro ao matricular.');
    }
  }

  async function revogar(membroId: number) {
    if (!turmaAtual) return;
    setErro(null);
    try {
      await consultoriaAdminApi.revogarMatricula(turmaAtual.id, membroId);
      await Promise.all([carregarMatriculas(), onMudou()]);
    } catch (err) {
      setErro(err instanceof ErroApi ? err.message : 'Erro ao revogar matrícula.');
    }
  }

  async function excluirTurma() {
    if (!turmaAtual || !window.confirm(`Excluir a turma "${turmaAtual.nome}"? As matrículas nela serão encerradas.`)) return;
    setErro(null);
    try {
      await consultoriaAdminApi.excluirTurma(turmaAtual.id);
      setSelId(null);
      await onMudou();
    } catch (err) {
      setErro(err instanceof ErroApi ? err.message : 'Erro ao excluir turma.');
    }
  }

  return (
    <div className="k-grade k-g-1-2">
      <Grupo
        icone={GraduationCap}
        titulo="Turmas"
        extra={podeCriar ? <Botao escuro icone={Plus} onClick={() => setNovaAberta(true)}>Nova</Botao> : undefined}
      >
        {turmas.length === 0 ? (
          <div className="k-vazio">Nenhuma turma criada ainda.</div>
        ) : (
          <div className="k-lista">
            {turmas.map((t) => (
              <button
                key={t.id}
                type="button"
                className="k-linha"
                onClick={() => setSelId(t.id)}
                style={t.id === selId ? { fontWeight: 600 } : undefined}
              >
                <div className="k-linha-corpo">
                  <b>{t.nome}</b>
                  <small>{t.total_cursos ?? t.curso_ids.length} curso(s) · {t.total_membros ?? 0} membro(s)</small>
                </div>
                {!t.ativa && <span className="k-pilula" data-tom="suave">Inativa</span>}
              </button>
            ))}
          </div>
        )}
      </Grupo>

      <Grupo
        titulo={turmaAtual ? turmaAtual.nome : 'Selecione uma turma'}
        extra={
          turmaAtual && (
            <>
              {podeEditar && <Botao escuro icone={UserPlus} onClick={() => void abrirMatricular()}>Liberar membros</Botao>}
              {podeApagar && <Botao icone={Trash2} onClick={() => void excluirTurma()}>Excluir</Botao>}
            </>
          )
        }
      >
        {erro && <div className="k-aviso" data-tom="urgente">{erro}</div>}
        {!turmaAtual ? (
          <div className="k-vazio">Selecione ou crie uma turma ao lado para gerenciar cursos e membros.</div>
        ) : (
          <div className="space-y-5">
            <div>
              <div className="text-[13px] font-medium mb-2">Cursos liberados por esta turma</div>
              {cursos.length === 0 ? (
                <div className="text-xs text-[var(--sl-suave)]">Cadastre cursos na aba Conteúdo.</div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {cursos.map((c) => {
                    const marcado = (turmaAtual.curso_ids || []).includes(c.id);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        disabled={!podeEditar}
                        onClick={() => void alternarCurso(c.id)}
                        className="k-chip !h-8 !text-[12.5px]"
                        data-ativo={marcado ? 'true' : 'false'}
                      >
                        {marcado && <Check className="w-3.5 h-3.5" />}
                        {c.titulo}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div>
              <div className="text-[13px] font-medium mb-2">Membros matriculados ({matriculas.length})</div>
              <div className="k-tabela-caixa">
                {matriculas.length === 0 ? (
                  <div className="k-vazio">Nenhum membro liberado nesta turma.</div>
                ) : (
                  <table className="k-tabela">
                    <thead>
                      <tr>
                        <th>Membro</th>
                        <th>Expira em</th>
                        <th className="k-acao">Ação</th>
                      </tr>
                    </thead>
                    <tbody>
                      {matriculas.map((mat) => (
                        <tr key={mat.membro_id}>
                          <td>
                            <div className="k-celula-nome">
                              <div>
                                <b>{mat.membro_nome}</b>
                                <small>{mat.membro_email}</small>
                              </div>
                            </div>
                          </td>
                          <td className="k-suave text-xs tabular-nums">
                            {mat.expira_em ? new Date(mat.expira_em).toLocaleDateString('pt-BR') : 'Sem validade'}
                          </td>
                          <td className="k-acao">
                            {podeApagar && (
                              <button type="button" className="k-chip !h-8" onClick={() => void revogar(mat.membro_id)}>
                                Revogar
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </div>
        )}
      </Grupo>

      {novaAberta && (
        <Modal
          titulo="Nova turma"
          onFechar={() => setNovaAberta(false)}
          rodape={
            <>
              <Botao onClick={() => setNovaAberta(false)}>Cancelar</Botao>
              <Botao escuro type="submit" form="form-nova-turma">Criar turma</Botao>
            </>
          }
        >
          <form id="form-nova-turma" onSubmit={criarTurma} className="k-form">
            <label className="k-campo">
              <span>Nome da turma</span>
              <input className="k-input" required maxLength={120} value={novaNome} onChange={(e) => setNovaNome(e.target.value)} />
            </label>
            <label className="k-campo">
              <span>Descrição (opcional)</span>
              <textarea className="k-textarea" maxLength={500} value={novaDesc} onChange={(e) => setNovaDesc(e.target.value)} />
            </label>
          </form>
        </Modal>
      )}

      {matricularAberto && turmaAtual && (
        <Modal
          titulo={`Liberar membros em ${turmaAtual.nome}`}
          onFechar={() => setMatricularAberto(false)}
          rodape={
            <>
              <Botao onClick={() => setMatricularAberto(false)}>Cancelar</Botao>
              <Botao escuro disabled={!membrosEscolhidos.length} onClick={() => void confirmarMatricula()}>
                Liberar ({membrosEscolhidos.length})
              </Botao>
            </>
          }
        >
          <div className="space-y-4">
            <label className="k-campo">
              <span>Validade opcional</span>
              <input className="k-input" type="date" value={expiraEm} onChange={(e) => setExpiraEm(e.target.value)} />
            </label>
            <div className="max-h-72 overflow-y-auto space-y-1.5">
              {todosMembros.map((me) => {
                const marcado = membrosEscolhidos.includes(me.id);
                return (
                  <label key={me.id} className="flex items-center gap-3 p-2.5 rounded-[14px] bg-[var(--k-campo)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={marcado}
                      onChange={() => setMembrosEscolhidos((prev) => (marcado ? prev.filter((id) => id !== me.id) : [...prev, me.id]))}
                    />
                    <div className="min-w-0">
                      <div className="text-[13.5px] font-medium truncate">{me.nome}</div>
                      <div className="text-[12px] text-[var(--sl-suave)] truncate">{me.email}</div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ==================== ABA 4: CONTEÚDO ====================
function AbaConteudo({
  categorias,
  cursos,
  podeCriar,
  podeEditar,
  podeApagar,
  onMudou,
}: {
  categorias: ConsCategoria[];
  cursos: ConsCursoResumo[];
  podeCriar: boolean;
  podeEditar: boolean;
  podeApagar: boolean;
  onMudou: () => Promise<void>;
}) {
  const [cursoAbertoId, setCursoAbertoId] = useState<number | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  // Categoria modal
  const [catModal, setCatModal] = useState(false);
  const [catNome, setCatNome] = useState('');

  // Curso modal
  const [cursoModal, setCursoModal] = useState(false);
  const [cursoEdit, setCursoEdit] = useState<ConsCursoResumo | null>(null);
  const [cCatId, setCCatId] = useState<number>(categorias[0]?.id || 0);
  const [cTitulo, setCTitulo] = useState('');
  const [cDesc, setCDesc] = useState('');
  const [cPub, setCPub] = useState(true);
  const [cExibirBloq, setCExibirBloq] = useState(true);
  const [cCertAtivo, setCCertAtivo] = useState(false);
  const [cCargaMin, setCCargaMin] = useState('');
  const [cAssinante, setCAssinante] = useState('');
  const [cCargo, setCCargo] = useState('');
  const [cThumbB64, setCThumbB64] = useState<string | null>(null);
  const [salvandoCurso, setSalvandoCurso] = useState(false);

  if (cursoAbertoId !== null) {
    return (
      <EditorCurso
        cursoId={cursoAbertoId}
        podeCriar={podeCriar}
        podeEditar={podeEditar}
        podeApagar={podeApagar}
        onVoltar={() => {
          setCursoAbertoId(null);
          void onMudou();
        }}
      />
    );
  }

  function abrirNovoCurso() {
    setCursoEdit(null);
    setCCatId(categorias[0]?.id || 0);
    setCTitulo('');
    setCDesc('');
    setCPub(true);
    setCExibirBloq(true);
    setCCertAtivo(false);
    setCCargaMin('');
    setCAssinante('');
    setCCargo('');
    setCThumbB64(null);
    setCursoModal(true);
  }

  function abrirEditarCurso(c: ConsCursoResumo) {
    setCursoEdit(c);
    setCCatId(c.categoria_id);
    setCTitulo(c.titulo);
    setCDesc(c.descricao || '');
    setCPub(c.publicado);
    setCExibirBloq(c.exibir_se_bloqueado);
    setCCertAtivo(Boolean(c.certificado_ativo));
    setCCargaMin(c.carga_horaria_min ? String(c.carga_horaria_min) : '');
    setCAssinante(c.certificado_assinante || '');
    setCCargo(c.certificado_cargo || '');
    setCThumbB64(null);
    setCursoModal(true);
  }

  async function criarCategoria(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    try {
      await consultoriaAdminApi.criarCategoria({ nome: catNome.trim(), visivel: true });
      setCatNome('');
      setCatModal(false);
      await onMudou();
    } catch (err) {
      setErro(err instanceof ErroApi ? err.message : 'Erro ao criar categoria.');
    }
  }

  async function excluirCategoria(id: number) {
    setErro(null);
    try {
      await consultoriaAdminApi.excluirCategoria(id);
      await onMudou();
    } catch (err) {
      setErro(err instanceof ErroApi ? err.message : 'Erro ao excluir categoria.');
    }
  }

  async function salvarCurso(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    setSalvandoCurso(true);
    try {
      if (cursoEdit) {
        await consultoriaAdminApi.editarCurso(cursoEdit.id, {
          categoria_id: cCatId,
          titulo: cTitulo.trim(),
          descricao: cDesc.trim() || null,
          publicado: cPub,
          exibir_se_bloqueado: cExibirBloq,
          certificado_ativo: cCertAtivo,
          carga_horaria_min: cCargaMin.trim() ? Number(cCargaMin) : null,
          certificado_assinante: cAssinante.trim() || null,
          certificado_cargo: cCargo.trim() || null,
          ...(cThumbB64 ? { thumbnail_base64: cThumbB64 } : {}),
        });
      } else {
        await consultoriaAdminApi.criarCurso({
          categoria_id: cCatId,
          titulo: cTitulo.trim(),
          descricao: cDesc.trim() || undefined,
          publicado: cPub,
          exibir_se_bloqueado: cExibirBloq,
          certificado_ativo: cCertAtivo,
          carga_horaria_min: cCargaMin.trim() ? Number(cCargaMin) : null,
          certificado_assinante: cAssinante.trim() || null,
          certificado_cargo: cCargo.trim() || null,
          ...(cThumbB64 ? { thumbnail_base64: cThumbB64 } : {}),
        });
      }
      setCursoModal(false);
      await onMudou();
    } catch (err) {
      setErro(err instanceof ErroApi ? err.message : 'Erro ao salvar curso.');
    } finally {
      setSalvandoCurso(false);
    }
  }

  async function excluirCurso(id: number, titulo: string) {
    if (!window.confirm(`Excluir o curso "${titulo}" e todas as aulas/anexos?`)) return;
    setErro(null);
    try {
      await consultoriaAdminApi.excluirCurso(id);
      await onMudou();
    } catch (err) {
      setErro(err instanceof ErroApi ? err.message : 'Erro ao excluir curso.');
    }
  }

  return (
    <div className="space-y-4">
      {erro && <div className="k-aviso" data-tom="urgente">{erro}</div>}

      <Grupo
        icone={FolderOpen}
        titulo="Categorias"
        extra={podeCriar ? <Botao icone={Plus} onClick={() => setCatModal(true)}>Nova categoria</Botao> : undefined}
      >
        {categorias.length === 0 ? (
          <div className="text-sm text-[var(--sl-suave)]">Crie a primeira categoria antes de adicionar cursos.</div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {categorias.map((cat) => (
              <span key={cat.id} className="k-chip !cursor-default">
                {cat.nome}
                <span>{cat.total_cursos ?? 0}</span>
                {podeApagar && (
                  <button
                    type="button"
                    onClick={() => void excluirCategoria(cat.id)}
                    aria-label={`Excluir ${cat.nome}`}
                    className="ml-1 opacity-50 hover:opacity-100 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </span>
            ))}
          </div>
        )}
      </Grupo>

      <Grupo
        icone={BookOpen}
        titulo="Cursos"
        extra={
          podeCriar && categorias.length > 0 ? (
            <Botao escuro icone={Plus} onClick={abrirNovoCurso}>Novo curso</Botao>
          ) : undefined
        }
      >
        <div className="k-tabela-caixa">
          {cursos.length === 0 ? (
            <div className="k-vazio">
              <BookOpen className="w-8 h-8" strokeWidth={1.4} />
              <b>Nenhum curso cadastrado</b>
            </div>
          ) : (
            <table className="k-tabela">
              <thead>
                <tr>
                  <th>Curso</th>
                  <th>Categoria</th>
                  <th>Estrutura</th>
                  <th>Situação</th>
                  <th className="k-acao">Ações</th>
                </tr>
              </thead>
              <tbody>
                {cursos.map((c) => (
                  <tr key={c.id} data-clicavel="true" onClick={() => setCursoAbertoId(c.id)}>
                    <td>
                      <div className="k-celula-nome">
                        <div>
                          <b>{c.titulo}</b>
                          <small>{c.descricao || 'Sem descrição'}</small>
                        </div>
                      </div>
                    </td>
                    <td>{c.categoria_nome}</td>
                    <td className="k-suave text-xs tabular-nums">
                      {c.total_modulos ?? 0} mód. · {c.total_aulas ?? 0} aula(s)
                    </td>
                    <td>
                      <span className="k-pilula" data-tom={c.publicado ? 'ok' : 'suave'}>
                        {c.publicado ? 'Publicado' : 'Rascunho'}
                      </span>
                    </td>
                    <td className="k-acao" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex gap-1.5">
                        {podeEditar && (
                          <button type="button" className="k-chip !h-8" onClick={() => abrirEditarCurso(c)}>
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {podeApagar && (
                          <button type="button" className="k-chip !h-8" onClick={() => void excluirCurso(c.id, c.titulo)}>
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Grupo>

      {catModal && (
        <Modal
          titulo="Nova categoria"
          onFechar={() => setCatModal(false)}
          rodape={
            <>
              <Botao onClick={() => setCatModal(false)}>Cancelar</Botao>
              <Botao escuro type="submit" form="form-nova-cat">Criar</Botao>
            </>
          }
        >
          <form id="form-nova-cat" onSubmit={criarCategoria} className="k-form">
            <label className="k-campo">
              <span>Nome da categoria</span>
              <input className="k-input" required maxLength={120} value={catNome} onChange={(e) => setCatNome(e.target.value)} />
            </label>
          </form>
        </Modal>
      )}

      {cursoModal && (
        <Modal
          titulo={cursoEdit ? 'Editar curso' : 'Novo curso'}
          onFechar={() => setCursoModal(false)}
          rodape={
            <>
              <Botao onClick={() => setCursoModal(false)}>Cancelar</Botao>
              <Botao escuro type="submit" form="form-curso" disabled={salvandoCurso}>
                {salvandoCurso ? 'Salvando…' : 'Salvar'}
              </Botao>
            </>
          }
        >
          <form id="form-curso" onSubmit={salvarCurso} className="k-form">
            <label className="k-campo">
              <span>Categoria</span>
              <select className="k-input" required value={cCatId} onChange={(e) => setCCatId(Number(e.target.value))}>
                {categorias.map((cat) => (
                  <option key={cat.id} value={cat.id}>{cat.nome}</option>
                ))}
              </select>
            </label>
            <label className="k-campo">
              <span>Título</span>
              <input className="k-input" required maxLength={160} value={cTitulo} onChange={(e) => setCTitulo(e.target.value)} />
            </label>
            <label className="k-campo">
              <span>Descrição</span>
              <textarea className="k-textarea" maxLength={2000} value={cDesc} onChange={(e) => setCDesc(e.target.value)} />
            </label>
            <label className="k-campo">
              <span>Capa 2:1 (PNG, JPEG ou WebP — máx. 4 MB)</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) setCThumbB64(await lerArquivoBase64(file));
                }}
              />
            </label>
            <label className="inline-flex items-center gap-2 text-[13.5px] cursor-pointer">
              <input type="checkbox" checked={cPub} onChange={(e) => setCPub(e.target.checked)} />
              <span>Publicado na Área de Clientes</span>
            </label>
            <label className="inline-flex items-center gap-2 text-[13.5px] cursor-pointer">
              <input type="checkbox" checked={cExibirBloq} onChange={(e) => setCExibirBloq(e.target.checked)} />
              <span>Exibir com cadeado para quem não tem acesso</span>
            </label>
            <div className="pt-2 border-t border-[var(--sl-linha)] space-y-3">
              <label className="inline-flex items-center gap-2 text-[13.5px] font-medium cursor-pointer">
                <input type="checkbox" checked={cCertAtivo} onChange={(e) => setCCertAtivo(e.target.checked)} />
                <span>Emitir certificado ao concluir 100%</span>
              </label>
              {cCertAtivo && (
                <div className="k-form">
                  <label className="k-campo">
                    <span>Carga horária em minutos (vazio = soma dos vídeos)</span>
                    <input className="k-input" type="number" min={0} max={100000} placeholder="Ex.: 180" value={cCargaMin} onChange={(e) => setCCargaMin(e.target.value)} />
                  </label>
                  <div className="k-form k-form-2">
                    <label className="k-campo">
                      <span>Nome do assinante</span>
                      <input className="k-input" maxLength={120} placeholder="Ex.: Dra. Rayane Rodrigues" value={cAssinante} onChange={(e) => setCAssinante(e.target.value)} />
                    </label>
                    <label className="k-campo">
                      <span>Cargo (opcional)</span>
                      <input className="k-input" maxLength={120} placeholder="Ex.: Sócia-Fundadora" value={cCargo} onChange={(e) => setCCargo(e.target.value)} />
                    </label>
                  </div>
                </div>
              )}
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

// ==================== EDITOR DE MÓDULOS, AULAS E ANEXOS ====================
function EditorCurso({
  cursoId,
  podeCriar,
  podeEditar,
  podeApagar,
  onVoltar,
}: {
  cursoId: number;
  podeCriar: boolean;
  podeEditar: boolean;
  podeApagar: boolean;
  onVoltar: () => void;
}) {
  const [curso, setCurso] = useState<ConsCursoResumo | null>(null);
  const [modulos, setModulos] = useState<ConsModuloAdmin[]>([]);
  const [erro, setErro] = useState<string | null>(null);

  const [modModal, setModModal] = useState(false);
  const [modTitulo, setModTitulo] = useState('');
  const [modDias, setModDias] = useState('0');

  const [aulaModal, setAulaModal] = useState<{ moduloId: number; edit?: ConsModuloAdmin['aulas'][number] } | null>(null);
  const [aTitulo, setATitulo] = useState('');
  const [aTipo, setATipo] = useState<'video' | 'texto'>('video');
  const [aDesc, setADesc] = useState('');
  const [aVideoRef, setAVideoRef] = useState('');
  const [aDuracao, setADuracao] = useState('');
  const [aTexto, setATexto] = useState('');
  const [aPub, setAPub] = useState(true);
  const [aDias, setADias] = useState('0');
  const [salvandoAula, setSalvandoAula] = useState(false);

  const [transModal, setTransModal] = useState<{ aulaId: number; titulo: string } | null>(null);
  const [transTexto, setTransTexto] = useState('');
  const [transTotal, setTransTotal] = useState(0);
  const [salvandoTrans, setSalvandoTrans] = useState(false);

  async function abrirTranscricao(aulaId: number, titulo: string, totalAtual = 0) {
    setTransModal({ aulaId, titulo });
    setTransTexto('');
    setTransTotal(totalAtual);
    try {
      const res = await consultoriaAdminApi.transcricaoAula(aulaId);
      setTransTotal(res.total_segmentos);
    } catch {
      // ignora erro de leitura inicial
    }
  }

  async function salvarTranscricao() {
    if (!transModal) return;
    setErro(null);
    setSalvandoTrans(true);
    try {
      const res = await consultoriaAdminApi.salvarTranscricaoAula(transModal.aulaId, transTexto);
      setTransTotal(res.total_segmentos);
      setTransModal(null);
      await carregar();
    } catch (err) {
      setErro(err instanceof ErroApi ? err.message : 'Erro ao salvar transcrição.');
    } finally {
      setSalvandoTrans(false);
    }
  }

  const carregar = useCallback(async () => {
    const res = await consultoriaAdminApi.curso(cursoId);
    setCurso(res.curso);
    setModulos(res.modulos);
  }, [cursoId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function criarModulo(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    try {
      await consultoriaAdminApi.criarModulo({
        curso_id: cursoId,
        titulo: modTitulo.trim(),
        liberar_em_dias: Math.max(0, Number(modDias) || 0),
      });
      setModTitulo('');
      setModDias('0');
      setModModal(false);
      await carregar();
    } catch (err) {
      setErro(err instanceof ErroApi ? err.message : 'Erro ao criar módulo.');
    }
  }

  async function moverModulo(idx: number, dir: -1 | 1) {
    const alvo = idx + dir;
    if (alvo < 0 || alvo >= modulos.length) return;
    const novaOrdem = [...modulos];
    const [item] = novaOrdem.splice(idx, 1);
    novaOrdem.splice(alvo, 0, item);
    await consultoriaAdminApi.ordenarModulos(cursoId, novaOrdem.map((m) => m.id));
    await carregar();
  }

  function abrirNovaAula(moduloId: number) {
    setAulaModal({ moduloId });
    setATitulo('');
    setATipo('video');
    setADesc('');
    setAVideoRef('');
    setADuracao('');
    setATexto('');
    setAPub(true);
    setADias('0');
  }

  function abrirEditarAula(moduloId: number, aula: ConsModuloAdmin['aulas'][number]) {
    setAulaModal({ moduloId, edit: aula });
    setATitulo(aula.titulo);
    setATipo(aula.tipo);
    setADesc(aula.descricao || '');
    setAVideoRef(aula.video_ref || '');
    setADuracao(segundosParaMmss(aula.duracao_seg));
    setATexto(aula.conteudo_texto || '');
    setAPub(aula.publicada);
    setADias(String((aula as ConsModuloAdmin['aulas'][number] & { liberar_em_dias?: number }).liberar_em_dias || 0));
  }

  async function salvarAula(e: FormEvent) {
    e.preventDefault();
    if (!aulaModal) return;
    setErro(null);
    setSalvandoAula(true);
    try {
      const payload = {
        titulo: aTitulo.trim(),
        tipo: aTipo,
        descricao: aDesc.trim() || undefined,
        publicada: aPub,
        liberar_em_dias: Math.max(0, Number(aDias) || 0),
        ...(aTipo === 'video'
          ? { video_ref: aVideoRef.trim(), duracao_seg: mmssParaSegundos(aDuracao) }
          : { conteudo_texto: aTexto }),
      };
      if (aulaModal.edit) {
        await consultoriaAdminApi.editarAula(aulaModal.edit.id, payload);
      } else {
        await consultoriaAdminApi.criarAula({ modulo_id: aulaModal.moduloId, ...payload });
      }
      setAulaModal(null);
      await carregar();
    } catch (err) {
      setErro(err instanceof ErroApi ? err.message : 'Erro ao salvar aula.');
    } finally {
      setSalvandoAula(false);
    }
  }

  async function uploadAnexo(aulaId: number, file: File) {
    setErro(null);
    try {
      const b64 = await lerArquivoBase64(file);
      await consultoriaAdminApi.enviarAnexo(aulaId, file.name, b64);
      await carregar();
    } catch (err) {
      setErro(err instanceof ErroApi ? err.message : 'Erro ao enviar anexo.');
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <button type="button" className="k-migalha" onClick={onVoltar}>
          ← Voltar para cursos
        </button>
        {podeCriar && (
          <Botao escuro icone={Plus} onClick={() => setModModal(true)}>Novo módulo</Botao>
        )}
      </div>

      {erro && <div className="k-aviso" data-tom="urgente">{erro}</div>}

      <Grupo icone={Layers} titulo={curso?.titulo || 'Carregando…'}>
        {modulos.length === 0 ? (
          <div className="k-vazio">Adicione o primeiro módulo para cadastrar aulas.</div>
        ) : (
          <div className="space-y-4">
            {modulos.map((mo, idx) => (
              <div key={mo.id} className="bg-[var(--sl-interno)] rounded-[22px] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h3 className="text-[16px] font-medium">{mo.titulo}</h3>
                  <div className="flex items-center gap-1.5">
                    {podeEditar && (
                      <>
                        <button type="button" className="k-chip !h-8" disabled={idx === 0} onClick={() => void moverModulo(idx, -1)}>
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button type="button" className="k-chip !h-8" disabled={idx === modulos.length - 1} onClick={() => void moverModulo(idx, 1)}>
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                    {podeCriar && (
                      <Botao icone={Plus} className="!h-8 !text-[12.5px]" onClick={() => abrirNovaAula(mo.id)}>
                        Aula
                      </Botao>
                    )}
                    {podeApagar && (
                      <button
                        type="button"
                        className="k-chip !h-8"
                        onClick={async () => {
                          if (!window.confirm(`Excluir módulo "${mo.titulo}" e suas aulas?`)) return;
                          await consultoriaAdminApi.excluirModulo(mo.id);
                          await carregar();
                        }}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {mo.aulas.length === 0 ? (
                  <div className="text-xs text-[var(--sl-suave)] px-1">Nenhuma aula neste módulo.</div>
                ) : (
                  <ul className="space-y-2">
                    {mo.aulas.map((aula) => (
                      <li key={aula.id} className="rounded-[16px] bg-[var(--k-campo)] p-3 space-y-2">
                        <div className="flex items-center gap-3 flex-wrap">
                          <span className="w-7 h-7 rounded-full bg-[var(--sl-interno)] grid place-items-center shrink-0">
                            {aula.tipo === 'video' ? <Play className="w-3.5 h-3.5" /> : <FileText className="w-3.5 h-3.5" />}
                          </span>
                          <div className="flex-1 min-w-0">
                            <div className="text-[14px] font-medium truncate">{aula.titulo}</div>
                            <div className="text-[12px] text-[var(--sl-suave)] tabular-nums">
                              {aula.tipo === 'video'
                                ? `${aula.video_provedor === 'youtube' ? 'YouTube' : 'PandaVideo'}${aula.duracao_seg ? ` · ${formatarDuracaoCurta(aula.duracao_seg)}` : ''}${aula.total_segmentos_transcricao ? ` · ${aula.total_segmentos_transcricao} falas` : ''}`
                                : 'Texto / Material'}
                              {!aula.publicada ? ' · Rascunho' : ''}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {podeEditar && aula.tipo === 'video' && (
                              <button
                                type="button"
                                className="k-chip !h-8 !text-[12px]"
                                onClick={() => void abrirTranscricao(aula.id, aula.titulo, aula.total_segmentos_transcricao || 0)}
                              >
                                <Subtitles className="w-3.5 h-3.5" /> Transcrição
                              </button>
                            )}
                            {podeEditar && (
                              <label className="k-chip !h-8 !text-[12px] cursor-pointer">
                                <Upload className="w-3.5 h-3.5" /> Anexo
                                <input
                                  type="file"
                                  className="hidden"
                                  onChange={(e) => {
                                    const file = e.target.files?.[0];
                                    if (file) void uploadAnexo(aula.id, file);
                                    e.target.value = '';
                                  }}
                                />
                              </label>
                            )}
                            {podeEditar && (
                              <button type="button" className="k-chip !h-8" onClick={() => abrirEditarAula(mo.id, aula)}>
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {podeApagar && (
                              <button
                                type="button"
                                className="k-chip !h-8"
                                onClick={async () => {
                                  if (!window.confirm(`Excluir aula "${aula.titulo}"?`)) return;
                                  await consultoriaAdminApi.excluirAula(aula.id);
                                  await carregar();
                                }}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        {aula.anexos.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pl-10">
                            {aula.anexos.map((ax) => (
                              <span key={ax.id} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--sl-interno)] text-[11.5px]">
                                <Paperclip className="w-3 h-3 opacity-60" />
                                <span className="truncate max-w-[180px]">{ax.nome_original}</span>
                                <span className="text-[var(--sl-suave)]">{formatarBytes(ax.tamanho_bytes)}</span>
                                {podeApagar && (
                                  <button
                                    type="button"
                                    className="opacity-50 hover:opacity-100 cursor-pointer"
                                    onClick={async () => {
                                      await consultoriaAdminApi.excluirAnexo(ax.id);
                                      await carregar();
                                    }}
                                  >
                                    ×
                                  </button>
                                )}
                              </span>
                            ))}
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        )}
      </Grupo>

      {modModal && (
        <Modal
          titulo="Novo módulo"
          onFechar={() => setModModal(false)}
          rodape={
            <>
              <Botao onClick={() => setModModal(false)}>Cancelar</Botao>
              <Botao escuro type="submit" form="form-mod">Criar</Botao>
            </>
          }
        >
          <form id="form-mod" onSubmit={criarModulo} className="k-form">
            <label className="k-campo">
              <span>Título do módulo</span>
              <input className="k-input" required maxLength={160} value={modTitulo} onChange={(e) => setModTitulo(e.target.value)} />
            </label>
            <label className="k-campo">
              <span>Liberar após quantos dias da matrícula? (0 = imediato)</span>
              <input className="k-input" type="number" min={0} max={3650} value={modDias} onChange={(e) => setModDias(e.target.value)} />
            </label>
          </form>
        </Modal>
      )}

      {aulaModal && (
        <Modal
          titulo={aulaModal.edit ? 'Editar aula' : 'Nova aula'}
          onFechar={() => setAulaModal(null)}
          rodape={
            <>
              <Botao onClick={() => setAulaModal(null)}>Cancelar</Botao>
              <Botao escuro type="submit" form="form-aula" disabled={salvandoAula}>
                {salvandoAula ? 'Salvando…' : 'Salvar aula'}
              </Botao>
            </>
          }
        >
          <form id="form-aula" onSubmit={salvarAula} className="k-form">
            {erro && <div role="alert" className="k-modal-erro">{erro}</div>}
            <label className="k-campo">
              <span>Título</span>
              <input className="k-input" required maxLength={200} value={aTitulo} onChange={(e) => setATitulo(e.target.value)} />
            </label>

            <div className="k-form k-form-2">
              <label className="k-campo">
                <span>Tipo de conteúdo</span>
                <select className="k-input" value={aTipo} onChange={(e) => setATipo(e.target.value as 'video' | 'texto')}>
                  <option value="video">Vídeo (PandaVideo ou YouTube)</option>
                  <option value="texto">Texto / Material</option>
                </select>
              </label>
              {aTipo === 'video' && (
                <label className="k-campo">
                  <span>Duração (MM:SS)</span>
                  <input className="k-input" placeholder="12:30" value={aDuracao} onChange={(e) => setADuracao(e.target.value)} />
                </label>
              )}
            </div>

            {aTipo === 'video' ? (
              <label className="k-campo">
                <span>URL do vídeo (PandaVideo ou YouTube) ou ID PandaVideo</span>
                <input
                  className="k-input"
                  required
                  placeholder="https://player-vz-....tv.pandavideo.com.br/embed/?v=... ou https://youtu.be/..."
                  value={aVideoRef}
                  onChange={(e) => setAVideoRef(e.target.value)}
                />
              </label>
            ) : (
              <label className="k-campo">
                <span>Conteúdo em texto</span>
                <textarea className="k-textarea !min-h-[160px]" value={aTexto} onChange={(e) => setATexto(e.target.value)} />
              </label>
            )}

            <label className="k-campo">
              <span>Descrição (opcional)</span>
              <textarea className="k-textarea" maxLength={4000} value={aDesc} onChange={(e) => setADesc(e.target.value)} />
            </label>

            <div className="k-form k-form-2 items-center">
              <label className="k-campo">
                <span>Liberar após (dias da matrícula, 0 = imediato)</span>
                <input className="k-input" type="number" min={0} max={3650} value={aDias} onChange={(e) => setADias(e.target.value)} />
              </label>
              <label className="inline-flex items-center gap-2 text-[13.5px] cursor-pointer pt-5">
                <input type="checkbox" checked={aPub} onChange={(e) => setAPub(e.target.checked)} />
                <span>Publicada</span>
              </label>
            </div>
          </form>
        </Modal>
      )}

      {transModal && (
        <Modal
          titulo={`Transcrição — ${transModal.titulo}`}
          sub={`Atualmente ${transTotal} segmento(s) indexado(s) para busca com salto ?t=. Aceita .vtt, .srt ou linhas "MM:SS texto".`}
          onFechar={() => setTransModal(null)}
          rodape={
            <>
              {transTotal > 0 && (
                <Botao
                  disabled={salvandoTrans}
                  onClick={async () => {
                    setSalvandoTrans(true);
                    try {
                      await consultoriaAdminApi.salvarTranscricaoAula(transModal.aulaId, '');
                      setTransTotal(0);
                      setTransModal(null);
                      await carregar();
                    } finally {
                      setSalvandoTrans(false);
                    }
                  }}
                >
                  Limpar transcrição
                </Botao>
              )}
              <div className="k-espaco" />
              <Botao onClick={() => setTransModal(null)}>Cancelar</Botao>
              <Botao escuro disabled={salvandoTrans || !transTexto.trim()} onClick={() => void salvarTranscricao()}>
                {salvandoTrans ? 'Salvando…' : 'Indexar transcrição'}
              </Botao>
            </>
          }
        >
          <div className="k-form">
            {erro && <div role="alert" className="k-modal-erro">{erro}</div>}
            <label className="k-campo">
              <span>Carregar arquivo .vtt, .srt ou .txt</span>
              <input
                type="file"
                accept=".vtt,.srt,.txt,text/vtt,text/plain"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) setTransTexto(await file.text());
                }}
              />
            </label>
            <label className="k-campo">
              <span>Ou cole o conteúdo aqui</span>
              <textarea
                className="k-textarea !min-h-[180px] k-mono"
                placeholder={'WEBVTT\n\n00:00:05.000 --> 00:00:12.000\nTexto da fala...'}
                value={transTexto}
                onChange={(e) => setTransTexto(e.target.value)}
              />
            </label>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ==================== ABA 5: MODERAÇÃO E ATENDIMENTO ====================
function AbaModeracao({
  turmas,
  cursos,
  podeEditar,
  podeApagar,
  onMudou,
}: {
  turmas: ConsTurma[];
  cursos: ConsCursoResumo[];
  podeEditar: boolean;
  podeApagar: boolean;
  onMudou: () => Promise<void>;
}) {
  const [sub, setSub] = useState<'atendimentos' | 'comentarios'>('atendimentos');
  const [atendimentos, setAtendimentos] = useState<ConsAtendimentoAdmin[]>([]);
  const [filtroStatus, setFiltroStatus] = useState('');
  const [respAtId, setRespAtId] = useState<number | null>(null);
  const [respAtTxt, setRespAtTxt] = useState('');

  const [comentarios, setComentarios] = useState<ConsComentarioAdmin[]>([]);
  const [filtroCurso, setFiltroCurso] = useState('');
  const [filtroTurma, setFiltroTurma] = useState('');
  const [respComId, setRespComId] = useState<number | null>(null);
  const [respComTxt, setRespComTxt] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  const carregarAtendimentos = useCallback(async () => {
    const res = await consultoriaAdminApi.atendimentos(filtroStatus || undefined);
    setAtendimentos(res.atendimentos);
  }, [filtroStatus]);

  const carregarComentarios = useCallback(async () => {
    const res = await consultoriaAdminApi.comentarios({
      curso: filtroCurso || undefined,
      turma: filtroTurma || undefined,
    });
    setComentarios(res.comentarios);
  }, [filtroCurso, filtroTurma]);

  useEffect(() => {
    void carregarAtendimentos();
  }, [carregarAtendimentos]);

  useEffect(() => {
    void carregarComentarios();
  }, [carregarComentarios]);

  async function enviarRespAtendimento(id: number) {
    if (!respAtTxt.trim()) return;
    setErro(null);
    try {
      await consultoriaAdminApi.responderAtendimento(id, respAtTxt.trim());
      setRespAtId(null);
      setRespAtTxt('');
      await Promise.all([carregarAtendimentos(), onMudou()]);
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : 'Erro ao responder.');
    }
  }

  async function enviarRespComentario(id: number) {
    if (!respComTxt.trim()) return;
    setErro(null);
    try {
      await consultoriaAdminApi.responderComentario(id, respComTxt.trim());
      setRespComId(null);
      setRespComTxt('');
      await Promise.all([carregarComentarios(), onMudou()]);
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : 'Erro ao responder comentário.');
    }
  }

  return (
    <div className="space-y-4">
      <div className="k-abas">
        <button type="button" data-ativo={sub === 'atendimentos' ? 'true' : 'false'} onClick={() => setSub('atendimentos')}>
          Atendimentos
        </button>
        <button type="button" data-ativo={sub === 'comentarios' ? 'true' : 'false'} onClick={() => setSub('comentarios')}>
          Comentários
        </button>
      </div>

      {erro && <div className="k-aviso" data-tom="urgente">{erro}</div>}

      {sub === 'atendimentos' ? (
        <Grupo
          icone={LifeBuoy}
          titulo="Atendimentos dos clientes"
          extra={
            <select className="k-select" value={filtroStatus} onChange={(e) => setFiltroStatus(e.target.value)}>
              <option value="">Todos</option>
              <option value="aberta">Em aberto</option>
              <option value="respondida">Respondidas</option>
              <option value="fechada">Fechadas</option>
            </select>
          }
        >
          {atendimentos.length === 0 ? (
            <div className="k-vazio">Nenhuma solicitação encontrada.</div>
          ) : (
            <div className="space-y-3">
              {atendimentos.map((at) => (
                <article key={at.id} className="bg-[var(--sl-interno)] rounded-[20px] p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div>
                      <div className="text-[14px] font-semibold">{at.membro_nome} <span className="font-normal text-[var(--sl-suave)]">({at.membro_email})</span></div>
                      <div className="text-[12px] text-[var(--sl-suave)]">
                        {at.curso_titulo || 'Assunto geral'} · {new Date(at.criado_em).toLocaleString('pt-BR')}
                      </div>
                    </div>
                    <span className="k-pilula" data-tom={at.status === 'aberta' ? 'alerta' : at.status === 'respondida' ? 'ok' : 'suave'}>
                      {at.status === 'aberta' ? 'Em aberto' : at.status === 'respondida' ? 'Respondida' : 'Fechada'}
                    </span>
                  </div>
                  <p className="text-[14px] leading-relaxed whitespace-pre-line">{at.mensagem}</p>
                  {at.resposta && (
                    <div className="rounded-[14px] bg-[var(--k-campo)] p-3 text-[13.5px]">
                      <div className="text-[11.5px] font-semibold text-[var(--sl-suave)] mb-1">
                        Resposta {at.respondido_por_nome ? `de ${at.respondido_por_nome}` : ''}
                      </div>
                      <p className="whitespace-pre-line">{at.resposta}</p>
                    </div>
                  )}
                  {podeEditar && (
                    <div className="flex items-center gap-2 flex-wrap">
                      {at.status !== 'fechada' && (
                        <>
                          <button
                            type="button"
                            className="k-chip !h-8"
                            onClick={() => {
                              setRespAtId(respAtId === at.id ? null : at.id);
                              setRespAtTxt(at.resposta || '');
                            }}
                          >
                            Responder
                          </button>
                          <button
                            type="button"
                            className="k-chip !h-8"
                            onClick={async () => {
                              await consultoriaAdminApi.fecharAtendimento(at.id);
                              await Promise.all([carregarAtendimentos(), onMudou()]);
                            }}
                          >
                            Fechar
                          </button>
                        </>
                      )}
                    </div>
                  )}
                  {respAtId === at.id && (
                    <div className="space-y-2 pt-1">
                      <textarea
                        className="k-textarea !min-h-[90px]"
                        placeholder="Escreva a resposta para o membro…"
                        value={respAtTxt}
                        onChange={(e) => setRespAtTxt(e.target.value)}
                      />
                      <div className="flex justify-end gap-2">
                        <Botao onClick={() => setRespAtId(null)}>Cancelar</Botao>
                        <Botao escuro icone={Send} onClick={() => void enviarRespAtendimento(at.id)}>
                          Enviar resposta
                        </Botao>
                      </div>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </Grupo>
      ) : (
        <Grupo
          icone={MessageSquare}
          titulo="Comentários nas aulas"
          extra={
            <>
              <select className="k-select" value={filtroCurso} onChange={(e) => setFiltroCurso(e.target.value)}>
                <option value="">Todos os cursos</option>
                {cursos.map((c) => <option key={c.id} value={String(c.id)}>{c.titulo}</option>)}
              </select>
              <select className="k-select" value={filtroTurma} onChange={(e) => setFiltroTurma(e.target.value)}>
                <option value="">Todas as turmas</option>
                {turmas.map((t) => <option key={t.id} value={String(t.id)}>{t.nome}</option>)}
              </select>
            </>
          }
        >
          {comentarios.length === 0 ? (
            <div className="k-vazio">Nenhum comentário encontrado.</div>
          ) : (
            <div className="space-y-3">
              {comentarios.map((cm) => (
                <article key={cm.id} className="bg-[var(--sl-interno)] rounded-[20px] p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div className="min-w-0">
                      <div className="text-[13.5px] font-semibold">
                        {cm.autor_nome}{' '}
                        <span className="k-pilula ml-1 !py-0.5 !text-[10.5px]" data-sem-ponto="true">{cm.turma_nome}</span>
                      </div>
                      <div className="text-[12px] text-[var(--sl-suave)]">
                        {cm.curso_titulo} › {cm.aula_titulo} · {new Date(cm.criado_em).toLocaleString('pt-BR')}
                      </div>
                    </div>
                    <div className="flex gap-1.5">
                      {podeEditar && (
                        <button type="button" className="k-chip !h-8" onClick={() => { setRespComId(respComId === cm.id ? null : cm.id); setRespComTxt(''); }}>
                          Responder
                        </button>
                      )}
                      {podeApagar && (
                        <button
                          type="button"
                          className="k-chip !h-8"
                          onClick={async () => {
                            if (!window.confirm('Excluir este comentário?')) return;
                            await consultoriaAdminApi.excluirComentario(cm.id);
                            await carregarComentarios();
                          }}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="text-[14px] leading-relaxed whitespace-pre-line">{cm.texto}</p>

                  {cm.respostas.length > 0 && (
                    <div className="pl-4 border-l-2 border-[var(--sl-linha)] space-y-2">
                      {cm.respostas.map((r) => (
                        <div key={r.id} className="text-[13px] flex items-start justify-between gap-2">
                          <div>
                            <b>{r.autor_nome}</b>
                            {r.autor_tipo === 'equipe' && <span className="k-pilula ml-1.5 !py-0 !text-[10px]" data-tom="ok" data-sem-ponto="true">Equipe</span>}
                            <span className="text-[var(--sl-suave)] ml-2 text-[11.5px]">{new Date(r.criado_em).toLocaleString('pt-BR')}</span>
                            <p className="mt-0.5 whitespace-pre-line">{r.texto}</p>
                          </div>
                          {podeApagar && (
                            <button
                              type="button"
                              className="opacity-50 hover:opacity-100 cursor-pointer shrink-0"
                              onClick={async () => {
                                await consultoriaAdminApi.excluirComentario(r.id);
                                await carregarComentarios();
                              }}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {respComId === cm.id && (
                    <div className="flex gap-2 pt-1">
                      <input
                        className="k-input !h-9 flex-1 !text-[13px]"
                        placeholder="Responder como equipe…"
                        value={respComTxt}
                        onChange={(e) => setRespComTxt(e.target.value)}
                      />
                      <Botao escuro className="!h-9" onClick={() => void enviarRespComentario(cm.id)}>Enviar</Botao>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </Grupo>
      )}
    </div>
  );
}

// ==================== ABA 6: CERTIFICADOS EMITIDOS ====================
function AbaCertificados({ cursos }: { cursos: ConsCursoResumo[] }) {
  const [itens, setItens] = useState<ConsCertificadoAdmin[]>([]);
  const [filtroCurso, setFiltroCurso] = useState('');
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    setCarregando(true);
    consultoriaAdminApi
      .certificados(filtroCurso || undefined)
      .then((res) => setItens(res.certificados))
      .finally(() => setCarregando(false));
  }, [filtroCurso]);

  return (
    <Grupo
      icone={Award}
      titulo="Certificados emitidos"
      extra={
        <select className="k-select" value={filtroCurso} onChange={(e) => setFiltroCurso(e.target.value)}>
          <option value="">Todos os cursos</option>
          {cursos.map((c) => <option key={c.id} value={String(c.id)}>{c.titulo}</option>)}
        </select>
      }
    >
      <div className="k-tabela-caixa">
        {carregando ? (
          <div className="k-vazio">Carregando certificados…</div>
        ) : itens.length === 0 ? (
          <div className="k-vazio">
            <Award className="w-8 h-8" strokeWidth={1.4} />
            <b>Nenhum certificado emitido ainda</b>
            <p>Ative a opção "Emitir certificado ao concluir 100%" nas configurações do curso.</p>
          </div>
        ) : (
          <table className="k-tabela">
            <thead>
              <tr>
                <th>Membro</th>
                <th>Curso</th>
                <th>Código</th>
                <th>Emitido em</th>
                <th className="k-acao">Validação</th>
              </tr>
            </thead>
            <tbody>
              {itens.map((cert) => (
                <tr key={cert.id}>
                  <td>
                    <div className="k-celula-nome">
                      <div>
                        <b>{cert.membro_nome}</b>
                        <small>{cert.membro_email}</small>
                      </div>
                    </div>
                  </td>
                  <td>{cert.curso_titulo}</td>
                  <td><code className="k-mono">{cert.codigo}</code></td>
                  <td className="k-suave text-xs tabular-nums">
                    {new Date(cert.emitido_em).toLocaleDateString('pt-BR')}
                  </td>
                  <td className="k-acao">
                    <a
                      href={`/clientes/certificado/${cert.codigo}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="k-chip !h-8"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> Validar
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </Grupo>
  );
}

// ==================== ABA 7: QUIZZES (FASE 4) ====================
function AbaQuizzes({
  cursos,
  podeCriar,
  podeApagar,
}: {
  cursos: ConsCursoResumo[];
  podeCriar: boolean;
  podeApagar: boolean;
}) {
  const [quizzes, setQuizzes] = useState<ConsQuizAdmin[]>([]);
  const [selecionado, setSelecionado] = useState<number | null>(null);
  const [subAba, setSubAba] = useState<'perguntas' | 'tentativas'>('perguntas');
  const [perguntas, setPerguntas] = useState<ConsQuizPerguntaAdmin[]>([]);
  const [tentativas, setTentativas] = useState<ConsQuizTentativaAdmin[]>([]);
  const [perguntasTent, setPerguntasTent] = useState<Array<{ id: number; enunciado: string; opcoes: string[]; correta_indice: number }>>([]);
  const [tentAberta, setTentAberta] = useState<number | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const [novoCursoId, setNovoCursoId] = useState<string>(cursos[0] ? String(cursos[0].id) : '');
  const [novoTitulo, setNovoTitulo] = useState('');
  const [novaNota, setNovaNota] = useState('70');

  const [enunciado, setEnunciado] = useState('');
  const [opcoesTexto, setOpcoesTexto] = useState('');
  const [correta, setCorreta] = useState('0');
  const [explicacao, setExplicacao] = useState('');

  const carregar = useCallback(async () => {
    const res = await consultoriaAdminApi.quizzes();
    setQuizzes(res.quizzes);
    if (!novoCursoId && cursos[0]) setNovoCursoId(String(cursos[0].id));
  }, [cursos, novoCursoId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  useEffect(() => {
    if (!selecionado) {
      setPerguntas([]);
      setTentativas([]);
      setPerguntasTent([]);
      return;
    }
    consultoriaAdminApi.quiz(selecionado).then((r) => setPerguntas(r.perguntas)).catch(() => {});
    consultoriaAdminApi.tentativasQuiz(selecionado).then((r) => {
      setTentativas(r.tentativas);
      setPerguntasTent(r.perguntas);
    }).catch(() => {});
  }, [selecionado, subAba]);

  async function criarQuiz(e: FormEvent) {
    e.preventDefault();
    if (!novoCursoId || !novoTitulo.trim()) return;
    setErro(null);
    try {
      const res = await consultoriaAdminApi.criarQuiz({
        curso_id: Number(novoCursoId),
        titulo: novoTitulo.trim(),
        nota_minima: Math.min(100, Math.max(0, Number(novaNota) || 70)),
      });
      setNovoTitulo('');
      setSelecionado(res.quiz.id);
      await carregar();
    } catch (err) {
      setErro(err instanceof ErroApi ? err.message : 'Erro ao criar quiz.');
    }
  }

  async function adicionarPergunta(e: FormEvent) {
    e.preventDefault();
    if (!selecionado) return;
    setErro(null);
    const opcoes = opcoesTexto.split('\n').map((s) => s.trim()).filter(Boolean);
    if (opcoes.length < 2) {
      setErro('Informe ao menos 2 alternativas (uma por linha).');
      return;
    }
    try {
      await consultoriaAdminApi.criarPerguntaQuiz(selecionado, {
        enunciado: enunciado.trim(),
        opcoes,
        correta_indice: Math.max(0, Math.min(opcoes.length - 1, Number(correta) || 0)),
        explicacao: explicacao.trim() || undefined,
      });
      setEnunciado('');
      setOpcoesTexto('');
      setCorreta('0');
      setExplicacao('');
      const r = await consultoriaAdminApi.quiz(selecionado);
      setPerguntas(r.perguntas);
      await carregar();
    } catch (err) {
      setErro(err instanceof ErroApi ? err.message : 'Erro ao adicionar pergunta.');
    }
  }

  async function apagarQuiz(id: number) {
    await consultoriaAdminApi.excluirQuiz(id);
    if (selecionado === id) setSelecionado(null);
    await carregar();
  }

  async function apagarPergunta(id: number) {
    if (!selecionado) return;
    await consultoriaAdminApi.excluirPerguntaQuiz(id);
    const r = await consultoriaAdminApi.quiz(selecionado);
    setPerguntas(r.perguntas);
    await carregar();
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[360px_minmax(0,1fr)] gap-4 items-start">
      <Grupo icone={ClipboardCheck} titulo="Quizzes">
        {erro && <div className="k-aviso mb-3" data-tom="urgente">{erro}</div>}
        {podeCriar && (
          <form onSubmit={criarQuiz} className="k-form mb-4">
            <select className="k-input" value={novoCursoId} onChange={(e) => setNovoCursoId(e.target.value)} required>
              <option value="">Selecione um curso…</option>
              {cursos.map((c) => <option key={c.id} value={String(c.id)}>{c.titulo}</option>)}
            </select>
            <input className="k-input" placeholder="Título do quiz" value={novoTitulo} onChange={(e) => setNovoTitulo(e.target.value)} required />
            <div className="flex gap-2">
              <input className="k-input w-28" type="number" min={0} max={100} placeholder="Nota %" value={novaNota} onChange={(e) => setNovaNota(e.target.value)} />
              <Botao escuro type="submit" className="flex-1"><Plus className="w-3.5 h-3.5" /> Criar quiz</Botao>
            </div>
          </form>
        )}
        <div className="flex flex-col gap-2">
          {quizzes.length === 0 ? (
            <div className="k-vazio !py-6">Nenhum quiz cadastrado.</div>
          ) : quizzes.map((q) => (
            <div key={q.id} className={`flex items-center justify-between gap-2 p-3 rounded-xl border ${selecionado === q.id ? 'border-[var(--sl-cafe)] bg-[var(--sl-hover)]' : 'border-[var(--sl-linha)]'}`}>
              <button type="button" onClick={() => setSelecionado(q.id)} className="text-left flex-1 min-w-0 cursor-pointer">
                <div className="text-[13.5px] font-semibold truncate">{q.titulo}</div>
                <div className="text-[11.5px] text-[var(--sl-suave)] truncate">{q.curso_titulo} · {q.total_perguntas || 0} perg. · {q.nota_minima}%</div>
              </button>
              {podeApagar && (
                <button type="button" onClick={() => void apagarQuiz(q.id)} className="text-[var(--sl-suave)] hover:text-red-600 p-1 cursor-pointer">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      </Grupo>

      <Grupo
        icone={Layers}
        titulo={subAba === 'perguntas' ? 'Perguntas do quiz' : 'Tentativas e respostas'}
        extra={
          selecionado ? (
            <div className="k-abas !bg-[var(--sl-interno)]">
              <button type="button" data-ativo={subAba === 'perguntas' ? 'true' : 'false'} onClick={() => setSubAba('perguntas')}>
                Perguntas ({perguntas.length})
              </button>
              <button type="button" data-ativo={subAba === 'tentativas' ? 'true' : 'false'} onClick={() => setSubAba('tentativas')}>
                Tentativas ({tentativas.length})
              </button>
            </div>
          ) : undefined
        }
      >
        {!selecionado ? (
          <div className="k-vazio !py-10">Selecione um quiz à esquerda para gerenciar perguntas ou avaliar as respostas.</div>
        ) : subAba === 'tentativas' ? (
          tentativas.length === 0 ? (
            <div className="k-vazio !py-8">Nenhum cliente respondeu a este quiz ainda.</div>
          ) : (
            <div className="space-y-2.5">
              {tentativas.map((t) => {
                const aberta = tentAberta === t.id;
                return (
                  <div key={t.id} className="rounded-xl border border-[var(--sl-linha)] overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setTentAberta(aberta ? null : t.id)}
                      className="w-full p-3.5 flex items-center justify-between gap-3 text-left hover:bg-[var(--sl-hover)] transition cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-[13.5px] font-semibold truncate">{t.membro_nome}</div>
                        <div className="text-[11.5px] text-[var(--sl-suave)] truncate">
                          {t.membro_email} · {new Date(t.criado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[12.5px] tabular-nums text-[var(--sl-suave)]">
                          {t.acertos}/{t.total_perguntas}
                        </span>
                        <span className="k-pilula" data-tom={t.aprovado ? 'ok' : 'urgente'} data-sem-ponto="true">
                          {t.nota_pct}% · {t.aprovado ? 'Aprovado' : 'Reprovado'}
                        </span>
                      </div>
                    </button>
                    {aberta && (
                      <div className="border-t border-[var(--sl-linha)] p-3.5 bg-[var(--sl-interno)] space-y-2.5">
                        {perguntasTent.map((p, idx) => {
                          const escolhida = t.respostas[String(p.id)];
                          const acertou = escolhida === p.correta_indice;
                          const textoEscolhida = escolhida !== undefined && escolhida >= 0 && p.opcoes[escolhida] !== undefined
                            ? p.opcoes[escolhida]
                            : 'Sem resposta';
                          const textoCorreta = p.opcoes[p.correta_indice] ?? '-';
                          return (
                            <div key={p.id} className="text-[12.5px] p-2.5 rounded-lg bg-[var(--sl-grupo)] border border-[var(--sl-linha)]">
                              <div className="font-semibold text-[var(--sl-tinta)]">
                                {idx + 1}. {p.enunciado}
                              </div>
                              <div className={`mt-1 ${acertou ? 'text-emerald-700' : 'text-red-600'}`}>
                                <b>Resposta do cliente:</b> {textoEscolhida} ({acertou ? 'Correta' : 'Incorreta'})
                              </div>
                              {!acertou && (
                                <div className="mt-0.5 text-[var(--sl-suave)]">
                                  <b>Alternativa correta:</b> {textoCorreta}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )
        ) : (
          <div className="space-y-4">
            {podeCriar && (
              <form onSubmit={adicionarPergunta} className="k-form bg-[var(--sl-interno)] p-4 rounded-2xl">
                <input className="k-input" placeholder="Enunciado da pergunta" value={enunciado} onChange={(e) => setEnunciado(e.target.value)} required />
                <textarea className="k-textarea !min-h-[84px]" placeholder="Alternativas (uma por linha)" value={opcoesTexto} onChange={(e) => setOpcoesTexto(e.target.value)} required />
                <div className="k-form k-form-2">
                  <input className="k-input" type="number" min={0} placeholder="Índice correta (0 = 1ª)" value={correta} onChange={(e) => setCorreta(e.target.value)} />
                  <input className="k-input" placeholder="Explicação (opcional)" value={explicacao} onChange={(e) => setExplicacao(e.target.value)} />
                </div>
                <div className="flex justify-end">
                  <Botao escuro type="submit"><Plus className="w-3.5 h-3.5" /> Adicionar pergunta</Botao>
                </div>
              </form>
            )}

            {perguntas.length === 0 ? (
              <div className="k-vazio !py-6">Nenhuma pergunta adicionada ainda.</div>
            ) : (
              <div className="space-y-2.5">
                {perguntas.map((p, idx) => (
                  <div key={p.id} className="p-3.5 rounded-xl border border-[var(--sl-linha)] flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="text-[13.5px] font-semibold">{idx + 1}. {p.enunciado}</div>
                      <ul className="mt-1.5 text-[12.5px] space-y-0.5 pl-4 list-disc">
                        {p.opcoes.map((op, i) => (
                          <li key={i} className={i === p.correta_indice ? 'font-semibold text-emerald-700' : 'text-[var(--sl-suave)]'}>
                            {op} {i === p.correta_indice ? '(correta)' : ''}
                          </li>
                        ))}
                      </ul>
                    </div>
                    {podeApagar && (
                      <button type="button" onClick={() => void apagarPergunta(p.id)} className="text-[var(--sl-suave)] hover:text-red-600 p-1 cursor-pointer">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Grupo>
    </div>
  );
}

// ==================== ABA 8: COMUNIDADES (FASE 4) ====================
function AbaComunidades({
  turmas,
  podeCriar,
  podeEditar,
  podeApagar,
}: {
  turmas: ConsTurma[];
  podeCriar: boolean;
  podeEditar: boolean;
  podeApagar: boolean;
}) {
  const [comunidades, setComunidades] = useState<ConsComunidadeAdmin[]>([]);
  const [selecionada, setSelecionada] = useState<number | null>(null);
  const [posts, setPosts] = useState<ConsPostAdmin[]>([]);
  const [nome, setNome] = useState('');
  const [descricao, setDescricao] = useState('');
  const [turmaId, setTurmaId] = useState('');
  const [respTexto, setRespTexto] = useState<Record<number, string>>({});

  const carregar = useCallback(async () => {
    const res = await consultoriaAdminApi.comunidades();
    setComunidades(res.comunidades);
  }, []);

  useEffect(() => { void carregar(); }, [carregar]);

  useEffect(() => {
    if (!selecionada) { setPosts([]); return; }
    consultoriaAdminApi.postsComunidade(selecionada).then((r) => setPosts(r.posts)).catch(() => {});
  }, [selecionada]);

  async function criar(e: FormEvent) {
    e.preventDefault();
    if (!nome.trim()) return;
    const res = await consultoriaAdminApi.criarComunidade({
      nome: nome.trim(),
      descricao: descricao.trim() || undefined,
      turma_id: turmaId ? Number(turmaId) : null,
    });
    setNome('');
    setDescricao('');
    setTurmaId('');
    setSelecionada(res.comunidade.id);
    await carregar();
  }

  async function fixar(postId: number) {
    await consultoriaAdminApi.fixarPostComunidade(postId);
    if (selecionada) {
      const r = await consultoriaAdminApi.postsComunidade(selecionada);
      setPosts(r.posts);
    }
  }

  async function responder(postId: number) {
    const txt = (respTexto[postId] || '').trim();
    if (!txt) return;
    await consultoriaAdminApi.responderPostComunidade(postId, txt);
    setRespTexto((prev) => ({ ...prev, [postId]: '' }));
    if (selecionada) {
      const r = await consultoriaAdminApi.postsComunidade(selecionada);
      setPosts(r.posts);
    }
  }

  async function excluirPost(postId: number) {
    await consultoriaAdminApi.excluirPostComunidade(postId);
    setPosts((prev) => prev.filter((p) => p.id !== postId));
  }

  async function excluirCom(id: number) {
    await consultoriaAdminApi.excluirComunidade(id);
    if (selecionada === id) setSelecionada(null);
    await carregar();
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[360px_minmax(0,1fr)] gap-4 items-start">
      <Grupo icone={Users} titulo="Espaços da comunidade">
        {podeCriar && (
          <form onSubmit={criar} className="k-form mb-4">
            <input className="k-input" placeholder="Nome do espaço" value={nome} onChange={(e) => setNome(e.target.value)} required />
            <input className="k-input" placeholder="Descrição (opcional)" value={descricao} onChange={(e) => setDescricao(e.target.value)} />
            <select className="k-input" value={turmaId} onChange={(e) => setTurmaId(e.target.value)}>
              <option value="">Geral (todos os membros)</option>
              {turmas.map((t) => <option key={t.id} value={String(t.id)}>Turma: {t.nome}</option>)}
            </select>
            <Botao escuro type="submit"><Plus className="w-3.5 h-3.5" /> Criar comunidade</Botao>
          </form>
        )}
        <div className="flex flex-col gap-2">
          {comunidades.length === 0 ? (
            <div className="k-vazio !py-6">Nenhuma comunidade criada ainda.</div>
          ) : comunidades.map((cm) => (
            <div key={cm.id} className={`flex items-center justify-between gap-2 p-3 rounded-xl border ${selecionada === cm.id ? 'border-[var(--sl-cafe)] bg-[var(--sl-hover)]' : 'border-[var(--sl-linha)]'}`}>
              <button type="button" onClick={() => setSelecionada(cm.id)} className="text-left flex-1 min-w-0 cursor-pointer">
                <div className="text-[13.5px] font-semibold truncate">{cm.nome}</div>
                <div className="text-[11.5px] text-[var(--sl-suave)] truncate">{cm.turma_nome ? `Turma: ${cm.turma_nome}` : 'Geral'} · {cm.total_posts || 0} posts</div>
              </button>
              {podeApagar && (
                <button type="button" onClick={() => void excluirCom(cm.id)} className="text-[var(--sl-suave)] hover:text-red-600 p-1 cursor-pointer">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      </Grupo>

      <Grupo icone={MessageSquare} titulo="Publicações e moderação">
        {!selecionada ? (
          <div className="k-vazio !py-10">Selecione uma comunidade à esquerda para moderar as publicações.</div>
        ) : posts.length === 0 ? (
          <div className="k-vazio !py-6">Nenhuma publicação neste espaço.</div>
        ) : (
          <div className="space-y-3">
            {posts.map((p) => (
              <div key={p.id} className="p-4 rounded-xl border border-[var(--sl-linha)] space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[13px] font-semibold flex items-center gap-1.5">
                      {p.autor_nome}
                      {p.fixado && <span className="k-pilula !py-0 !text-[10px]" data-sem-ponto="true"><Pin className="w-2.5 h-2.5 inline" /> Fixado</span>}
                    </div>
                    {p.titulo && <div className="text-[14px] font-medium mt-0.5">{p.titulo}</div>}
                  </div>
                  <div className="flex items-center gap-1.5">
                    {podeEditar && (
                      <button type="button" onClick={() => void fixar(p.id)} className="k-chip !h-7 text-[11px]">
                        <Pin className="w-3 h-3" /> {p.fixado ? 'Desafixar' : 'Fixar'}
                      </button>
                    )}
                    {podeApagar && (
                      <button type="button" onClick={() => void excluirPost(p.id)} className="text-[var(--sl-suave)] hover:text-red-600 p-1 cursor-pointer">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <p className="text-[13px] whitespace-pre-wrap m-0">{p.texto}</p>
                {podeEditar && (
                  <div className="flex gap-2 pt-1">
                    <input
                      className="k-input !h-8 flex-1 text-[12.5px]"
                      placeholder="Responder como equipe…"
                      value={respTexto[p.id] || ''}
                      onChange={(e) => setRespTexto((prev) => ({ ...prev, [p.id]: e.target.value }))}
                    />
                    <Botao escuro onClick={() => void responder(p.id)} className="!h-8 text-[12px]">Responder</Botao>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Grupo>
    </div>
  );
}

// ==================== ABA 9: RANKING E XP (FASE 3) ====================
function AbaRanking({ turmas }: { turmas: ConsTurma[] }) {
  const [turmaId, setTurmaId] = useState<string>('');
  const [itens, setItens] = useState<ConsRankingAdminItem[]>([]);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    setCarregando(true);
    consultoriaAdminApi
      .ranking(turmaId ? Number(turmaId) : null)
      .then((res) => setItens(res.ranking))
      .finally(() => setCarregando(false));
  }, [turmaId]);

  return (
    <Grupo
      icone={Trophy}
      titulo="Ranking por turma (XP)"
      extra={
        <select className="k-select" value={turmaId} onChange={(e) => setTurmaId(e.target.value)}>
          <option value="">Todas as turmas</option>
          {turmas.map((t) => <option key={t.id} value={String(t.id)}>{t.nome}</option>)}
        </select>
      }
    >
      <div className="k-tabela-caixa">
        {carregando ? (
          <div className="k-vazio">Carregando ranking…</div>
        ) : itens.length === 0 ? (
          <div className="k-vazio">
            <Trophy className="w-8 h-8" strokeWidth={1.4} />
            <b>Nenhum membro encontrado</b>
            <p>O XP é somado automaticamente quando o membro conclui aulas, quizzes, certificados e participa da comunidade.</p>
          </div>
        ) : (
          <table className="k-tabela">
            <thead>
              <tr>
                <th>Posição</th>
                <th>Membro</th>
                <th>Nível</th>
                <th className="k-acao">XP total</th>
              </tr>
            </thead>
            <tbody>
              {itens.map((item) => (
                <tr key={item.membro_id}>
                  <td className="tabular-nums font-semibold">#{item.posicao}</td>
                  <td>
                    <div className="k-celula-nome">
                      <div>
                        <b>{item.nome}</b>
                        <small>{item.email}</small>
                      </div>
                    </div>
                  </td>
                  <td>Nível {item.nivel}</td>
                  <td className="k-acao tabular-nums font-semibold">{item.xp_total} XP</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </Grupo>
  );
}
