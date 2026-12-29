import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Award,
  Bell,
  Bookmark,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  KeyRound,
  LifeBuoy,
  LogOut,
  Menu,
  Moon,
  NotebookPen,
  Search,
  Sun,
  Trophy,
  User,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { Avatar } from '../components/Avatar';
import { InputSenha } from '../ui/kit';
import { ErroApi, membrosApi, type MembroPerfil } from './api-consultoria';
import { MARCA_CONSULTORIA } from './marca';
import { PaginaVitrine } from './pages/Vitrine';
import { PaginaCategoria } from './pages/Categoria';
import { PaginaCurso } from './pages/Curso';
import { PaginaAula } from './pages/Aula';
import { PaginaMinhaConta } from './pages/MinhaConta';
import { PaginaBusca } from './pages/Busca';
import { PaginaNotificacoes } from './pages/Notificacoes';
import { PaginaAtendimento } from './pages/Atendimento';
import { PaginaCertificados } from './pages/Certificados';
import { PaginaValidarCertificado } from './pages/ValidarCertificado';
import { PaginaComunidade } from './pages/Comunidade';
import { PaginaAnotacoes } from './pages/Anotacoes';
import { PaginaPerfil } from './pages/Perfil';
import { PaginaQuiz } from './pages/Quiz';
import { PaginaRanking } from './pages/Ranking';
import { useRef } from 'react';

type TipoBusca = 'todos' | 'cursos' | 'modulos' | 'aulas' | 'favoritos';

type Rota =
  | { tipo: 'vitrine'; filtro: 'todos' | 'disponiveis' }
  | { tipo: 'entrar' }
  | { tipo: 'categoria'; slug: string; filtro: 'todos' | 'disponiveis' }
  | { tipo: 'curso'; slug: string }
  | { tipo: 'aula'; cursoSlug: string; aulaSlug: string; inicioSeg?: number }
  | { tipo: 'busca'; q: string; filtroTipo: TipoBusca; pagina: number }
  | { tipo: 'notificacoes' }
  | { tipo: 'atendimento' }
  | { tipo: 'certificados' }
  | { tipo: 'validar_certificado'; codigo: string }
  | { tipo: 'comunidade' }
  | { tipo: 'anotacoes' }
  | { tipo: 'perfil' }
  | { tipo: 'ranking' }
  | { tipo: 'quiz'; quizId: number }
  | { tipo: 'conta' };

function lerRota(): Rota {
  const path = window.location.pathname.replace(/\/+$/, '') || '/clientes';
  const params = new URLSearchParams(window.location.search);
  const filtro = params.get('filtro') === 'disponiveis' ? 'disponiveis' : 'todos';

  if (path === '/clientes/entrar') return { tipo: 'entrar' };
  if (path === '/clientes/conta') return { tipo: 'conta' };
  if (path === '/clientes/notificacoes') return { tipo: 'notificacoes' };
  if (path === '/clientes/atendimento') return { tipo: 'atendimento' };
  if (path === '/clientes/certificados') return { tipo: 'certificados' };
  if (path === '/clientes/comunidade') return { tipo: 'comunidade' };
  if (path === '/clientes/anotacoes') return { tipo: 'anotacoes' };
  if (path === '/clientes/perfil') return { tipo: 'perfil' };
  if (path === '/clientes/ranking') return { tipo: 'ranking' };
  let quizMatch = path.match(/^\/clientes\/quizzes\/(\d+)$/);
  if (quizMatch) return { tipo: 'quiz', quizId: Number(quizMatch[1]) };
  let certMatch = path.match(/^\/clientes\/certificado\/([A-Za-z0-9-]+)$/);
  if (certMatch) return { tipo: 'validar_certificado', codigo: certMatch[1].toUpperCase() };
  if (path === '/clientes/busca') {
    const t = params.get('tipo');
    const filtroTipo: TipoBusca = t === 'cursos' || t === 'modulos' || t === 'aulas' || t === 'favoritos' ? t : 'todos';
    const pag = Math.max(1, Number(params.get('pagina') || 1) || 1);
    return { tipo: 'busca', q: params.get('q') || '', filtroTipo, pagina: pag };
  }

  let m = path.match(/^\/clientes\/categorias\/([a-z0-9-]+)$/);
  if (m) return { tipo: 'categoria', slug: m[1], filtro };

  m = path.match(/^\/clientes\/cursos\/([a-z0-9-]+)\/aulas\/([a-z0-9-]+)$/);
  if (m) {
    const t = Number(params.get('t') || 0);
    return {
      tipo: 'aula',
      cursoSlug: m[1],
      aulaSlug: m[2],
      inicioSeg: Number.isFinite(t) && t > 0 ? Math.floor(t) : undefined,
    };
  }

  m = path.match(/^\/clientes\/cursos\/([a-z0-9-]+)$/);
  if (m) return { tipo: 'curso', slug: m[1] };

  return { tipo: 'vitrine', filtro };
}

function TelaLoginMembro({ onAutenticado }: { onAutenticado: (m: MembroPerfil) => void }) {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    setCarregando(true);
    try {
      const res = await membrosApi.entrar(email, senha);
      onAutenticado(res.membro);
    } catch (err) {
      setErro(err instanceof ErroApi ? err.message : 'Não deu para entrar. Tente de novo.');
    } finally {
      setCarregando(false);
    }
  }

  return (
    <div className="k-auth sl-palco k-pagina">
      <img className="k-auth-foto" src="/abertura.webp" alt="" />
      <div className="k-auth-palco" data-entrar="">
        <section className="k-auth-texto">
          <form onSubmit={enviar} className="k-auth-form k-auth-cartao">
            <div className="flex flex-col items-center text-center pb-2">
              <div className="k-titulo !mt-0 text-[var(--sl-tinta)]">
                {MARCA_CONSULTORIA.titulo} · {MARCA_CONSULTORIA.subtitulo}
              </div>
            </div>

            <label className="k-campo">
              <span>E-mail</span>
              <input
                className="k-input"
                type="email"
                required
                autoComplete="email"
                autoFocus
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <label className="k-campo">
              <span>Senha</span>
              <InputSenha
                className="k-input"
                required
                autoComplete="current-password"
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
              />
            </label>
            {erro && (
              <div role="alert" className="k-auth-erro">
                {erro}
              </div>
            )}
            <button type="submit" disabled={carregando} className="k-botao k-botao-escuro k-auth-principal">
              {carregando ? 'Entrando…' : 'Entrar'}
              {!carregando && <ArrowRight className="w-4 h-4" />}
            </button>
            <p className="k-auth-nota">
              Primeiro acesso ou esqueceu a senha? Solicite à equipe.
            </p>
          </form>
        </section>
      </div>
    </div>
  );
}

function TelaTrocaSenhaObrigatoria({
  membro,
  onConcluido,
  onSair,
}: {
  membro: MembroPerfil;
  onConcluido: (m: MembroPerfil) => void;
  onSair: () => void;
}) {
  const [nova, setNova] = useState('');
  const [nova2, setNova2] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const okLen = nova.length >= 8;
  const okMix = /[A-Za-zÀ-ÿ]/.test(nova) && /\d/.test(nova);
  const okMatch = !!nova2 && nova === nova2;
  const valido = okLen && okMix && okMatch;

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!valido) return;
    setErro(null);
    setSalvando(true);
    try {
      await membrosApi.alterarSenha(nova);
      onConcluido({ ...membro, trocar_senha: false });
    } catch (err) {
      setErro(err instanceof ErroApi ? err.message : 'Não foi possível definir a senha.');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="k-auth sl-palco k-pagina">
      <img className="k-auth-foto" src="/abertura.webp" alt="" />
      <div className="k-auth-palco" data-entrar="">
        <section className="k-auth-texto">
          <form onSubmit={enviar} className="k-auth-form k-auth-cartao">
            <div className="flex items-center gap-3">
              <span className="sl-cab-icone"><KeyRound className="w-4 h-4" /></span>
              <div>
                <h2 className="!m-0 !text-[20px]">Defina sua senha</h2>
                <p className="text-[13px] text-[var(--sl-suave)]">
                  Por segurança, troque a senha provisória antes de continuar.
                </p>
              </div>
            </div>

            <label className="k-campo">
              <span>Nova senha</span>
              <InputSenha
                className="k-input"
                required
                autoFocus
                autoComplete="new-password"
                value={nova}
                onChange={(e) => setNova(e.target.value)}
              />
            </label>
            <label className="k-campo">
              <span>Repita a nova senha</span>
              <InputSenha
                className="k-input"
                required
                autoComplete="new-password"
                value={nova2}
                onChange={(e) => setNova2(e.target.value)}
              />
            </label>

            <div className="k-auth-regras">
              <span className="k-auth-regra" data-ok={okLen || undefined}>
                <Check className="w-3 h-3" strokeWidth={2.4} /> 8 caracteres ou mais
              </span>
              <span className="k-auth-regra" data-ok={okMix || undefined}>
                <Check className="w-3 h-3" strokeWidth={2.4} /> letras e números
              </span>
              <span className="k-auth-regra" data-ok={okMatch || undefined}>
                <Check className="w-3 h-3" strokeWidth={2.4} /> as duas iguais
              </span>
            </div>

            {erro && <div role="alert" className="k-auth-erro">{erro}</div>}

            <button type="submit" disabled={!valido || salvando} className="k-botao k-botao-escuro k-auth-principal">
              {salvando ? 'Salvando…' : 'Salvar e acessar'}
              {!salvando && <ArrowRight className="w-4 h-4" />}
            </button>
            <button type="button" onClick={onSair} className="k-botao w-full justify-center">
              Sair
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}

export function AppConsultoria() {
  const [membro, setMembro] = useState<MembroPerfil | null>(null);
  const [verificando, setVerificando] = useState(true);
  const [rota, setRota] = useState<Rota>(() => lerRota());
  const [sidebarCurta, setSidebarCurta] = useState<boolean>(() => {
    try {
      const salvo = window.localStorage.getItem('rito-sidebar-clientes');
      return salvo ? salvo === 'curta' : false;
    } catch {
      return false;
    }
  });
  const [menuAberto, setMenuAberto] = useState(false);
  const [naoLidas, setNaoLidas] = useState(0);
  const [buscaTopo, setBuscaTopo] = useState('');
  const buscaInputRef = useRef<HTMLInputElement>(null);
  const [temaEscuro, setTemaEscuro] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('rito-tema') === 'escuro';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.title = `${MARCA_CONSULTORIA.titulo} · ${MARCA_CONSULTORIA.subtitulo}`;
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('tema-escuro', temaEscuro);
    try {
      window.localStorage.setItem('rito-tema', temaEscuro ? 'escuro' : 'claro');
    } catch {
      // ignora
    }
  }, [temaEscuro]);

  useEffect(() => {
    try {
      window.localStorage.setItem('rito-sidebar-clientes', sidebarCurta ? 'curta' : 'expandida');
    } catch {
      // ignora
    }
  }, [sidebarCurta]);

  const navegar = useCallback((caminho: string, replace = false) => {
    const atual = `${window.location.pathname}${window.location.search}`;
    if (atual !== caminho) {
      if (replace) window.history.replaceState(null, '', caminho);
      else window.history.pushState(null, '', caminho);
    }
    setRota(lerRota());
    setMenuAberto(false);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  useEffect(() => {
    const onPop = () => setRota(lerRota());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    membrosApi
      .eu()
      .then((res) => {
        setMembro(res.membro);
        setNaoLidas(Number(res.membro.notificacoes_nao_lidas || 0));
        if (window.location.pathname === '/clientes/entrar') {
          navegar('/clientes', true);
        }
      })
      .catch(() => {
        setMembro(null);
      })
      .finally(() => setVerificando(false));
  }, [navegar]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        buscaInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  function submeterBuscaTopo(e: FormEvent) {
    e.preventDefault();
    const q = buscaTopo.trim();
    navegar(q ? `/clientes/busca?q=${encodeURIComponent(q)}` : '/clientes/busca');
  }

  async function sair() {
    await membrosApi.sair().catch(() => {});
    setMembro(null);
    navegar('/clientes/entrar', true);
  }

  function trocarFiltro(f: 'todos' | 'disponiveis') {
    const basePath = rota.tipo === 'categoria' ? `/clientes/categorias/${rota.slug}` : '/clientes';
    navegar(f === 'disponiveis' ? `${basePath}?filtro=disponiveis` : basePath);
  }

  if (rota.tipo === 'validar_certificado') {
    return <PaginaValidarCertificado codigo={rota.codigo} />;
  }

  if (verificando) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f5f5f3] rito-shell text-sm text-neutral-500">
        Carregando {MARCA_CONSULTORIA.titulo}…
      </div>
    );
  }

  if (!membro) {
    return (
      <TelaLoginMembro
        onAutenticado={(m) => {
          setMembro(m);
          navegar('/clientes', true);
        }}
      />
    );
  }

  if (membro.trocar_senha) {
    return (
      <TelaTrocaSenhaObrigatoria
        membro={membro}
        onConcluido={(m) => {
          setMembro(m);
          navegar('/clientes', true);
        }}
        onSair={() => void sair()}
      />
    );
  }

  const ativoConteudos = ['vitrine', 'categoria', 'curso', 'aula', 'entrar'].includes(rota.tipo)
    || (rota.tipo === 'busca' && rota.filtroTipo !== 'favoritos');
  const ativoCertificados = rota.tipo === 'certificados';
  const ativoFavoritos = rota.tipo === 'busca' && rota.filtroTipo === 'favoritos';
  const ativoNotificacoes = rota.tipo === 'notificacoes';
  const ativoAtendimento = rota.tipo === 'atendimento';
  const ativoConta = rota.tipo === 'conta';

  const navClass = (ativo: boolean) =>
    `relative flex items-center gap-2.5 transition cursor-pointer ${
      sidebarCurta ? 'w-10 h-10 rounded-[14px] justify-center' : 'w-full px-3 py-2 rounded-xl text-[13.5px] font-medium'
    } ${
      ativo
        ? 'bg-white/90 text-[#17191e] ring-1 ring-white shadow-[0_8px_20px_-12px_rgba(60,56,100,0.45)] [html.tema-escuro_&]:bg-white/12 [html.tema-escuro_&]:text-white [html.tema-escuro_&]:ring-white/10'
        : 'text-[#4d5363] hover:bg-white/50 hover:text-[#17191e] [html.tema-escuro_&]:text-neutral-400 [html.tema-escuro_&]:hover:bg-white/[0.08] [html.tema-escuro_&]:hover:text-white'
    }`;

  return (
    <div className="min-h-screen flex bg-[#f5f5f3] text-[#15181e] rito-shell transition-colors duration-200">
      {/* Sidebar retrátil SISJUS */}
      <aside
        className={`hidden md:flex md:flex-col relative ml-3 my-3 h-[calc(100vh-24px)] sticky top-3 z-30 rounded-[26px] rito-sidebar shrink-0 py-3 transition-[width] duration-250 ease-out ${
          sidebarCurta ? 'w-[74px] items-center' : 'w-[236px]'
        }`}
      >
        <button
          type="button"
          onClick={() => setSidebarCurta((v) => !v)}
          title={sidebarCurta ? 'Expandir barra lateral' : 'Recolher barra lateral'}
          aria-label={sidebarCurta ? 'Expandir barra lateral' : 'Recolher barra lateral'}
          className="absolute top-1/2 -right-3 -translate-y-1/2 z-40 w-6 h-11 rounded-full bg-white rito-btn-circulo border border-black/[0.08] shadow-[0_4px_12px_-4px_rgba(21,24,30,0.22)] flex items-center justify-center text-neutral-400 hover:text-[#15181e] hover:scale-105 transition cursor-pointer"
        >
          {sidebarCurta ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
        </button>

        {/* Marca */}
        <div className={sidebarCurta ? 'mb-3 px-2' : 'px-3.5 mb-3'}>
          <button
            type="button"
            onClick={() => navegar('/clientes')}
            className={`w-full flex items-center cursor-pointer rounded-2xl transition ${
              sidebarCurta ? 'justify-center py-1' : 'px-2 py-2'
            }`}
            aria-label={MARCA_CONSULTORIA.nomeCompleto}
          >
            {sidebarCurta ? (
              <span className="w-10 h-10 rounded-xl bg-white text-[#9a763a] font-semibold text-sm flex items-center justify-center shadow-sm border border-black/[0.06]">
                RR
              </span>
            ) : (
              <img
                src="/consultoria/rayane_rodrigues_logo_preta_transparente.png"
                alt={MARCA_CONSULTORIA.nomeCompleto}
                className="w-full max-w-[178px] h-auto object-contain [html.tema-escuro_&]:invert"
              />
            )}
          </button>
        </div>

        {/* Navegação */}
        <nav className={`flex-1 w-full py-1 ${sidebarCurta ? 'flex flex-col items-center gap-1.5 px-2' : 'px-2.5 space-y-1'}`}>
          <button type="button" onClick={() => navegar('/clientes')} title="Conteúdos" aria-current={ativoConteudos ? 'page' : undefined} className={navClass(ativoConteudos)}>
            <BookOpen className="w-[17px] h-[17px] shrink-0" />
            {!sidebarCurta && <span>Conteúdos</span>}
          </button>

          <button type="button" onClick={() => navegar('/clientes/certificados')} title="Certificados" aria-current={ativoCertificados ? 'page' : undefined} className={navClass(ativoCertificados)}>
            <Award className="w-[17px] h-[17px] shrink-0" />
            {!sidebarCurta && <span>Certificados</span>}
          </button>

          <button type="button" onClick={() => navegar('/clientes/comunidade')} title="Comunidade" aria-current={rota.tipo === 'comunidade' ? 'page' : undefined} className={navClass(rota.tipo === 'comunidade')}>
            <Users className="w-[17px] h-[17px] shrink-0" />
            {!sidebarCurta && <span>Comunidade</span>}
          </button>

          <button type="button" onClick={() => navegar('/clientes/anotacoes')} title="Anotações" aria-current={rota.tipo === 'anotacoes' ? 'page' : undefined} className={navClass(rota.tipo === 'anotacoes')}>
            <NotebookPen className="w-[17px] h-[17px] shrink-0" />
            {!sidebarCurta && <span>Anotações</span>}
          </button>

          <button type="button" onClick={() => navegar('/clientes/perfil')} title="Meu perfil" aria-current={rota.tipo === 'perfil' ? 'page' : undefined} className={navClass(rota.tipo === 'perfil')}>
            <User className="w-[17px] h-[17px] shrink-0" />
            {!sidebarCurta && <span>Meu perfil</span>}
          </button>

          <button type="button" onClick={() => navegar('/clientes/ranking')} title="Ranking" aria-current={rota.tipo === 'ranking' ? 'page' : undefined} className={navClass(rota.tipo === 'ranking')}>
            <Trophy className="w-[17px] h-[17px] shrink-0" />
            {!sidebarCurta && <span>Ranking</span>}
          </button>

          <button type="button" onClick={() => navegar('/clientes/busca?tipo=favoritos')} title="Favoritos" aria-current={ativoFavoritos ? 'page' : undefined} className={navClass(ativoFavoritos)}>
            <Bookmark className="w-[17px] h-[17px] shrink-0" />
            {!sidebarCurta && <span>Favoritos</span>}
          </button>

          <button type="button" onClick={() => navegar('/clientes/notificacoes')} title="Notificações" aria-current={ativoNotificacoes ? 'page' : undefined} className={navClass(ativoNotificacoes)}>
            <Bell className="w-[17px] h-[17px] shrink-0" />
            {!sidebarCurta && <span className="flex-1 text-left">Notificações</span>}
            {naoLidas > 0 && (
              sidebarCurta ? (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full" style={{ backgroundColor: 'var(--sl-acento)' }} />
              ) : (
                <span className="min-w-[20px] text-center rounded-full px-1.5 py-0.5 text-[10px] font-semibold text-white tabular-nums" style={{ backgroundColor: 'var(--sl-acento)' }}>
                  {naoLidas}
                </span>
              )
            )}
          </button>

          <button type="button" onClick={() => navegar('/clientes/atendimento')} title="Atendimento" aria-current={ativoAtendimento ? 'page' : undefined} className={navClass(ativoAtendimento)}>
            <LifeBuoy className="w-[17px] h-[17px] shrink-0" />
            {!sidebarCurta && <span>Atendimento</span>}
          </button>

          <button type="button" onClick={() => navegar('/clientes/conta')} title="Minha conta" aria-current={ativoConta ? 'page' : undefined} className={navClass(ativoConta)}>
            <UserCog className="w-[17px] h-[17px] shrink-0" />
            {!sidebarCurta && <span>Minha conta</span>}
          </button>
        </nav>

        {/* Rodapé */}
        <div className={`pt-2.5 mt-1 w-full border-t border-black/[0.06] rito-divisor ${sidebarCurta ? 'flex flex-col items-center gap-1.5 px-2' : 'px-2.5'}`}>
          {sidebarCurta ? (
            <>
              <button
                type="button"
                onClick={() => navegar('/clientes/conta')}
                title={membro.nome}
                className="rounded-full ring-1 ring-black/[0.06] cursor-pointer"
              >
                <Avatar nome={membro.nome} foto={membro.foto} tamanho={36} />
              </button>
              <button
                type="button"
                onClick={() => void sair()}
                title="Sair"
                aria-label="Sair"
                className="w-8 h-8 rounded-xl flex items-center justify-center text-neutral-400 hover:bg-red-500/10 hover:text-red-500 transition cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </>
          ) : (
            <div className="rounded-2xl bg-[#1b1d23] [html.tema-escuro_&]:bg-[#232429] border border-white/[0.08] p-2 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => navegar('/clientes/conta')}
                className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
              >
                <Avatar nome={membro.nome} foto={membro.foto} tamanho={32} className="!bg-white/[0.08] !text-[#f2f2f4]" />
                <div className="min-w-0 leading-tight">
                  <div className="text-xs font-semibold text-[#f2f2f4] truncate">{membro.nome}</div>
                  <div className="text-[10.5px] text-[#f2f2f4]/60 truncate mt-0.5">{MARCA_CONSULTORIA.subtitulo}</div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => void sair()}
                title="Sair"
                aria-label="Sair"
                className="w-7 h-7 rounded-full flex items-center justify-center text-[#f2f2f4]/60 hover:bg-white/10 hover:text-red-400 transition cursor-pointer shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Área principal */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 bg-[#f5f5f3]/86 rito-topbar backdrop-blur-md px-4 md:px-7 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMenuAberto((v) => !v)}
              aria-label="Abrir menu"
              className="md:hidden p-2 rounded-xl bg-white rito-btn-circulo border border-black/[0.07] cursor-pointer"
            >
              {menuAberto ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => navegar('/clientes')}
              className="text-left min-w-0 cursor-pointer"
            >
              <div className="text-[14px] font-semibold tracking-[-0.015em] text-[var(--rito-grafite)] truncate">
                {MARCA_CONSULTORIA.titulo}
              </div>
              <div className="text-[11px] text-[var(--rito-texto-suave)] truncate">
                {MARCA_CONSULTORIA.subtitulo}
              </div>
            </button>
          </div>

          <div className="flex items-center gap-2 flex-1 sm:flex-initial justify-end min-w-0">
            <form onSubmit={submeterBuscaTopo} className="hidden sm:flex items-center gap-2 rounded-full bg-white rito-input border border-black/[0.07] pl-3 pr-2 h-9 w-52 lg:w-72">
              <Search className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
              <input
                ref={buscaInputRef}
                value={buscaTopo}
                onChange={(e) => setBuscaTopo(e.target.value)}
                placeholder="Pesquisar aulas e falas…"
                className="flex-1 min-w-0 bg-transparent outline-none text-xs text-[var(--rito-grafite)] placeholder:text-neutral-400"
              />
              <span className="hidden lg:inline-block rounded-md bg-[#f5f5f3] rito-chip-suave border border-black/[0.05] px-1.5 py-0.5 text-[10px] font-medium text-neutral-500">⌘K</span>
            </form>

            <button
              type="button"
              onClick={() => navegar('/clientes/notificacoes')}
              title="Notificações"
              aria-label="Notificações"
              className="relative w-9 h-9 rounded-full bg-white rito-btn-circulo border border-black/[0.07] flex items-center justify-center text-neutral-600 hover:text-[#15181e] transition cursor-pointer shrink-0"
            >
              <Bell className="w-4 h-4" />
              {naoLidas > 0 && (
                <span
                  className="absolute -top-0.5 -right-0.5 min-w-[16px] h-[16px] px-1 rounded-full text-[9.5px] font-semibold text-white grid place-items-center tabular-nums"
                  style={{ backgroundColor: 'var(--sl-acento)' }}
                >
                  {naoLidas > 9 ? '9+' : naoLidas}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setTemaEscuro((v) => !v)}
              data-escuro={temaEscuro ? 'true' : 'false'}
              title={temaEscuro ? 'Alternar para modo claro' : 'Alternar para modo noturno'}
              aria-label={temaEscuro ? 'Alternar para modo claro' : 'Alternar para modo noturno'}
              aria-pressed={temaEscuro}
              className="tema-switch-track cursor-pointer"
            >
              <span aria-hidden="true" className="tema-switch-thumb" />
              <span className="relative z-10 w-8 h-8 flex items-center justify-center">
                <Sun className="w-[15px] h-[15px] tema-icone-sol" />
              </span>
              <span className="relative z-10 w-8 h-8 flex items-center justify-center">
                <Moon className="w-[15px] h-[15px] tema-icone-lua" />
              </span>
            </button>

            <button
              type="button"
              onClick={() => navegar('/clientes/conta')}
              className="rounded-full ring-1 ring-black/[0.06] cursor-pointer"
              title={membro.nome}
            >
              <Avatar nome={membro.nome} foto={membro.foto} tamanho={34} />
            </button>
          </div>
        </header>

        {/* Menu mobile */}
        {menuAberto && (
          <div className="md:hidden bg-white rito-sidebar mx-3 mb-2 rounded-2xl px-4 py-4 space-y-2">
            <form onSubmit={submeterBuscaTopo} className="flex items-center gap-2 rounded-xl bg-[var(--k-campo)] px-3 h-10 mb-2">
              <Search className="w-4 h-4 text-neutral-400 shrink-0" />
              <input
                value={buscaTopo}
                onChange={(e) => setBuscaTopo(e.target.value)}
                placeholder="Pesquisar conteúdos…"
                className="flex-1 min-w-0 bg-transparent outline-none text-sm"
              />
            </form>
            <button type="button" onClick={() => navegar('/clientes')} className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium cursor-pointer">
              <BookOpen className="w-4 h-4" /> Conteúdos
            </button>
            <button type="button" onClick={() => navegar('/clientes/certificados')} className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium cursor-pointer">
              <Award className="w-4 h-4" /> Certificados
            </button>
            <button type="button" onClick={() => navegar('/clientes/comunidade')} className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium cursor-pointer">
              <Users className="w-4 h-4" /> Comunidade
            </button>
            <button type="button" onClick={() => navegar('/clientes/anotacoes')} className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium cursor-pointer">
              <NotebookPen className="w-4 h-4" /> Anotações
            </button>
            <button type="button" onClick={() => navegar('/clientes/perfil')} className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium cursor-pointer">
              <User className="w-4 h-4" /> Meu perfil
            </button>
            <button type="button" onClick={() => navegar('/clientes/ranking')} className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium cursor-pointer">
              <Trophy className="w-4 h-4" /> Ranking
            </button>
            <button type="button" onClick={() => navegar('/clientes/busca?tipo=favoritos')} className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium cursor-pointer">
              <Bookmark className="w-4 h-4" /> Favoritos
            </button>
            <button type="button" onClick={() => navegar('/clientes/notificacoes')} className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-sm font-medium cursor-pointer">
              <span className="flex items-center gap-2.5"><Bell className="w-4 h-4" /> Notificações</span>
              {naoLidas > 0 && <span className="min-w-[20px] text-center rounded-full px-1.5 text-[10px] font-semibold text-white" style={{ backgroundColor: 'var(--sl-acento)' }}>{naoLidas}</span>}
            </button>
            <button type="button" onClick={() => navegar('/clientes/atendimento')} className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium cursor-pointer">
              <LifeBuoy className="w-4 h-4" /> Atendimento
            </button>
            <button type="button" onClick={() => navegar('/clientes/conta')} className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium cursor-pointer">
              <UserCog className="w-4 h-4" /> Minha conta
            </button>
            <div className="pt-2 border-t border-black/[0.06] rito-divisor">
              <button
                type="button"
                onClick={() => void sair()}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium text-red-500 cursor-pointer"
              >
                <LogOut className="w-4 h-4" /> Sair
              </button>
            </div>
          </div>
        )}

        <main className="flex-1 px-4 md:px-7 pb-10 pt-2 max-w-[1440px] w-full mx-auto">
          {rota.tipo === 'vitrine' && (
            <PaginaVitrine
              filtro={rota.filtro}
              onTrocarFiltro={trocarFiltro}
              onNavegar={navegar}
            />
          )}
          {rota.tipo === 'categoria' && (
            <PaginaCategoria
              slug={rota.slug}
              filtro={rota.filtro}
              onTrocarFiltro={trocarFiltro}
              onNavegar={navegar}
            />
          )}
          {rota.tipo === 'curso' && (
            <PaginaCurso slug={rota.slug} onNavegar={navegar} />
          )}
          {rota.tipo === 'aula' && (
            <PaginaAula
              cursoSlug={rota.cursoSlug}
              aulaSlug={rota.aulaSlug}
              inicioSeg={rota.inicioSeg}
              onNavegar={navegar}
            />
          )}
          {rota.tipo === 'conta' && (
            <PaginaMinhaConta membro={membro} onAtualizado={setMembro} />
          )}
          {rota.tipo === 'busca' && (
            <PaginaBusca
              queryInicial={rota.q}
              tipoInicial={rota.filtroTipo}
              paginaInicial={rota.pagina}
              onNavegar={navegar}
            />
          )}
          {rota.tipo === 'notificacoes' && (
            <PaginaNotificacoes onNavegar={navegar} onNaoLidas={setNaoLidas} />
          )}
          {rota.tipo === 'atendimento' && <PaginaAtendimento />}
          {rota.tipo === 'certificados' && <PaginaCertificados />}
          {rota.tipo === 'comunidade' && <PaginaComunidade />}
          {rota.tipo === 'anotacoes' && <PaginaAnotacoes onNavegar={navegar} />}
          {rota.tipo === 'perfil' && <PaginaPerfil onNavegar={navegar} />}
          {rota.tipo === 'ranking' && <PaginaRanking />}
          {rota.tipo === 'quiz' && <PaginaQuiz quizId={rota.quizId} onNavegar={navegar} />}
          {rota.tipo === 'entrar' && (
            <PaginaVitrine filtro="todos" onTrocarFiltro={trocarFiltro} onNavegar={navegar} />
          )}
        </main>
      </div>
    </div>
  );
}

export default AppConsultoria;
