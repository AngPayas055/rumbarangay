-- The standalone developer stack uses a single owner. The managed stack
-- always migrates as rum_migrate, never as the bootstrap administrator.
DO $grant$
BEGIN
  IF current_user = 'rum_migrate' THEN
    GRANT SELECT, INSERT ON players TO rum_runtime;
    GRANT UPDATE (verified, password_hash) ON players TO rum_runtime;
    GRANT SELECT, INSERT, DELETE ON sessions TO rum_runtime;
    GRANT SELECT, INSERT, UPDATE, DELETE ON account_tokens TO rum_runtime;
    GRANT SELECT, INSERT ON races, race_results TO rum_runtime;
  END IF;
END
$grant$;
