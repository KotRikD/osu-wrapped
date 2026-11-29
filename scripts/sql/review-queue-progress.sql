-- v1.2.7 upgrade for an existing Wrapped queue (fresh installations use review-queue.sql).
BEGIN;
SET LOCAL lock_timeout = '2s';
ALTER TABLE wrapped_review_jobs
 ADD COLUMN IF NOT EXISTS progress_marks jsonb NOT NULL DEFAULT '{}',
 ADD COLUMN IF NOT EXISTS last_progress_at timestamptz;

CREATE OR REPLACE FUNCTION wrapped_review_claim_v2(p_budget text,p_job text,p_worker text,p_client text) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE j wrapped_review_jobs%ROWTYPE; first_job text; ahead integer;
BEGIN
 -- Lock one coordinator row. All admission decisions occur after this lock,
 -- so concurrent server instances cannot admit multiple jobs to this slot.
 INSERT INTO wrapped_review_queue_locks(budget_key) VALUES(p_budget) ON CONFLICT DO NOTHING;
 PERFORM 1 FROM wrapped_review_queue_locks WHERE budget_key=p_budget FOR UPDATE;
 DELETE FROM wrapped_review_jobs WHERE budget_key=p_budget AND
  ((state='complete' AND expires_at<=clock_timestamp()) OR
   (state<>'complete' AND departed_until<=clock_timestamp() AND (work_until IS NULL OR work_until<=clock_timestamp())) OR
   (state<>'complete' AND departed_until IS NULL AND last_seen_at<clock_timestamp()-interval '2 minutes' AND (work_until IS NULL OR work_until<=clock_timestamp())));
 DELETE FROM wrapped_review_cache WHERE cache_key IN
  (SELECT cache_key FROM wrapped_review_cache WHERE expires_at<=clock_timestamp() LIMIT 100);
 UPDATE wrapped_review_jobs SET state='queued',queued_at=clock_timestamp(),worker_id=NULL,work_until=NULL,admitted_at=NULL
  WHERE budget_key=p_budget AND state='active' AND lease_until<=clock_timestamp() AND (work_until IS NULL OR work_until<=clock_timestamp());
 INSERT INTO wrapped_review_jobs(budget_key,job_key) VALUES(p_budget,p_job)
  ON CONFLICT(budget_key,job_key) DO UPDATE SET last_seen_at=clock_timestamp(),resume_until=CASE WHEN wrapped_review_jobs.departed_until>clock_timestamp() AND wrapped_review_jobs.resume_until>clock_timestamp() THEN 'infinity'::timestamptz ELSE wrapped_review_jobs.resume_until END,departed_until=NULL;
 UPDATE wrapped_review_jobs SET client_id=p_client WHERE budget_key=p_budget AND job_key=p_job AND (work_until IS NULL OR work_until<=clock_timestamp());
 -- A waiting browser can take over during backoff even if the active browser is asleep.
 UPDATE wrapped_review_jobs active_job SET state='queued',queued_at=clock_timestamp(),admitted_at=NULL,
  lease_until=NULL,work_until=NULL,worker_id=NULL
 WHERE active_job.budget_key=p_budget AND active_job.state='active' AND active_job.departed_until IS NULL
  AND (active_job.work_until IS NULL OR active_job.work_until<=clock_timestamp())
  AND COALESCE(active_job.last_progress_at,active_job.admitted_at)<clock_timestamp()-interval '90 seconds'
  AND EXISTS (SELECT 1 FROM wrapped_review_jobs waiting WHERE waiting.budget_key=p_budget
              AND waiting.state='queued' AND waiting.departed_until IS NULL);
 SELECT * INTO j FROM wrapped_review_jobs WHERE budget_key=p_budget AND job_key=p_job;
 IF j.state='complete' THEN RETURN jsonb_build_object('status','complete','result',j.result); END IF;
 IF j.state='active' AND j.work_until>clock_timestamp() THEN RETURN jsonb_build_object('status','processing','position',0); END IF;
 IF j.state='queued' AND NOT EXISTS(SELECT 1 FROM wrapped_review_jobs WHERE budget_key=p_budget AND state='active') THEN
  SELECT job_key INTO first_job FROM wrapped_review_jobs WHERE budget_key=p_budget AND state='queued' AND departed_until IS NULL ORDER BY CASE WHEN resume_until>clock_timestamp() THEN 0 ELSE 1 END,queued_at,job_key LIMIT 1;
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
 SELECT count(*)::int INTO ahead FROM wrapped_review_jobs WHERE budget_key=p_budget AND job_key<>p_job AND
  (state='active' OR (state='queued' AND departed_until IS NULL AND
   (CASE WHEN resume_until>clock_timestamp() THEN 0 ELSE 1 END,queued_at,job_key)<=
   (CASE WHEN j.resume_until>clock_timestamp() THEN 0 ELSE 1 END,j.queued_at,j.job_key)));
 RETURN jsonb_build_object('status','queued','position',ahead+1);
END;
$$;
COMMIT;
