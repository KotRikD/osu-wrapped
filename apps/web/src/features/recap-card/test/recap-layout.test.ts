import { loadDemoReview } from '@/entities/wrapped-review';
import {
    computeArtistCreditFontSize,
    computeLandscapeCanvasHeight,
    computePortraitCanvasHeight,
    renderLandscapeRecap,
    renderPortraitRecap,
    resolveRecapAssetsPolicy,
    resolveRecapVariant
} from '@/features/recap-card';
import {
    buildBlueskyShareUrl,
    buildDefaultShareMessage,
    buildRecapFilename,
    buildReviewJsonFilename,
    buildTwitterShareUrl
} from '@/features/recap-share';
import { afterEach, describe, expect, it } from 'vitest';
import type { WrappedReview } from '@osu-wrapped/contracts';

function makeCanvasHarness() {
    const labels: string[] = [];
    const strokes: number[] = [];
    const drawn: unknown[] = [];

    const ctx = new Proxy(
        {
            font: '',
            fillStyle: '',
            strokeStyle: '',
            lineWidth: 1,
            textAlign: 'left',
            textBaseline: 'alphabetic',
            createRadialGradient: () => ({ addColorStop() {} }),
            measureText: function (value: string) {
                const pxToken = this.font.split(/\s+/).find((token) => token.endsWith('px'));
                const pxSize = pxToken ? Number.parseFloat(pxToken.slice(0, -2)) : Number.NaN;
                const charWidth = Number.isFinite(pxSize) ? pxSize * 0.5 : 6;
                const width = String(value).length * charWidth;
                return {
                    width,
                    actualBoundingBoxLeft: 0,
                    actualBoundingBoxRight: width,
                    actualBoundingBoxAscent: 18,
                    actualBoundingBoxDescent: 4
                };
            },
            fillText: (value: string) => {
                labels.push(String(value));
            },
            stroke: () => {
                strokes.push(1);
            },
            drawImage: (img: unknown) => {
                drawn.push(img);
            }
        },
        {
            get(target, key) {
                if (key in target) {
                    return target[key as keyof typeof target];
                }
                return () => {};
            },
            set(target, key, value) {
                (target as Record<string | symbol, unknown>)[key] = value;
                return true;
            }
        }
    );

    const canvas = {
        width: 0,
        height: 0,
        getContext: () => ctx
    } as unknown as HTMLCanvasElement;

    return { canvas, labels, strokes, drawn };
}

function makeRichReview(overrides: Partial<WrappedReview> = {}): WrappedReview {
    const demo = loadDemoReview('osu');
    return {
        ...demo,
        demo: false,
        user: {
            id: 1,
            username: 'Player',
            avatar: 'https://a.ppy.sh/1',
            country: 'US',
            pp: 6000,
            rank: 1500
        },
        accuracy: 99.14,
        playcount: 5729,
        combo: 1715,
        medals: 14,
        replayViews: 35,
        months: [{ month: 1, available: true, count: 1203 }],
        favoriteMod: { mods: ['HR'], count: 23, total: 29 },
        top: [
            {
                id: 9001,
                bpm: 180,
                replayAvailable: true,
                beatmapId: 5001,
                previewUrl: 'https://b.ppy.sh/preview/5001.mp3',
                title: 'Cherry Pop',
                artist: 'Kano',
                version: 'Hard',
                creator: 'Sotarks',
                cover: 'https://assets.ppy.sh/beatmaps/5001/covers/cover@2x.jpg',
                pp: 399,
                accuracy: 99.55,
                combo: 1000,
                fullCombo: true,
                rank: 'SH',
                mods: 'HD, HR',
                date: '2026-08-09T00:00:00.000Z'
            }
        ],
        mappers: [{ name: 'Sotarks', userId: 2, count: 4 }],
        artists: [
            {
                name: 'Kano',
                cover: 'https://assets.ppy.sh/beatmaps/5001/covers/cover@2x.jpg',
                count: 3
            }
        ],
        club: {
            id: 'wanderer',
            baseStrength: 80,
            evidenceCount: 29,
            evidenceWeight: 1,
            strength: 80,
            reason: 'Primary reason',
            support: 1,
            total: 29,
            provisional: false,
            sampleNote: null,
            secondary: {
                id: 'precision',
                baseStrength: 75,
                evidenceCount: 29,
                evidenceWeight: 1,
                strength: 75,
                reason: 'Secondary reason',
                support: 1
            },
            matches: []
        },
        rarestMedal: {
            id: 42,
            name: 'Efflorescence',
            image: 'https://assets.ppy.sh/medals/web/osu-combo-500.png',
            rarityPercent: 7.27685,
            earnedAt: '2026-07-07T00:00:00.000Z'
        },
        rarestMedalStatus: 'available',
        mapping: {
            status: 'ready',
            genreCount: 2,
            created: 2,
            ranked: 0,
            totalPlays: 424,
            mostPopular: {
                id: 777,
                title: 'My upload',
                artist: 'Artist',
                plays: 317,
                cover: 'https://assets.ppy.sh/beatmaps/777/covers/cover@2x.jpg',
                previewUrl: null
            }
        },
        sampleCount: 29,
        passedCount: 29,
        ...overrides
    };
}

describe('recap layout policy and asset resolution', () => {
    it('selects standard vs mapping-only variants and computes heights accurately', () => {
        const standard = makeRichReview();
        expect(resolveRecapVariant(standard, 'portrait')).toBe('portrait');
        expect(resolveRecapVariant(standard, 'landscape')).toBe('landscape');
        expect(computePortraitCanvasHeight(standard)).toBeGreaterThan(2434);
        expect(computeLandscapeCanvasHeight(standard)).toBeGreaterThan(1000);

        const mappingOnlyReview = makeRichReview({
            sampleCount: 0,
            top: [],
            mappers: [],
            artists: [],
            club: null
        });
        expect(resolveRecapVariant(mappingOnlyReview, 'portrait')).toBe('mapping-only-portrait');
        expect(resolveRecapVariant(mappingOnlyReview, 'landscape')).toBe('mapping-only-landscape');
        expect(computePortraitCanvasHeight(mappingOnlyReview)).toBe(1022);
        expect(computeLandscapeCanvasHeight(mappingOnlyReview)).toBe(1000);
    });

    it('never produces /api/* or external osu! URLs in Demo recap asset policy', () => {
        const demo = loadDemoReview('osu');
        const policy = resolveRecapAssetsPolicy(demo);
        const serialized = JSON.stringify(policy);

        expect(serialized).not.toContain('/api/');
        expect(serialized).not.toContain('assets.ppy.sh');
        expect(serialized).not.toContain('a.ppy.sh');
        expect(serialized).not.toContain('b.ppy.sh');
    });

    it('scales credit footer text to stay on a single line within maxWidth', () => {
        const size = computeArtistCreditFontSize(
            (text, fontSize) => text.length * fontSize * 0.65,
            'Ranked by selected score count, not yearly attempts. Artist images: TheAudioDB, with beatmap artwork as a fallback.',
            900,
            { initialSize: 17, minSize: 10 }
        );
        expect(size).toBeLessThan(17);
        expect(size).toBeGreaterThanOrEqual(10);
    });
});

describe('portrait and landscape canvas recap rendering', () => {
    const previousPath2D = globalThis.Path2D;

    afterEach(() => {
        globalThis.Path2D = previousPath2D;
    });

    it('renders portrait recap with primary + secondary club divider, top play, mod, and production domain', async () => {
        globalThis.Path2D = class {} as unknown as typeof Path2D;
        const { canvas, labels, drawn } = makeCanvasHarness();
        const picture = { naturalWidth: 200, naturalHeight: 100 } as HTMLImageElement;
        const review = makeRichReview();

        await renderPortraitRecap(canvas, review, {
            loadAssets: async () => ({
                avatar: picture,
                covers: [picture],
                mapperAvatars: [picture],
                artistAvatars: [picture],
                medalArt: picture,
                modArt: [picture],
                mappingCover: picture
            })
        });

        expect(canvas.width).toBe(1200);
        expect(canvas.height).toBeGreaterThan(2434);
        expect(labels).toContain('wrapped.kotworks.cyou');
        expect(labels).toContain('YOUR PLAYSTYLE CLUB');
        expect(labels).toContain('SECONDARY ARCHETYPE');
        expect(labels).toContain('Secondary reason');
        expect(labels).toContain('Cherry Pop');
        expect(labels).toContain('Sotarks');
        expect(labels).toContain('Kano');
        expect(drawn.length).toBeGreaterThanOrEqual(6);
    });

    it('renders mapping-only portrait recap without score-based placeholders', async () => {
        globalThis.Path2D = class {} as unknown as typeof Path2D;
        const { canvas, labels } = makeCanvasHarness();
        const review = makeRichReview({
            sampleCount: 0,
            top: [],
            mappers: [],
            artists: [],
            club: null,
            mapping: {
                status: 'ready',
                genreCount: 1,
                created: 2,
                ranked: 0,
                totalPlays: 419,
                mostPopular: null
            }
        });

        await renderPortraitRecap(canvas, review, {
            loadAssets: async () => ({
                avatar: null,
                covers: [],
                mapperAvatars: [],
                artistAvatars: [],
                medalArt: null,
                modArt: [],
                mappingCover: null
            })
        });

        expect(canvas.width).toBe(1200);
        expect(canvas.height).toBe(1022);
        expect(labels).toContain('First Draft Society');
        expect(labels).toContain('419');
        expect(labels).not.toContain('FAVORITE MOD');
        expect(labels).not.toContain('AVERAGE ACCURACY');
    });

    it('renders landscape recap with artwork, secondary trait, grades, and mapping-only layout', async () => {
        globalThis.Path2D = class {} as unknown as typeof Path2D;
        const { canvas, labels, drawn } = makeCanvasHarness();
        const picture = { naturalWidth: 200, naturalHeight: 100 } as HTMLImageElement;
        const review = makeRichReview();

        await renderLandscapeRecap(canvas, review, {
            loadAssets: async () => ({
                avatar: picture,
                covers: [picture],
                mapperAvatars: [picture],
                artistAvatars: [picture],
                medalArt: picture,
                modArt: [picture],
                mappingCover: picture
            })
        });

        expect(canvas.width).toBe(2400);
        expect(canvas.width).toBeGreaterThan(canvas.height);
        for (const expected of [
            'AVERAGE ACCURACY',
            'Monthly profile history, all modes',
            'Dated achievements, all modes',
            'Primary reason',
            'Secondary reason',
            '399 pp',
            'S',
            '4',
            '3',
            'My upload',
            '317 all-time plays'
        ]) {
            expect(labels).toContain(expected);
        }
        expect(drawn.length).toBeGreaterThanOrEqual(7);

        labels.length = 0;
        await renderLandscapeRecap(
            canvas,
            makeRichReview({
                sampleCount: 0,
                top: [],
                mappers: [],
                artists: [],
                club: null,
                mapping: {
                    status: 'ready',
                    genreCount: 1,
                    created: 2,
                    ranked: 0,
                    totalPlays: 419,
                    mostPopular: null
                }
            }),
            {
                loadAssets: async () => ({
                    avatar: null,
                    covers: [],
                    mapperAvatars: [],
                    artistAvatars: [],
                    medalArt: null,
                    modArt: [],
                    mappingCover: null
                })
            }
        );

        expect(canvas.width).toBe(2400);
        expect(canvas.height).toBe(1000);
        expect(labels).toContain('YOUR MAPPING YEAR / ALL MODES');
        expect(labels).toContain('First Draft Society');
        expect(labels).not.toContain('YOUR TOP 5 PLAYS');
    });
});

describe('share link and message builders', () => {
    it('builds default share message with production origin or current origin and encodes Twitter/X & Bluesky links', () => {
        const defaultMsg = buildDefaultShareMessage({ year: 2026 });
        expect(defaultMsg).toContain('https://wrapped.kotworks.cyou');
        expect(defaultMsg).toContain('2026 osu! Wrapped');

        const customMsg = buildDefaultShareMessage({ year: 2026 }, 'https://example.org/ignored');
        expect(customMsg).toContain('https://example.org');
        expect(customMsg).not.toContain('/ignored');

        const edited = 'Custom wrapped message #osu';
        const twitter = new URL(buildTwitterShareUrl(edited));
        expect(twitter.origin + twitter.pathname).toBe('https://twitter.com/intent/tweet');
        expect(twitter.searchParams.get('text')).toBe(edited);

        const bsky = new URL(buildBlueskyShareUrl(edited));
        expect(bsky.origin + bsky.pathname).toBe('https://bsky.app/intent/compose');
        expect(bsky.searchParams.get('text')).toBe(edited);

        expect(buildRecapFilename({ year: 2026, mode: 'osu' }, 'portrait')).toBe(
            'osu-wrapped-2026-portrait.png'
        );
        expect(buildRecapFilename({ year: 2026, mode: 'taiko' }, 'landscape')).toBe(
            'osu-wrapped-2026-landscape.png'
        );
        expect(buildReviewJsonFilename({ year: 2026, mode: 'mania' })).toBe(
            'osu-wrapped-2026-mania.json'
        );
    });
});
