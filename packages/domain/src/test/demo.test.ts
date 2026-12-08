import { describe, expect, it } from 'vitest';
import {
    artistCover,
    beatmapThumbnail,
    createDemoPreviewPool,
    demo,
    demoArtistAsset,
    demoAsset,
    demoAudio,
    demoGlobal,
    demoMarkup,
    savedBeatmapCover
} from '../index.js';

const sampleImageManifest = {
    assets: {
        'https://assets.ppy.sh/beatmaps/320118/covers/cover@2x.jpg?1650632079':
            '/images/demo/3813b26b918374c2be835bea.jpg',
        'https://a.ppy.sh/3230571': '/images/demo/0436019963fd6924401a750c.jpg',
        'https://assets.ppy.sh/medals/web/osu-combo-500.png':
            '/images/demo/56bc03050baeef5b02ba22ef.png',
        'https://assets.ppy.sh/beatmaps/999/covers/cover@2x.jpg': '/images/demo/unavailable.svg'
    },
    artists: {
        Reol: '/images/demo/reol-portrait.jpg'
    }
};

const sampleAudioManifest = {
    assets: {
        'https://b.ppy.sh/preview/320118.mp3': '/sounds/demo/7c8cbc76afc1e510d69596d3.ogg'
    }
};

const sampleSnapshot = {
    snapshotAt: '2026-10-29T06:18:09.510Z',
    modes: {
        osu: {
            year: 2026,
            mode: 'osu',
            user: { id: 0, username: 'Demo', avatar: 'https://a.ppy.sh/0' },
            top: [{ id: 1 }],
            globalStats: { year: 2026, mode: 'osu', top: [{ scoreId: 10 }] }
        }
    }
};

describe('demo helpers', () => {
    it('clones demo and global snapshots without mutating source and strips user avatar', () => {
        const cloned = demo(sampleSnapshot, 'osu') as {
            user: { username: string; avatar?: string };
            top: unknown[];
        };
        expect(cloned.user.avatar).toBeUndefined();
        cloned.user.username = 'Mutated';
        cloned.top.length = 0;

        const fresh = demo(sampleSnapshot, 'osu') as {
            user: { username: string };
            top: unknown[];
        };
        expect(fresh.user.username).toBe('Demo');
        expect(fresh.top).toHaveLength(1);

        const global = demoGlobal(sampleSnapshot, 'osu') as { top: unknown[] };
        global.top.length = 0;
        expect((demoGlobal(sampleSnapshot, 'osu') as { top: unknown[] }).top).toHaveLength(1);
    });

    it('resolves demo image assets, proxy paths, markup, and artist portraits safely', () => {
        const cover = 'https://assets.ppy.sh/beatmaps/320118/covers/cover@2x.jpg?1650632079';
        expect(demoAsset(cover, sampleImageManifest)).toBe(
            '/images/demo/3813b26b918374c2be835bea.jpg'
        );
        expect(demoAsset('/api/cover?url=' + encodeURIComponent(cover), sampleImageManifest)).toBe(
            '/images/demo/3813b26b918374c2be835bea.jpg'
        );
        expect(demoAsset('/api/osu-wrapped/avatar?id=3230571', sampleImageManifest)).toBe(
            '/images/demo/0436019963fd6924401a750c.jpg'
        );
        expect(demoAsset('/api/medal-image?file=osu-combo-500.png', sampleImageManifest)).toBe(
            '/images/demo/56bc03050baeef5b02ba22ef.png'
        );
        expect(demoMarkup('<img src="' + cover + '"/>', sampleImageManifest, false)).toBe(
            '<img src="' + cover + '"/>'
        );
        expect(demoMarkup('<img src="' + cover + '"/>', sampleImageManifest, true)).toBe(
            '<img src="/images/demo/3813b26b918374c2be835bea.jpg"/>'
        );
        expect(demoArtistAsset({ name: 'Reol' }, sampleImageManifest)).toBe(
            '/images/demo/reol-portrait.jpg'
        );
        expect(
            demoArtistAsset(
                { name: 'Unknown', demoImage: 'https://evil.example/image.jpg' },
                sampleImageManifest
            )
        ).toBe('');
    });

    it('resolves saved beatmap covers, thumbnails, artist covers, and demo audio safely', () => {
        expect(
            savedBeatmapCover(
                'https://assets.ppy.sh/beatmaps/999/covers/cover@2x.jpg',
                sampleImageManifest
            )
        ).toBe('https://assets.ppy.sh/beatmaps/999/covers/cover@2x.jpg');
        expect(beatmapThumbnail('https://assets.ppy.sh/beatmaps/555/covers/cover@2x.jpg')).toBe(
            'https://assets.ppy.sh/beatmaps/555/covers/cover.jpg'
        );
        expect(artistCover('https://evil.example/a.jpg')).toBe('');
        expect(artistCover('https://assets.ppy.sh@evil.example/a.jpg')).toBe('');
        expect(demoAudio('https://b.ppy.sh/preview/320118.mp3', sampleAudioManifest)).toBe(
            '/sounds/demo/7c8cbc76afc1e510d69596d3.ogg'
        );
        expect(demoAudio('https://b.ppy.sh/preview/999999.mp3', sampleAudioManifest)).toBeNull();
    });

    it('preloads unique preview sources, reuses buffers, and releases them on dispose', () => {
        interface FakeAudio {
            source: string;
            preload: string;
            currentTime: number;
            loads: number;
            paused?: boolean;
            removed?: string;
            load(): void;
            pause(): void;
            removeAttribute(key: string): void;
        }
        const made: FakeAudio[] = [];
        const pool = createDemoPreviewPool(
            [
                { preview: '/a.ogg' },
                { preview: '/a.ogg' },
                { preview: null },
                { preview: '/b.ogg' }
            ],
            (source) => {
                const audio: FakeAudio = {
                    source,
                    preload: '',
                    currentTime: 12,
                    loads: 0,
                    load() {
                        this.loads++;
                    },
                    pause() {
                        this.paused = true;
                    },
                    removeAttribute(key: string) {
                        this.removed = key;
                    }
                };
                made.push(audio);
                return audio;
            }
        );

        expect(made).toHaveLength(2);
        expect(made.every((a) => a.preload === 'auto' && a.loads === 1)).toBe(true);
        expect(pool.get('/a.ogg')).toBe(made[0]);
        expect(made[0].currentTime).toBe(0);
        expect(pool.get('/live.mp3')).toBeUndefined();
        pool.dispose();
        expect(made.every((a) => a.paused && a.removed === 'src' && a.loads === 2)).toBe(true);
        expect(pool.get('/a.ogg')).toBeUndefined();
    });
});
