-- Run or rerun in Neon SQL Editor before deploying persistent profile queues and the generation counter.
-- Adds separate tables only; existing community/admin records are unchanged.
BEGIN;
CREATE TABLE IF NOT EXISTS wrapped_review_queue_locks(budget_key text PRIMARY KEY);
CREATE TABLE IF NOT EXISTS wrapped_review_jobs(
 budget_key text NOT NULL,job_key text NOT NULL,state text NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','active','complete')),
 queued_at timestamptz NOT NULL DEFAULT clock_timestamp(),last_seen_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 admitted_at timestamptz,lease_until timestamptz,work_until timestamptz,worker_id text,result text,expires_at timestamptz,
 PRIMARY KEY(budget_key,job_key)
);
ALTER TABLE wrapped_review_jobs ADD COLUMN IF NOT EXISTS client_id text;
ALTER TABLE wrapped_review_jobs ADD COLUMN IF NOT EXISTS progress_marks jsonb NOT NULL DEFAULT '{}';
ALTER TABLE wrapped_review_jobs ADD COLUMN IF NOT EXISTS last_progress_at timestamptz;
ALTER TABLE wrapped_review_jobs ADD COLUMN IF NOT EXISTS departed_until timestamptz;
ALTER TABLE wrapped_review_jobs ADD COLUMN IF NOT EXISTS resume_until timestamptz;
CREATE INDEX IF NOT EXISTS wrapped_review_jobs_order ON wrapped_review_jobs(budget_key,state,queued_at,job_key);
CREATE TABLE IF NOT EXISTS wrapped_review_cache(cache_key text PRIMARY KEY,payload text NOT NULL,expires_at timestamptz NOT NULL);
CREATE INDEX IF NOT EXISTS wrapped_review_cache_expiry ON wrapped_review_cache(expires_at);
-- Keep a durable, privacy-preserving total keyed by the existing HMAC user/mode job key.
-- Seed from completed jobs so current users are represented when this migration is first applied.
CREATE TABLE IF NOT EXISTS wrapped_review_generation_events(
 job_key text PRIMARY KEY,counted_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE IF NOT EXISTS wrapped_review_generation_stats(
 id smallint PRIMARY KEY CHECK(id=1),total bigint NOT NULL DEFAULT 0 CHECK(total>=0)
);
INSERT INTO wrapped_review_generation_events(job_key)
 SELECT DISTINCT job_key FROM wrapped_review_jobs WHERE state='complete' ON CONFLICT DO NOTHING;
INSERT INTO wrapped_review_generation_stats(id,total)
 SELECT 1,count(*) FROM wrapped_review_generation_events ON CONFLICT(id) DO NOTHING;
ALTER TABLE wrapped_review_generation_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE wrapped_review_generation_stats ENABLE ROW LEVEL SECURITY;
ALTER TABLE wrapped_review_queue_locks ENABLE ROW LEVEL SECURITY;
ALTER TABLE wrapped_review_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE wrapped_review_cache ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION wrapped_review_claim_v2(p_budget text,p_job text,p_worker text,p_client text) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE j wrapped_review_jobs%ROWTYPE; first_job text; ahead integer; total integer; generation_paused boolean; maintenance_active boolean; season_closed boolean;
BEGIN
 -- Lock one coordinator row. All admission decisions occur after this lock,
 -- so concurrent server instances cannot admit multiple jobs to this slot.
 INSERT INTO wrapped_review_queue_locks(budget_key) VALUES(p_budget) ON CONFLICT DO NOTHING;
 PERFORM 1 FROM wrapped_review_queue_locks WHERE budget_key=p_budget FOR UPDATE;
 -- Site settings are optional on older installations.
 IF to_regclass('wrapped_site_settings') IS NOT NULL THEN
  SELECT settings.generation_paused,settings.maintenance,COALESCE((to_jsonb(settings)->>'season_closed')::boolean,false)
   INTO generation_paused,maintenance_active,season_closed
   FROM wrapped_site_settings settings WHERE settings.id=1;
  IF season_closed THEN RETURN jsonb_build_object('status','closed'); END IF;
  IF maintenance_active THEN RETURN jsonb_build_object('status','maintenance'); END IF;
 END IF;
 DELETE FROM wrapped_review_jobs WHERE budget_key=p_budget AND
  ((state='complete' AND expires_at<=clock_timestamp()) OR
   (state<>'complete' AND departed_until<=clock_timestamp() AND (work_until IS NULL OR work_until<=clock_timestamp())) OR
   (state<>'complete' AND departed_until IS NULL AND last_seen_at<=clock_timestamp()-interval '30 minutes' AND (work_until IS NULL OR work_until<=clock_timestamp())));
 DELETE FROM wrapped_review_cache WHERE cache_key IN
  (SELECT cache_key FROM wrapped_review_cache WHERE expires_at<=clock_timestamp() LIMIT 100);
 -- Park silent browsers without losing their ordering key or saved batch results.
 UPDATE wrapped_review_jobs SET state='queued',worker_id=NULL,work_until=NULL,admitted_at=NULL,
  lease_until=NULL,departed_until=last_seen_at+interval '30 minutes'
 WHERE budget_key=p_budget AND state<>'complete' AND departed_until IS NULL
  AND last_seen_at<=clock_timestamp()-interval '2 minutes'
  AND (work_until IS NULL OR work_until<=clock_timestamp());
 UPDATE wrapped_review_jobs SET state='queued',worker_id=NULL,work_until=NULL,admitted_at=NULL,lease_until=NULL
  WHERE budget_key=p_budget AND state='active' AND lease_until<=clock_timestamp() AND (work_until IS NULL OR work_until<=clock_timestamp());
 IF generation_paused AND NOT EXISTS(
  SELECT 1 FROM wrapped_review_jobs WHERE budget_key=p_budget AND job_key=p_job
 ) THEN RETURN jsonb_build_object('status','paused'); END IF;
 INSERT INTO wrapped_review_jobs(budget_key,job_key) VALUES(p_budget,p_job)
  ON CONFLICT(budget_key,job_key) DO UPDATE SET last_seen_at=clock_timestamp(),resume_until=NULL,departed_until=NULL;
 UPDATE wrapped_review_jobs SET client_id=p_client WHERE budget_key=p_budget AND job_key=p_job AND (work_until IS NULL OR work_until<=clock_timestamp());
 -- A waiting browser can take over during backoff even if the active browser is asleep.
 UPDATE wrapped_review_jobs active_job SET state='queued',
  queued_at=CASE WHEN last_seen_at<=clock_timestamp()-interval '90 seconds' THEN queued_at ELSE clock_timestamp() END,
  departed_until=CASE WHEN last_seen_at<=clock_timestamp()-interval '90 seconds' THEN last_seen_at+interval '30 minutes' END,
  admitted_at=NULL,
  lease_until=NULL,work_until=NULL,worker_id=NULL
 WHERE active_job.budget_key=p_budget AND active_job.state='active' AND active_job.departed_until IS NULL
  AND (active_job.work_until IS NULL OR active_job.work_until<=clock_timestamp())
  AND COALESCE(active_job.last_progress_at,active_job.admitted_at)<clock_timestamp()-interval '90 seconds'
  AND EXISTS (SELECT 1 FROM wrapped_review_jobs waiting WHERE waiting.budget_key=p_budget
              AND waiting.state='queued' AND waiting.departed_until IS NULL);
 SELECT * INTO j FROM wrapped_review_jobs WHERE budget_key=p_budget AND job_key=p_job;
 IF j.state='complete' THEN RETURN jsonb_build_object('status','complete','result',j.result,'generationPaused',COALESCE(generation_paused,false)); END IF;
 IF j.state='active' AND j.work_until>clock_timestamp() THEN RETURN jsonb_build_object('status','processing','position',0); END IF;
 IF j.state='queued' AND NOT EXISTS(SELECT 1 FROM wrapped_review_jobs WHERE budget_key=p_budget AND state='active') THEN
  SELECT job_key INTO first_job FROM wrapped_review_jobs WHERE budget_key=p_budget AND state='queued' AND departed_until IS NULL ORDER BY queued_at,job_key LIMIT 1;
  IF first_job=p_job THEN
   UPDATE wrapped_review_jobs SET state='active',admitted_at=clock_timestamp(),last_progress_at=clock_timestamp(),resume_until=NULL WHERE budget_key=p_budget AND job_key=p_job;
   j.state:='active';
  END IF;
 END IF;
 IF j.state='active' THEN
  UPDATE wrapped_review_jobs SET lease_until=clock_timestamp()+interval '2 minutes',work_until=clock_timestamp()+interval '60 seconds',worker_id=p_worker,client_id=p_client
   WHERE budget_key=p_budget AND job_key=p_job;
  RETURN jsonb_build_object('status','active','progress',j.progress_marks);
 END IF;
 SELECT * INTO j FROM wrapped_review_jobs WHERE budget_key=p_budget AND job_key=p_job;
 SELECT count(*) FILTER (
   WHERE job_key<>p_job AND (state='active' OR (queued_at,job_key)<=(j.queued_at,j.job_key))
  )::int, count(*)::int INTO ahead,total
 FROM wrapped_review_jobs
 WHERE budget_key=p_budget AND (state='active' OR (state='queued' AND departed_until IS NULL));
 RETURN jsonb_build_object('status','queued','position',ahead+1,'total',total);
END;
$$;
CREATE OR REPLACE FUNCTION wrapped_review_claim(p_budget text,p_job text,p_worker text) RETURNS jsonb
LANGUAGE sql AS $$ SELECT wrapped_review_claim_v2(p_budget,p_job,p_worker,NULL); $$;
CREATE OR REPLACE FUNCTION wrapped_review_depart(p_budget text,p_jobs text[],p_client text) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
 PERFORM 1 FROM wrapped_review_queue_locks WHERE budget_key=p_budget FOR UPDATE;
 -- A departure can only affect this browser task. Never cancel an in-flight worker.
 UPDATE wrapped_review_jobs SET
  resume_until=NULL,
  departed_until=clock_timestamp()+interval '30 minutes',lease_until=clock_timestamp(),
  state=CASE WHEN work_until>clock_timestamp() THEN state ELSE 'queued' END
 WHERE budget_key=p_budget AND job_key=ANY(p_jobs) AND client_id=p_client AND p_client IS NOT NULL
  AND state<>'complete' AND departed_until IS NULL;
END;
$$;
REVOKE ALL ON FUNCTION wrapped_review_claim_v2(text,text,text,text),wrapped_review_depart(text,text[],text) FROM PUBLIC;
REVOKE ALL ON wrapped_review_queue_locks,wrapped_review_jobs,wrapped_review_cache,wrapped_review_generation_events,wrapped_review_generation_stats FROM PUBLIC;
REVOKE ALL ON FUNCTION wrapped_review_claim(text,text,text) FROM PUBLIC;
COMMIT;
