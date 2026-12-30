ALTER TABLE player_reports
 ADD COLUMN status text NOT NULL DEFAULT 'Pending' CHECK(status IN ('Pending','Investigating','Resolved','Dismissed')),
 ADD COLUMN description text NOT NULL DEFAULT '' CHECK(length(description)<=500),
 ADD COLUMN assigned uuid REFERENCES players ON DELETE SET NULL,
 ADD COLUMN race_id uuid REFERENCES races ON DELETE SET NULL,
 ADD COLUMN updated timestamptz;
UPDATE player_reports SET status='Resolved' WHERE closed;
CREATE INDEX reports_status ON player_reports(status,created DESC);
CREATE INDEX reports_actor ON player_reports(reporter,created DESC);
ALTER TABLE staff_events ADD COLUMN report_id uuid REFERENCES player_reports ON DELETE SET NULL,
 ADD COLUMN detail text;
CREATE INDEX report_events ON staff_events(report_id,id DESC);
CREATE INDEX player_events ON staff_events(target,id DESC);
ALTER TABLE race_notices ADD COLUMN publish_at timestamptz NOT NULL DEFAULT now();
CREATE TABLE maintenance_window(
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 message text NOT NULL CHECK(length(message) BETWEEN 1 AND 180),
 publish_at timestamptz NOT NULL, starts timestamptz NOT NULL, estimate timestamptz NOT NULL,
 drain integer NOT NULL DEFAULT 30 CHECK(drain BETWEEN 0 AND 1440),
 CHECK(publish_at<=starts AND starts<estimate)
);
CREATE TABLE driver_activity(
 day date NOT NULL, player_id uuid REFERENCES players ON DELETE CASCADE,
 PRIMARY KEY(day,player_id)
);
CREATE TABLE daily_traffic(
 day date PRIMARY KEY, peak integer NOT NULL, guest_peak integer NOT NULL, member_peak integer NOT NULL
);
DO $$ BEGIN IF current_user='rum_migrate' THEN
 GRANT UPDATE(status,assigned,updated) ON player_reports TO rum_runtime;
 GRANT SELECT,INSERT,UPDATE,DELETE ON maintenance_window TO rum_runtime;
 GRANT SELECT,INSERT ON driver_activity TO rum_runtime;
 GRANT SELECT,INSERT,UPDATE ON daily_traffic TO rum_runtime;
END IF; END $$;

-- Repeated incidents can be reported after a case closes.
ALTER TABLE player_reports DROP CONSTRAINT player_reports_reporter_target_message_id_reason_key;
CREATE UNIQUE INDEX open_case ON player_reports(reporter,target,message_id,reason,race_id) NULLS NOT DISTINCT WHERE NOT closed;

-- Only new races have a measured duration. Older outbox records remain valid.
ALTER TABLE races ADD COLUMN duration_ms integer CHECK(duration_ms>=0);
