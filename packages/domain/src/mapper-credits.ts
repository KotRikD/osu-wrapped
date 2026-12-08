import type { MapperCreditSummary } from '@osu-wrapped/contracts';
import { isFiniteNumber, isPositiveInt } from './runtime-helpers.js';
import type { DomainScoreInput } from './types.js';

export interface MapperCredit {
    name: string;
    userId: number | null;
}

/** Stable deduplication key for a mapper credit. */
export function mapperKey(mapper: MapperCredit): string {
    return mapper.userId === null ? 'name:' + mapper.name : 'id:' + mapper.userId;
}

/** Compare two highest-PP values descending while handling -Infinity safely. */
export function compareHighestPpDesc(aPp: number, bPp: number): number {
    if (bPp > aPp) {
        return 1;
    }
    if (bPp < aPp) {
        return -1;
    }
    return 0;
}

/** Extract difficulty-level mapper credits, falling back to the mapset host. */
export function difficultyMappers(score: DomainScoreInput): MapperCredit[] {
    const owners = Array.isArray(score.beatmap?.owners) ? score.beatmap.owners : [];
    const unique = new Map<number, MapperCredit>();
    for (const owner of owners) {
        if (
            isPositiveInt(owner?.id) &&
            typeof owner.username === 'string' &&
            owner.username.trim()
        ) {
            unique.set(owner.id, { name: owner.username, userId: owner.id });
        }
    }
    if (unique.size) {
        return [...unique.values()];
    }
    const name = score.beatmapset?.creator;
    const id = score.beatmapset?.user_id;
    const knownId = isPositiveInt(id) ? id : null;
    const hasName = typeof name === 'string' && name.trim().length > 0;
    if (hasName || knownId !== null) {
        return [{ name: hasName ? name : 'Unknown mapper', userId: knownId }];
    }
    return [];
}

/** Alias for difficultyMappers. */
export const mapperCredits = difficultyMappers;

interface RankedMapperRow extends MapperCreditSummary {
    highestPp: number;
}

/** Rank top 10 difficulty mappers by score count, breaking ties by highest PP then name. */
export function rankDifficultyMappers(
    scores: ReadonlyArray<DomainScoreInput>
): MapperCreditSummary[] {
    const rows = new Map<string, RankedMapperRow>();
    for (const score of scores) {
        for (const mapper of difficultyMappers(score)) {
            const key = mapperKey(mapper);
            const row = rows.get(key) || { ...mapper, count: 0, highestPp: -Infinity };
            row.count++;
            if (isFiniteNumber(score.pp)) {
                row.highestPp = Math.max(row.highestPp, score.pp);
            }
            rows.set(key, row);
        }
    }
    return [...rows.values()]
        .sort(
            (a, b) =>
                b.count - a.count ||
                compareHighestPpDesc(a.highestPp, b.highestPp) ||
                a.name.localeCompare(b.name)
        )
        .slice(0, 10)
        .map(({ highestPp: _highestPp, ...row }) => row);
}
