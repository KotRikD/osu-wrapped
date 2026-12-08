import {
    demoAudioManifest as rawAudioManifest,
    demoSnapshotBundle as rawDemoSnapshot,
    demoImageManifest as rawImageManifest
} from '@/shared/data';
import {
    type ArtistSummary,
    type GameMode,
    type GlobalStatsResponse,
    GlobalStatsResponseSchema,
    type SelectedBeatmapEntry,
    type WrappedReview,
    WrappedReviewSchema
} from '@osu-wrapped/contracts';
import {
    type DemoAudioManifest,
    type DemoImageManifest,
    type DemoSnapshotBundle,
    demo,
    demoArtistAsset,
    demoAsset,
    demoAudio,
    demoGlobal
} from '@osu-wrapped/domain';

const snapshotBundle = rawDemoSnapshot as unknown as DemoSnapshotBundle;
const imageManifest = rawImageManifest as DemoImageManifest;
const audioManifest = rawAudioManifest as DemoAudioManifest;

/** Resolve a static demo image asset path from the bundled image manifest. */
export function resolveDemoAssetUrl(value: string | null | undefined): string {
    if (!value) {
        return '';
    }
    const resolved = demoAsset(value, imageManifest);
    return resolved.startsWith('/images/') ? resolved : '';
}

/** Resolve a static demo user avatar path for a user ID from the bundled manifest. */
export function resolveDemoAvatarUrl(userId: number | null | undefined): string {
    if (typeof userId !== 'number' || !Number.isSafeInteger(userId) || userId <= 0) {
        return '';
    }
    return resolveDemoAssetUrl(`https://a.ppy.sh/${userId}`);
}

/** Resolve a static demo artist portrait path from the bundled manifest. */
export function resolveDemoArtistUrl(
    artist: Pick<ArtistSummary, 'name' | 'cover' | 'demoImage'> | null | undefined
): string {
    if (!artist) {
        return '';
    }
    const resolved = demoArtistAsset(artist, imageManifest);
    return resolved.startsWith('/images/') ? resolved : '';
}

/** Resolve a static demo preview audio path from the bundled audio manifest. */
export function resolveDemoAudioUrl(previewUrl: string | null | undefined): string | null {
    if (!previewUrl) {
        return null;
    }
    if (previewUrl.startsWith('/sounds/demo/')) {
        return previewUrl;
    }
    return demoAudio(previewUrl, audioManifest);
}

function rewriteSelectedMaps(maps: ReadonlyArray<SelectedBeatmapEntry>): SelectedBeatmapEntry[] {
    return maps.map((entry) => ({
        ...entry,
        cover: resolveDemoAssetUrl(entry.cover) || null
    }));
}

/** Load and normalize an offline Demo WrappedReview for the given game mode. */
export function loadDemoReview(mode: GameMode = 'osu'): WrappedReview {
    const raw = demo(snapshotBundle, mode);
    const parsed = WrappedReviewSchema.parse(raw);

    return {
        ...parsed,
        demo: true,
        comboScore: parsed.comboScore
            ? { ...parsed.comboScore, cover: resolveDemoAssetUrl(parsed.comboScore.cover) || null }
            : null,
        top: parsed.top.map((score) => ({
            ...score,
            cover: resolveDemoAssetUrl(score.cover) || null
        })),
        artists: parsed.artists.map((artist) => ({
            ...artist,
            cover: resolveDemoAssetUrl(artist.cover) || null,
            demoImage: resolveDemoArtistUrl(artist) || null
        })),
        rarestMedal: parsed.rarestMedal
            ? {
                  ...parsed.rarestMedal,
                  image: resolveDemoAssetUrl(parsed.rarestMedal.image) || parsed.rarestMedal.image
              }
            : parsed.rarestMedal,
        skillsets: {
            ...parsed.skillsets,
            rows: parsed.skillsets.rows.map((row) => ({
                ...row,
                maps: rewriteSelectedMaps(row.maps)
            }))
        },
        favoriteScoreMaps: {
            mappers: parsed.favoriteScoreMaps.mappers.map(rewriteSelectedMaps),
            artists: parsed.favoriteScoreMaps.artists.map(rewriteSelectedMaps)
        },
        mapping:
            parsed.mapping?.status === 'ready' && parsed.mapping.mostPopular
                ? {
                      ...parsed.mapping,
                      mostPopular: {
                          ...parsed.mapping.mostPopular,
                          cover: resolveDemoAssetUrl(parsed.mapping.mostPopular.cover) || null
                      }
                  }
                : parsed.mapping
    };
}

/** Load and normalize offline Demo GlobalStatsResponse for the given game mode. */
export function loadDemoGlobal(mode: GameMode = 'osu'): GlobalStatsResponse {
    const raw = demoGlobal(snapshotBundle, mode);
    const parsed = GlobalStatsResponseSchema.parse(raw);

    return {
        ...parsed,
        top: parsed.top.map((row) => ({
            ...row,
            cover: resolveDemoAssetUrl(row.cover) || null
        })),
        popularBeatmapsets: parsed.popularBeatmapsets
            ? parsed.popularBeatmapsets.map((set) => ({
                  ...set,
                  cover: resolveDemoAssetUrl(set.cover) || null
              }))
            : null
    };
}
