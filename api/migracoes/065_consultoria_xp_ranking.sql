-- Área de Clientes / Consultoria — Fase 3 (Conclusão): XP por evento e Ranking filtrável por turma.
-- Tabela imutável e idempotente por (conta_id, membro_id, evento, referencia_id) com RLS fail-closed.

CREATE TABLE IF NOT EXISTS cons_xp_eventos (
  id             serial PRIMARY KEY,
  conta_id       integer NOT NULL DEFAULT conta_atual() REFERENCES contas(id) ON DELETE CASCADE,
  membro_id      integer NOT NULL,
  evento         text NOT NULL CHECK (evento IN ('aula_concluida', 'quiz_aprovado', 'certificado', 'post_comunidade', 'comentario')),
  referencia_id  integer NOT NULL,
  pontos         integer NOT NULL CHECK (pontos > 0),
  criado_em      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (conta_id, id),
  UNIQUE (conta_id, membro_id, evento, referencia_id),
  FOREIGN KEY (conta_id, membro_id) REFERENCES membros (conta_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS cons_xp_eventos_membro_idx ON cons_xp_eventos (conta_id, membro_id, criado_em DESC);

ALTER TABLE cons_xp_eventos ENABLE ROW LEVEL SECURITY;
ALTER TABLE cons_xp_eventos FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'cons_xp_eventos' AND policyname = 'isolamento') THEN
    CREATE POLICY isolamento ON cons_xp_eventos
      USING (conta_id = conta_atual())
      WITH CHECK (conta_id = conta_atual());
  END IF;
END $$;
