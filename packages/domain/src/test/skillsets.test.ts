import { describe, expect, it } from 'vitest';
import type { GameMode } from '@osu-wrapped/contracts';
import { skillsetCoverage, skillsetLabel, skillsetSummary, summarize } from '../index.js';

const score = (id = 10, set = 1) => ({
    id,
    ended_at: '2026-05-01T00:00:00Z',
    beatmap: { id, beatmapset_id: set }
});

describe('skillsets', () => {
    it('formats skillset labels cleanly', () => {
        expect(skillsetLabel('alt')).toBe('Alt');
        expect(skillsetLabel('speedjack')).toBe('Speedjacks');
        expect(skillsetLabel('wristjack')).toBe('Wristjacks');
        expect(skillsetLabel('stream_stamina')).toBe('Stream Stamina');
    });

    it('uses all selected scores for percentages, deduplicates tags, and reports incomplete coverage', () => {
        const scores = [
            {
                wrappedSkillsets: {
                    status: 'ready' as const,
                    mode: 'osu' as GameMode,
                    names: ['skillset/jumps', 'skillset/jumps', 'skillset/streams', 'ordinary']
                }
            },
            { wrappedSkillsets: { status: 'ready' as const, mode: 'osu' as GameMode, names: [] } },
            {
                wrappedSkillsets: {
                    status: 'ready' as const,
                    mode: 'mania' as GameMode,
                    names: ['skillset/tech']
                }
            },
            {}
        ];
        const stats = skillsetSummary(scores, 'osu');
        expect(stats.checked).toBe(2);
        expect(stats.tagged).toBe(1);
        expect(stats.status).toBe('partial');
        expect(stats.rows[0].percentage).toBe(25);
        expect(stats.rows[0].count).toBe(1);
        expect(skillsetCoverage(stats)).toContain('1 of 4 selected scores');
        expect(skillsetSummary([{}]).rows).toHaveLength(0);
    });

    it('tracks unavailable final scores without treating them as checked', () => {
        const stats = skillsetSummary(
            [
                {
                    ...score(1),
                    wrappedSkillsets: {
                        status: 'ready' as const,
                        mode: 'osu' as GameMode,
                        names: ['skillset/jumps']
                    }
                },
                {
                    ...score(2),
                    wrappedSkillsets: {
                        status: 'unavailable' as const,
                        mode: 'osu' as GameMode,
                        names: [],
                        final: true
                    }
                }
            ],
            'osu'
        );
        expect(stats.checked).toBe(1);
        expect(stats.unavailable).toBe(1);
        expect(stats.tagged).toBe(1);
        expect(stats.rows[0].percentage).toBe(50);
    });

    it('groups repeat scores per difficulty and filters/deduplicates inside summarize', () => {
        const tagged = (id: number, names: string[]) => ({
            beatmap: { id, version: 'Extra' },
            beatmapset: { id: 77, title: 'Song <one>', artist: 'Artist', creator: 'Mapper' },
            wrappedSkillsets: { status: 'ready' as const, mode: 'mania' as GameMode, names }
        });
        const stats = skillsetSummary(
            [
                tagged(9, ['skillset/tech', 'skillset/tech']),
                tagged(9, ['skillset/tech']),
                tagged(10, ['skillset/streams']),
                {
                    ...tagged(11, ['skillset/tech']),
                    wrappedSkillsets: {
                        status: 'ready' as const,
                        mode: 'osu' as GameMode,
                        names: ['skillset/tech']
                    }
                }
            ],
            'mania'
        );
        const row = stats.rows.find((r) => r.tag === 'skillset/tech');
        expect(row?.count).toBe(2);
        expect(row?.maps).toHaveLength(1);
        expect(row?.maps[0].count).toBe(2);

        const baseTagged = {
            ...score(),
            pp: 100,
            wrappedSkillsets: {
                status: 'ready' as const,
                mode: 'osu' as GameMode,
                names: ['skillset/jumps']
            }
        };
        const summaryResult = summarize(
            {},
            [baseTagged, baseTagged, { ...baseTagged, id: 20, ended_at: '2025-01-01' }],
            'osu'
        );
        expect(summaryResult.skillsets.total).toBe(1);
        expect(summaryResult.skillsets.rows[0].count).toBe(1);

        const fortyScores = Array.from({ length: 40 }, (_, i) => ({
            ...score(i + 1),
            pp: i === 39 ? null : 100 - i,
            passed: true,
            accuracy: 0.99,
            wrappedSkillsets: {
                status: 'ready' as const,
                mode: 'osu' as GameMode,
                names: ['skillset/jumps']
            },
            beatmap: { id: i + 1 },
            beatmapset: { id: 1, title: 'Song' }
        }));
        const fortySummary = summarize({}, fortyScores, 'osu');
        expect(fortySummary.top).toHaveLength(25);
        expect(fortySummary.skillsets.rows[0].maps).toHaveLength(40);
        expect(fortySummary.skillsets.rows[0].count).toBe(40);
    });
});
