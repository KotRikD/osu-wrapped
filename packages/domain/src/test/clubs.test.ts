import { describe, expect, it } from 'vitest';
import type { GameMode, MonthActivity, OsuMod } from '@osu-wrapped/contracts';
import {
    CLUBS,
    CLUB_COLORS,
    CLUB_LEGEND_ORDER,
    CLUB_ORDER,
    CLUB_RULES_VERSION,
    CLUB_SIGNALS,
    assignClub,
    assignClubs,
    isChokeScore,
    scoreClient
} from '../index.js';

const mixed = (i: number): OsuMod[] => [['HD'], ['HR'], ['DT'], ['EZ'], ['HT']][i % 5];

const sample = (mods: OsuMod[] | ((i: number) => OsuMod[]) = mixed, accuracy = 0.97) =>
    Array.from({ length: 20 }, (_, i) => ({
        id: i + 1,
        mods: typeof mods === 'function' ? mods(i) : mods,
        accuracy,
        passed: true,
        pp: 200 - i,
        beatmapset: { id: i + 1, user_id: (i % 8) + 1, artist: 'Artist ' + (i % 8) }
    }));

type SampleRow = ReturnType<typeof sample>[number] & Record<string, unknown>;

const decorate = (
    rows: SampleRow[],
    extra: Record<string, unknown> | ((row: SampleRow, i: number) => Record<string, unknown>)
) => rows.map((row, i) => ({ ...row, ...(typeof extra === 'function' ? extra(row, i) : extra) }));

const maps = (year: number, accuracy = 0.97) =>
    sample(mixed, accuracy).map((s) => ({
        ...s,
        beatmapset: { ...s.beatmapset, ranked_date: year + '-01-01T00:00:00Z' }
    }));

const diverse = () =>
    sample().map((s, i) => ({
        ...s,
        beatmapset: { ...s.beatmapset, user_id: i + 1, artist: 'Artist ' + i }
    }));

const loyal = () => sample().map((s) => ({ ...s, beatmapset: { ...s.beatmapset, user_id: 1 } }));

const regular: MonthActivity[] = Array.from({ length: 12 }, (_, month) => ({
    month,
    available: true,
    count: 5000
}));

const makeMonth = (count: number, available = true, month = 0): MonthActivity => ({
    month,
    available,
    count
});

const crowd = () =>
    maps(2026).map((s, i) =>
        i < 16 ? s : { ...s, beatmapset: { ...s.beatmapset, ranked_date: '2020-01-01T00:00:00Z' } }
    );

const catalogue = Array.from({ length: 16 }, (_, i) => ({ id: i + 1 }));

const oneMap = () =>
    sample().map((row, i) => ({
        ...row,
        beatmap: { id: i + 1 },
        beatmapset: { ...row.beatmapset, id: 1, user_id: 1, artist: 'Artist ' + i }
    }));

describe('clubs', () => {
    it('exports expected rules version, 27 clubs, unique colors, and deterministic order', () => {
        expect(CLUB_RULES_VERSION).toBe('2026-v29');
        expect(Object.keys(CLUBS)).toHaveLength(27);
        expect(CLUB_ORDER).toEqual(Object.keys(CLUBS));
        expect(CLUB_ORDER[0]).toBe('overdrive');
        expect(CLUB_LEGEND_ORDER).toHaveLength(27);
        expect(new Set(CLUB_LEGEND_ORDER).size).toBe(27);
        expect(CLUB_LEGEND_ORDER.slice(0, 7)).toEqual([
            'timecapsule',
            'class2026',
            'crowdfavorites',
            'choke',
            'precision',
            'closeenough',
            'wanderer'
        ]);
        expect(CLUB_LEGEND_ORDER.indexOf('artistloyalist')).toBeLessThan(
            CLUB_LEGEND_ORDER.indexOf('overdrive')
        );
        expect(CLUB_LEGEND_ORDER.at(-1)).toBe('allrounder');
        expect(new Set(Object.values(CLUB_COLORS)).size).toBe(27);
        expect(Object.keys(CLUB_SIGNALS)).toHaveLength(27);
    });

    it('allows all twenty-seven clubs to be primary based on signal strength', () => {
        const fixture: Record<string, Parameters<typeof assignClub>> = {
            slowtempo: [sample((i) => (i === 19 ? [] : [i % 2 ? 'HT' : 'DC']))],
            moddedonly: [
                sample((i) => [['HD'], ['HR'], ['DT'], ['EZ'], ['HT']][i % 5]).map((row) => ({
                    ...row,
                    beatmapset: {}
                }))
            ],
            shortmaps: [
                sample((i) => (i % 2 ? [] : ['HT'])).map((row) => ({
                    ...row,
                    beatmap: { total_length: 60 }
                }))
            ],
            longmaps: [
                sample((i) => (i % 2 ? [] : ['HT'])).map((row) => ({
                    ...row,
                    beatmap: { total_length: 300 }
                }))
            ],
            onemap: [oneMap()],
            replay: [sample(['HT']), 'osu', [], { replayViews: 50000, replayMonths: 6 }],
            choke: [decorate(sample(['HT']), { statistics: { miss: 1 } })],
            oneshot: [sample((i) => (i === 19 ? [] : ['PF']))],
            overdrive: [sample((i) => (i === 19 ? [] : ['DT']))],
            hardmode: [sample((i) => (i === 19 ? [] : ['HR']))],
            afterdark: [sample((i) => (i === 19 ? [] : ['HD']))],
            nomod: [sample([])],
            easy: [sample((i) => (i === 19 ? [] : ['EZ']))],
            safetynet: [sample((i) => (i === 19 ? [] : ['NF']))],
            precision: [sample(mixed, 1)],
            closeenough: [sample(mixed, 0.7)],
            repeat: [sample(), 'osu', regular],
            quality: [
                sample(),
                'osu',
                Array.from({ length: 6 }, (_, i) => makeMonth(i === 0 ? 1 : 0, true, i))
            ],
            artistloyalist: [
                sample().map((row) => ({
                    ...row,
                    beatmapset: { ...row.beatmapset, artist: 'Favorite artist' }
                }))
            ],
            loyalist: [loyal()],
            wanderer: [diverse()],
            timecapsule: [maps(2016)],
            class2026: [maps(2026)],
            crowdfavorites: [crowd(), 'osu', [], { popularBeatmapsets: catalogue }],
            stable: [decorate(sample(['HT']), { legacy_score_id: 123 })],
            lazer: [
                decorate(sample(['HT']), {
                    legacy_score_id: null,
                    type: 'solo_score',
                    build_id: 456
                })
            ],
            allrounder: [sample()]
        };

        for (const [id, args] of Object.entries(fixture)) {
            const result = assignClub(...args);
            expect(result?.id, id).toBe(id);
            expect(Number.isFinite(result?.strength)).toBe(true);
            expect(result?.secondary?.id).not.toBe(id);
            expect(assignClubs(...args)).toEqual(result);
        }
    });

    it('allows all twenty-seven clubs to be secondary when a stronger signal qualifies', () => {
        const cases: Record<string, Parameters<typeof assignClub>> = {
            moddedonly: [sample(mixed, 1).map((row) => ({ ...row, beatmapset: {} }))],
            shortmaps: [
                sample((i) => (i % 2 ? [] : ['HT']), 1).map((row) => ({
                    ...row,
                    beatmap: { total_length: 60 }
                }))
            ],
            longmaps: [
                sample((i) => (i % 2 ? [] : ['HT']), 1).map((row) => ({
                    ...row,
                    beatmap: { total_length: 300 }
                }))
            ],
            onemap: [oneMap().map((row) => ({ ...row, accuracy: 1 }))],
            replay: [sample(mixed, 1), 'osu', [], { replayViews: 50000, replayMonths: 6 }],
            choke: [
                decorate(sample(['HT'], 1), (_, i) => ({ statistics: { miss: i < 12 ? 1 : 0 } }))
            ]
        };

        for (const [id, mod] of Object.entries({
            slowtempo: 'HT',
            oneshot: 'SD',
            overdrive: 'DT',
            hardmode: 'HR',
            afterdark: 'HD',
            nomod: 'NM',
            easy: 'EZ',
            safetynet: 'NF'
        })) {
            cases[id] = [sample((i) => (i < 16 ? [mod] : []), 1)];
        }
        cases.precision = [maps(2016, 0.995)];
        cases.closeenough = [maps(2016, 0.85)];
        cases.repeat = [sample(mixed, 1), 'osu', regular];
        cases.quality = [sample(['MU']), 'osu', [makeMonth(50)]];
        cases.loyalist = [loyal().map((s) => ({ ...s, accuracy: 1 }))];
        cases.artistloyalist = [
            sample(mixed, 1).map((row) => ({
                ...row,
                beatmapset: { ...row.beatmapset, artist: 'Favorite artist' }
            }))
        ];
        cases.wanderer = [diverse().map((s) => ({ ...s, accuracy: 1 }))];
        cases.timecapsule = [
            maps(2016, 1).map((row, i) =>
                i < 14
                    ? row
                    : { ...row, beatmapset: { ...row.beatmapset, ranked_date: '2020-01-01' } }
            )
        ];
        cases.class2026 = [
            maps(2026, 1).map((row, i) =>
                i < 14
                    ? row
                    : { ...row, beatmapset: { ...row.beatmapset, ranked_date: '2020-01-01' } }
            )
        ];
        cases.crowdfavorites = [
            crowd().map((s) => ({ ...s, accuracy: 1 })),
            'osu',
            [],
            { popularBeatmapsets: catalogue }
        ];
        cases.stable = [
            decorate(
                maps(2016).map((row) => ({ ...row, mods: ['HT'] })),
                { legacy_score_id: 123 }
            )
        ];
        cases.lazer = [
            decorate(
                maps(2016).map((row) => ({ ...row, mods: ['HT'] })),
                { legacy_score_id: null, type: 'solo_score' }
            )
        ];
        cases.allrounder = [maps(2016)];

        for (const [id, args] of Object.entries(cases)) {
            expect(assignClub(...args)?.secondary?.id, id).toBe(id);
        }
    });

    it('keeps thresholds, mode restrictions, CL exclusion, deterministic ties, and client detection intact', () => {
        const modPref = assignClub(decorate(sample(['HR']), { legacy_score_id: 123 }), 'osu', [
            makeMonth(50)
        ]);
        expect(modPref?.id).toBe('stable');
        expect(modPref?.secondary?.id).toBe('moddedonly');
        expect(modPref?.matches.some((row) => row.id === 'hardmode')).toBe(true);
        expect(modPref?.matches.some((row) => row.id === 'quality')).toBe(true);

        expect(assignClub([])).toBeNull();
        expect(assignClub(sample(['CL']).slice(0, 1))?.matches.some((r) => r.id === 'nomod')).toBe(
            true
        );
        expect(assignClub(sample(['HR']), 'mania')?.matches.some((r) => r.id === 'hardmode')).toBe(
            false
        );
        expect(assignClub(sample(['SO']), 'mania')?.matches.some((r) => r.id === 'safetynet')).toBe(
            false
        );
        expect(
            assignClub(sample(mixed, 0.8).slice(0, 9))?.matches.some((r) => r.id === 'closeenough')
        ).toBe(true);
        expect(
            assignClub(sample(mixed, 0.95), 'fruits')?.matches.some((r) => r.id === 'closeenough')
        ).toBe(false);
        expect(
            assignClub(sample(mixed, 0.949), 'fruits')?.matches.some((r) => r.id === 'closeenough')
        ).toBe(true);
        expect(
            assignClub(sample(), 'osu', [makeMonth(50, false)])?.matches.some(
                (r) => r.id === 'quality'
            )
        ).toBe(false);
        expect(
            assignClub(sample(), 'osu', [makeMonth(0, true)])?.matches.some(
                (r) => r.id === 'quality'
            )
        ).toBe(false);

        const tieRows = sample((i) => (i < 16 ? ['HR', 'HD'] : ['HD']));
        const tieResult = assignClub(tieRows);
        expect(tieResult?.id).toBe('moddedonly');
        expect(tieResult?.secondary?.id).toBe('afterdark');
        expect(tieResult?.matches.some((r) => r.id === 'hardmode')).toBe(true);
        expect(tieResult).toEqual(assignClub(tieRows));
        expect(tieResult?.matches.map((r) => r.id)).toEqual(
            assignClub([...tieRows].reverse())?.matches.map((r) => r.id)
        );

        expect(scoreClient({ mods: ['CL'] })).toBeNull();
        expect(scoreClient({ legacy_score_id: null })).toBeNull();
        expect(scoreClient({ legacy_score_id: 123 })).toBe('stable');
        expect(scoreClient({ legacy_score_id: null, type: 'solo_score' })).toBe('lazer');
        const missingClient = decorate(sample(), { legacy_score_id: 123 }) as Array<
            Record<string, unknown>
        >;
        delete missingClient[0].legacy_score_id;
        expect(
            assignClub(missingClient as SampleRow[])?.matches.some((r) => r.id === 'stable')
        ).toBe(false);
    });

    it('enforces evidence weights, small-sample provisional flag, activity scales, and exact map/length/choke/mod rules', () => {
        const small = assignClub(sample(['HR']).slice(0, 1));
        const large = assignClub(sample(['HR']));
        expect(small?.id).toBe('moddedonly');
        expect(small?.strength).toBeLessThan(large?.strength ?? 0);
        expect(large?.strength).toBe(60);
        expect(small?.provisional).toBe(true);
        expect(large?.provisional).toBe(false);
        expect(small?.evidenceCount).toBe(1);

        const accRows = sample(mixed, 1);
        accRows.slice(10).forEach((r) => {
            r.passed = false;
        });
        const accMatch = assignClub(accRows)?.matches.find((r) => r.id === 'precision');
        expect(accMatch?.evidenceCount).toBe(10);
        expect(accMatch?.evidenceWeight).toBe(0.75);

        const oneMonth = assignClub(sample(), 'osu', [makeMonth(50)])?.matches.find(
            (r) => r.id === 'quality'
        );
        const sixMonths = assignClub(
            sample(),
            'osu',
            Array.from({ length: 6 }, (_, i) => makeMonth(8, true, i))
        )?.matches.find((r) => r.id === 'quality');
        expect(sixMonths?.evidenceWeight).toBeGreaterThan(oneMonth?.evidenceWeight ?? 0);

        expect(isChokeScore({ passed: true, statistics: { miss: 1 } }, 'mania')).toBe(true);
        expect(isChokeScore({ passed: true, statistics: { count_miss: 1 } })).toBe(true);
        expect(isChokeScore({ passed: true, statistics: { miss: 0, large_tick_miss: 1 } })).toBe(
            true
        );
        expect(isChokeScore({ passed: true, statistics: { miss: 0, combo_break: 1 } })).toBe(true);
        expect(
            isChokeScore({ passed: true, statistics: { miss: 0, large_tick_miss: 1 } }, 'mania')
        ).toBe(false);
        expect(isChokeScore({ passed: false, statistics: { miss: 1 } })).toBe(false);

        const lengthMatch = (
            lengths: Array<number | null | undefined>,
            id: string,
            mods: OsuMod[] = []
        ) =>
            assignClub(
                lengths.map((length, i) => ({
                    ...sample()[i],
                    mods,
                    beatmap: { total_length: length as number }
                }))
            )?.matches.find((r) => r.id === id);

        expect(lengthMatch([90, 90, 90, 180, 180], 'shortmaps')?.baseStrength).toBe(55);
        expect(lengthMatch([210, 210, 210, 180, 180], 'longmaps')?.baseStrength).toBe(55);
        expect(lengthMatch(Array(5).fill(135), 'shortmaps', ['DT'])).toBeDefined();
        expect(lengthMatch(Array(5).fill(157.5), 'longmaps', ['HT'])).toBeDefined();
        expect(
            lengthMatch(Array(5).fill(180), 'shortmaps', [
                { acronym: 'DT', settings: { speed_change: 2 } }
            ])
        ).toBeDefined();
        expect(lengthMatch([90, 90, null, undefined, NaN], 'shortmaps')).toBeUndefined();
        expect(lengthMatch(Array(5).fill(90), 'shortmaps', ['WU'])).toBeUndefined();

        for (const mode of ['osu', 'taiko', 'fruits', 'mania'] as GameMode[]) {
            const acRows = sample((i) => {
                if (i < 4) return ['AC', 'SD'];
                return i < 8 ? ['AC'] : ['HT'];
            });
            const acMatch = assignClub(acRows, mode)?.matches.find((r) => r.id === 'oneshot');
            expect(acMatch?.reason).toMatch(/8 of 20/);
            expect(acMatch?.reason).toMatch(/AC/);
        }

        const fiRows = sample((i) => {
            if (i < 5) return ['FI', 'HD'];
            return i < 10 ? ['FI'] : ['HT'];
        });
        expect(assignClub(fiRows, 'mania')?.matches.some((r) => r.id === 'afterdark')).toBe(true);
        expect(assignClub(fiRows, 'osu')?.matches.some((r) => r.id === 'afterdark')).toBe(false);

        const coRows = sample((i) => {
            if (i < 5) return ['CO', 'FI'];
            return i < 10 ? ['CO'] : [];
        });
        expect(
            assignClub(coRows, 'mania')?.matches.find((r) => r.id === 'afterdark')?.baseStrength
        ).toBe(40);
        expect(assignClub(coRows, 'osu')?.matches.some((r) => r.id === 'afterdark')).toBe(false);

        const replaySignal = (views: number | null, replayMonths = 6) =>
            assignClub(sample(['HT']), 'osu', [], {
                replayViews: views,
                replayMonths
            })?.matches.find((c) => c.id === 'replay');
        expect(replaySignal(499)).toBeUndefined();
        expect(replaySignal(500)?.baseStrength).toBe(55);
        expect(replaySignal(5000)?.baseStrength).toBe(67.5);
        expect(replaySignal(50000)?.baseStrength).toBe(80);
        expect(replaySignal(500000)?.baseStrength).toBe(80);
    });

    it('respects custom year parameter for class2026 matching and reasons', () => {
        const res = assignClub(maps(2025), 'osu', [], { year: 2025 });
        const match = res?.matches.find((r) => r.id === 'class2026');
        expect(match).toBeDefined();
        expect(match?.reason).toContain('2025');
    });
});
