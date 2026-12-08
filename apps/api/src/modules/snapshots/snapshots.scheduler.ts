import { InjectQueue } from '@nestjs/bullmq';
import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { eq } from 'drizzle-orm';
import { GAME_MODES } from '@osu-wrapped/contracts';
import { type DrizzleDb, globalSnapshots } from '@osu-wrapped/db';
import { DRIZZLE_DB } from '../../common/drizzle/drizzle.module.js';
import { APP_CONFIG, type AppConfig } from '../../common/env/config.js';
import {
    SNAPSHOT_JOB_NAMES,
    SNAPSHOT_SCHEDULES,
    type SnapshotJobName,
    WRAPPED_SNAPSHOTS_QUEUE,
    enqueueSnapshotJobs
} from './snapshots.constants.js';

function snapshotKey(kind: string, mode: string): string {
    return `${kind}|${mode}`;
}

@Injectable()
export class SnapshotsScheduler implements OnApplicationBootstrap {
    private readonly logger = new Logger(SnapshotsScheduler.name);

    constructor(
        @InjectQueue(WRAPPED_SNAPSHOTS_QUEUE)
        private readonly queue: Queue,
        @Inject(DRIZZLE_DB) private readonly db: DrizzleDb,
        @Inject(APP_CONFIG) private readonly config: AppConfig
    ) {}

    async onApplicationBootstrap(): Promise<void> {
        await this.registerSchedules();
        await this.enqueueMissingSnapshots().catch((err: unknown) => {
            const msg = err instanceof Error ? err.message : 'UnknownError';
            this.logger.warn(`Failed to enqueue cold-start snapshot warm-up: ${msg}`);
        });
    }

    async registerSchedules(): Promise<void> {
        for (const spec of SNAPSHOT_SCHEDULES) {
            await this.queue.upsertJobScheduler(spec.id, spec.repeat, {
                name: spec.id,
                data: {},
                opts: {
                    removeOnComplete: 10,
                    removeOnFail: 20
                }
            });
        }
    }

    async enqueueMissingSnapshots(): Promise<SnapshotJobName[]> {
        const rows = await this.db
            .select({ kind: globalSnapshots.kind, mode: globalSnapshots.mode })
            .from(globalSnapshots)
            .where(eq(globalSnapshots.year, this.config.wrappedYear));

        const present = new Set(rows.map((row) => snapshotKey(row.kind, row.mode)));
        const missing: SnapshotJobName[] = [];

        if (GAME_MODES.some((mode) => !present.has(snapshotKey('top_plays', mode)))) {
            missing.push(SNAPSHOT_JOB_NAMES.REFRESH_GLOBAL_TOP_PLAYS);
        }
        if (!present.has(snapshotKey('osekai_medals', 'all'))) {
            missing.push(SNAPSHOT_JOB_NAMES.REFRESH_OSEKAI_MEDALS);
        }
        if (!present.has(snapshotKey('ranked_mappers', 'all'))) {
            missing.push(SNAPSHOT_JOB_NAMES.REFRESH_RANKED_MAPPERS);
        }
        if (GAME_MODES.some((mode) => !present.has(snapshotKey('popular_mapsets', mode)))) {
            missing.push(SNAPSHOT_JOB_NAMES.REFRESH_POPULAR_BEATMAPSETS);
        }

        if (missing.length === 0) {
            return [];
        }

        const { queued } = await enqueueSnapshotJobs(this.queue, missing, 'bootstrap');
        if (queued.length > 0) {
            this.logger.log(`Queued cold-start snapshot warm-up: ${queued.join(', ')}`);
        }
        return queued;
    }
}
