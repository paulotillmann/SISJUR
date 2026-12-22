-- Formulários e questionários configuráveis para envio via link ao cliente.
-- Modelos reutilizáveis (formularios_modelos) e envios únicos por cliente (formularios_envios)
-- com snapshot das perguntas, verificação pelos 3 primeiros dígitos do CPF/CNPJ,
-- aceite obrigatório LGPD e vínculo opcional com o arquivo PDF salvo em documentos_arquivos.

CREATE TABLE IF NOT EXISTS formularios_modelos (
  id             serial PRIMARY KEY,
  conta_id       integer NOT NULL DEFAULT conta_atual() REFERENCES contas(id) ON DELETE CASCADE,
  titulo         text NOT NULL CHECK (length(trim(titulo)) BETWEEN 1 AND 200),
  descricao      text CHECK (descricao IS NULL OR length(descricao) <= 4000),
  itens          jsonb NOT NULL DEFAULT '[]'::jsonb,
  ativo          boolean NOT NULL DEFAULT true,
  criado_por     integer,
  atualizado_por integer,
  criado_em      timestamptz NOT NULL DEFAULT now(),
  atualizado_em  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (conta_id, id),
  FOREIGN KEY (conta_id, criado_por) REFERENCES usuarios (conta_id, id) ON DELETE SET NULL (criado_por),
  FOREIGN KEY (conta_id, atualizado_por) REFERENCES usuarios (conta_id, id) ON DELETE SET NULL (atualizado_por)
);
CREATE INDEX IF NOT EXISTS formularios_modelos_conta ON formularios_modelos (conta_id, ativo, atualizado_em DESC);

CREATE TABLE IF NOT EXISTS formularios_envios (
  id                         serial PRIMARY KEY,
  conta_id                   integer NOT NULL DEFAULT conta_atual() REFERENCES contas(id) ON DELETE CASCADE,
  modelo_id                  integer,
  cliente_id                 integer NOT NULL,
  token                      text CHECK (token IS NULL OR length(token) >= 32),
  token_hash                 text UNIQUE,
  titulo                     text NOT NULL CHECK (length(trim(titulo)) BETWEEN 1 AND 200),
  descricao                  text CHECK (descricao IS NULL OR length(descricao) <= 4000),
  itens_snapshot             jsonb NOT NULL DEFAULT '[]'::jsonb,
  respostas                  jsonb,
  situacao                   text NOT NULL DEFAULT 'pendente' CHECK (situacao IN ('pendente', 'respondido', 'cancelado')),
  enviado_em                 timestamptz NOT NULL DEFAULT now(),
  expira_em                  timestamptz,
  respondido_em              timestamptz,
  consentiu_em               timestamptz,
  visto_em                   timestamptz,
  verificacao_falhas         integer NOT NULL DEFAULT 0,
  verificacao_bloqueada_ate  timestamptz,
  whatsapp_mensagem_id       integer,
  whatsapp_enviado_em        timestamptz,
  whatsapp_erro              text,
  documento_arquivo_id       integer,
  criado_por                 integer,
  criado_em                  timestamptz NOT NULL DEFAULT now(),
  atualizado_em              timestamptz NOT NULL DEFAULT now(),
  UNIQUE (conta_id, id),
  FOREIGN KEY (conta_id, modelo_id) REFERENCES formularios_modelos (conta_id, id) ON DELETE SET NULL (modelo_id),
  FOREIGN KEY (conta_id, cliente_id) REFERENCES clientes (conta_id, id) ON DELETE CASCADE,
  FOREIGN KEY (conta_id, documento_arquivo_id) REFERENCES documentos_arquivos (conta_id, id) ON DELETE SET NULL (documento_arquivo_id),
  FOREIGN KEY (conta_id, criado_por) REFERENCES usuarios (conta_id, id) ON DELETE SET NULL (criado_por)
);
CREATE INDEX IF NOT EXISTS formularios_envios_conta ON formularios_envios (conta_id, criado_em DESC);
CREATE INDEX IF NOT EXISTS formularios_envios_cliente ON formularios_envios (conta_id, cliente_id, criado_em DESC);
CREATE INDEX IF NOT EXISTS formularios_envios_situacao ON formularios_envios (conta_id, situacao, respondido_em DESC)
  WHERE situacao = 'respondido' AND visto_em IS NULL;

-- Row Level Security fail-closed (mesmo padrão da 046 / 054).
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['formularios_modelos', 'formularios_envios'] LOOP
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

-- Função mínima para a rota pública descobrir apenas (id, conta_id) a partir do hash SHA-256 exato do token,
-- mantendo a leitura/escrita real dentro de comConta(conta_id, ...) e sujeita à RLS.
CREATE OR REPLACE FUNCTION resolver_formulario_publico(p_token_hash text)
RETURNS TABLE (id integer, conta_id integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT e.id, e.conta_id
  FROM formularios_envios e
  JOIN contas c ON c.id = e.conta_id AND c.ativo
  WHERE p_token_hash IS NOT NULL
    AND length(p_token_hash) = 64
    AND e.token_hash = p_token_hash
  LIMIT 1;
$$;
