import { describe, expect, it } from 'vitest';
import { WrappedReviewSchema } from '@osu-wrapped/contracts';
import { YEAR, formatMods, inYear, summarize } from '../index.js';

const score = (id: number, date: string, pp = 100) => ({
    id,
    ended_at: date,
    pp,
    accuracy: 0.98,
    max_combo: 400,
    passed: true,
    beatmapset: { creator: 'Mapper', artist: 'Artist' }
});

describe('summary', () => {
    it('uses UTC boundaries for year filtering and defaults to 2026', () => {
        expect(YEAR).toBe(2026);
        expect(inYear('2025-12-31T23:59:59Z')).toBe(false);
        expect(inYear('2026-01-01T00:00:00Z')).toBe(true);
        expect(inYear('2027-01-01T00:00:00Z')).toBe(false);
        expect(inYear('2025-06-01T00:00:00Z', 2025)).toBe(true);
    });

    it('filters years, deduplicates best scores, excludes failures from PP/accuracy, and validates contract schema', () => {
        const s = score(1, '2026-02-03T00:00:00Z');
        const fail = { ...score(2, s.ended_at, 900), passed: false, accuracy: 0.1 };
        const r = summarize(
            {
                id: 7933825,
                username: 'TestUser',
                monthly_playcounts: [
                    { start_date: '2025-01-01', count: 999 },
                    { start_date: '2026-01-01', count: 10 }
                ],
                user_achievements: [{ achievement_id: 1, achieved_at: s.ended_at }]
            },
            [s, score(3, '2025-01-01'), s, fail],
            'osu'
        );
        expect(r.sampleCount).toBe(2);
        expect(r.accuracy).toBe(98);
        expect(r.top).toHaveLength(1);
        expect(r.top[0].pp).toBe(100);
        expect(r.playcount).toBe(10);
        expect(r.medals).toBe(1);
        expect(r.mappers[0].count).toBe(2);
        expect(r.replayViews).toBeNull();
        expect(WrappedReviewSchema.safeParse(r).success).toBe(true);
    });

    it('keeps empty score data unavailable rather than fabricating zero', () => {
        const r = summarize({}, [], 'mania');
        expect(r.accuracy).toBeNull();
        expect(r.combo).toBeNull();
        expect(r.playcount).toBeNull();
        expect(r.top).toEqual([]);
        expect(WrappedReviewSchema.safeParse(r).success).toBe(true);
    });

    it('uses 2026 best scores beyond first 100 and up to 200th score', () => {
        const best = Array.from({ length: 200 }, (_, i) =>
            score(i + 1, i < 100 ? '2025-06-01T00:00:00Z' : '2026-06-01T00:00:00Z', 500 - i)
        );
        const r = summarize({}, best, 'osu');
        expect(r.top).toHaveLength(25);
        expect(r.top[0].id).toBe(101);
        expect(r.top[0].pp).toBe(400);
        expect(r.sampleCount).toBe(100);
        expect(r.mappers[0].count).toBe(100);
        expect(r.artists[0].count).toBe(100);

        const twoHundredth = Array.from({ length: 200 }, (_, i) =>
            score(i + 1, i === 199 ? '2026-10-01T00:00:00Z' : '2025-06-01T00:00:00Z', 1001 - i)
        );
        const result = summarize({}, twoHundredth, 'osu');
        expect(result.sampleCount).toBe(1);
        expect(result.top[0].id).toBe(200);
        expect(result.mappers[0].count).toBe(1);
        expect(result.artists[0].count).toBe(1);
    });

    it('links highest combo to source score outside top 25 PP plays', () => {
        const best = Array.from({ length: 30 }, (_, i) => ({
            ...score(i + 1, '2026-06-01T00:00:00Z', 300 - i),
            max_combo: i === 29 ? 2000 : 400
        }));
        const result = summarize({}, best, 'osu');
        expect(result.combo).toBe(2000);
        expect(result.comboScoreId).toBe(30);
        expect(result.top.some((s) => s.id === 30)).toBe(false);
        expect(summarize({}, [], 'osu').comboScoreId).toBeNull();
    });

    it('sums valid replay views for the target year and uses distinct observed months', () => {
        const single = {
            id: 1,
            ended_at: '2026-01-01',
            passed: true,
            accuracy: 0.97,
            mods: ['HT'],
            pp: 100
        };
        const data = summarize(
            {
                id: 1,
                username: 'Test',
                replays_watched_counts: [
                    { start_date: '2026-01-01', count: 500 },
                    { start_date: '2025-01-01', count: 99999 },
                    { start_date: '2026-02-01', count: -1 },
                    { start_date: '2026-03-01', count: '9999' as unknown as number }
                ]
            },
            [single],
            'osu'
        );
        expect(data.replayViews).toBe(500);
        expect(data.club?.id).toBe('replay');
        expect(data.club?.evidenceCount).toBe(1);
        expect(
            summarize({ id: 1, username: 'Test' }, [single], 'osu').club?.matches.some(
                (c) => c.id === 'replay'
            )
        ).toBe(false);
        expect(
            summarize(
                {
                    id: 1,
                    username: 'Test',
                    replays_watched_counts: [{ start_date: '2026-01-01', count: 50000 }]
                },
                [],
                'osu'
            ).club
        ).toBeNull();
    });

    it('supports custom year option and formats mods cleanly', () => {
        const res = summarize(
            {
                id: 1,
                username: 'Player',
                monthly_playcounts: [{ start_date: '2025-05-01', count: 77 }]
            },
            [score(1, '2025-05-01T00:00:00Z', 250)],
            'osu',
            { year: 2025 }
        );
        expect(res.year).toBe(2025);
        expect(res.playcount).toBe(77);
        expect(res.sampleCount).toBe(1);
        expect(formatMods(['HR', 'HD'])).toBe('HD, HR');
    });
});
