-- Área de Clientes / Consultoria — Fase 2 (Engajamento e Busca):
-- Avaliação 1–5 por aula, favoritos, comentários isolados por turma (threads de 1 nível),
-- transcrições indexadas com tsvector('simple', sem acento) + GIN para deep-link ?t=,
-- notificações in-app e atendimento interno.
-- RLS fail-closed (mesmo padrão da 046 / 059 / 060).

ALTER TABLE cons_progressos
  ADD COLUMN IF NOT EXISTS avaliacao smallint CHECK (avaliacao IS NULL OR avaliacao BETWEEN 1 AND 5);

CREATE TABLE IF NOT EXISTS cons_favoritos (
  conta_id   integer NOT NULL DEFAULT conta_atual() REFERENCES contas(id) ON DELETE CASCADE,
  membro_id  integer NOT NULL,
  aula_id    integer NOT NULL,
  criado_em  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (membro_id, aula_id),
  FOREIGN KEY (conta_id, membro_id) REFERENCES membros (conta_id, id) ON DELETE CASCADE,
  FOREIGN KEY (conta_id, aula_id) REFERENCES cons_aulas (conta_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS cons_favoritos_conta_membro_idx ON cons_favoritos (conta_id, membro_id, criado_em DESC);

CREATE TABLE IF NOT EXISTS cons_comentarios (
  id           serial PRIMARY KEY,
  conta_id     integer NOT NULL DEFAULT conta_atual() REFERENCES contas(id) ON DELETE CASCADE,
  turma_id     integer NOT NULL,
  curso_id     integer NOT NULL,
  aula_id      integer NOT NULL,
  parent_id    integer,
  autor_tipo   text NOT NULL CHECK (autor_tipo IN ('membro', 'equipe')),
  membro_id    integer,
  usuario_id   integer,
  texto        text NOT NULL CHECK (length(trim(texto)) BETWEEN 1 AND 2400),
  criado_em    timestamptz NOT NULL DEFAULT now(),
  excluido_em  timestamptz,
  UNIQUE (conta_id, id),
  CHECK (
    (autor_tipo = 'membro' AND membro_id IS NOT NULL)
    OR (autor_tipo = 'equipe' AND usuario_id IS NOT NULL)
  ),
  FOREIGN KEY (conta_id, turma_id) REFERENCES cons_turmas (conta_id, id) ON DELETE CASCADE,
  FOREIGN KEY (conta_id, curso_id) REFERENCES cons_cursos (conta_id, id) ON DELETE CASCADE,
  FOREIGN KEY (conta_id, aula_id) REFERENCES cons_aulas (conta_id, id) ON DELETE CASCADE,
  FOREIGN KEY (conta_id, parent_id) REFERENCES cons_comentarios (conta_id, id) ON DELETE CASCADE,
  FOREIGN KEY (conta_id, membro_id) REFERENCES membros (conta_id, id) ON DELETE CASCADE,
  FOREIGN KEY (conta_id, usuario_id) REFERENCES usuarios (conta_id, id) ON DELETE SET NULL (usuario_id)
);
CREATE INDEX IF NOT EXISTS cons_comentarios_aula_turma_idx
  ON cons_comentarios (conta_id, aula_id, turma_id, criado_em DESC)
  WHERE excluido_em IS NULL;
CREATE INDEX IF NOT EXISTS cons_comentarios_parent_idx
  ON cons_comentarios (conta_id, parent_id)
  WHERE parent_id IS NOT NULL AND excluido_em IS NULL;

CREATE TABLE IF NOT EXISTS cons_transcricoes (
  id          serial PRIMARY KEY,
  conta_id    integer NOT NULL DEFAULT conta_atual() REFERENCES contas(id) ON DELETE CASCADE,
  aula_id     integer NOT NULL,
  ordem       integer NOT NULL DEFAULT 0,
  inicio_seg  integer NOT NULL CHECK (inicio_seg >= 0),
  fim_seg     integer NOT NULL CHECK (fim_seg >= inicio_seg),
  texto       text NOT NULL CHECK (length(trim(texto)) BETWEEN 1 AND 2000),
  busca       tsvector NOT NULL,
  FOREIGN KEY (conta_id, aula_id) REFERENCES cons_aulas (conta_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS cons_transcricoes_busca_idx ON cons_transcricoes USING gin (busca);
CREATE INDEX IF NOT EXISTS cons_transcricoes_aula_idx ON cons_transcricoes (conta_id, aula_id, inicio_seg);

CREATE TABLE IF NOT EXISTS cons_notificacoes (
  id           serial PRIMARY KEY,
  conta_id     integer NOT NULL DEFAULT conta_atual() REFERENCES contas(id) ON DELETE CASCADE,
  membro_id    integer NOT NULL,
  tipo         text NOT NULL CHECK (tipo IN ('matricula', 'comentario', 'atendimento', 'aviso')),
  titulo       text NOT NULL CHECK (length(trim(titulo)) BETWEEN 1 AND 200),
  mensagem     text CHECK (mensagem IS NULL OR length(mensagem) <= 1000),
  destino_url  text CHECK (destino_url IS NULL OR length(destino_url) <= 400),
  lida_em      timestamptz,
  criado_em    timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (conta_id, membro_id) REFERENCES membros (conta_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS cons_notificacoes_membro_idx ON cons_notificacoes (conta_id, membro_id, criado_em DESC);
CREATE INDEX IF NOT EXISTS cons_notificacoes_nao_lidas_idx
  ON cons_notificacoes (conta_id, membro_id)
  WHERE lida_em IS NULL;

CREATE TABLE IF NOT EXISTS cons_atendimentos (
  id              serial PRIMARY KEY,
  conta_id        integer NOT NULL DEFAULT conta_atual() REFERENCES contas(id) ON DELETE CASCADE,
  membro_id       integer NOT NULL,
  curso_id        integer,
  mensagem        text NOT NULL CHECK (length(trim(mensagem)) BETWEEN 1 AND 4000),
  status          text NOT NULL DEFAULT 'aberta' CHECK (status IN ('aberta', 'respondida', 'fechada')),
  resposta        text CHECK (resposta IS NULL OR length(resposta) <= 4000),
  respondido_por  integer,
  respondido_em   timestamptz,
  criado_em       timestamptz NOT NULL DEFAULT now(),
  atualizado_em   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (conta_id, id),
  FOREIGN KEY (conta_id, membro_id) REFERENCES membros (conta_id, id) ON DELETE CASCADE,
  FOREIGN KEY (conta_id, curso_id) REFERENCES cons_cursos (conta_id, id) ON DELETE SET NULL (curso_id),
  FOREIGN KEY (conta_id, respondido_por) REFERENCES usuarios (conta_id, id) ON DELETE SET NULL (respondido_por)
);
CREATE INDEX IF NOT EXISTS cons_atendimentos_status_idx ON cons_atendimentos (conta_id, status, criado_em DESC);
CREATE INDEX IF NOT EXISTS cons_atendimentos_membro_idx ON cons_atendimentos (conta_id, membro_id, criado_em DESC);

-- Row Level Security fail-closed nas 5 novas tabelas.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'cons_favoritos',
    'cons_comentarios',
    'cons_transcricoes',
    'cons_notificacoes',
    'cons_atendimentos'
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
