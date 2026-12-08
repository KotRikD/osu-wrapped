import { describe, expect, it } from 'vitest';
import { comboInfo, comboLabel, normalizeGlobalScores, summarize } from '../index.js';

describe('score-combo', () => {
    it('validates counts and only highlights confirmed full combos', () => {
        expect(comboInfo({ max_combo: 1234, is_perfect_combo: true })).toEqual({
            combo: 1234,
            fullCombo: true
        });
        expect(comboLabel({ combo: 1234, fullCombo: true })).toBe('1,234×');
        expect(comboInfo({ max_combo: 999, perfect: true }).fullCombo).toBe(true);

        const nonFcCases = [
            { max_combo: 1234, accuracy: 1, rank: 'X' },
            { max_combo: 1234, is_perfect_combo: false },
            { max_combo: 1234, perfect: '1' as unknown as boolean },
            { max_combo: -1, perfect: true },
            { max_combo: 1.5, perfect: true },
            { max_combo: 0, perfect: true },
            { passed: false, max_combo: 1234, perfect: true }
        ];
        for (const score of nonFcCases) {
            expect(comboInfo(score).fullCombo).toBe(false);
        }
        expect(comboLabel({})).toBe('Combo unavailable');
    });

    it('retains combo metadata across personal summary and global normalization', () => {
        const raw = {
            id: 1,
            user_id: 2,
            beatmap_id: 3,
            ruleset_id: 0,
            ended_at: '2026-01-01',
            pp: 300,
            accuracy: 0.99,
            max_combo: 1234,
            is_perfect_combo: true,
            mods: [],
            beatmap: { id: 3 },
            beatmapset: { title: 'Song' }
        };
        const personal = summarize({ id: 2, username: 'Player' }, [raw], 'osu');
        expect(personal.top[0].combo).toBe(1234);
        expect(personal.top[0].fullCombo).toBe(true);

        const top = normalizeGlobalScores([raw]);
        expect(top[0].combo).toBe(1234);
        expect(top[0].fullCombo).toBe(true);
    });
});
