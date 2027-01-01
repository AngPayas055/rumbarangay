-- All chassis and base colours are universal entitlements. Only extras need rows.
CREATE TABLE catalog_items (
 id text PRIMARY KEY, kind text NOT NULL CHECK(kind IN ('wheels','skin','avatar')),
 title text NOT NULL, price integer NOT NULL CHECK(price BETWEEN 0 AND 100000),
 minimum integer NOT NULL CHECK(minimum BETWEEN 1 AND 100),
 available boolean NOT NULL DEFAULT true, revision integer NOT NULL DEFAULT 0
);
INSERT INTO catalog_items(id,kind,title,price,minimum) VALUES
 ('sun','wheels','Manila Gold',25,1),('tide','wheels','Ocean Rush',75,2),
 ('pulse','skin','Neon Sprint',50,1),('flag','skin','Bayan Stripes',125,3),
 ('mango','avatar','Mango Pilot',0,2),('storm','avatar','Storm Pilot',100,2);
CREATE TABLE player_items (
 player_id uuid REFERENCES players ON DELETE CASCADE, item text REFERENCES catalog_items,
 acquired timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(player_id,item)
);
CREATE TABLE player_garage (
 player_id uuid PRIMARY KEY REFERENCES players ON DELETE CASCADE,
 selected text NOT NULL DEFAULT 'Agila' CHECK(selected IN ('Agila','Kidlat','Bagwis','Buhawi','Alon')),
 paints jsonb NOT NULL DEFAULT '{}', revision integer NOT NULL DEFAULT 0
);
INSERT INTO player_garage(player_id) SELECT id FROM players;
DO $$ BEGIN IF current_user='rum_migrate' THEN
 GRANT SELECT,UPDATE(price,minimum,available,revision) ON catalog_items TO rum_runtime;
 GRANT SELECT,INSERT ON player_items TO rum_runtime;
 GRANT SELECT,INSERT,UPDATE ON player_garage TO rum_runtime;
END IF; END $$;
