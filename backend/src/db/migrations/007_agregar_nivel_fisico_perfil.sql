ALTER TABLE perfiles_corporales
  ADD COLUMN IF NOT EXISTS "nivelFisico" VARCHAR(50) NOT NULL DEFAULT 'Principiante';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'perfiles_corporales_nivel_fisico_valido'
  ) THEN
    ALTER TABLE perfiles_corporales
      ADD CONSTRAINT perfiles_corporales_nivel_fisico_valido
      CHECK ("nivelFisico" IN ('Principiante', 'Intermedio', 'Avanzado'));
  END IF;
END $$;
