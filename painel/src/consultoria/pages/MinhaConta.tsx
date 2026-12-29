import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Camera, Check, KeyRound, Trash2, UserRound } from 'lucide-react';
import { Avatar } from '../../components/Avatar';
import { InputSenha } from '../../ui/kit';
import { ErroApi, membrosApi, type MembroPerfil } from '../api-consultoria';

const FUSOS = [
  { id: 'America/Sao_Paulo', rotulo: '(GMT-03:00) Brasília' },
  { id: 'America/Manaus', rotulo: '(GMT-04:00) Manaus' },
  { id: 'America/Cuiaba', rotulo: '(GMT-04:00) Cuiabá' },
  { id: 'America/Rio_Branco', rotulo: '(GMT-05:00) Rio Branco' },
  { id: 'America/Noronha', rotulo: '(GMT-02:00) Fernando de Noronha' },
  { id: 'Europe/Lisbon', rotulo: '(GMT+00:00) Lisboa' },
  { id: 'America/New_York', rotulo: '(GMT-05:00) Nova York' },
  { id: 'UTC', rotulo: '(GMT+00:00) UTC' },
];

export function PaginaMinhaConta({
  membro,
  onAtualizado,
}: {
  membro: MembroPerfil;
  onAtualizado: (m: MembroPerfil) => void;
}) {
  const [nome, setNome] = useState(membro.nome);
  const [telefone, setTelefone] = useState(membro.telefone || '');
  const [cargoProfissao, setCargoProfissao] = useState(membro.cargo_profissao || '');
  const [cidade, setCidade] = useState(membro.cidade || '');
  const [estado, setEstado] = useState(membro.estado || '');
  const [bio, setBio] = useState(membro.bio || '');
  const [foto, setFoto] = useState<string | null>(membro.foto);
  const [fuso, setFuso] = useState(membro.fuso_horario || 'America/Sao_Paulo');
  const [salvandoPerfil, setSalvandoPerfil] = useState(false);
  const [msgPerfil, setMsgPerfil] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const [senhaAtual, setSenhaAtual] = useState('');
  const [senhaNova, setSenhaNova] = useState('');
  const [senhaNova2, setSenhaNova2] = useState('');
  const [salvandoSenha, setSalvandoSenha] = useState(false);
  const [msgSenha, setMsgSenha] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);

  function selecionarFoto(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setMsgPerfil({ tipo: 'erro', texto: 'Use uma imagem PNG, JPEG ou WebP.' });
      return;
    }
    if (file.size > 290 * 1024) {
      setMsgPerfil({ tipo: 'erro', texto: 'Imagem muito grande (máximo ~290 KB).' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setFoto(String(reader.result || ''));
    reader.readAsDataURL(file);
  }

  async function salvarPerfil(e: FormEvent) {
    e.preventDefault();
    setMsgPerfil(null);
    setSalvandoPerfil(true);
    try {
      const res = await membrosApi.atualizarPerfil({
        nome: nome.trim(),
        telefone: telefone.trim() || null,
        cargo_profissao: cargoProfissao.trim() || null,
        cidade: cidade.trim() || null,
        estado: estado.trim() || null,
        bio: bio.trim() || null,
        foto,
        fuso_horario: fuso,
      });
      onAtualizado(res.membro);
      setMsgPerfil({ tipo: 'ok', texto: 'Dados atualizados.' });
    } catch (err) {
      setMsgPerfil({ tipo: 'erro', texto: err instanceof ErroApi ? err.message : 'Não foi possível salvar.' });
    } finally {
      setSalvandoPerfil(false);
    }
  }

  async function salvarSenha(e: FormEvent) {
    e.preventDefault();
    setMsgSenha(null);
    if (senhaNova !== senhaNova2) {
      setMsgSenha({ tipo: 'erro', texto: 'As senhas novas não são iguais.' });
      return;
    }
    setSalvandoSenha(true);
    try {
      await membrosApi.alterarSenha(senhaNova, senhaAtual);
      setSenhaAtual('');
      setSenhaNova('');
      setSenhaNova2('');
      setMsgSenha({ tipo: 'ok', texto: 'Senha alterada. As outras sessões foram encerradas.' });
    } catch (err) {
      setMsgSenha({ tipo: 'erro', texto: err instanceof ErroApi ? err.message : 'Não foi possível alterar a senha.' });
    } finally {
      setSalvandoSenha(false);
    }
  }

  return (
    <div className="sl-palco k-pagina max-w-[820px]">
      <header className="k-topo">
        <div>
          <h1 className="k-titulo">Minha conta</h1>
        </div>
      </header>

      <form onSubmit={salvarPerfil} className="k-grupo space-y-5">
        <div className="sl-cab">
          <span className="sl-cab-icone"><UserRound className="w-4 h-4" /></span>
          <h2 className="sl-cab-titulo">Meu perfil</h2>
        </div>

        <div className="bg-[var(--sl-interno)] rounded-[22px] p-5 space-y-4">
          <div className="flex items-center gap-4 flex-wrap">
            <Avatar nome={nome || membro.nome} foto={foto} tamanho={64} />
            <div className="flex items-center gap-2">
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={selecionarFoto}
              />
              <button type="button" className="k-botao" onClick={() => fileRef.current?.click()}>
                <Camera className="w-4 h-4" /> Trocar foto
              </button>
              {foto && (
                <button type="button" className="k-botao" onClick={() => setFoto(null)}>
                  <Trash2 className="w-4 h-4" /> Remover
                </button>
              )}
            </div>
          </div>

          <div className="k-form k-form-2">
            <label className="k-campo">
              <span>Nome completo</span>
              <input className="k-input" required maxLength={120} value={nome} onChange={(e) => setNome(e.target.value)} />
            </label>
            <label className="k-campo">
              <span>E-mail</span>
              <input className="k-input opacity-65" type="email" disabled value={membro.email} />
            </label>
          </div>

          <div className="k-form k-form-2">
            <label className="k-campo">
              <span>Telefone</span>
              <input className="k-input" maxLength={30} value={telefone} onChange={(e) => setTelefone(e.target.value)} />
            </label>
            <label className="k-campo">
              <span>Fuso horário</span>
              <select className="k-input" value={fuso} onChange={(e) => setFuso(e.target.value)}>
                {FUSOS.map((f) => (
                  <option key={f.id} value={f.id}>{f.rotulo}</option>
                ))}
              </select>
            </label>
          </div>

          <div className="k-form k-form-2">
            <label className="k-campo">
              <span>Cargo / profissão</span>
              <input className="k-input" maxLength={120} value={cargoProfissao} onChange={(e) => setCargoProfissao(e.target.value)} />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="k-campo">
                <span>Cidade</span>
                <input className="k-input" maxLength={100} value={cidade} onChange={(e) => setCidade(e.target.value)} />
              </label>
              <label className="k-campo">
                <span>Estado</span>
                <input className="k-input" maxLength={40} placeholder="MG" value={estado} onChange={(e) => setEstado(e.target.value)} />
              </label>
            </div>
          </div>

          <label className="k-campo">
            <span>Biografia</span>
            <textarea className="k-textarea" maxLength={1000} value={bio} onChange={(e) => setBio(e.target.value)} />
          </label>

          {msgPerfil && (
            <div className={`k-aviso ${msgPerfil.tipo === 'ok' ? '' : ''}`} data-tom={msgPerfil.tipo === 'ok' ? 'ok' : 'urgente'}>
              {msgPerfil.tipo === 'ok' && <Check className="w-4 h-4 shrink-0" />}
              <span>{msgPerfil.texto}</span>
            </div>
          )}

          <div className="flex justify-end">
            <button type="submit" disabled={salvandoPerfil} className="k-botao k-botao-escuro">
              {salvandoPerfil ? 'Salvando…' : 'Salvar perfil'}
            </button>
          </div>
        </div>
      </form>

      <form onSubmit={salvarSenha} className="k-grupo space-y-5">
        <div className="sl-cab">
          <span className="sl-cab-icone"><KeyRound className="w-4 h-4" /></span>
          <h2 className="sl-cab-titulo">Alterar senha</h2>
        </div>

        <div className="bg-[var(--sl-interno)] rounded-[22px] p-5 space-y-4">
          <label className="k-campo">
            <span>Senha atual</span>
            <InputSenha className="k-input" required autoComplete="current-password" value={senhaAtual} onChange={(e) => setSenhaAtual(e.target.value)} />
          </label>
          <div className="k-form k-form-2">
            <label className="k-campo">
              <span>Nova senha</span>
              <InputSenha className="k-input" required autoComplete="new-password" value={senhaNova} onChange={(e) => setSenhaNova(e.target.value)} />
            </label>
            <label className="k-campo">
              <span>Confirme a nova senha</span>
              <InputSenha className="k-input" required autoComplete="new-password" value={senhaNova2} onChange={(e) => setSenhaNova2(e.target.value)} />
            </label>
          </div>
          {msgSenha && (
            <div className="k-aviso" data-tom={msgSenha.tipo === 'ok' ? 'ok' : 'urgente'}>
              {msgSenha.tipo === 'ok' && <Check className="w-4 h-4 shrink-0" />}
              <span>{msgSenha.texto}</span>
            </div>
          )}
          <div className="flex justify-end">
            <button type="submit" disabled={salvandoSenha} className="k-botao k-botao-escuro">
              {salvandoSenha ? 'Alterando…' : 'Atualizar senha'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
