import type {
    GameMode,
    SelectedBeatmapEntry,
    SkillsetRow,
    SkillsetSummary
} from '@osu-wrapped/contracts';
import { isPositiveInt } from './runtime-helpers.js';
import type { DomainScoreInput } from './types.js';

const SKILLSET_LABELS: Record<string, string> = {
    alt: 'Alt',
    speedjack: 'Speedjacks',
    wristjack: 'Wristjacks'
};

const VALID_SKILLSET_TAG_RE = /^skillset\/[a-z][a-z0-9_-]{0,50}$/;

/** Format a raw skillset tag suffix into a human-readable display label. */
export function skillsetLabel(name: string): string {
    return (
        SKILLSET_LABELS[name] || name.replace(/[_-]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
    );
}

function recordSkillsetMapHit(
    maps: Map<string, Map<number, SelectedBeatmapEntry>>,
    tagName: string,
    score: DomainScoreInput
): void {
    const id = score.beatmap?.id ?? score.beatmap_id;
    if (!isPositiveInt(id)) {
        return;
    }
    let entries = maps.get(tagName);
    if (!entries) {
        entries = new Map();
        maps.set(tagName, entries);
    }
    const existing = entries.get(id);
    if (existing) {
        existing.count = (existing.count ?? 1) + 1;
        return;
    }
    const set = score.beatmapset || {};
    entries.set(id, {
        id,
        setId: set.id ?? score.beatmap?.beatmapset_id ?? undefined,
        title: set.title || 'Unknown beatmap',
        artist: set.artist || 'Unknown artist',
        creator: set.creator || 'Unknown mapper',
        version: score.beatmap?.version || 'Unknown difficulty',
        cover: set.covers?.['cover@2x'] || set.covers?.cover || null,
        count: 1
    });
}

function resolveSkillsetStatus(checked: number, total: number): SkillsetSummary['status'] {
    if (checked === total && total > 0) {
        return 'ready';
    }
    return checked > 0 ? 'partial' : 'unavailable';
}

/** Aggregate community skillset tag statistics across selected scores. */
export function skillsetSummary(
    scores: ReadonlyArray<DomainScoreInput>,
    mode: GameMode = 'osu'
): SkillsetSummary {
    let checked = 0;
    let tagged = 0;
    let unavailable = 0;
    const counts = new Map<string, number>();
    const maps = new Map<string, Map<number, SelectedBeatmapEntry>>();

    for (const score of scores) {
        const value = score.wrappedSkillsets;
        if (value?.final && value.status === 'unavailable' && value.mode === mode) {
            unavailable++;
        }
        if (value?.status !== 'ready' || value.mode !== mode) {
            continue;
        }
        checked++;
        const names = [
            ...new Set(
                (value.names || []).filter(
                    (name): name is string =>
                        typeof name === 'string' && VALID_SKILLSET_TAG_RE.test(name)
                )
            )
        ];
        if (names.length) {
            tagged++;
        }
        for (const name of names) {
            counts.set(name, (counts.get(name) || 0) + 1);
            recordSkillsetMapHit(maps, name, score);
        }
    }

    const total = scores.length;
    const rows: SkillsetRow[] = [...counts]
        .map(([tag, count]) => ({
            tag,
            name: skillsetLabel(tag.slice(9)),
            count,
            maps: [...(maps.get(tag)?.values() || [])],
            percentage: total ? (count / total) * 100 : 0
        }))
        .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));

    return {
        status: resolveSkillsetStatus(checked, total),
        total,
        checked,
        tagged,
        ...(unavailable ? { unavailable } : {}),
        rows
    };
}

/** Format human-readable skillset coverage text. */
export function skillsetCoverage(stats: SkillsetSummary): string {
    const unavailableNote = stats.unavailable ? `, ${stats.unavailable} unavailable` : '';
    return `${stats.tagged} of ${stats.total} selected scores have community skillset tags (${stats.checked} checked${unavailableNote})`;
}
