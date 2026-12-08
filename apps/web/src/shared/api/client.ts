import {
    type AdminReleaseStatus,
    AdminReleaseStatusSchema,
    type AdminSnapshotRefreshResponse,
    AdminSnapshotRefreshResponseSchema,
    type AdminUsersResponse,
    AdminUsersResponseSchema,
    type GameMode,
    GameModeSchema,
    type GlobalStatsResponse,
    GlobalStatsResponseSchema,
    type PublicCountResponse,
    PublicCountResponseSchema,
    type ReleaseStatus,
    ReleaseStatusSchema,
    type SiteSettings,
    SiteSettingsSchema,
    type SiteSettingsUpdate,
    SiteSettingsUpdateSchema,
    type WrappedJobRequest,
    WrappedJobRequestSchema,
    type WrappedJobStatus,
    WrappedJobStatusSchema,
    type WrappedRefreshRequest,
    WrappedRefreshRequestSchema,
    type WrappedReview,
    WrappedReviewSchema
} from '@osu-wrapped/contracts';
import { type ApiClientOptions, ApiError, type HttpRequester, createHttpRequester } from './http';

export { ApiError, type ApiClientOptions } from './http';

const JobStatusWithReviewSchema = WrappedJobStatusSchema.extend({
    review: WrappedReviewSchema.optional()
});

export type WrapJobOutcome =
    { kind: 'complete'; review: WrappedReview } | { kind: 'queued'; job: WrappedJobStatus };

function createWrappedMethods(http: HttpRequester) {
    return {
        async getCount(signal?: AbortSignal): Promise<PublicCountResponse> {
            return PublicCountResponseSchema.parse(
                await http.requestJson('/wrapped/count', { signal, cache: 'default' })
            );
        },

        async requestWrap(body: WrappedJobRequest, signal?: AbortSignal): Promise<WrapJobOutcome> {
            const validated = WrappedJobRequestSchema.parse(body);
            const response = await http.requestResponse('/wrapped/jobs', {
                method: 'POST',
                body: validated,
                signal
            });
            const payload = await response.json();
            if (response.status === 202) {
                return { kind: 'queued', job: WrappedJobStatusSchema.parse(payload) };
            }
            return { kind: 'complete', review: WrappedReviewSchema.parse(payload) };
        },

        async getJobStatus(
            jobId: string,
            signal?: AbortSignal
        ): Promise<WrappedJobStatus & { review?: WrappedReview }> {
            const data = await http.requestJson(`/wrapped/jobs/${encodeURIComponent(jobId)}`, {
                signal
            });
            return JobStatusWithReviewSchema.parse(data);
        },

        getJobEventsUrl(jobId: string): string {
            return `${http.baseUrl}/wrapped/jobs/${encodeURIComponent(jobId)}/events`;
        },

        async refreshWrap(
            body: WrappedRefreshRequest,
            signal?: AbortSignal
        ): Promise<WrappedJobStatus> {
            const validated = WrappedRefreshRequestSchema.parse(body);
            const data = await http.requestJson('/wrapped/refresh', {
                method: 'POST',
                body: validated,
                signal
            });
            return WrappedJobStatusSchema.parse(data);
        }
    };
}

function createAdminMethods(http: HttpRequester) {
    return {
        async getAdminSite(signal?: AbortSignal): Promise<SiteSettings> {
            return SiteSettingsSchema.parse(await http.requestJson('/admin/site', { signal }));
        },

        async saveAdminSite(body: SiteSettingsUpdate, signal?: AbortSignal): Promise<SiteSettings> {
            const validated = SiteSettingsUpdateSchema.parse(body);
            const data = await http.requestJson('/admin/site', {
                method: 'POST',
                body: validated,
                signal
            });
            return SiteSettingsSchema.parse(data);
        },

        async getAdminRelease(signal?: AbortSignal): Promise<AdminReleaseStatus> {
            return AdminReleaseStatusSchema.parse(
                await http.requestJson('/admin/release', { signal })
            );
        },

        async setAdminRelease(
            action: 'open' | 'restore',
            signal?: AbortSignal
        ): Promise<AdminReleaseStatus> {
            const data = await http.requestJson(
                `/admin/release?action=${encodeURIComponent(action)}`,
                { method: 'POST', signal }
            );
            return AdminReleaseStatusSchema.parse(data);
        },

        async getAdminUsers(signal?: AbortSignal): Promise<AdminUsersResponse> {
            return AdminUsersResponseSchema.parse(
                await http.requestJson('/admin/users', { signal })
            );
        },

        async mutateAdminUser(
            action: 'add' | 'remove',
            user: string,
            signal?: AbortSignal
        ): Promise<AdminUsersResponse> {
            const query = new URLSearchParams({ action, user }).toString();
            const data = await http.requestJson(`/admin/users?${query}`, {
                method: 'POST',
                signal
            });
            return AdminUsersResponseSchema.parse(data);
        },

        async refreshAdminSnapshots(signal?: AbortSignal): Promise<AdminSnapshotRefreshResponse> {
            const data = await http.requestJson('/admin/snapshots/refresh', {
                method: 'POST',
                signal
            });
            return AdminSnapshotRefreshResponseSchema.parse(data);
        }
    };
}

/** Create a typed API client targeting the Next.js `/api` BFF routes. */
export function createApiClient(options: ApiClientOptions = {}) {
    const http = createHttpRequester(options);

    return {
        async getRelease(signal?: AbortSignal): Promise<ReleaseStatus> {
            return ReleaseStatusSchema.parse(await http.requestJson('/release', { signal }));
        },

        ...createWrappedMethods(http),

        async logout(signal?: AbortSignal): Promise<void> {
            await http.requestResponse('/auth/logout', { method: 'POST', signal });
        },

        async getGlobalStats(mode: GameMode, signal?: AbortSignal): Promise<GlobalStatsResponse> {
            const validMode = GameModeSchema.parse(mode);
            const data = await http.requestJson(`/global?mode=${encodeURIComponent(validMode)}`, {
                signal
            });
            return GlobalStatsResponseSchema.parse(data);
        },

        ...createAdminMethods(http),

        async fetchReplayBytes(
            endpoint: 'replay' | 'global-replay',
            scoreId: number,
            mode?: GameMode,
            signal?: AbortSignal
        ): Promise<ArrayBuffer> {
            if (!Number.isSafeInteger(scoreId) || scoreId <= 0) {
                throw new ApiError(400, 'Invalid replay score ID.');
            }
            const params = new URLSearchParams({ id: String(scoreId) });
            if (mode !== undefined) {
                params.set('mode', GameModeSchema.parse(mode));
            }
            const response = await http.requestResponse(`/${endpoint}?${params.toString()}`, {
                signal
            });
            return response.arrayBuffer();
        }
    };
}

export const apiClient = createApiClient();
