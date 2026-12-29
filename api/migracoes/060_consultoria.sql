-- Área de Clientes / Consultoria (MVP Fase 1):
-- Autenticação independente de membros (membros, membro_sessoes), catálogo de treinamento
-- (categorias, cursos, módulos, aulas, anexos), turmas/matrículas manuais e progresso por aula.
-- Isolamento entre escritórios via conta_id + Row Level Security fail-closed (mesmo padrão da 046/059).

CREATE TABLE IF NOT EXISTS membros (
  id             serial PRIMARY KEY,
  conta_id       integer NOT NULL DEFAULT conta_atual() REFERENCES contas(id) ON DELETE CASCADE,
  nome           text NOT NULL CHECK (length(trim(nome)) BETWEEN 1 AND 120),
  email          text NOT NULL CHECK (length(trim(email)) BETWEEN 3 AND 200),
  senha_hash     text NOT NULL,
  telefone       text CHECK (telefone IS NULL OR length(telefone) <= 30),
  bio            text CHECK (bio IS NULL OR length(bio) <= 1000),
  foto           text,
  fuso_horario   text NOT NULL DEFAULT 'America/Sao_Paulo' CHECK (length(trim(fuso_horario)) BETWEEN 1 AND 60),
  ativo          boolean NOT NULL DEFAULT true,
  trocar_senha   boolean NOT NULL DEFAULT true,
  ultimo_acesso  timestamp(0),
  criado_por     integer,
  criado_em      timestamptz NOT NULL DEFAULT now(),
  atualizado_em  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (conta_id, id),
  FOREIGN KEY (conta_id, criado_por) REFERENCES usuarios (conta_id, id) ON DELETE SET NULL (criado_por)
);
CREATE UNIQUE INDEX IF NOT EXISTS membros_conta_email_uidx ON membros (conta_id, lower(email));
CREATE INDEX IF NOT EXISTS membros_conta_ativo_idx ON membros (conta_id, ativo, nome);

CREATE TABLE IF NOT EXISTS membro_sessoes (
  id         text PRIMARY KEY,
  conta_id   integer NOT NULL DEFAULT conta_atual() REFERENCES contas(id) ON DELETE CASCADE,
  membro_id  integer NOT NULL,
  expira_em  timestamp(0) NOT NULL,
  ip         text,
  agente     text,
  criado_em  timestamp(0) NOT NULL DEFAULT LOCALTIMESTAMP(0),
  FOREIGN KEY (conta_id, membro_id) REFERENCES membros (conta_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS membro_sessoes_conta_membro_idx ON membro_sessoes (conta_id, membro_id);
CREATE INDEX IF NOT EXISTS membro_sessoes_expira_idx ON membro_sessoes (expira_em);

CREATE TABLE IF NOT EXISTS cons_categorias (
  id         serial PRIMARY KEY,
  conta_id   integer NOT NULL DEFAULT conta_atual() REFERENCES contas(id) ON DELETE CASCADE,
  nome       text NOT NULL CHECK (length(trim(nome)) BETWEEN 1 AND 120),
  slug       text NOT NULL CHECK (length(trim(slug)) BETWEEN 1 AND 120),
  ordem      integer NOT NULL DEFAULT 0,
  visivel    boolean NOT NULL DEFAULT true,
  criado_em  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (conta_id, id),
  UNIQUE (conta_id, slug)
);
CREATE INDEX IF NOT EXISTS cons_categorias_conta_ordem_idx ON cons_categorias (conta_id, ordem, id);

CREATE TABLE IF NOT EXISTS cons_cursos (
  id                   serial PRIMARY KEY,
  conta_id             integer NOT NULL DEFAULT conta_atual() REFERENCES contas(id) ON DELETE CASCADE,
  categoria_id         integer NOT NULL,
  titulo               text NOT NULL CHECK (length(trim(titulo)) BETWEEN 1 AND 160),
  slug                 text NOT NULL CHECK (length(trim(slug)) BETWEEN 1 AND 160),
  descricao            text CHECK (descricao IS NULL OR length(descricao) <= 2000),
  thumbnail_caminho    text,
  thumbnail_mime       text,
  publicado            boolean NOT NULL DEFAULT false,
  exibir_se_bloqueado  boolean NOT NULL DEFAULT true,
  ordem                integer NOT NULL DEFAULT 0,
  criado_em            timestamptz NOT NULL DEFAULT now(),
  atualizado_em        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (conta_id, id),
  UNIQUE (conta_id, slug),
  FOREIGN KEY (conta_id, categoria_id) REFERENCES cons_categorias (conta_id, id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS cons_cursos_conta_cat_ordem_idx ON cons_cursos (conta_id, categoria_id, ordem, id);

CREATE TABLE IF NOT EXISTS cons_modulos (
  id         serial PRIMARY KEY,
  conta_id   integer NOT NULL DEFAULT conta_atual() REFERENCES contas(id) ON DELETE CASCADE,
  curso_id   integer NOT NULL,
  titulo     text NOT NULL CHECK (length(trim(titulo)) BETWEEN 1 AND 160),
  descricao  text CHECK (descricao IS NULL OR length(descricao) <= 1000),
  ordem      integer NOT NULL DEFAULT 0,
  criado_em  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (conta_id, id),
  FOREIGN KEY (conta_id, curso_id) REFERENCES cons_cursos (conta_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS cons_modulos_conta_curso_ordem_idx ON cons_modulos (conta_id, curso_id, ordem, id);

CREATE TABLE IF NOT EXISTS cons_aulas (
  id              serial PRIMARY KEY,
  conta_id        integer NOT NULL DEFAULT conta_atual() REFERENCES contas(id) ON DELETE CASCADE,
  curso_id        integer NOT NULL,
  modulo_id       integer NOT NULL,
  titulo          text NOT NULL CHECK (length(trim(titulo)) BETWEEN 1 AND 200),
  slug            text NOT NULL CHECK (length(trim(slug)) BETWEEN 1 AND 180),
  tipo            text NOT NULL CHECK (tipo IN ('video', 'texto')),
  descricao       text CHECK (descricao IS NULL OR length(descricao) <= 4000),
  conteudo_texto  text CHECK (conteudo_texto IS NULL OR length(conteudo_texto) <= 100000),
  video_provedor  text NOT NULL DEFAULT 'pandavideo' CHECK (video_provedor IN ('pandavideo')),
  video_ref       text CHECK (video_ref IS NULL OR length(video_ref) <= 500),
  duracao_seg     integer NOT NULL DEFAULT 0 CHECK (duracao_seg >= 0),
  ordem           integer NOT NULL DEFAULT 0,
  publicada       boolean NOT NULL DEFAULT true,
  criado_em       timestamptz NOT NULL DEFAULT now(),
  atualizado_em   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (conta_id, id),
  UNIQUE (conta_id, curso_id, slug),
  FOREIGN KEY (conta_id, curso_id) REFERENCES cons_cursos (conta_id, id) ON DELETE CASCADE,
  FOREIGN KEY (conta_id, modulo_id) REFERENCES cons_modulos (conta_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS cons_aulas_conta_modulo_ordem_idx ON cons_aulas (conta_id, modulo_id, ordem, id);
CREATE INDEX IF NOT EXISTS cons_aulas_conta_curso_idx ON cons_aulas (conta_id, curso_id);

CREATE TABLE IF NOT EXISTS cons_anexos (
  id             serial PRIMARY KEY,
  conta_id       integer NOT NULL DEFAULT conta_atual() REFERENCES contas(id) ON DELETE CASCADE,
  aula_id        integer NOT NULL,
  nome_original  text NOT NULL CHECK (length(trim(nome_original)) BETWEEN 1 AND 180),
  extensao       text NOT NULL CHECK (length(trim(extensao)) BETWEEN 1 AND 16),
  content_type   text NOT NULL,
  tamanho_bytes  integer NOT NULL CHECK (tamanho_bytes > 0),
  caminho_disco  text NOT NULL,
  sha256         text NOT NULL,
  criado_em      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (conta_id, id),
  FOREIGN KEY (conta_id, aula_id) REFERENCES cons_aulas (conta_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS cons_anexos_conta_aula_idx ON cons_anexos (conta_id, aula_id, id);

CREATE TABLE IF NOT EXISTS cons_turmas (
  id         serial PRIMARY KEY,
  conta_id   integer NOT NULL DEFAULT conta_atual() REFERENCES contas(id) ON DELETE CASCADE,
  nome       text NOT NULL CHECK (length(trim(nome)) BETWEEN 1 AND 120),
  descricao  text CHECK (descricao IS NULL OR length(descricao) <= 500),
  ativa      boolean NOT NULL DEFAULT true,
  criado_em  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (conta_id, id),
  UNIQUE (conta_id, nome)
);

CREATE TABLE IF NOT EXISTS cons_turma_cursos (
  conta_id  integer NOT NULL DEFAULT conta_atual() REFERENCES contas(id) ON DELETE CASCADE,
  turma_id  integer NOT NULL,
  curso_id  integer NOT NULL,
  PRIMARY KEY (turma_id, curso_id),
  FOREIGN KEY (conta_id, turma_id) REFERENCES cons_turmas (conta_id, id) ON DELETE CASCADE,
  FOREIGN KEY (conta_id, curso_id) REFERENCES cons_cursos (conta_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS cons_turma_cursos_curso_idx ON cons_turma_cursos (conta_id, curso_id);

CREATE TABLE IF NOT EXISTS cons_matriculas (
  id             serial PRIMARY KEY,
  conta_id       integer NOT NULL DEFAULT conta_atual() REFERENCES contas(id) ON DELETE CASCADE,
  turma_id       integer NOT NULL,
  membro_id      integer NOT NULL,
  status         text NOT NULL DEFAULT 'ativa' CHECK (status IN ('ativa', 'revogada')),
  liberado_em    timestamptz NOT NULL DEFAULT now(),
  expira_em      timestamptz,
  concedido_por  integer,
  atualizado_em  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (conta_id, id),
  UNIQUE (conta_id, turma_id, membro_id),
  FOREIGN KEY (conta_id, turma_id) REFERENCES cons_turmas (conta_id, id) ON DELETE CASCADE,
  FOREIGN KEY (conta_id, membro_id) REFERENCES membros (conta_id, id) ON DELETE CASCADE,
  FOREIGN KEY (conta_id, concedido_por) REFERENCES usuarios (conta_id, id) ON DELETE SET NULL (concedido_por)
);
CREATE INDEX IF NOT EXISTS cons_matriculas_membro_ativa_idx ON cons_matriculas (conta_id, membro_id, status);

CREATE TABLE IF NOT EXISTS cons_progressos (
  conta_id       integer NOT NULL DEFAULT conta_atual() REFERENCES contas(id) ON DELETE CASCADE,
  membro_id      integer NOT NULL,
  aula_id        integer NOT NULL,
  curso_id       integer NOT NULL,
  concluida      boolean NOT NULL DEFAULT false,
  concluida_em   timestamptz,
  posicao_seg    integer NOT NULL DEFAULT 0 CHECK (posicao_seg >= 0),
  atualizado_em  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (membro_id, aula_id),
  FOREIGN KEY (conta_id, membro_id) REFERENCES membros (conta_id, id) ON DELETE CASCADE,
  FOREIGN KEY (conta_id, aula_id) REFERENCES cons_aulas (conta_id, id) ON DELETE CASCADE,
  FOREIGN KEY (conta_id, curso_id) REFERENCES cons_cursos (conta_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS cons_progressos_membro_curso_idx ON cons_progressos (conta_id, membro_id, curso_id, atualizado_em DESC);

-- Row Level Security fail-closed (mesmo padrão da 046 / 059) em todas as 11 tabelas.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'membros',
    'membro_sessoes',
    'cons_categorias',
    'cons_cursos',
    'cons_modulos',
    'cons_aulas',
    'cons_anexos',
    'cons_turmas',
    'cons_turma_cursos',
    'cons_matriculas',
    'cons_progressos'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = t AND policyname = 'isolamento') THEN
      EXECUTE format(
        'CREATE POLICY isolamento ON %I USING (conta_id = conta_atual()) WITH CHECK (conta_id = conta_atual())',
        t
      );
    END IF;
  END LOOP;
END $$;
