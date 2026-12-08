import type { Queue, RepeatOptions } from 'bullmq';

export const WRAPPED_SNAPSHOTS_QUEUE = 'wrapped-snapshots';

export const SNAPSHOT_JOB_NAMES = {
    REFRESH_GLOBAL_TOP_PLAYS: 'refresh-global-top-plays',
    REFRESH_OSEKAI_MEDALS: 'refresh-osekai-medals',
    REFRESH_RANKED_MAPPERS: 'refresh-ranked-mappers',
    REFRESH_POPULAR_BEATMAPSETS: 'refresh-popular-beatmapsets',
    CLEANUP_EXPIRED: 'cleanup-expired'
} as const;

export type SnapshotJobName = (typeof SNAPSHOT_JOB_NAMES)[keyof typeof SNAPSHOT_JOB_NAMES];

export const REFRESHABLE_SNAPSHOT_JOBS: ReadonlyArray<SnapshotJobName> = [
    SNAPSHOT_JOB_NAMES.REFRESH_GLOBAL_TOP_PLAYS,
    SNAPSHOT_JOB_NAMES.REFRESH_OSEKAI_MEDALS,
    SNAPSHOT_JOB_NAMES.REFRESH_RANKED_MAPPERS,
    SNAPSHOT_JOB_NAMES.REFRESH_POPULAR_BEATMAPSETS
];

export interface SnapshotScheduleSpec {
    id: SnapshotJobName;
    repeat: Omit<RepeatOptions, 'key'>;
}

export const SNAPSHOT_SCHEDULES: ReadonlyArray<SnapshotScheduleSpec> = [
    {
        id: SNAPSHOT_JOB_NAMES.REFRESH_GLOBAL_TOP_PLAYS,
        repeat: { every: 15 * 60 * 1000 }
    },
    {
        id: SNAPSHOT_JOB_NAMES.REFRESH_OSEKAI_MEDALS,
        repeat: { every: 12 * 60 * 60 * 1000 }
    },
    {
        id: SNAPSHOT_JOB_NAMES.REFRESH_RANKED_MAPPERS,
        repeat: { pattern: '23 8 * * *', tz: 'UTC' }
    },
    {
        id: SNAPSHOT_JOB_NAMES.REFRESH_POPULAR_BEATMAPSETS,
        repeat: { pattern: '45 8 * * *', tz: 'UTC' }
    },
    {
        id: SNAPSHOT_JOB_NAMES.CLEANUP_EXPIRED,
        repeat: { every: 60 * 60 * 1000 }
    }
];

const IN_FLIGHT_JOB_STATES = new Set<string>([
    'active',
    'waiting',
    'delayed',
    'prioritized',
    'waiting-children'
]);

export interface SnapshotEnqueueResult {
    queued: SnapshotJobName[];
    alreadyRunning: SnapshotJobName[];
}

export async function enqueueSnapshotJobs(
    queue: Queue,
    jobNames: ReadonlyArray<SnapshotJobName>,
    prefix: 'bootstrap' | 'manual'
): Promise<SnapshotEnqueueResult> {
    const queued: SnapshotJobName[] = [];
    const alreadyRunning: SnapshotJobName[] = [];

    for (const jobName of jobNames) {
        const jobId = `${prefix}-${jobName}`;
        const existing = await queue.getJob(jobId);
        if (existing) {
            const state = await existing.getState();
            if (IN_FLIGHT_JOB_STATES.has(state)) {
                alreadyRunning.push(jobName);
                continue;
            }
            await existing.remove().catch(() => undefined);
        }
        await queue.add(
            jobName,
            {},
            {
                jobId,
                removeOnComplete: 10,
                removeOnFail: 20
            }
        );
        queued.push(jobName);
    }

    return { queued, alreadyRunning };
}
