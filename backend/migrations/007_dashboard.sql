CREATE TABLE race_notices (
 kind text PRIMARY KEY CHECK (kind IN ('announcement','maintenance')),
 body text NOT NULL CHECK (length(body) BETWEEN 1 AND 180),
 expires timestamptz NOT NULL
);

-- Keep direct writes to staff_roles unavailable to the game role.
CREATE FUNCTION change_moderator(actor_id uuid, subject_id uuid, promote boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF actor_id=subject_id OR NOT EXISTS (
   SELECT FROM public.staff_roles WHERE player_id=actor_id AND role='admin'
 ) THEN RETURN false; END IF;
 IF promote THEN
   INSERT INTO public.staff_roles(player_id,role)
   SELECT id,'moderator' FROM public.players WHERE id=subject_id AND verified
   AND NOT EXISTS(SELECT FROM public.restrictions WHERE player_id=subject_id
                  AND (expires IS NULL OR expires>now()))
   ON CONFLICT DO NOTHING;
 ELSE
   DELETE FROM public.staff_roles WHERE player_id=subject_id AND role='moderator';
 END IF;
 IF NOT FOUND THEN RETURN false; END IF;
 INSERT INTO public.staff_events(actor,target,action)
 VALUES(actor_id,subject_id,CASE WHEN promote THEN 'grant moderator' ELSE 'remove moderator' END);
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION change_moderator(uuid,uuid,boolean) FROM PUBLIC;
DO $$ BEGIN IF current_user='rum_migrate' THEN
 GRANT EXECUTE ON FUNCTION change_moderator(uuid,uuid,boolean) TO rum_runtime;
 GRANT SELECT,INSERT,UPDATE,DELETE ON race_notices TO rum_runtime;
END IF; END $$;
