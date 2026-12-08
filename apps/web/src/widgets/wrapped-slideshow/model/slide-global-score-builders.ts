import { globalModUsage, globalPlayerLeaders } from '@/entities/global-stats';
import { resolveUserAvatarSrc } from '@/entities/wrapped-review';
import type { GlobalStatsResponse } from '@osu-wrapped/contracts';
import { resolveSlidePreviewUrl, toResolvedGlobalScore } from '../lib/slide-media';
import type { SlideDefinition } from './slide-types';

export function buildCommunityPulseSlides(modeLabel: string): SlideDefinition[] {
    return [
        {
            id: 'global-intro',
            kind: 'global-intro',
            theme: 'global',
            layout: 'global-intro',
            eyebrow: 'YOUR YEAR. OUR COMMUNITY.',
            title: 'Beyond your\nbest plays.',
            note: `Global stats / ${modeLabel} / 2026 year to date`,
            duration: 5500,
            preview: null,
            artwork: ''
        },
        {
            id: 'global-accounts',
            kind: 'global-community',
            variant: 'accounts',
            rankedSets: null,
            theme: 'global',
            layout: 'global-community',
            tallySound: true,
            eyebrow: 'NEW FACES. SAME RHYTHM.',
            title: 'The community\nkeeps growing.',
            note: 'Approximate worldwide account registrations in 2026.',
            duration: 6500,
            preview: null,
            artwork: ''
        },
        {
            id: 'global-peak',
            kind: 'global-peak',
            theme: 'global',
            layout: 'global-peak',
            tallySound: true,
            eyebrow: 'ALL ONLINE. ALL AT ONCE.',
            title: 'A shared\nhigh point.',
            note: 'Reported peak above 21,000 users online. Approximate community-reported figure.',
            duration: 6500,
            preview: null,
            artwork: ''
        },
        {
            id: 'global-plays-total',
            kind: 'global-community',
            variant: 'plays',
            rankedSets: null,
            theme: 'global',
            layout: 'global-community',
            tallySound: true,
            eyebrow: 'ONE MORE TRY. BILLIONS OF TIMES.',
            title: 'A year of\nosu! plays.',
            note: 'Over 1.7 billion plays recorded worldwide in 2026.',
            duration: 6500,
            preview: null,
            artwork: ''
        }
    ];
}

export function buildGlobalScoreSlides(
    globalStats: GlobalStatsResponse | null,
    modeLabel: string,
    isDemo: boolean
): SlideDefinition[] {
    const topPlay = globalStats?.top?.[0] ?? null;
    const topPlayPreview = resolveSlidePreviewUrl(topPlay, isDemo);
    const resolvedTop = topPlay ? toResolvedGlobalScore(topPlay, isDemo, false) : null;
    const playerLeaders = globalPlayerLeaders(globalStats).map((leader) => ({
        ...leader,
        avatarSrc: resolveUserAvatarSrc(leader.userId, isDemo)
    }));

    return [
        {
            id: 'global-score',
            kind: 'global-score',
            score: resolvedTop,
            theme: 'pink',
            layout: 'global-score',
            beatBpm: topPlay?.bpm ?? undefined,
            preview: topPlayPreview,
            artwork: resolvedTop?.coverSrc ?? '',
            eyebrow: `THE YEAR’S STANDOUT SCORE / ${modeLabel}`,
            title: 'The highest\nPP play.',
            note: 'Highest-PP 2026 play found in the current official top 1,000 PP rankings for the selected mode.',
            duration: 8000
        },
        {
            id: 'global-plays',
            kind: 'global-plays',
            available: Boolean(globalStats),
            scores: (globalStats?.top ?? [])
                .slice(0, 5)
                .map((row) => toResolvedGlobalScore(row, isDemo, true)),
            theme: 'global',
            layout: 'global-plays',
            preview: topPlayPreview,
            artwork: '',
            eyebrow: `THE WIDER RHYTHM / ${modeLabel}`,
            title: 'Top 5 recorded PP plays.',
            note: '2026 plays within the current top 1,000 PP rankings, not a complete annual archive.',
            duration: 10000
        },
        {
            id: 'global-mods',
            kind: 'global-mods',
            mods: globalModUsage(globalStats).slice(0, 5),
            theme: 'global',
            layout: 'global-mods',
            eyebrow: `THE MODS BEHIND THE SCORES / ${modeLabel}`,
            title: 'Turning up\nthe challenge.',
            note: 'Most-used individual mods across the global top 25 PP plays. CL excluded; unmodified scores count as No Mod. Multiple mods can appear on one score; tied counts share a rank.',
            duration: 8000,
            preview: null,
            artwork: ''
        },
        {
            id: 'global-players',
            kind: 'global-players',
            available: Boolean(globalStats),
            leaders: playerLeaders,
            theme: 'global',
            layout: 'global-players',
            eyebrow: `THE PLAYERS BEHIND THE PLAYS / ${modeLabel}`,
            title: 'Making the\nleaderboard count.',
            note: 'Players ranked by appearances in the selected mode’s 2026 top 25 PP plays. Tied counts share a rank; highest PP orders ties.',
            duration: 8000,
            preview: null,
            artwork: ''
        }
    ];
}
