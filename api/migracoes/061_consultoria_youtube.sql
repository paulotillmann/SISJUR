-- Libera vídeos do YouTube além do PandaVideo na Área de Clientes / Consultoria.
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'cons_aulas'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%video_provedor%'
  LOOP
    EXECUTE format('ALTER TABLE cons_aulas DROP CONSTRAINT %I', r.conname);
  END LOOP;
END $$;

ALTER TABLE cons_aulas
  ADD CONSTRAINT cons_aulas_video_provedor_check
  CHECK (video_provedor IN ('pandavideo', 'youtube'));
