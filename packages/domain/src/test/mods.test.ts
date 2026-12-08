import { describe, expect, it } from 'vitest';
import {
    favoriteMod,
    favoriteModLabel,
    favoriteModNote,
    favoriteModPercentage,
    formatMods,
    modBreakdown,
    modRankings,
    scoreMods,
    summarize
} from '../index.js';

describe('mods', () => {
    it('counts individual mods once per score across API representations', () => {
        const result = favoriteMod([
            { mods: ['HD', 'HR', 'HD'] },
            { mods: [{ acronym: 'HD' }, { acronym: 'DT' }] },
            { mods: ['HR'] }
        ]);
        expect(result).toEqual({ mods: ['HD', 'HR'], count: 2, total: 3 });
        expect(favoriteModLabel(result)).toBe('HD / HR');
    });

    it('supports No Mod, ties, and empty score selections', () => {
        expect(favoriteMod([])).toBeNull();
        expect(favoriteMod([{ mods: [] }, { mods: [] }, { mods: ['HD'] }])).toEqual({
            mods: ['NM'],
            count: 2,
            total: 3
        });
        expect(favoriteModLabel(favoriteMod([{ mods: [] }]))).toBe('No Mod');
        expect(favoriteModLabel(null)).toBe('Unavailable');
        expect(favoriteModNote(null)).toBe('No selected scores available');
    });

    it('uses deduplicated year-filtered scores beyond top 25', () => {
        const score = (id: number, date: string, mods: string[]) => ({
            id,
            ended_at: date,
            mods,
            passed: true,
            pp: 100 - id,
            accuracy: 1,
            max_combo: 10
        });
        const scores = Array.from({ length: 30 }, (_, i) =>
            score(i, '2026-06-01T00:00:00Z', ['HD'])
        );
        scores.push(
            score(29, '2026-06-01T00:00:00Z', ['HD']),
            score(99, '2025-06-01T00:00:00Z', ['HR'])
        );
        const result = summarize({ id: 1, username: 'test' }, scores, 'osu');
        expect(result.top).toHaveLength(25);
        expect(result.favoriteMod).toEqual({ mods: ['HD'], count: 30, total: 30 });
    });

    it('excludes Classic and treats CL-only scores as No Mod', () => {
        expect(
            favoriteMod([{ mods: ['CL', 'HD'] }, { mods: [{ acronym: 'CL' }, { acronym: 'HD' }] }])
        ).toEqual({ mods: ['HD'], count: 2, total: 2 });
        expect(
            favoriteMod([{ mods: ['CL'] }, { mods: [{ acronym: 'CL' }] }, { mods: [] }])
        ).toEqual({ mods: ['NM'], count: 3, total: 3 });
        expect(scoreMods({ mods: ['CL'] })).toEqual(['NM']);
        expect(scoreMods({ mods: ['CL', 'HD', 'HD'] })).toEqual(['HD']);
    });

    it('reports favorite mod tooltip percentage and notes', () => {
        expect(favoriteModPercentage({ count: 23, total: 29, mods: ['HR'] })).toBe(
            '79.31% of selected scores'
        );
        expect(favoriteModPercentage({ count: 2, total: 3, mods: ['HD', 'HR'] })).toBe(
            '66.67% of selected scores per tied mod'
        );
        expect(favoriteModPercentage(null)).toBe('Percentage unavailable');
        expect(favoriteModNote({ count: 2, total: 3, mods: ['HD', 'HR'] })).toBe(
            '2 of 3 selected scores each (tied)'
        );
    });

    it('ranks personal mods with counts, percentages, and shared tie ranks', () => {
        const rows = modRankings([
            { mods: ['HD', 'HR', 'HD', 'CL'] },
            { mods: [{ acronym: 'HD' }] },
            { mods: ['CL'] },
            { mods: [] }
        ]);
        expect(rows.map((r) => [r.mod, r.count, r.percentage, r.rank])).toEqual([
            ['HD', 2, 50, 1],
            ['NM', 2, 50, 1],
            ['HR', 1, 25, 3]
        ]);
        expect(modBreakdown([])).toEqual([]);
    });

    it('orders HD before HR in formatMods without mutating input', () => {
        const mods = [{ acronym: 'HR' }, { acronym: 'DT' }, { acronym: 'HD' }];
        expect(formatMods(mods)).toBe('HD, HR, DT');
        expect(mods[0].acronym).toBe('HR');
        expect(formatMods(['HD', 'HR'])).toBe('HD, HR');
        expect(formatMods(['DT', 'HR'])).toBe('DT, HR');
        expect(formatMods([])).toBe('NM');
    });
});
