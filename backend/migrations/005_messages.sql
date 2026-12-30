CREATE TABLE blocked_players (
 actor uuid REFERENCES players ON DELETE CASCADE, target uuid REFERENCES players ON DELETE CASCADE,
 PRIMARY KEY(actor,target), CHECK(actor<>target)
);
CREATE TABLE direct_messages (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 sender uuid NOT NULL REFERENCES players ON DELETE CASCADE,
 recipient uuid NOT NULL REFERENCES players ON DELETE CASCADE,
 body text NOT NULL CHECK(length(body) BETWEEN 1 AND 500),
 sent timestamptz NOT NULL DEFAULT now(), seen boolean NOT NULL DEFAULT false,CHECK(sender<>recipient)
);
CREATE INDEX conversation ON direct_messages (least(sender,recipient), greatest(sender,recipient),id DESC);
CREATE INDEX unread ON direct_messages(recipient,sender) WHERE NOT seen;
CREATE TABLE player_reports (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 reporter uuid NOT NULL REFERENCES players ON DELETE CASCADE,
 target uuid NOT NULL REFERENCES players ON DELETE CASCADE,
 message_id bigint REFERENCES direct_messages ON DELETE CASCADE,
 reason text NOT NULL CHECK(reason IN ('Spam','Harassment','Cheating','Abuse')),
 created timestamptz NOT NULL DEFAULT now(), closed boolean NOT NULL DEFAULT false,
 CHECK(reporter<>target), UNIQUE NULLS NOT DISTINCT (reporter,target,message_id,reason)
);
DO $$ BEGIN IF current_user='rum_migrate' THEN
 GRANT SELECT,INSERT,DELETE ON blocked_players TO rum_runtime;
 GRANT SELECT,INSERT ON direct_messages,player_reports TO rum_runtime;
 GRANT UPDATE(seen) ON direct_messages TO rum_runtime;
 GRANT UPDATE(closed) ON player_reports TO rum_runtime;
END IF; END $$;
