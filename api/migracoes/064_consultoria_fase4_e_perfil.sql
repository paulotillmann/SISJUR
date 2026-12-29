-- Área de Clientes / Consultoria — Fase 4 (Expansão) + Fase 3 (Perfil completo com feed, sem XP/ranking):
--   1. Drip content (liberação programada por dias em módulos e aulas)
--   2. Anotações pessoais por aula (privadas do membro, com timestamp opcional)
--   3. Quizzes (questionários por curso/aula, perguntas de múltipla escolha e tentativas)
--   4. Comunidades (espaços globais ou isolados por turma, posts, respostas e curtidas)
--   5. Perfil completo do membro (cargo/profissão, cidade, estado, visibilidade)

-- 1) Drip content
ALTER TABLE cons_modulos
  ADD COLUMN IF NOT EXISTS liberar_em_dias integer NOT NULL DEFAULT 0
  CHECK (liberar_em_dias >= 0 AND liberar_em_dias <= 3650);

ALTER TABLE cons_aulas
  ADD COLUMN IF NOT EXISTS liberar_em_dias integer NOT NULL DEFAULT 0
  CHECK (liberar_em_dias >= 0 AND liberar_em_dias <= 3650);

-- 5) Campos extras do perfil do membro
ALTER TABLE membros
  ADD COLUMN IF NOT EXISTS cargo_profissao text CHECK (cargo_profissao IS NULL OR length(cargo_profissao) <= 120),
  ADD COLUMN IF NOT EXISTS cidade text CHECK (cidade IS NULL OR length(cidade) <= 100),
  ADD COLUMN IF NOT EXISTS estado text CHECK (estado IS NULL OR length(estado) <= 40),
  ADD COLUMN IF NOT EXISTS perfil_publico boolean NOT NULL DEFAULT true;

-- Atualiza tipos permitidos em notificações
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'cons_notificacoes'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%tipo%'
  LOOP
    EXECUTE format('ALTER TABLE cons_notificacoes DROP CONSTRAINT %I', r.conname);
  END LOOP;
END $$;

ALTER TABLE cons_notificacoes
  ADD CONSTRAINT cons_notificacoes_tipo_check
  CHECK (tipo IN ('matricula', 'comentario', 'atendimento', 'aviso', 'certificado', 'comunidade', 'quiz'));

-- 2) Anotações pessoais
CREATE TABLE IF NOT EXISTS cons_anotacoes (
  id             serial PRIMARY KEY,
  conta_id       integer NOT NULL DEFAULT conta_atual() REFERENCES contas(id) ON DELETE CASCADE,
  membro_id      integer NOT NULL,
  curso_id       integer NOT NULL,
  aula_id        integer NOT NULL,
  timestamp_seg  integer CHECK (timestamp_seg IS NULL OR timestamp_seg >= 0),
  texto          text NOT NULL CHECK (length(trim(texto)) BETWEEN 1 AND 5000),
  criado_em      timestamptz NOT NULL DEFAULT now(),
  atualizado_em  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (conta_id, id),
  FOREIGN KEY (conta_id, membro_id) REFERENCES membros (conta_id, id) ON DELETE CASCADE,
  FOREIGN KEY (conta_id, curso_id) REFERENCES cons_cursos (conta_id, id) ON DELETE CASCADE,
  FOREIGN KEY (conta_id, aula_id) REFERENCES cons_aulas (conta_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS cons_anotacoes_membro_idx ON cons_anotacoes (conta_id, membro_id, atualizado_em DESC);
CREATE INDEX IF NOT EXISTS cons_anotacoes_aula_idx ON cons_anotacoes (conta_id, membro_id, aula_id, timestamp_seg);

-- 3) Quizzes
CREATE TABLE IF NOT EXISTS cons_quizzes (
  id             serial PRIMARY KEY,
  conta_id       integer NOT NULL DEFAULT conta_atual() REFERENCES contas(id) ON DELETE CASCADE,
  curso_id       integer NOT NULL,
  aula_id        integer,
  titulo         text NOT NULL CHECK (length(trim(titulo)) BETWEEN 1 AND 180),
  descricao      text CHECK (descricao IS NULL OR length(descricao) <= 2000),
  nota_minima    integer NOT NULL DEFAULT 70 CHECK (nota_minima >= 0 AND nota_minima <= 100),
  publicado      boolean NOT NULL DEFAULT true,
  ordem          integer NOT NULL DEFAULT 0,
  criado_em      timestamptz NOT NULL DEFAULT now(),
  atualizado_em  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (conta_id, id),
  FOREIGN KEY (conta_id, curso_id) REFERENCES cons_cursos (conta_id, id) ON DELETE CASCADE,
  FOREIGN KEY (conta_id, aula_id) REFERENCES cons_aulas (conta_id, id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS cons_quizzes_curso_idx ON cons_quizzes (conta_id, curso_id, ordem, id);

CREATE TABLE IF NOT EXISTS cons_quiz_perguntas (
  id              serial PRIMARY KEY,
  conta_id        integer NOT NULL DEFAULT conta_atual() REFERENCES contas(id) ON DELETE CASCADE,
  quiz_id         integer NOT NULL,
  enunciado       text NOT NULL CHECK (length(trim(enunciado)) BETWEEN 1 AND 1000),
  opcoes          jsonb NOT NULL DEFAULT '[]'::jsonb,
  correta_indice  integer NOT NULL CHECK (correta_indice >= 0),
  explicacao      text CHECK (explicacao IS NULL OR length(explicacao) <= 1000),
  ordem           integer NOT NULL DEFAULT 0,
  UNIQUE (conta_id, id),
  FOREIGN KEY (conta_id, quiz_id) REFERENCES cons_quizzes (conta_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS cons_quiz_perguntas_quiz_idx ON cons_quiz_perguntas (conta_id, quiz_id, ordem, id);

CREATE TABLE IF NOT EXISTS cons_quiz_tentativas (
  id               serial PRIMARY KEY,
  conta_id         integer NOT NULL DEFAULT conta_atual() REFERENCES contas(id) ON DELETE CASCADE,
  quiz_id          integer NOT NULL,
  membro_id        integer NOT NULL,
  respostas        jsonb NOT NULL DEFAULT '{}'::jsonb,
  acertos          integer NOT NULL DEFAULT 0 CHECK (acertos >= 0),
  total_perguntas  integer NOT NULL DEFAULT 0 CHECK (total_perguntas >= 0),
  nota_pct         integer NOT NULL DEFAULT 0 CHECK (nota_pct >= 0 AND nota_pct <= 100),
  aprovado         boolean NOT NULL DEFAULT false,
  criado_em        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (conta_id, id),
  FOREIGN KEY (conta_id, quiz_id) REFERENCES cons_quizzes (conta_id, id) ON DELETE CASCADE,
  FOREIGN KEY (conta_id, membro_id) REFERENCES membros (conta_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS cons_quiz_tentativas_membro_idx ON cons_quiz_tentativas (conta_id, quiz_id, membro_id, criado_em DESC);

-- 4) Comunidades
CREATE TABLE IF NOT EXISTS cons_comunidades (
  id         serial PRIMARY KEY,
  conta_id   integer NOT NULL DEFAULT conta_atual() REFERENCES contas(id) ON DELETE CASCADE,
  turma_id   integer,
  nome       text NOT NULL CHECK (length(trim(nome)) BETWEEN 1 AND 120),
  slug       text NOT NULL CHECK (length(trim(slug)) BETWEEN 1 AND 120),
  descricao  text CHECK (descricao IS NULL OR length(descricao) <= 1000),
  ativa      boolean NOT NULL DEFAULT true,
  ordem      integer NOT NULL DEFAULT 0,
  criado_em  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (conta_id, id),
  UNIQUE (conta_id, slug),
  FOREIGN KEY (conta_id, turma_id) REFERENCES cons_turmas (conta_id, id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS cons_comunidades_ordem_idx ON cons_comunidades (conta_id, ativa, ordem, id);

CREATE TABLE IF NOT EXISTS cons_posts (
  id             serial PRIMARY KEY,
  conta_id       integer NOT NULL DEFAULT conta_atual() REFERENCES contas(id) ON DELETE CASCADE,
  comunidade_id  integer NOT NULL,
  autor_tipo     text NOT NULL CHECK (autor_tipo IN ('membro', 'equipe')),
  membro_id      integer,
  usuario_id     integer,
  titulo         text CHECK (titulo IS NULL OR length(titulo) <= 180),
  texto          text NOT NULL CHECK (length(trim(texto)) BETWEEN 1 AND 5000),
  fixado         boolean NOT NULL DEFAULT false,
  apagado_em     timestamptz,
  criado_em      timestamptz NOT NULL DEFAULT now(),
  atualizado_em  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (conta_id, id),
  FOREIGN KEY (conta_id, comunidade_id) REFERENCES cons_comunidades (conta_id, id) ON DELETE CASCADE,
  FOREIGN KEY (conta_id, membro_id) REFERENCES membros (conta_id, id) ON DELETE SET NULL,
  FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS cons_posts_comunidade_idx ON cons_posts (conta_id, comunidade_id, fixado DESC, criado_em DESC);

CREATE TABLE IF NOT EXISTS cons_post_respostas (
  id          serial PRIMARY KEY,
  conta_id    integer NOT NULL DEFAULT conta_atual() REFERENCES contas(id) ON DELETE CASCADE,
  post_id     integer NOT NULL,
  autor_tipo  text NOT NULL CHECK (autor_tipo IN ('membro', 'equipe')),
  membro_id   integer,
  usuario_id  integer,
  texto       text NOT NULL CHECK (length(trim(texto)) BETWEEN 1 AND 3000),
  apagado_em  timestamptz,
  criado_em   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (conta_id, id),
  FOREIGN KEY (conta_id, post_id) REFERENCES cons_posts (conta_id, id) ON DELETE CASCADE,
  FOREIGN KEY (conta_id, membro_id) REFERENCES membros (conta_id, id) ON DELETE SET NULL,
  FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS cons_post_respostas_post_idx ON cons_post_respostas (conta_id, post_id, criado_em ASC);

CREATE TABLE IF NOT EXISTS cons_post_curtidas (
  conta_id   integer NOT NULL DEFAULT conta_atual() REFERENCES contas(id) ON DELETE CASCADE,
  post_id    integer NOT NULL,
  membro_id  integer NOT NULL,
  criado_em  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (conta_id, post_id, membro_id),
  FOREIGN KEY (conta_id, post_id) REFERENCES cons_posts (conta_id, id) ON DELETE CASCADE,
  FOREIGN KEY (conta_id, membro_id) REFERENCES membros (conta_id, id) ON DELETE CASCADE
);

-- RLS fail-closed em todas as novas tabelas
DO $$
DECLARE tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'cons_anotacoes',
    'cons_quizzes',
    'cons_quiz_perguntas',
    'cons_quiz_tentativas',
    'cons_comunidades',
    'cons_posts',
    'cons_post_respostas',
    'cons_post_curtidas'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = tbl AND policyname = 'isolamento') THEN
      EXECUTE format(
        'CREATE POLICY isolamento ON %I USING (conta_id = conta_atual()) WITH CHECK (conta_id = conta_atual())',
        tbl
      );
    END IF;
  END LOOP;
END $$;
