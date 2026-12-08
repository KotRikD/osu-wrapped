import {
    resolveArtistMedia,
    resolveCoverSrc,
    resolveMedalSrc,
    resolveProfileAvatarSrc,
    resolveUserAvatarSrc
} from '@/entities/wrapped-review';
import { type RecapLayout, modIconUrl } from '@/shared/config';
import { canvasToPngBlob } from '@/shared/lib';
import type { MappingStats, WrappedReview } from '@osu-wrapped/contracts';
import { mappingOnly } from '@osu-wrapped/domain';

export type ReadyMappingStats = Extract<MappingStats, { status: 'ready' }>;

export type { RecapLayout };
export { canvasToPngBlob };
export type RecapVariant =
    'portrait' | 'landscape' | 'mapping-only-portrait' | 'mapping-only-landscape';

export interface RecapAssets {
    avatar: HTMLImageElement | null;
    covers: Array<HTMLImageElement | null>;
    mapperAvatars: Array<HTMLImageElement | null>;
    artistAvatars: Array<HTMLImageElement | null>;
    medalArt: HTMLImageElement | null;
    modArt: Array<HTMLImageElement | null>;
    mappingCover: HTMLImageElement | null;
}

export interface RecapAssetUrlPolicy {
    avatar: string;
    covers: string[];
    mapperAvatars: string[];
    artistMedia: Array<{ primary: string; fallback: string }>;
    medalArt: string;
    modArt: Array<string | null>;
    mappingCover: string;
}

export interface RecapRenderOptions {
    siteLabel?: string;
    loadAssets?: (review: WrappedReview) => Promise<RecapAssets>;
    skipFontLoad?: boolean;
}

export const DEFAULT_RECAP_SITE_LABEL = 'wrapped.kotworks.cyou';

/** Determine portrait/landscape and score vs mapping-only recap layout variant. */
export function resolveRecapVariant(review: WrappedReview, layout: RecapLayout): RecapVariant {
    if (mappingOnly(review)) {
        return layout === 'landscape' ? 'mapping-only-landscape' : 'mapping-only-portrait';
    }
    return layout;
}

/** Determine whether personal mapping stats should appear on the recap card. */
export function hasRecapMapping(review: WrappedReview): boolean {
    return (
        review.mapping?.status === 'ready' &&
        Number.isSafeInteger(review.mapping.created) &&
        review.mapping.created > 0
    );
}

/** Resolve all image URLs required for rendering a recap card while honoring Demo safety rules. */
export function resolveRecapAssetsPolicy(review: WrappedReview): RecapAssetUrlPolicy {
    const isDemo = Boolean(review.demo);
    const onlyMapping = mappingOnly(review);
    const topPlays = onlyMapping ? [] : review.top.slice(0, 5);
    const mappers = onlyMapping ? [] : review.mappers.slice(0, 5);
    const artists = onlyMapping ? [] : review.artists.slice(0, 5);
    const mods = onlyMapping ? [] : (review.favoriteMod?.mods ?? []).slice(0, 3);
    const hasMapping = hasRecapMapping(review);

    return {
        avatar: resolveProfileAvatarSrc(review.user, isDemo),
        covers: topPlays.map((score) =>
            resolveCoverSrc(score.cover, { demo: isDemo, thumbnail: true })
        ),
        mapperAvatars: mappers.map((mapper) => resolveUserAvatarSrc(mapper.userId, isDemo)),
        artistMedia: artists.map((artist) => resolveArtistMedia(artist, isDemo)),
        medalArt: onlyMapping ? '' : resolveMedalSrc(review.rarestMedal, isDemo),
        modArt: mods.map((mod) => modIconUrl(mod)),
        mappingCover:
            hasMapping && review.mapping?.status === 'ready'
                ? resolveCoverSrc(review.mapping.mostPopular?.cover, { demo: isDemo })
                : ''
    };
}

/** Compute the largest single-line font size (`<= initialSize`, `>= minSize`) that fits `maxWidth`. */
export function computeArtistCreditFontSize(
    measureWidth: (text: string, size: number) => number,
    text: string,
    maxWidth: number,
    options: { initialSize?: number; minSize?: number } = {}
): number {
    let size = options.initialSize ?? 17;
    const minSize = options.minSize ?? 10;
    while (size > minSize && measureWidth(text, size) > maxWidth) {
        size -= 0.25;
    }
    return size;
}

/** Compute dynamic top-plays & ranking box heights and vertical offset deltas for portrait recap cards. */
export function computePortraitTopPlaysMetrics(review: WrappedReview): {
    boxHeight: number;
    yDelta: number;
    rankBoxHeight: number;
    rankYDelta: number;
} {
    const count = Math.min(5, review.top.length);
    let boxHeight = 437;
    if (count === 0) boxHeight = 118;
    else if (count < 5) boxHeight = count * 87 + 12;

    const maxRankRows = Math.min(5, Math.max(review.mappers.length, review.artists.length));
    let rankBoxHeight = 344;
    if (maxRankRows === 0) rankBoxHeight = 104;
    else if (maxRankRows < 5) rankBoxHeight = maxRankRows * 64 + 28;

    return {
        boxHeight,
        yDelta: boxHeight - 437,
        rankBoxHeight,
        rankYDelta: rankBoxHeight - 344
    };
}

/** Compute exact canvas height for portrait recap exports. */
export function computePortraitCanvasHeight(review: WrappedReview): number {
    if (mappingOnly(review)) {
        return 1022;
    }
    const { yDelta, rankYDelta } = computePortraitTopPlaysMetrics(review);
    const mappingHeight = hasRecapMapping(review) ? 290 : 0;
    const averagesHeight = review.beatmapAverages?.total ? 270 : 0;
    const skillsetsHeight = review.skillsets?.rows?.length ? 210 : 0;
    return 2434 + yDelta + rankYDelta + mappingHeight + averagesHeight + skillsetsHeight;
}

/** Compute exact canvas height for landscape recap exports. */
export function computeLandscapeCanvasHeight(review: WrappedReview): number {
    if (mappingOnly(review)) {
        return 1000;
    }
    const hasAverages = Boolean(review.beatmapAverages?.total);
    const hasSkillsets = Boolean(review.skillsets?.rows?.length);
    const skillsetsY = 1016 + (hasAverages ? 234 : 0);
    const mappingY = skillsetsY + (hasSkillsets ? 190 : 0);
    return mappingY + (hasRecapMapping(review) ? 328 : 0) + 96;
}
