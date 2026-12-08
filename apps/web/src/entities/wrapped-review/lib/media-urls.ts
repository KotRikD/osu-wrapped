import { safeAvatarUrl, safeCoverUrl } from '@/shared/lib';
import type { ArtistSummary } from '@osu-wrapped/contracts';
import { beatmapThumbnail, medalImageUrl, savedBeatmapCover } from '@osu-wrapped/domain';
import {
    resolveDemoArtistUrl,
    resolveDemoAssetUrl,
    resolveDemoAudioUrl,
    resolveDemoAvatarUrl
} from './demo-loader';

const DEMO_IMAGE_PATH_RE = /^\/images\/demo\/[a-z0-9.-]+$/i;
const OSU_PREVIEW_AUDIO_HOSTS = new Set(['b.ppy.sh']);

export interface MediaSourceOptions {
    demo?: boolean;
    thumbnail?: boolean;
}

/** Resolve a beatmap cover image URL for either offline Demo or live BFF `/api/cover`. */
export function resolveCoverSrc(
    cover: string | null | undefined,
    options: MediaSourceOptions = {}
): string {
    if (!cover) {
        return '';
    }
    if (DEMO_IMAGE_PATH_RE.test(cover)) {
        return cover;
    }
    if (options.demo) {
        return resolveDemoAssetUrl(cover);
    }
    const validated = safeCoverUrl(cover);
    if (!validated) {
        return '';
    }
    const normalized = options.thumbnail
        ? beatmapThumbnail(validated)
        : savedBeatmapCover(validated);
    return normalized ? `/api/cover?url=${encodeURIComponent(normalized)}` : '';
}

/** Resolve a user's profile avatar URL for either Demo (empty) or live `/api/avatar`. */
export function resolveProfileAvatarSrc(
    user: { id: number; avatar?: string | null },
    isDemo = false
): string {
    if (isDemo) {
        return '';
    }
    if (Number.isSafeInteger(user.id) && user.id > 0) {
        return `/api/avatar?id=${encodeURIComponent(String(user.id))}`;
    }
    return safeAvatarUrl(user.avatar);
}

/** Resolve a mapper or player avatar URL for either Demo or live `/api/avatar`. */
export function resolveUserAvatarSrc(userId: number | null | undefined, isDemo = false): string {
    if (typeof userId !== 'number' || !Number.isSafeInteger(userId) || userId <= 0) {
        return '';
    }
    if (isDemo) {
        return resolveDemoAvatarUrl(userId);
    }
    return `/api/avatar?id=${encodeURIComponent(String(userId))}`;
}

/** Resolve an artist portrait URL + beatmap cover fallback for Demo or live `/api/artist-image`. */
export function resolveArtistMedia(
    artist: Pick<ArtistSummary, 'name' | 'cover' | 'demoImage'>,
    isDemo = false
): { primary: string; fallback: string } {
    if (isDemo) {
        const primary = resolveDemoArtistUrl(artist);
        const fallback = artist.cover ? resolveCoverSrc(artist.cover, { demo: true }) : '';
        return { primary: primary || fallback, fallback: primary && fallback ? fallback : '' };
    }
    const primary = `/api/artist-image?name=${encodeURIComponent(artist.name)}`;
    const fallback = resolveCoverSrc(artist.cover, { demo: false });
    return { primary, fallback };
}

/** Resolve a medal artwork URL for either Demo static asset or live `/api/medal-image`. */
export function resolveMedalSrc(
    medal: { image?: string | null } | null | undefined,
    isDemo = false
): string {
    if (!medal?.image) {
        return '';
    }
    if (DEMO_IMAGE_PATH_RE.test(medal.image)) {
        return medal.image;
    }
    if (isDemo) {
        return resolveDemoAssetUrl(medal.image);
    }
    return medalImageUrl(medal);
}

/** Resolve a safe preview audio URL for Demo `/sounds/demo/*` or live `https://b.ppy.sh/*`. */
export function resolvePreviewAudioSrc(
    previewUrl: string | null | undefined,
    isDemo = false
): string | null {
    if (!previewUrl) {
        return null;
    }
    if (isDemo) {
        return resolveDemoAudioUrl(previewUrl);
    }
    try {
        const parsed = new URL(previewUrl);
        if (
            parsed.protocol === 'https:' &&
            OSU_PREVIEW_AUDIO_HOSTS.has(parsed.hostname) &&
            !parsed.username &&
            !parsed.password
        ) {
            return parsed.href;
        }
    } catch {
        return null;
    }
    return null;
}
