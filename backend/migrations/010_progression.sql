CREATE TABLE player_progress (
 player_id uuid PRIMARY KEY REFERENCES players ON DELETE CASCADE,
 xp integer NOT NULL DEFAULT 0 CHECK(xp>=0), gold integer NOT NULL DEFAULT 0 CHECK(gold>=0)
);
CREATE FUNCTION seed_driver() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO public.player_garage(player_id) VALUES(NEW.id);
 INSERT INTO public.player_progress(player_id) VALUES(NEW.id);
 RETURN NEW;
END $$;
CREATE TRIGGER seed_driver AFTER INSERT ON players FOR EACH ROW EXECUTE FUNCTION seed_driver();
INSERT INTO player_garage(player_id) SELECT id FROM players ON CONFLICT DO NOTHING;
INSERT INTO player_progress(player_id) SELECT id FROM players;
CREATE TABLE reward_rules (
 id integer PRIMARY KEY CHECK(id=1), xp integer NOT NULL CHECK(xp BETWEEN 0 AND 1000),
 gold integer NOT NULL CHECK(gold BETWEEN 0 AND 250), revision integer NOT NULL DEFAULT 0
);
INSERT INTO reward_rules(id,xp,gold) VALUES(1,100,25);
CREATE TABLE economy_events (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 player_id uuid NOT NULL REFERENCES players ON DELETE CASCADE,
 race_id uuid REFERENCES races, item text REFERENCES catalog_items, request uuid,
 cohort text, revision integer NOT NULL, created timestamptz NOT NULL DEFAULT clock_timestamp(),
 xp integer NOT NULL, gold integer NOT NULL, total_xp integer NOT NULL,
 UNIQUE(player_id,race_id), UNIQUE(player_id,request),
 CHECK((race_id IS NOT NULL AND cohort IS NOT NULL AND item IS NULL AND request IS NULL AND xp>=0 AND gold>=0)
 OR (race_id IS NULL AND item IS NOT NULL AND request IS NOT NULL AND xp=0 AND gold<=0))
);
CREATE INDEX economy_recent ON economy_events(player_id,id DESC);
CREATE INDEX economy_cap ON economy_events(cohort,created);
DO $$ BEGIN IF current_user='rum_migrate' THEN
 GRANT SELECT,INSERT,UPDATE ON player_progress TO rum_runtime;
 GRANT SELECT,UPDATE ON reward_rules TO rum_runtime;
 GRANT SELECT,INSERT ON economy_events TO rum_runtime;
END IF; END $$;
