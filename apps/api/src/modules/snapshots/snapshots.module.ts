import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { GlobalModule } from '../global/global.module.js';
import { WRAPPED_SNAPSHOTS_QUEUE } from './snapshots.constants.js';
import { SnapshotsProcessor } from './snapshots.processor.js';
import { SnapshotsScheduler } from './snapshots.scheduler.js';

@Module({
    imports: [BullModule.registerQueue({ name: WRAPPED_SNAPSHOTS_QUEUE }), GlobalModule],
    providers: [SnapshotsScheduler, SnapshotsProcessor],
    exports: [BullModule, SnapshotsScheduler]
})
export class SnapshotsModule {}
