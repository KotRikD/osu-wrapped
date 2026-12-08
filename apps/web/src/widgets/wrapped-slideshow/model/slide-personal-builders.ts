import {
    resolveArtistMedia,
    resolveCoverSrc,
    resolveMedalSrc,
    resolveProfileAvatarSrc,
    resolveUserAvatarSrc,
    uniqueCountText
} from '@/entities/wrapped-review';
import { formatNumber } from '@/shared/lib';
import type { WrappedReview } from '@osu-wrapped/contracts';
import { resolveSlidePreviewUrl, toResolvedScore } from '../lib/slide-media';
import type { SlideDefinition } from './slide-types';

function buildComboScoreSlide(
    review: WrappedReview,
    isDemo: boolean
): Extract<SlideDefinition, { kind: 'flow' }>['comboScore'] {
    const match =
        review.comboScore ?? review.top.find((row) => row.id === review.comboScoreId) ?? null;
    if (!match) return null;
    return {
        id: match.id,
        title: match.title,
        artist: match.artist,
        version: match.version,
        creator: match.creator,
        coverSrc: resolveCoverSrc(match.cover, { demo: isDemo, thumbnail: true })
    };
}

export function buildPersonalIntroSlides(
    review: WrappedReview,
    isDemo: boolean
): SlideDefinition[] {
    const availableMonths = review.months.filter((m) => m.available);
    const peak = availableMonths.reduce<(typeof availableMonths)[number] | null>(
        (a, b) => (!a || b.count > a.count ? b : a),
        null
    );

    return [
        {
            id: 'opening',
            kind: 'opening',
            theme: 'pink',
            layout: 'opening',
            eyebrow: 'PRESS PLAY ON YOUR YEAR',
            title: `${review.user.username}’s\n2026.`,
            username: review.user.username,
            userAvatarSrc: resolveProfileAvatarSrc(review.user, isDemo),
            note: `${isDemo ? 'Fictional demo. ' : ''}Your osu! year in rhythm. Music: cYsmix - Triangles`,
            duration: 5500,
            preview: null,
            artwork: ''
        },
        {
            id: 'playcount',
            kind: 'playcount',
            theme: 'lime',
            layout: 'playcount',
            eyebrow: 'YOU KEPT COMING BACK',
            title: 'You hit play.',
            playcount: review.playcount,
            peakMonth: peak ? peak.month : null,
            peakCount: peak ? peak.count : null,
            note: 'Available monthly profile history, all modes',
            duration: 6500,
            preview: null,
            artwork: ''
        },
        {
            id: 'flow',
            kind: 'flow',
            theme: 'lavender',
            layout: 'flow',
            eyebrow: 'FINDING YOUR FLOW',
            title: 'Precision.\nPersistence.',
            accuracy: review.accuracy,
            combo: review.combo,
            favoriteMod: review.favoriteMod,
            comboScore: buildComboScoreSlide(review, isDemo),
            demo: isDemo,
            note: 'Passed 2026 scores in your current top 200, selected mode',
            duration: 6500,
            preview: null,
            artwork: ''
        },
        {
            id: 'personal-mods',
            kind: 'personal-mods',
            theme: 'lavender',
            layout: 'personal-mods',
            eyebrow: 'YOUR WAY TO PLAY',
            title: 'Your mods.\nYour rules.',
            rows: review.modUsage.slice(0, 5),
            note: 'Most-used individual mods in your 2026 selection from the current top 200. CL excluded; unmodified scores count as No Mod. Percentages use all selected scores, and tied counts share a rank.',
            duration: 8000,
            preview: null,
            artwork: ''
        },
        {
            id: 'recognition',
            kind: 'recognition',
            theme: 'night',
            layout: 'recognition',
            eyebrow: 'A LITTLE RECOGNITION',
            title: 'You made\nyour mark.',
            medals: review.medals,
            replayViews: review.replayViews,
            rarestMedal: review.rarestMedal,
            rarestMedalStatus: review.rarestMedalStatus,
            medalImgSrc: resolveMedalSrc(review.rarestMedal, isDemo),
            demo: isDemo,
            note: 'Dated achievements and monthly replay history, all modes',
            duration: 6000,
            preview: null,
            artwork: ''
        }
    ];
}

function buildTopAndScoreSlides(review: WrappedReview, isDemo: boolean): SlideDefinition[] {
    const best = review.top[0] ?? null;
    const bestPreview = resolveSlidePreviewUrl(best, isDemo);
    const bestArtwork = resolveCoverSrc(best?.cover, { demo: isDemo });
    const uniquePlays = uniqueCountText(review, 'plays');
    const playsPrefix = uniquePlays ? `${uniquePlays} across all selected scores. ` : '';

    return [
        {
            id: 'top-play',
            kind: 'top-play',
            theme: 'pink',
            layout: 'top-play',
            beatBpm: best?.bpm ?? undefined,
            preview: bestPreview,
            artwork: bestArtwork,
            eyebrow: 'THE ONE TO REMEMBER',
            title: best ? best.title : 'Your next best\nis waiting.',
            score: best ? toResolvedScore(best, isDemo, false) : null,
            note: 'Highest 2026 PP found in your current top 200, selected mode',
            duration: 7000
        },
        {
            id: 'plays',
            kind: 'plays',
            theme: 'night',
            layout: 'plays',
            preview: bestPreview,
            artwork: '',
            eyebrow: 'PERSONAL BEST MATERIAL',
            title: 'Your top five.',
            scores: review.top.slice(0, 5).map((s) => toResolvedScore(s, isDemo, true)),
            demo: isDemo,
            note: `${playsPrefix}2026 scores in your current top 200, selected mode`,
            duration: 8000
        }
    ];
}

export function buildPersonalHighlightSlides(
    review: WrappedReview,
    isDemo: boolean,
    isMappingOnly: boolean
): SlideDefinition[] {
    const firstArtist = review.artists[0];
    const artistPreview =
        resolveSlidePreviewUrl(firstArtist, isDemo) ??
        resolveSlidePreviewUrl(
            review.top.find((s) => s.artist === firstArtist?.name),
            isDemo
        );

    const uniqueMappers = uniqueCountText(review, 'mappers');
    const mapperPrefix = uniqueMappers ? `${uniqueMappers} across all selected scores. ` : '';
    const finalNote = isMappingOnly
        ? 'Your 2026 hosted uploads across all modes. No eligible scores in this mode; score-based sections are omitted. Year to date until 2027. Music: nekodex - circles!'
        : `${formatNumber(review.sampleCount)} scores dated in 2026 from your current top 200. Profile history is separate; this is not a full annual score archive. Year to date until 2027. Music: nekodex - circles!`;

    return [
        ...buildTopAndScoreSlides(review, isDemo),
        {
            id: 'mappers',
            kind: 'mappers',
            theme: 'lime',
            layout: 'mappers',
            eyebrow: 'BEHIND THE PATTERNS',
            title: 'Your mappers.',
            rows: review.mappers.slice(0, 5).map((row) => ({
                ...row,
                avatarSrc: resolveUserAvatarSrc(row.userId, isDemo)
            })),
            note: `${mapperPrefix}2026 score counts in your current top 200, difficulty mapper credits with mapset host fallback`,
            duration: 8000,
            preview: null,
            artwork: ''
        },
        {
            id: 'artists',
            kind: 'artists',
            theme: 'lavender',
            layout: 'artists',
            preview: artistPreview,
            syncToPreview: true,
            artwork: '',
            eyebrow: 'THE SOUNDTRACK TO YOUR YEAR',
            title: 'Your artists.',
            rows: review.artists.slice(0, 5).map((row) => {
                const media = resolveArtistMedia(row, isDemo);
                return {
                    name: row.name,
                    count: row.count,
                    primarySrc: media.primary,
                    fallbackSrc: media.fallback
                };
            }),
            note: '',
            duration: 8000
        },
        {
            id: 'club',
            kind: 'club',
            theme: 'night',
            layout: 'club',
            eyebrow: 'A STYLE ALL YOUR OWN',
            title: 'You found\nyour people.',
            club: review.club,
            clubCommunity: review.clubCommunity,
            demo: isDemo,
            note: 'Based on the available 2026 scores in your current top 200 for the selected mode. A playful snapshot of your style, not your complete play history.',
            duration: 8500,
            preview: null,
            artwork: ''
        },
        {
            id: 'final',
            kind: 'final',
            mappingOnly: isMappingOnly,
            theme: 'pink',
            layout: 'final',
            eyebrow: 'SAME TIME NEXT YEAR?',
            title: 'That was\nyour 2026.',
            note: finalNote,
            duration: 8000,
            preview: null,
            artwork: ''
        }
    ];
}
