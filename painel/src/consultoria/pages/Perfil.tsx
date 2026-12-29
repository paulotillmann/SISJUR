import { useEffect, useState } from 'react';
import {
  Award,
  BookOpen,
  Briefcase,
  CheckCircle2,
  ClipboardCheck,
  MapPin,
  MessageSquare,
  NotebookPen,
  Settings,
  Trophy,
  User,
  Users,
} from 'lucide-react';
import { Avatar } from '../../components/Avatar';
import {
  membrosApi,
  type PerfilCompletoResposta,
  type PerfilFeedItem,
} from '../api-consultoria';

function iconeFeed(tipo: PerfilFeedItem['tipo']) {
  switch (tipo) {
    case 'certificado':
      return <Award className="w-4 h-4 text-amber-600" />;
    case 'quiz_aprovado':
      return <ClipboardCheck className="w-4 h-4 text-emerald-600" />;
    case 'post_comunidade':
      return <Users className="w-4 h-4 text-sky-600" />;
    case 'comentario':
      return <MessageSquare className="w-4 h-4 text-violet-600" />;
    default:
      return <CheckCircle2 className="w-4 h-4 text-emerald-600" />;
  }
}

function labelFeed(tipo: PerfilFeedItem['tipo']) {
  switch (tipo) {
    case 'certificado':
      return 'Certificado emitido';
    case 'quiz_aprovado':
      return 'Aprovado no quiz';
    case 'post_comunidade':
      return 'Publicação na comunidade';
    case 'comentario':
      return 'Comentário em aula';
    default:
      return 'Aula concluída';
  }
}

export function PaginaPerfil({
  onNavegar,
}: {
  onNavegar: (caminho: string) => void;
}) {
  const [dados, setDados] = useState<PerfilCompletoResposta | null>(null);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    setCarregando(true);
    membrosApi
      .perfilCompleto()
      .then(setDados)
      .catch(() => {})
      .finally(() => setCarregando(false));
  }, []);

  if (carregando || !dados) {
    return (
      <div className="sl-palco k-pagina">
        <div className="k-grupo py-12 text-center text-sm text-[var(--sl-suave)]">
          Carregando perfil…
        </div>
      </div>
    );
  }

  const { perfil, stats, turmas, feed } = dados;
  const local = [perfil.cidade, perfil.estado].filter(Boolean).join(' - ');

  return (
    <div className="sl-palco k-pagina">
      <div className="k-grupo flex flex-col sm:flex-row sm:items-center gap-5">
        <Avatar nome={perfil.nome} foto={perfil.foto || undefined} tamanho={64} />
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div>
              <h1 className="!m-0 !text-[22px] text-[var(--sl-tinta)]">{perfil.nome}</h1>
              <div className="flex items-center gap-3 flex-wrap mt-1 text-[13px] text-[var(--sl-suave)]">
                {perfil.cargo_profissao && (
                  <span className="inline-flex items-center gap-1">
                    <Briefcase className="w-3.5 h-3.5" /> {perfil.cargo_profissao}
                  </span>
                )}
                {local && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5" /> {local}
                  </span>
                )}
                <span className="inline-flex items-center gap-1">
                  <User className="w-3.5 h-3.5" /> {perfil.email}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavegar('/clientes/conta')}
              className="k-botao"
            >
              <Settings className="w-3.5 h-3.5" /> Editar perfil
            </button>
          </div>
          {perfil.bio && (
            <p className="text-[14px] text-[var(--sl-tinta)] mt-3 mb-0 whitespace-pre-wrap">
              {perfil.bio}
            </p>
          )}
          {turmas.length > 0 && (
            <div className="flex items-center gap-2 flex-wrap mt-3">
              {turmas.map((t) => (
                <span key={t.id} className="k-pilula" data-sem-ponto="true">
                  {t.nome}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Resumo com XP e nível */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: 'XP total', valor: `${stats.xp_total || 0} (Nív. ${stats.nivel || 1})`, icone: <Trophy className="w-4 h-4" /> },
          { label: 'Cursos liberados', valor: stats.cursos_liberados, icone: <BookOpen className="w-4 h-4" /> },
          { label: 'Aulas concluídas', valor: stats.aulas_concluidas, icone: <CheckCircle2 className="w-4 h-4" /> },
          { label: 'Certificados', valor: stats.certificados, icone: <Award className="w-4 h-4" /> },
          { label: 'Quizzes aprovados', valor: stats.quizzes_aprovados, icone: <ClipboardCheck className="w-4 h-4" /> },
          { label: 'Publicações', valor: stats.posts_comunidade, icone: <Users className="w-4 h-4" /> },
          { label: 'Anotações', valor: stats.anotacoes, icone: <NotebookPen className="w-4 h-4" /> },
        ].map((item) => (
          <div key={item.label} className="k-grupo flex flex-col gap-1 !p-4">
            <div className="text-[var(--sl-suave)]">{item.icone}</div>
            <div className="text-[22px] font-semibold text-[var(--sl-tinta)]">{item.valor}</div>
            <div className="text-[12px] text-[var(--sl-suave)]">{item.label}</div>
          </div>
        ))}
      </div>

      {/* Feed de atividades */}
      <div className="k-grupo flex flex-col gap-3">
        <h2 className="!m-0 !text-[16px] text-[var(--sl-tinta)]">Atividade recente</h2>
        {feed.length === 0 ? (
          <p className="text-[13px] text-[var(--sl-suave)] m-0 py-6 text-center">
            Nenhuma atividade registrada ainda. Comece assistindo a uma aula ou participando da comunidade!
          </p>
        ) : (
          <div className="flex flex-col divide-y divide-[var(--sl-linha)]">
            {feed.map((ev, idx) => (
              <button
                key={`${ev.tipo}-${ev.em}-${idx}`}
                type="button"
                onClick={() => onNavegar(ev.destino_url)}
                className="flex items-start gap-3 py-3 text-left hover:bg-[var(--sl-hover)] px-2 -mx-2 rounded-xl transition cursor-pointer"
              >
                <div className="mt-0.5 shrink-0">{iconeFeed(ev.tipo)}</div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-[12px] font-medium text-[var(--sl-suave)]">
                      {labelFeed(ev.tipo)}
                    </span>
                    <span className="text-[11px] text-[var(--sl-suave)]">
                      {new Date(ev.em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
                    </span>
                  </div>
                  <div className="text-[14px] font-medium text-[var(--sl-tinta)] truncate">
                    {ev.titulo}
                  </div>
                  {ev.subtitulo && (
                    <div className="text-[12px] text-[var(--sl-suave)] truncate">{ev.subtitulo}</div>
                  )}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
