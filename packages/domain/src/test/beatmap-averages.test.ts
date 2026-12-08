import { describe, expect, it } from 'vitest';
import type { GameMode, OsuMod } from '@osu-wrapped/contracts';
import { beatmapAverageRows, beatmapAverages, scoreBeatmapValues, summarize } from '../index.js';

const score = (mods: OsuMod[] = [], extra: Record<string, unknown> = {}) => ({
    id: 1,
    ended_at: '2026-02-01',
    mods,
    beatmap: {
        id: 1,
        mode: 'osu',
        difficulty_rating: 5,
        ar: 9,
        accuracy: 8,
        drain: 6,
        cs: 4,
        bpm: 180,
        total_length: 180
    },
    ...extra
});

const close = (a: number | null, b: number) => {
    expect(a).not.toBeNull();
    expect(Math.abs((a as number) - b)).toBeLessThan(0.0001);
};

describe('beatmap-averages', () => {
    it('keeps base values intact while fixed-rate and difficulty mods adjust supported stats', () => {
        let row = scoreBeatmapValues(score(['DT']), 'osu');
        expect(row.base.bpm).toBe(180);
        expect(row.adjusted.bpm).toBe(270);
        expect(row.adjusted.length).toBe(120);
        close(row.adjusted.ar, 10.333333333);
        close(row.adjusted.od, 9.777777777);
        expect(row.adjusted.stars).toBeNull();

        row = scoreBeatmapValues(score(['HR']), 'osu');
        expect(row.adjusted.ar).toBe(10);
        close(row.adjusted.cs, 5.2);
        close(row.adjusted.hp, 8.4);

        row = scoreBeatmapValues(score(['EZ']), 'osu');
        expect(row.adjusted.ar).toBe(4.5);
        expect(row.adjusted.cs).toBe(2);

        row = scoreBeatmapValues(
            score([{ acronym: 'DT', settings: { speed_change: 1.2 } }]),
            'osu'
        );
        expect(row.adjusted.bpm).toBe(216);
        expect(row.adjusted.length).toBe(150);

        row = scoreBeatmapValues(
            score([
                {
                    acronym: 'DA',
                    settings: {
                        approach_rate: 10.5,
                        circle_size: 5,
                        drain_rate: 7,
                        overall_difficulty: 9
                    }
                }
            ]),
            'osu'
        );
        expect(row.adjusted.ar).toBe(10.5);
        expect(row.adjusted.cs).toBe(5);
    });

    it('keeps unsupported fields unavailable and overrides computed values with official attributes', () => {
        let row = scoreBeatmapValues(score(['WU']), 'osu');
        expect(row.adjusted.bpm).toBeNull();
        expect(row.base.bpm).toBe(180);

        row = scoreBeatmapValues(
            score(['DT'], {
                wrappedAttributes: {
                    star_rating: 6.4,
                    approach_rate: 10.4,
                    overall_difficulty: 9.8
                }
            }),
            'osu'
        );
        expect(row.adjusted.stars).toBe(6.4);
        expect(row.adjusted.ar).toBe(10.4);

        expect(scoreBeatmapValues(score(), 'taiko').adjusted.ar).toBeNull();
        expect(scoreBeatmapValues(score(), 'taiko').adjusted.cs).toBeNull();
        expect(scoreBeatmapValues(score(), 'fruits').adjusted.od).toBeNull();

        row = scoreBeatmapValues(score(['7K'], { beatmap: { mode: 'mania', cs: 4 } }), 'mania');
        expect(row.adjusted.cs).toBe(7);
        expect(row.adjusted.ar).toBeNull();

        expect(scoreBeatmapValues(score(), 'fruits').base.stars).toBeNull();
    });

    it('averages every eligible deduplicated score with independent valid metric denominators', () => {
        const a = score();
        const b = score(['DT'], {
            id: 2,
            beatmap: { bpm: 120, total_length: 60 },
            passed: false,
            pp: null
        });
        const old = score([], { id: 3, ended_at: '2025-01-01' });
        const result = summarize({}, [a, a, b, old], 'osu');

        expect(result.beatmapAverages.total).toBe(2);
        expect(result.beatmapAverages.metrics.bpm.base.value).toBe(150);
        expect(result.beatmapAverages.metrics.stars.base.count).toBe(1);
        expect(result.beatmapAverages.metrics.ar.base.count).toBe(1);

        const empty = beatmapAverages([score([], { beatmap: {} })], 'osu');
        expect(empty.metrics.cs.base.value).toBeNull();
        expect(empty.metrics.cs.base.count).toBe(0);

        const rows = beatmapAverageRows(result);
        expect(rows.length).toBeGreaterThanOrEqual(7);
        expect(beatmapAverageRows({ beatmapAverages: { ...empty, total: 0 } })).toEqual([]);
        expect(
            beatmapAverageRows({
                mode: 'osu' as GameMode,
                beatmapAverages: empty
            }).every((r) => r.base === '-' && r.adjusted === '-')
        ).toBe(true);
    });
});
