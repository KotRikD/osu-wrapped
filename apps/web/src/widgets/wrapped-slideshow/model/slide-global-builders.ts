import { popularGenreRankings, popularMapperLeaders } from '@/entities/global-stats';
import { resolveUserAvatarSrc } from '@/entities/wrapped-review';
import { GAME_MODE_LABELS } from '@/shared/lib';
import type { GlobalStatsResponse, WrappedReview } from '@osu-wrapped/contracts';
import { resolveSlidePreviewUrl, toResolvedPopularMap } from '../lib/slide-media';
import { buildCommunityPulseSlides, buildGlobalScoreSlides } from './slide-global-score-builders';
import type { SlideDefinition } from './slide-types';

function buildGlobalMapHighlightSlides(
    review: WrappedReview,
    globalStats: GlobalStatsResponse | null,
    modeLabel: string,
    isDemo: boolean
): SlideDefinition[] {
    const mode = review.mode;
    const topMap = globalStats?.popularBeatmapsets?.[0] ?? null;
    const topMapPreview = resolveSlidePreviewUrl(topMap, isDemo);
    const resolvedTopMap = topMap ? toResolvedPopularMap(topMap, isDemo, false) : null;
    const mapperLeaders = popularMapperLeaders(globalStats).map((leader) => ({
        ...leader,
        avatarSrc: resolveUserAvatarSrc(leader.userId, isDemo)
    }));

    return [
        {
            id: 'global-highlight',
            kind: 'global-highlight',
            map: resolvedTopMap,
            mode,
            theme: 'global',
            layout: 'global-highlight',
            artwork: resolvedTopMap?.coverSrc ?? '',
            preview: topMapPreview,
            eyebrow: `RANKED IN 2026 / ${modeLabel}`,
            title: 'The most-played\nnewly ranked map.',
            note: 'Most lifetime plays among mapsets ranked in 2026 containing the selected mode. Counts combine all difficulties and modes in the set.',
            duration: 8000
        },
        {
            id: 'global-popular',
            kind: 'global-popular',
            available: Array.isArray(globalStats?.popularBeatmapsets),
            maps: (globalStats?.popularBeatmapsets ?? [])
                .slice(0, 5)
                .map((m) => toResolvedPopularMap(m, isDemo, true)),
            mode,
            theme: 'global',
            layout: 'global-popular',
            preview: topMapPreview,
            artwork: '',
            eyebrow: `THE MAPS THAT BROUGHT US BACK / ${modeLabel}`,
            title: 'Ranked this year.\nPlayed on repeat.',
            note: 'Mapsets ranked in 2026, ordered by lifetime plays across all difficulties and modes in each set.',
            duration: 10000
        },
        {
            id: 'global-popular-mappers',
            kind: 'global-popular-mappers',
            leaders: mapperLeaders,
            theme: 'global',
            layout: 'global-popular-mappers',
            eyebrow: `THE HOSTS BEHIND THE HITS / ${modeLabel}`,
            title: 'Most mapsets in\nthe popular top 25.',
            note: 'Mapper hosts ranked by appearances in the selected mode’s 25 most popular mapsets ranked in 2026. Tied counts share a rank; names order ties.',
            duration: 8000,
            preview: null,
            artwork: ''
        }
    ];
}

function buildGlobalMapperGenreSlides(
    review: WrappedReview,
    globalStats: GlobalStatsResponse | null,
    modeLabel: string,
    isDemo: boolean
): SlideDefinition[] {
    const rankedMappers = globalStats?.rankedMappers ?? null;
    const rankedAvatars: Record<number, string> = {};
    for (const row of (rankedMappers?.top ?? []).slice(0, 5)) {
        rankedAvatars[row.userId] = resolveUserAvatarSrc(row.userId, isDemo);
    }
    const snapshotDate = rankedMappers?.updatedAt
        ? ` Snapshot: ${new Date(rankedMappers.updatedAt).toLocaleDateString('en-US', { timeZone: 'UTC' })}.`
        : '';

    return [
        {
            id: 'global-ranked-sets',
            kind: 'global-community',
            variant: 'ranked-sets',
            rankedSets: rankedMappers?.totalSets ?? null,
            theme: 'global',
            layout: 'global-community',
            countImpact: true,
            eyebrow: `A YEAR BUILT BY MAPPERS / ${modeLabel}`,
            title: 'New patterns.\nMore ways to play.',
            note: `Unique currently ranked mapsets with a 2026 ranked date (UTC), containing the selected native gamemode. Each set counts once.${snapshotDate}`,
            duration: 6500,
            preview: null,
            artwork: ''
        },
        {
            id: 'global-genres',
            kind: 'global-genres',
            available: Array.isArray(globalStats?.rankedGenres?.rows),
            genres: popularGenreRankings(globalStats).slice(0, 5),
            mode: review.mode,
            theme: 'global',
            layout: 'global-genres',
            eyebrow: `THE SOUND OF THE COMMUNITY / ${modeLabel}`,
            title: 'Different genres.\nOne shared rhythm.',
            note: 'Top five genres across all currently ranked mapsets with a 2026 ranked date in the selected native mode. Each mapset counts once; percentages use the included mapsets. osu! genre labels; missing metadata appears as Unknown genre. Tied counts share a rank.',
            duration: 8500,
            preview: null,
            artwork: ''
        },
        {
            id: 'global-mappers',
            kind: 'global-mappers',
            ranking: rankedMappers,
            avatars: rankedAvatars,
            theme: 'global',
            layout: 'global-mappers',
            eyebrow: `THE CREATORS BEHIND THE PATTERNS / ${modeLabel}`,
            title: 'Mapping their\nway to the top.',
            note: 'Unique mapsets ranked in 2026, counted under their hosts for the selected native gamemode. Guest difficulties excluded. Tied counts share a rank.',
            duration: 8000,
            preview: null,
            artwork: ''
        }
    ];
}

/** Build the 14 global community & mode-ranking slides appended before the finale. */
export function buildGlobalSlides(
    review: WrappedReview,
    globalStats: GlobalStatsResponse | null
): SlideDefinition[] {
    const isDemo = Boolean(review.demo);
    const modeLabel = GAME_MODE_LABELS[review.mode] ?? review.mode;
    return [
        ...buildCommunityPulseSlides(modeLabel),
        ...buildGlobalScoreSlides(globalStats, modeLabel, isDemo),
        ...buildGlobalMapHighlightSlides(review, globalStats, modeLabel, isDemo),
        ...buildGlobalMapperGenreSlides(review, globalStats, modeLabel, isDemo)
    ];
}
