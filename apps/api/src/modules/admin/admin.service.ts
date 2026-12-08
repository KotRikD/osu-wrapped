import { InjectQueue } from '@nestjs/bullmq';
import {
    BadGatewayException,
    BadRequestException,
    HttpException,
    HttpStatus,
    Inject,
    Injectable,
    Optional,
    ServiceUnavailableException,
    UnauthorizedException
} from '@nestjs/common';
import type { Queue } from 'bullmq';
import type {
    AdminSnapshotRefreshResponse,
    AdminUserMutation,
    AdminUsersResponse
} from '@osu-wrapped/contracts';
import { APP_CONFIG, type AppConfig } from '../../common/env/config.js';
import type { AuthSession } from '../auth/session-crypto.js';
import { OsuClientService } from '../osu-api/osu-client.service.js';
import {
    REFRESHABLE_SNAPSHOT_JOBS,
    WRAPPED_SNAPSHOTS_QUEUE,
    enqueueSnapshotJobs
} from '../snapshots/snapshots.constants.js';
import { ReleaseGateService } from './release-gate.service.js';

const DEFAULT_OWNER_ID = 7933825;
const NUMERIC_ID_PATTERN = /^[1-9]\d*$/;

interface OsuUserLookup {
    id?: unknown;
    username?: unknown;
}

@Injectable()
export class AdminService {
    constructor(
        @Inject(APP_CONFIG) private readonly config: AppConfig,
        @Inject(ReleaseGateService) private readonly releaseGate: ReleaseGateService,
        @Inject(OsuClientService) private readonly osuClient: OsuClientService,
        @Optional()
        @InjectQueue(WRAPPED_SNAPSHOTS_QUEUE)
        private readonly snapshotsQueue?: Queue
    ) {}

    private resolveOwnerUsername(session?: AuthSession): string {
        if (session?.userId === this.config.ownerOsuUserId && session.username?.trim()) {
            return session.username.trim();
        }
        return this.config.ownerOsuUserId === DEFAULT_OWNER_ID
            ? 'ronaldonater'
            : `user-${this.config.ownerOsuUserId}`;
    }

    async listUsers(session?: AuthSession): Promise<AdminUsersResponse> {
        const allowlist = await this.releaseGate.listAdmins();
        const ownerId = this.config.ownerOsuUserId;
        return {
            users: [
                {
                    id: ownerId,
                    username: this.resolveOwnerUsername(session),
                    owner: true
                },
                ...allowlist.filter((entry) => entry.id !== ownerId)
            ]
        };
    }

    private async lookupOsuUser(
        userQuery: string,
        token: string
    ): Promise<{ id: number; username: string }> {
        const keyType = NUMERIC_ID_PATTERN.test(userQuery) ? 'id' : 'username';
        const path = `/users/${encodeURIComponent(userQuery)}?key=${keyType}`;
        const response = await this.osuClient.fetchJson<OsuUserLookup>(path, {
            lane: 'player',
            token
        });

        if (response.status === 404) {
            throw new BadRequestException('That osu! player could not be found.');
        }
        if (response.status === 429 || response.status === 503) {
            throw new HttpException(
                'osu! is busy. Please wait a minute and try again.',
                response.status === 429
                    ? HttpStatus.TOO_MANY_REQUESTS
                    : HttpStatus.SERVICE_UNAVAILABLE
            );
        }
        if (response.status === 401) {
            throw new UnauthorizedException('Sign in again to look up osu! users.');
        }
        if (
            response.status < 200 ||
            response.status >= 300 ||
            !response.data ||
            typeof response.data.id !== 'number' ||
            !Number.isSafeInteger(response.data.id) ||
            response.data.id <= 0 ||
            typeof response.data.username !== 'string' ||
            !response.data.username.trim()
        ) {
            throw new BadGatewayException('Unable to retrieve osu! user data.');
        }

        return {
            id: response.data.id,
            username: response.data.username.trim()
        };
    }

    async mutateUsers(
        mutation: AdminUserMutation,
        session: AuthSession
    ): Promise<AdminUsersResponse> {
        if (mutation.action === 'add') {
            const osuUser = await this.lookupOsuUser(mutation.user, session.token);
            await this.releaseGate.addAdmin(osuUser);
        } else {
            if (!NUMERIC_ID_PATTERN.test(mutation.user)) {
                throw new BadRequestException('Invalid user ID.');
            }
            const userId = Number(mutation.user);
            if (!Number.isSafeInteger(userId) || userId <= 0) {
                throw new BadRequestException('Invalid user ID.');
            }
            await this.releaseGate.removeAdmin(userId);
        }

        return this.listUsers(session);
    }

    async refreshGlobalSnapshots(): Promise<AdminSnapshotRefreshResponse> {
        if (!this.snapshotsQueue) {
            throw new ServiceUnavailableException('Snapshot refresh queue is unavailable.');
        }
        return enqueueSnapshotJobs(this.snapshotsQueue, REFRESHABLE_SNAPSHOT_JOBS, 'manual');
    }
}
