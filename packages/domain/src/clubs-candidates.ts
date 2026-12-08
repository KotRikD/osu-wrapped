import type { GameMode, MonthActivity } from '@osu-wrapped/contracts';
import type { ClubId } from './clubs-catalog.js';
import {
    ACCURACY_THRESHOLDS,
    MOD_THRESHOLDS,
    type ModFamilyId,
    type ScoreMetrics,
    isChokeScore,
    scoreClient
} from './clubs-metrics.js';
import { isPositiveInt } from './runtime-helpers.js';
import type { DomainScoreInput } from './types.js';

export interface AssignClubOptions {
    popularBeatmapsets?: ReadonlyArray<{ id: number }> | null;
    replayViews?: number | null;
    replayMonths?: number;
    year?: number;
}

export type CandidateAdder = (
    id: ClubId,
    baseStrength: number,
    reason: string,
    support?: number
) => void;

export interface CandidateContext {
    scores: ReadonlyArray<DomainScoreInput>;
    mode: GameMode;
    metrics: ScoreMetrics;
    activity: ReadonlyArray<MonthActivity>;
    passed: ReadonlyArray<DomainScoreInput>;
    options: AssignClubOptions;
    year: number;
}

export const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));

export const shareStrength = (share: number, threshold: number, base = 70, range = 30): number =>
    base + range * clamp01((share - threshold) / (1 - threshold));

/** Collect mod-family, modded-only, choke, and accuracy club candidates. */
export function addModAndAccuracyCandidates(ctx: CandidateContext, add: CandidateAdder): void {
    const { scores, mode, metrics, passed } = ctx;
    const total = scores.length;
    const familyOrder = Object.keys(metrics.families) as ModFamilyId[];
    const preferences = (Object.entries(metrics.families) as Array<[ModFamilyId, number]>)
        .filter(([key, count]) => count / total >= MOD_THRESHOLDS[key])
        .sort((a, b) => b[1] - a[1] || familyOrder.indexOf(a[0]) - familyOrder.indexOf(b[0]));

    const modLabels: Record<ModFamilyId, string> = {
        slowtempo: 'HT or DC',
        overdrive: 'DT or NC',
        hardmode: 'HR',
        afterdark: mode === 'mania' ? 'HD, FL, FI or CO' : 'HD or FL',
        nomod: 'No Mod',
        easy: 'EZ',
        oneshot: 'SD, PF or AC',
        safetynet: mode === 'osu' ? 'SO or NF' : 'NF'
    };

    for (const [id, count] of preferences) {
        add(
            id,
            shareStrength(count / total, MOD_THRESHOLDS[id], 40, 15),
            `${count} of ${total} selected scores (${((count / total) * 100).toFixed(1)}%) use ${modLabels[id]}.`,
            count / total
        );
    }

    if (metrics.families.nomod === 0) {
        const verb = total === 1 ? 'score uses' : 'scores use';
        add(
            'moddedonly',
            60,
            `All ${total} selected ${verb} at least one gameplay mod (0 No Mod scores).`
        );
    }

    const chokeCount = scores.filter((score) => isChokeScore(score, mode)).length;
    if (chokeCount / total >= 0.3) {
        add(
            'choke',
            shareStrength(chokeCount / total, 0.3, 70, 25),
            `${chokeCount} of ${total} selected scores (${((chokeCount / total) * 100).toFixed(1)}%) are one-miss passes or passes with one reported slider combo-break event.`,
            chokeCount / total
        );
    }

    const accuracy = passed.length
        ? passed.reduce((sum, s) => sum + (s.accuracy as number) * 100, 0) / passed.length
        : null;
    const accThreshold = ACCURACY_THRESHOLDS[mode] ?? 99;
    const lowAccThreshold = mode === 'fruits' ? 95 : 90;
    if (accuracy !== null && passed.length / total >= 0.5 && accuracy + 1e-9 >= accThreshold) {
        add(
            'precision',
            65 + 25 * clamp01((accuracy - accThreshold) / (100 - accThreshold)),
            `Your average accuracy is ${accuracy.toFixed(2)}% across ${passed.length} passed scores, meeting the ${accThreshold}% threshold for this mode.`,
            passed.length / total
        );
    }
    if (accuracy !== null && passed.length / total >= 0.5 && accuracy < lowAccThreshold) {
        add(
            'closeenough',
            65 + 25 * clamp01((lowAccThreshold - accuracy) / 15),
            `Your average accuracy is ${accuracy.toFixed(2)}% across ${passed.length} passed scores, below the ${lowAccThreshold}% threshold for this mode.`,
            passed.length / total
        );
    }
}

/** Collect replay-view, monthly playcount, and exclusive client club candidates. */
export function addActivityAndClientCandidates(ctx: CandidateContext, add: CandidateAdder): void {
    const { scores, activity, options, year } = ctx;
    const total = scores.length;
    const replayViews = options.replayViews ?? null;
    const replayMonths = options.replayMonths ?? 0;

    if (
        isPositiveInt(replayViews) &&
        replayViews >= 500 &&
        Number.isInteger(replayMonths) &&
        replayMonths >= 1 &&
        replayMonths <= 12
    ) {
        add(
            'replay',
            55 + 25 * clamp01(Math.log10(replayViews / 500) / 2),
            `${replayViews.toLocaleString('en-US')} views of your replays by others in available ${year} monthly profile history (all modes). This does not count replays you watched or unique viewers.`,
            replayMonths / 12
        );
    }

    const plays = activity.reduce((sum, m) => sum + m.count, 0);
    if (plays >= 10000) {
        add(
            'repeat',
            55 + 25 * clamp01((plays - 10000) / 40000),
            `${plays.toLocaleString('en-US')} recorded ${year} plays across available monthly profile history (all modes).`,
            activity.length / 12
        );
    }
    if (activity.length && plays > 0 && plays < 100) {
        const noun = plays === 1 ? 'play' : 'plays';
        add(
            'quality',
            55 + 25 * clamp01((99 - plays) / 98),
            `${plays.toLocaleString('en-US')} recorded ${noun} in available ${year} monthly profile history (all modes).`,
            activity.length / 12
        );
    }

    const clients = scores.map(scoreClient);
    let exclusiveClient: 'stable' | 'lazer' | null = null;
    if (clients.every((c) => c === 'stable')) {
        exclusiveClient = 'stable';
    } else if (clients.every((c) => c === 'lazer')) {
        exclusiveClient = 'lazer';
    }
    if (exclusiveClient) {
        const noun = total === 1 ? 'score was' : 'scores were';
        add(
            exclusiveClient,
            62,
            `All ${total} eligible ${year} ${noun} set on osu!${exclusiveClient} (100% of your available current top-200 sample).`
        );
    }
}
