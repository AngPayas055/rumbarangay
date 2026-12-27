CREATE TABLE friendships (
 sender uuid REFERENCES players ON DELETE CASCADE NOT NULL,
 recipient uuid REFERENCES players ON DELETE CASCADE NOT NULL,
 accepted boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(sender<>recipient), PRIMARY KEY(sender,recipient)
);
CREATE UNIQUE INDEX one_pair ON friendships(least(sender,recipient),greatest(sender,recipient));
CREATE INDEX incoming ON friendships(recipient);
DO $$ BEGIN IF current_user='rum_migrate' THEN
 GRANT SELECT,INSERT,DELETE ON friendships TO rum_runtime;
 GRANT UPDATE(accepted) ON friendships TO rum_runtime;
END IF; END $$;
