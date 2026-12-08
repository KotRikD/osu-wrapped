import type { ClubAssignment, ClubMatch, GameMode, MonthActivity } from '@osu-wrapped/contracts';
import {
    type AssignClubOptions,
    type CandidateAdder,
    type CandidateContext,
    addActivityAndClientCandidates,
    addModAndAccuracyCandidates,
    clamp01
} from './clubs-candidates.js';
import { CLUB_ORDER, type ClubId } from './clubs-catalog.js';
import {
    addLoyaltyAndDiversityCandidates,
    addMapAndLengthCandidates
} from './clubs-map-candidates.js';
import { collectScoreMetrics, isChokeScore, scoreClient } from './clubs-metrics.js';
import { isFiniteNumber } from './runtime-helpers.js';
import type { DomainScoreInput } from './types.js';

interface EvidenceInput {
    id: ClubId;
    replayMonths: number;
    activityCount: number;
    passedCount: number;
    total: number;
}

function computeEvidence(input: EvidenceInput): { evidenceCount: number; evidenceWeight: number } {
    const { id, replayMonths, activityCount, passedCount, total } = input;
    const activitySignal = id === 'repeat' || id === 'quality' || id === 'replay';
    let evidenceCount = total;
    if (id === 'replay') {
        evidenceCount = Math.min(12, Math.max(0, replayMonths));
    } else if (activitySignal) {
        evidenceCount = activityCount;
    } else if (id === 'precision' || id === 'closeenough') {
        evidenceCount = passedCount;
    }
    const evidenceWeight = activitySignal
        ? 0.75 + 0.25 * clamp01(evidenceCount / 6)
        : 0.5 + 0.5 * clamp01(evidenceCount / 20);
    return { evidenceCount, evidenceWeight };
}

/** Assign primary and secondary playstyle clubs from scores and activity history. */
export function assignClub(
    scores: ReadonlyArray<DomainScoreInput>,
    mode: GameMode = 'osu',
    months: ReadonlyArray<MonthActivity> = [],
    options: AssignClubOptions = {}
): ClubAssignment | null {
    const total = scores.length;
    if (total < 1) {
        return null;
    }

    const year = options.year ?? 2026;
    const metrics = collectScoreMetrics(scores, mode);
    const passed = scores.filter(
        (s) =>
            s.passed !== false && isFiniteNumber(s.accuracy) && s.accuracy >= 0 && s.accuracy <= 1
    );
    const activity = months.filter(
        (m) => m.available === true && isFiniteNumber(m.count) && m.count >= 0
    );
    const replayMonths = options.replayMonths ?? 0;

    const candidates: ClubMatch[] = [];
    const add: CandidateAdder = (id, baseStrength, reason, support = 1) => {
        const { evidenceCount, evidenceWeight } = computeEvidence({
            id,
            replayMonths,
            activityCount: activity.length,
            passedCount: passed.length,
            total
        });
        candidates.push({
            id,
            baseStrength: Math.round(baseStrength * 1000) / 1000,
            evidenceCount,
            evidenceWeight,
            strength: Math.round(baseStrength * evidenceWeight * 1000) / 1000,
            reason,
            support
        });
    };

    const ctx: CandidateContext = { scores, mode, metrics, activity, passed, options, year };
    addModAndAccuracyCandidates(ctx, add);
    addActivityAndClientCandidates(ctx, add);
    addLoyaltyAndDiversityCandidates(ctx, add);
    addMapAndLengthCandidates(ctx, add);

    const maxModShare = Math.max(...Object.values(metrics.families)) / total;
    if (
        metrics.modPatterns.size >= 3 &&
        maxModShare < 0.4 &&
        metrics.hosts.size >= 5 &&
        metrics.artists.size >= 5
    ) {
        add(
            'allrounder',
            60 +
                20 *
                    (0.4 * clamp01((0.4 - maxModShare) / 0.4) +
                        0.3 * clamp01(metrics.hosts.size / total) +
                        0.3 * clamp01(metrics.artists.size / total)),
            `Your ${total} selected scores span ${metrics.modPatterns.size} mod combinations, ${metrics.hosts.size} mapper hosts, and ${metrics.artists.size} artists, with no mod family reaching 40%.`,
            1 - maxModShare
        );
    }
    if (!candidates.length) {
        add(
            'allrounder',
            0,
            `No qualifying specialist signal stands out in your ${total} selected scores.`
        );
    }

    candidates.sort(
        (a, b) =>
            b.strength - a.strength ||
            b.support - a.support ||
            CLUB_ORDER.indexOf(a.id as ClubId) - CLUB_ORDER.indexOf(b.id as ClubId)
    );
    const [primary, secondary] = candidates;
    const scoreWord = total === 1 ? 'score' : 'scores';
    return {
        ...primary,
        total,
        provisional: total < 20,
        sampleNote:
            total < 20
                ? `Provisional - based on ${total} eligible ${scoreWord}; patterns become more reliable with a larger sample.`
                : null,
        secondary: secondary ? { ...secondary } : null,
        matches: candidates,
        badge: null
    };
}

/** Alias for assignClub. */
export const assignClubs = assignClub;
export { isChokeScore, scoreClient };
export type { AssignClubOptions };
