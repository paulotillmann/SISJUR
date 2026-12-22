import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Check, Copy, KeyRound, Plus, Shield, UserCheck, UserX, X } from 'lucide-react';
import { cargosApi, equipeApi, ErroApi, type Cargo, type MembroEquipe } from '../lib/api';
import { iniciais, tomAvatar } from '../lib/format';

import { Botao, Busca, InputSenha, Paginado } from '../ui/kit';
export function PaginaEquipe({ alvoAcoes, alvoMeio, usuarioAtualId, podeAlterarSenha = false }: { alvoAcoes?: HTMLElement | null; alvoMeio?: HTMLElement | null; usuarioAtualId?: number; podeAlterarSenha?: boolean } = {}) {
  const [busca, setBusca] = useState('');
  const campoBusca = <Busca valor={busca} onChange={setBusca} placeholder="Nome, e-mail, papel ou OAB" />;
  const acoes = (n: ReactNode) => (alvoAcoes ? createPortal(n, alvoAcoes) : <div className="flex justify-end gap-2">{n}</div>);
  const [equipe, setEquipe] = useState<MembroEquipe[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [modalNovo, setModalNovo] = useState(false);
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [papel, setPapel] = useState<'administrador' | 'advogado' | 'estagiario' | 'secretaria'>('advogado');
  const [cargoIdNovo, setCargoIdNovo] = useState('');
  const [oab, setOab] = useState('');
  const [erroModal, setErroModal] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [criadoRecente, setCriadoRecente] = useState<{ nome: string; email: string; senha: string } | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [avisoOk, setAvisoOk] = useState<string | null>(null);
  const [alvoSenha, setAlvoSenha] = useState<MembroEquipe | null>(null);
  const [novaSenha, setNovaSenha] = useState('');
  const [confirmaSenha, setConfirmaSenha] = useState('');
  const [erroSenha, setErroSenha] = useState<string | null>(null);
  const [salvandoSenha, setSalvandoSenha] = useState(false);

  const [cargos, setCargos] = useState<Cargo[]>([]);
  const cargoSelecionadoNovo = cargoIdNovo ? cargos.find((c) => String(c.id) === cargoIdNovo) : undefined;
  const ROTULO_PAPEL_BASE: Record<Cargo['papel_base'], string> = {
    advogado: 'Advogado(a)',
    estagiario: 'Estagiário(a)',
    secretaria: 'Secretaria',
  };
  useEffect(() => { cargosApi.listar().then((r) => setCargos(r.cargos)).catch(() => setCargos([])); }, []);
  async function darCargo(m: MembroEquipe, valor: string) {
    setErro(null);
    try {
      await cargosApi.atribuir(m.id, valor ? Number(valor) : null);
      await carregar();
    } catch (err) {
      setErro(err instanceof ErroApi ? err.message : 'Não foi possível mudar o cargo.');
    }
  }

  async function carregar() {
    setErro(null);
    try {
      const r = await equipeApi.listar();
      setEquipe(r.equipe);
    } catch (err) {
      setErro(err instanceof ErroApi ? err.message : 'Erro ao carregar a equipe.');
    }
  }

  useEffect(() => {
    void carregar();
  }, []);

  async function adicionarMembro(e: FormEvent) {
    e.preventDefault();
    setSalvando(true);
    setErroModal(null);
    setErro(null);
    try {
      const res = await equipeApi.criar({
        nome,
        email,
        papel,
        oab: oab.trim() || undefined,
        ...(papel !== 'administrador' && cargoIdNovo ? { cargo_id: Number(cargoIdNovo) } : {}),
      });
      setCriadoRecente({ nome: res.usuario.nome, email: res.usuario.email, senha: res.senha_provisoria });
      setCopiado(false);
      setModalNovo(false);
      setNome('');
      setEmail('');
      setCargoIdNovo('');
      setOab('');
      await carregar();
    } catch (err) {
      setErroModal(err instanceof ErroApi ? err.message : 'Erro ao adicionar integrante.');
    } finally {
      setSalvando(false);
    }
  }

  async function alternarAtivo(m: MembroEquipe) {
    try {
      await equipeApi.atualizar(m.id, { ativo: !m.ativo });
      await carregar();
    } catch (err) {
      setErro(err instanceof ErroApi ? err.message : 'Erro ao atualizar acesso.');
    }
  }

  async function alternarEscopo(m: MembroEquipe) {
    try {
      await equipeApi.atualizar(m.id, {
        acesso_processos: m.acesso_processos === 'todos' ? 'selecionados' : 'todos',
      });
      await carregar();
    } catch (err) {
      setErro(err instanceof ErroApi ? err.message : 'Erro ao alterar permissão de processos.');
    }
  }

  function abrirAlterarSenha(m: MembroEquipe) {
    setAlvoSenha(m);
    setNovaSenha('');
    setConfirmaSenha('');
    setErroSenha(null);
    setAvisoOk(null);
  }

  const senhaOkTam = novaSenha.length >= 8 && novaSenha.length <= 200;
  const senhaOkTipo = /[a-zA-Z]/.test(novaSenha) && /\d/.test(novaSenha);
  const senhaOkIgual = !!confirmaSenha && novaSenha === confirmaSenha;

  async function salvarNovaSenha(e: FormEvent) {
    e.preventDefault();
    if (!alvoSenha || !senhaOkTam || !senhaOkTipo || !senhaOkIgual) return;
    setSalvandoSenha(true);
    setErroSenha(null);
    try {
      await equipeApi.alterarSenha(alvoSenha.id, novaSenha);
      setAvisoOk(`Senha de ${alvoSenha.nome} alterada. As sessões e tokens anteriores foram encerrados.`);
      setAlvoSenha(null);
      setNovaSenha('');
      setConfirmaSenha('');
    } catch (err) {
      setErroSenha(err instanceof ErroApi ? err.message : 'Erro ao alterar a senha.');
    } finally {
      setSalvandoSenha(false);
    }
  }

  return (
    <div className="space-y-5">
      {alvoMeio ? createPortal(campoBusca, alvoMeio) : <div className="k-barra">{campoBusca}</div>}
      {acoes(
        <Botao escuro icone={Plus} onClick={() => { setErroModal(null); setModalNovo(true); }}>Adicionar integrante</Botao>,
      )}

      {erro && (
        <div className="flex items-start gap-2.5 rounded-2xl bg-red-50 border border-red-200 p-3.5 text-sm text-red-800">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{erro}</span>
        </div>
      )}

      {avisoOk && (
        <div className="flex items-center justify-between gap-2.5 rounded-2xl bg-[#dff2ea]/60 border border-[#bde3d3] p-3.5 text-xs font-medium text-[#174f3d]">
          <span className="inline-flex items-center gap-2"><Check className="w-4 h-4 shrink-0" />{avisoOk}</span>
          <button type="button" onClick={() => setAvisoOk(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
      )}

      {criadoRecente && (
        <div className="card-superficie rounded-[24px] p-5 bg-[#dff2ea]/60 border-[#bde3d3] space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#174f3d]">
              Conta criada para {criadoRecente.nome} — copie a senha provisória agora (ela não aparece de novo)
            </span>
            <button type="button" onClick={() => setCriadoRecente(null)} className="cursor-pointer">
              <X className="w-4 h-4 text-[#174f3d]" />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="bg-white px-3 py-1.5 rounded-xl font-mono border border-black/[0.06]">
              {criadoRecente.email} · <strong>{criadoRecente.senha}</strong>
            </span>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(
                  `Acesso SisJur\nE-mail: ${criadoRecente.email}\nSenha provisória: ${criadoRecente.senha}`,
                );
                setCopiado(true);
              }}
              className="inline-flex items-center gap-1 rounded-full bg-[#1c2026] text-white px-3 py-1.5 font-medium cursor-pointer"
            >
              {copiado ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiado ? 'Copiado!' : 'Copiar acesso'}
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <Paginado itens={equipe.filter((m) => !busca.trim() || `${m.nome} ${m.email} ${m.papel_rotulo} ${m.oab ?? ''}`.toLowerCase().includes(busca.trim().toLowerCase()))} rotulo="pessoas" reiniciarCom={busca}>{(visEquipe) => visEquipe.map((m) => (
          <div
            key={m.id}
            className={`card-superficie rounded-[24px] p-5 flex flex-col justify-between gap-4 ${
              !m.ativo ? 'opacity-60' : ''
            }`}
          >
            <div className="flex items-start gap-3">
              <span
                className={`w-11 h-11 rounded-full text-xs font-semibold flex items-center justify-center shrink-0 ${tomAvatar(m.nome)}`}
              >
                {iniciais(m.nome)}
              </span>
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-sm text-[#1c2026] truncate">{m.nome}</div>
                <div className="text-xs text-neutral-500 truncate">{m.email}</div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {m.cargo_nome ? (
                    <span className="k-cargo-pilula" style={{ ['--cor' as string]: m.cargo_cor || '#3f3f46' }}>{m.cargo_nome}</span>
                  ) : (
                    <span className="rounded-full bg-[#f3f1ec] px-2.5 py-0.5 text-[10px] font-semibold text-[#1c2026]">
                      {m.papel_rotulo}
                    </span>
                  )}
                  {m.oab && (
                    <span className="rounded-full bg-[var(--r-sup-3)] text-[var(--r-tinta)] px-2 py-0.5 text-[10px] font-semibold">
                      OAB {m.oab}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {m.papel !== 'dono' && m.papel !== 'administrador' ? (
              <label className="k-cargo-escolha">
                <span>Cargo</span>
                <select
                  aria-label={`Cargo de ${m.nome}`}
                  className="k-select k-select-mini"
                  value={m.cargo_id ?? ''}
                  onChange={(e) => void darCargo(m, e.target.value)}
                >
                  <option value="">Sem cargo (vale o papel)</option>
                  {cargos.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>
              </label>
            ) : (
              <p className="k-cargo-fixo">Acesso completo — não usa cargo</p>
            )}

            <div className="pt-3 border-t border-black/[0.06] flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1 text-neutral-500">
                <Shield className="w-3.5 h-3.5" />
                {m.papel === 'secretaria'
                  ? 'Sem conteúdo jurídico'
                  : m.acesso_processos === 'todos'
                    ? 'Vê todos processos'
                    : 'Só selecionados'}
              </span>
              {(podeAlterarSenha || m.papel !== 'dono') && (
                <div className="flex items-center gap-1.5">
                  {m.papel !== 'dono' && (m.papel === 'advogado' || m.papel === 'estagiario') && (
                    <button
                      type="button"
                      onClick={() => void alternarEscopo(m)}
                      className="rounded-full border border-black/10 px-2.5 py-1 text-[11px] font-medium hover:border-[#1c2026] cursor-pointer"
                    >
                      {m.acesso_processos === 'todos' ? 'Restringir' : 'Liberar todos'}
                    </button>
                  )}
                  {podeAlterarSenha && (
                    <button
                      type="button"
                      onClick={() => abrirAlterarSenha(m)}
                      title="Alterar senha"
                      aria-label={`Alterar senha de ${m.nome}`}
                      className="p-1.5 rounded-full border border-black/10 text-neutral-500 hover:border-[#1c2026] hover:text-[#1c2026] cursor-pointer"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {m.papel !== 'dono' && m.id !== usuarioAtualId && (
                    <button
                      type="button"
                      onClick={() => void alternarAtivo(m)}
                      title={m.ativo ? 'Desativar conta' : 'Reativar conta'}
                      className="p-1.5 rounded-full border border-black/10 text-neutral-500 hover:text-neutral-400 cursor-pointer"
                    >
                      {m.ativo ? <UserX className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        ))}</Paginado>
      </div>

      {alvoSenha && (
        <div className="fixed inset-0 z-50 bg-black/35 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-[26px] bg-white p-6 shadow-xl border border-black/10 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-lg font-semibold text-[#1c2026]">Alterar senha</h3>
                <p className="text-xs text-neutral-500 truncate">{alvoSenha.nome} · {alvoSenha.email}</p>
              </div>
              <button type="button" onClick={() => setAlvoSenha(null)} className="p-1 rounded-full hover:bg-neutral-100 cursor-pointer shrink-0">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={salvarNovaSenha} className="space-y-3.5">
              {erroSenha && (
                <div role="alert" className="rounded-2xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700">
                  {erroSenha}
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-neutral-600 mb-1">Nova senha</label>
                <InputSenha
                  required
                  autoFocus
                  autoComplete="new-password"
                  maxLength={200}
                  value={novaSenha}
                  onChange={(e) => setNovaSenha(e.target.value)}
                  className="w-full rounded-2xl border border-black/10 bg-[#faf9f7] px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-600 mb-1">Confirmar nova senha</label>
                <InputSenha
                  required
                  autoComplete="new-password"
                  maxLength={200}
                  value={confirmaSenha}
                  onChange={(e) => setConfirmaSenha(e.target.value)}
                  className="w-full rounded-2xl border border-black/10 bg-[#faf9f7] px-3.5 py-2.5 text-sm"
                />
              </div>
              <div className="flex flex-wrap gap-3 text-[11px]">
                <span className={`inline-flex items-center gap-1 ${senhaOkTam ? 'text-[#1e6a52] font-medium' : 'text-neutral-400'}`}>
                  <Check className="w-3 h-3" />8 caracteres ou mais
                </span>
                <span className={`inline-flex items-center gap-1 ${senhaOkTipo ? 'text-[#1e6a52] font-medium' : 'text-neutral-400'}`}>
                  <Check className="w-3 h-3" />letras e números
                </span>
                <span className={`inline-flex items-center gap-1 ${senhaOkIgual ? 'text-[#1e6a52] font-medium' : 'text-neutral-400'}`}>
                  <Check className="w-3 h-3" />as duas iguais
                </span>
              </div>
              <p className="text-[11px] text-neutral-500">
                As sessões ativas e tokens de API desta pessoa serão encerrados{alvoSenha.id === usuarioAtualId ? ' (exceto a sua sessão atual)' : ''}.
              </p>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAlvoSenha(null)}
                  className="rounded-full border border-black/10 px-4 py-2 text-xs font-medium text-neutral-600 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={!senhaOkTam || !senhaOkTipo || !senhaOkIgual || salvandoSenha}
                  className="rounded-full bg-[#e07a5f] text-white px-5 py-2 text-xs font-medium cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {salvandoSenha ? 'Salvando...' : 'Salvar nova senha'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {modalNovo && (
        <div className="fixed inset-0 z-50 bg-black/35 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-[26px] bg-white p-6 shadow-xl border border-black/10 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-[#1c2026]">Novo integrante da equipe</h3>
              <button type="button" onClick={() => setModalNovo(false)} className="p-1 rounded-full hover:bg-neutral-100 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={adicionarMembro} className="space-y-3.5">
              {erroModal && (
                <div role="alert" className="rounded-2xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700">
                  {erroModal}
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-neutral-600 mb-1">Nome</label>
                <input
                  required
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  placeholder="Nome completo"
                  className="w-full rounded-2xl border border-black/10 bg-[#faf9f7] px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-600 mb-1">E-mail</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="pessoa@escritorio.test"
                  className="w-full rounded-2xl border border-black/10 bg-[#faf9f7] px-3.5 py-2.5 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-neutral-600 mb-1">Papel</label>
                  <select
                    value={papel}
                    disabled={!!cargoSelecionadoNovo}
                    onChange={(e) => {
                      const novoPapel = e.target.value as 'administrador' | 'advogado' | 'estagiario' | 'secretaria';
                      setPapel(novoPapel);
                      if (novoPapel === 'administrador') setCargoIdNovo('');
                    }}
                    className="w-full rounded-2xl border border-black/10 bg-[#faf9f7] px-3 py-2.5 text-sm disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    <option value="administrador">Administrador do sistema</option>
                    <option value="advogado">Advogado(a)</option>
                    <option value="estagiario">Estagiário(a)</option>
                    <option value="secretaria">Secretaria</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-600 mb-1">OAB (opcional)</label>
                  <input
                    value={oab}
                    onChange={(e) => setOab(e.target.value)}
                    placeholder="000000/UF"
                    className="w-full rounded-2xl border border-black/10 bg-[#faf9f7] px-3 py-2.5 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-600 mb-1">Cargo (opcional)</label>
                <select
                  aria-label="Cargo do novo integrante"
                  value={papel === 'administrador' ? '' : cargoIdNovo}
                  disabled={papel === 'administrador'}
                  onChange={(e) => {
                    const valor = e.target.value;
                    setCargoIdNovo(valor);
                    const escolhido = cargos.find((c) => String(c.id) === valor);
                    if (escolhido) setPapel(escolhido.papel_base);
                  }}
                  className="w-full rounded-2xl border border-black/10 bg-[#faf9f7] px-3 py-2.5 text-sm disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  <option value="">Sem cargo (vale o papel)</option>
                  {cargos.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome} ({ROTULO_PAPEL_BASE[c.papel_base]})
                    </option>
                  ))}
                </select>
                {papel === 'administrador' ? (
                  <p className="mt-1 text-[11px] text-neutral-500">Acesso completo — este papel não usa cargo.</p>
                ) : cargoSelecionadoNovo ? (
                  <p className="mt-1 text-[11px] text-neutral-500">
                    Papel definido pela base do cargo ({ROTULO_PAPEL_BASE[cargoSelecionadoNovo.papel_base]}).
                  </p>
                ) : null}
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalNovo(false)}
                  className="rounded-full border border-black/10 px-4 py-2 text-xs font-medium text-neutral-600 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvando}
                  className="rounded-full bg-[#e07a5f] text-white px-5 py-2 text-xs font-medium cursor-pointer"
                >
                  {salvando ? 'Criando...' : 'Criar acesso'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
