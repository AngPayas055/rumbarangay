CREATE TABLE staff_roles (
 player_id uuid PRIMARY KEY REFERENCES players ON DELETE CASCADE,
 role text NOT NULL CHECK(role IN ('admin','moderator'))
);
CREATE TABLE restrictions (
 player_id uuid PRIMARY KEY REFERENCES players ON DELETE CASCADE,
 expires timestamptz
);
CREATE TABLE staff_events (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 actor uuid REFERENCES players ON DELETE SET NULL,
 target uuid REFERENCES players ON DELETE SET NULL,
 action text NOT NULL, created timestamptz NOT NULL DEFAULT now()
);
DO $$ BEGIN IF current_user='rum_migrate' THEN
 GRANT SELECT ON staff_roles TO rum_runtime;
 GRANT SELECT,INSERT,UPDATE,DELETE ON restrictions TO rum_runtime;
 GRANT SELECT,INSERT ON staff_events TO rum_runtime;
END IF; END $$;
