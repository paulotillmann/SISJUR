-- Novo papel: administrador (Administrador do sistema), com acesso completo ao escritório e à administração.
ALTER TABLE usuarios DROP CONSTRAINT IF EXISTS usuarios_papel_check;
ALTER TABLE usuarios ADD CONSTRAINT usuarios_papel_check
  CHECK (papel IN ('dono', 'administrador', 'advogado', 'estagiario', 'secretaria'));
