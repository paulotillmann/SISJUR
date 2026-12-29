-- Área de Clientes / Consultoria — Fase 3 (Somente Certificados):
-- Configuração de certificado por curso, emissão automática idempotente ao concluir 100%,
-- snapshot imutável e função mínima SECURITY DEFINER para validação pública pelo código.

ALTER TABLE cons_cursos
  ADD COLUMN IF NOT EXISTS certificado_ativo boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS carga_horaria_min integer CHECK (carga_horaria_min IS NULL OR carga_horaria_min >= 0),
  ADD COLUMN IF NOT EXISTS certificado_assinante text CHECK (certificado_assinante IS NULL OR length(certificado_assinante) <= 120),
  ADD COLUMN IF NOT EXISTS certificado_cargo text CHECK (certificado_cargo IS NULL OR length(certificado_cargo) <= 120);

-- Permite tipo 'certificado' nas notificações do membro.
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
  CHECK (tipo IN ('matricula', 'comentario', 'atendimento', 'aviso', 'certificado'));

CREATE TABLE IF NOT EXISTS cons_certificados (
  id                  serial PRIMARY KEY,
  conta_id            integer NOT NULL DEFAULT conta_atual() REFERENCES contas(id) ON DELETE CASCADE,
  membro_id           integer NOT NULL,
  curso_id            integer NOT NULL,
  codigo_verificacao  text NOT NULL UNIQUE CHECK (length(trim(codigo_verificacao)) BETWEEN 8 AND 40),
  carga_horaria_min   integer NOT NULL DEFAULT 0 CHECK (carga_horaria_min >= 0),
  emitido_em          timestamptz NOT NULL DEFAULT now(),
  dados_snapshot      jsonb NOT NULL DEFAULT '{}'::jsonb,
  UNIQUE (conta_id, id),
  UNIQUE (conta_id, membro_id, curso_id),
  FOREIGN KEY (conta_id, membro_id) REFERENCES membros (conta_id, id) ON DELETE CASCADE,
  FOREIGN KEY (conta_id, curso_id) REFERENCES cons_cursos (conta_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS cons_certificados_membro_idx ON cons_certificados (conta_id, membro_id, emitido_em DESC);

ALTER TABLE cons_certificados ENABLE ROW LEVEL SECURITY;
ALTER TABLE cons_certificados FORCE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'cons_certificados' AND policyname = 'isolamento') THEN
    CREATE POLICY isolamento ON cons_certificados
      USING (conta_id = conta_atual())
      WITH CHECK (conta_id = conta_atual());
  END IF;
END $$;

-- Função mínima para validação pública por código (mesmo padrão da 059_formularios_clientes.sql).
CREATE OR REPLACE FUNCTION resolver_certificado_publico(p_codigo text)
RETURNS TABLE (id integer, conta_id integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT cert.id, cert.conta_id
  FROM cons_certificados cert
  JOIN contas c ON c.id = cert.conta_id AND c.ativo
  WHERE p_codigo IS NOT NULL
    AND length(trim(p_codigo)) BETWEEN 8 AND 40
    AND cert.codigo_verificacao = upper(trim(p_codigo))
  LIMIT 1;
$$;
