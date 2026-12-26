ALTER TABLE players ADD COLUMN controls jsonb NOT NULL DEFAULT '{}';
DO $grant$
BEGIN
  IF current_user = 'rum_migrate' THEN
    GRANT UPDATE (controls) ON players TO rum_runtime;
  END IF;
END
$grant$;
