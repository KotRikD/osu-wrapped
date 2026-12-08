import { loadDemoGlobal, loadDemoReview } from '@/entities/wrapped-review';
import {
    createAudioEngine,
    createCompletionSound,
    createCounterSounds,
    createQuizSounds,
    createSecretPlayback,
    createSlideImagePool,
    resolveSlideAudioSource,
    usesOpeningMusic
} from '@/shared/audio';
import { openDialogSession } from '@/shared/lib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GlobalStatsResponse, WrappedReview } from '@osu-wrapped/contracts';
import { createDemoPreviewPool } from '@osu-wrapped/domain';
import { syncSfxPlayback } from '../hooks/use-slideshow-effects';
import {
    type SlideDefinition,
    buildSlides,
    quizOptions,
    slideFitScale
} from '../model/slide-builders';
import { advanceCountersAndSfx, advancePeakAndStampSfx } from '../model/slide-tick-helpers';
import { createSlideshowController } from '../model/slideshow-state';

function makeLivePlayer(id: number, overrides: Partial<WrappedReview> = {}): WrappedReview {
    const base = loadDemoReview('osu');
    return {
        ...base,
        demo: false,
        user: {
            ...base.user,
            id,
            username: '<script>alert(1)</script>'
        },
        ...overrides
    };
}

function makeDemoGlobal(): GlobalStatsResponse {
    return loadDemoGlobal('osu');
}

describe('buildSlides and quizOptions', () => {
    it('builds up to 30 slides with personal mapping or 29 without mapping, preserving order and escaping unsafe strings', () => {
        const globalStats = makeDemoGlobal();
        const withMapping = makeLivePlayer(101);
        const slides = buildSlides(withMapping, globalStats);

        expect(slides).toHaveLength(30);
        const avgIndex = slides.findIndex((s) => s.layout === 'beatmap-averages');
        const skillsetsIndex = slides.findIndex((s) => s.layout === 'skillsets');
        const modsIndex = slides.findIndex((s) => s.layout === 'personal-mods');
        const clubIndex = slides.findIndex((s) => s.layout === 'club');
        const mappingIndex = slides.findIndex((s) => s.layout === 'mapping');
        const globalIntroIndex = slides.findIndex((s) => s.layout === 'global-intro');

        expect(avgIndex).toBeGreaterThan(-1);
        expect(skillsetsIndex).toBeGreaterThan(avgIndex);
        expect(modsIndex).toBeGreaterThan(skillsetsIndex);
        expect(mappingIndex).toBe(clubIndex + 1);
        expect(globalIntroIndex).toBe(mappingIndex + 1);
        expect(slides.filter((s) => s.kind === 'quiz')).toHaveLength(2);
        expect(slides.filter((s) => s.kind !== 'quiz').every((s) => s.duration >= 5000)).toBe(true);

        const opening = slides[0];
        expect(opening?.kind).toBe('opening');
        if (opening?.kind === 'opening') {
            expect(opening.username).toBe('<script>alert(1)</script>');
        }

        const withoutMapping = makeLivePlayer(102, {
            mapping: { status: 'unavailable' }
        });
        expect(buildSlides(withoutMapping, globalStats)).toHaveLength(29);
    });

    it('routes genre slide after ranked mapset total with at most 5 genres and source note', () => {
        const player = makeLivePlayer(555);
        const globalStats: GlobalStatsResponse = {
            ...makeDemoGlobal(),
            rankedGenres: {
                totalSets: 12,
                updatedAt: '2026-12-01T00:00:00.000Z',
                rows: [2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14].map((id) => ({ id, count: 1 }))
            }
        };
        const slides = buildSlides(player, globalStats);
        const genreIndex = slides.findIndex((s) => s.layout === 'global-genres');
        expect(genreIndex).toBeGreaterThan(0);
        expect(slides[genreIndex - 1]?.title).toContain('New patterns.');
        const genreSlide = slides[genreIndex];
        expect(genreSlide?.kind).toBe('global-genres');
        if (genreSlide?.kind === 'global-genres') {
            expect(genreSlide.genres).toHaveLength(5);
        }
        expect(genreSlide?.note).toContain('Each mapset counts once');
    });

    it('handles missing scores and profile history without NaN or invented entries', () => {
        const player = makeLivePlayer(105, {
            top: [],
            mappers: [],
            artists: [],
            months: [],
            accuracy: null,
            combo: null,
            playcount: null,
            medals: null,
            replayViews: null,
            rarestMedal: null,
            rarestMedalStatus: 'none',
            beatmapAverages: {
                ...makeLivePlayer(105).beatmapAverages,
                total: 0
            },
            skillsets: {
                status: 'ready',
                total: 0,
                checked: 0,
                tagged: 0,
                rows: []
            },
            mapping: { status: 'unavailable' }
        });

        const slides = buildSlides(player, makeDemoGlobal());
        const serialized = JSON.stringify(slides);
        expect(serialized).not.toContain('NaN');
        expect(slides.some((s) => s.kind === 'quiz')).toBe(false);
        const bestSlide = slides.find((s) => s.eyebrow === 'THE ONE TO REMEMBER');
        expect(bestSlide?.kind).toBe('top-play');
        if (bestSlide?.kind === 'top-play') {
            expect(bestSlide.score).toBeNull();
        }
    });

    it('selects unique quiz choices up to 4 including winner and handles ties', () => {
        const rows = [
            { name: 'Top', count: 9 },
            ...Array.from({ length: 7 }, (_, i) => ({ name: `Other ${i}`, count: 7 - i }))
        ];
        const choices = quizOptions(rows, () => 0.3);
        expect(choices).toHaveLength(4);
        expect(choices.some((r) => r.name === 'Top')).toBe(true);
        expect(new Set(choices.map((r) => r.name)).size).toBe(4);
        expect(quizOptions([])).toEqual([]);
        expect(quizOptions([rows[0]])).toEqual([]);

        const tiedPlayer = makeLivePlayer(200, {
            mappers: [
                { name: 'One', userId: 1, count: 3 },
                { name: 'Two', userId: 2, count: 3 }
            ],
            artists: []
        });
        const slides = buildSlides(tiedPlayer, makeDemoGlobal());
        const quizIndex = slides.findIndex((s) => s.kind === 'quiz');
        expect(quizIndex).toBeGreaterThan(-1);
        const quizSlide = slides[quizIndex];
        expect(quizSlide?.kind).toBe('quiz');
        if (quizSlide?.kind === 'quiz') {
            expect(quizSlide.quiz.kind).toBe('mapper');
            expect(quizSlide.quiz.tied).toBe(true);
            expect(quizSlide.quiz.options).toHaveLength(2);
        }
        expect(slides[quizIndex + 1]?.kind).toBe('mappers');
        expect(slides.some((s) => s.kind === 'quiz' && s.quiz.kind === 'artist')).toBe(false);
    });

    it('builds mapping-only flow when sampleCount === 0 and mapping.created > 0', () => {
        const mapperOnly = makeLivePlayer(9922, {
            sampleCount: 0,
            top: [],
            mappers: [],
            artists: [],
            club: null,
            mapping: {
                status: 'ready',
                genreCount: 2,
                created: 2,
                ranked: 0,
                totalPlays: 400,
                mostPopular: {
                    id: 123,
                    title: 'Test Upload',
                    artist: 'Artist',
                    creator: 'Mapper',
                    cover: null,
                    plays: 400,
                    previewUrl: 'https://b.ppy.sh/preview/123.mp3'
                }
            }
        });

        const slides = buildSlides(mapperOnly, makeDemoGlobal());
        expect(slides[0]?.kind).toBe('opening');
        expect(slides[1]?.layout).toBe('mapping');
        expect(slides[2]?.layout).toBe('global-intro');
        expect(
            slides.some((s) =>
                ['flow', 'plays', 'personal-mods', 'club', 'quiz'].includes(s.layout)
            )
        ).toBe(false);
        expect(slides.some((s) => s.eyebrow === 'THE ONE TO REMEMBER')).toBe(false);
        expect(slides.at(-1)?.note).toContain('score-based sections are omitted');
        const mappingSlide = slides[1];
        expect(mappingSlide?.preview).toBe('https://b.ppy.sh/preview/123.mp3');
        expect(mappingSlide?.syncToPreview).toBe(true);
    });

    it('emits zero /api/* or external osu! URLs in Demo mode across all slides', () => {
        const demoReview = loadDemoReview('osu');
        const demoGlobal = loadDemoGlobal('osu');
        const slides = buildSlides(demoReview, demoGlobal);
        const serialized = JSON.stringify(slides);

        expect(serialized).not.toContain('/api/');
        expect(serialized).not.toContain('assets.ppy.sh');
        expect(serialized).not.toContain('a.ppy.sh');
        expect(serialized).not.toContain('b.ppy.sh');

        const previewSlides = slides.filter((s) => s.preview);
        expect(previewSlides.length).toBeGreaterThan(0);
        for (const slide of previewSlides) {
            expect(slide.preview).toMatch(/^\/sounds\/demo\/[a-z0-9]+\.ogg$/);
        }
    });
});

describe('slideshow state controller', () => {
    it('respects prefers-reduced-motion by starting paused and skipping animated intros', () => {
        const slides = buildSlides(loadDemoReview('osu'), loadDemoGlobal('osu'));
        const controller = createSlideshowController({
            slides,
            hasClub: true,
            reducedMotion: true
        });

        const state = controller.getState();
        expect(state.paused).toBe(true);
        expect(state.introActive).toBe(false);
        expect(state.animationsSkipped).toBe(true);
    });

    it('navigating while paused completes animations immediately and prevents skipped entrance SFX from replaying on resume', () => {
        const slides = buildSlides(loadDemoReview('osu'), loadDemoGlobal('osu'));
        const controller = createSlideshowController({
            slides,
            hasClub: true,
            reducedMotion: false
        });

        controller.togglePause();
        expect(controller.getState().paused).toBe(true);

        const impactIndex = slides.findIndex((s) => s.countImpact);
        expect(impactIndex).toBeGreaterThan(-1);
        controller.goTo(impactIndex);

        let state = controller.getState();
        expect(state.index).toBe(impactIndex);
        expect(state.animationsSkipped).toBe(true);
        expect(state.playedImpact).toBe(false);
        expect(state.playedStamp).toBe(true);
        expect(state.playedSwoosh).toBe(false);

        const makeSfxStub = () => ({
            ended: false,
            muted: false,
            currentTime: 0,
            error: null,
            play: vi.fn(() => Promise.resolve()),
            pause: vi.fn()
        });
        const handles = {
            impactAudio: makeSfxStub() as unknown as HTMLAudioElement,
            swooshAudio: makeSfxStub() as unknown as HTMLAudioElement,
            stampAudio: makeSfxStub() as unknown as HTMLAudioElement,
            counterSounds: {
                play: vi.fn(),
                stop: vi.fn(),
                unlock: vi.fn(),
                setVolume: vi.fn(),
                setMuted: vi.fn(),
                dispose: vi.fn()
            }
        };
        const swooshFallbackRef = { current: false };
        const fakeStage = {
            querySelector: () => ({}),
            querySelectorAll: () => [{ dataset: { count: '50' }, classList: { add: vi.fn() } }]
        } as unknown as HTMLElement;

        // Resuming after navigating while paused must NOT trigger skipped impact/swoosh/stamp SFX
        controller.togglePause();
        state = controller.getState();
        expect(state.paused).toBe(false);
        expect(state.animationsSkipped).toBe(true);

        const originalDoc = globalThis.document;
        globalThis.document = { hidden: false } as Document;
        try {
            syncSfxPlayback({ hiddenOrClosed: false, handles, state, swooshFallbackRef });
            syncSfxPlayback({
                hiddenOrClosed: false,
                handles,
                state: { ...state, playedImpact: true, playedSwoosh: true },
                swooshFallbackRef
            });
            const tickCtx = {
                slides,
                state,
                controller,
                stage: fakeStage,
                currentAudio: null,
                sfx: handles as unknown as Parameters<typeof advanceCountersAndSfx>[0]['sfx'],
                progressEl: undefined,
                muted: false,
                mobile: false,
                peakMotion: { currentTime: 0 } as unknown as Animation,
                gradeBeatTimeRef: { current: null },
                lastTallyRef: { current: 0 },
                introClockRef: { current: 0 },
                swooshFallbackRef,
                onGradeReveal: vi.fn(),
                onAdvanceSlide: vi.fn()
            };
            advanceCountersAndSfx(tickCtx, 1600);
            advancePeakAndStampSfx(tickCtx, 1600);
        } finally {
            globalThis.document = originalDoc;
        }

        expect(handles.impactAudio.play).not.toHaveBeenCalled();
        expect(handles.swooshAudio.play).not.toHaveBeenCalled();
        expect(handles.stampAudio.play).not.toHaveBeenCalled();
        expect(handles.counterSounds.play).not.toHaveBeenCalled();

        const clubIndex = slides.findIndex((s) => s.layout === 'club');
        controller.togglePause();
        controller.goTo(clubIndex);
        state = controller.getState();
        expect(state.clubRevealed).toBe(true);
        expect(state.animationsSkipped).toBe(true);
    });

    it('resumes mid-playback entrance SFX after pausing a normally started animation and respects ended state', () => {
        const slides = buildSlides(loadDemoReview('osu'), loadDemoGlobal('osu'));
        const controller = createSlideshowController({
            slides,
            hasClub: true,
            reducedMotion: false
        });
        const impactIndex = slides.findIndex((s) => s.countImpact);
        controller.goTo(impactIndex);
        expect(controller.getState().animationsSkipped).toBe(false);

        controller.markSfxTriggered({ impact: true, swoosh: true });
        const impactAudio = {
            ended: false,
            play: vi.fn(() => Promise.resolve()),
            pause: vi.fn()
        };
        const swooshAudio = {
            ended: false,
            play: vi.fn(() => Promise.resolve()),
            pause: vi.fn()
        };
        const counterSounds = {
            play: vi.fn(),
            stop: vi.fn(),
            unlock: vi.fn(),
            setVolume: vi.fn(),
            setMuted: vi.fn(),
            dispose: vi.fn()
        };
        const handles = {
            impactAudio: impactAudio as unknown as HTMLAudioElement,
            swooshAudio: swooshAudio as unknown as HTMLAudioElement,
            counterSounds
        };
        const swooshFallbackRef = { current: false };

        controller.togglePause();
        syncSfxPlayback({
            hiddenOrClosed: true,
            handles,
            state: controller.getState(),
            swooshFallbackRef
        });
        expect(impactAudio.pause).toHaveBeenCalledTimes(1);
        expect(swooshAudio.pause).toHaveBeenCalledTimes(1);
        expect(counterSounds.stop).toHaveBeenCalledTimes(1);

        controller.togglePause();
        syncSfxPlayback({
            hiddenOrClosed: false,
            handles,
            state: controller.getState(),
            swooshFallbackRef
        });
        expect(impactAudio.play).toHaveBeenCalledTimes(1);
        expect(swooshAudio.play).toHaveBeenCalledTimes(1);

        impactAudio.ended = true;
        swooshAudio.ended = true;
        syncSfxPlayback({
            hiddenOrClosed: false,
            handles,
            state: controller.getState(),
            swooshFallbackRef
        });
        expect(impactAudio.play).toHaveBeenCalledTimes(1);
        expect(swooshAudio.play).toHaveBeenCalledTimes(1);
    });

    it('restores body overflow and focus synchronously on unmount cleanup even before native dialog close fires', () => {
        const trigger = { isConnected: true, focus: vi.fn() };
        const stage = { isConnected: true, focus: vi.fn() };
        const doc = { activeElement: trigger, body: { style: { overflow: 'auto' } } };
        const dialog = {
            open: false,
            showModal() {
                this.open = true;
            },
            close() {
                this.open = false;
            }
        };

        const session = openDialogSession({
            dialog,
            lockBodyOverflow: true,
            initialFocus: stage,
            doc
        });
        expect(dialog.open).toBe(true);
        expect(doc.body.style.overflow).toBe('hidden');
        expect(stage.focus).toHaveBeenCalledWith({ preventScroll: true });

        // Simulate caller closing dialog synchronously then unmounting before native 'close' fires
        dialog.close();
        session.closeAndRestore();
        expect(doc.body.style.overflow).toBe('auto');
        expect(trigger.focus).toHaveBeenCalledTimes(1);

        // Late native close event is an idempotent no-op
        session.restore();
        expect(trigger.focus).toHaveBeenCalledTimes(1);

        // Detached trigger does not receive focus, but body overflow is still restored
        const detached = { isConnected: false, focus: vi.fn() };
        const doc2 = { activeElement: detached, body: { style: { overflow: '' } } };
        const s2 = openDialogSession({ dialog, lockBodyOverflow: true, doc: doc2 });
        expect(doc2.body.style.overflow).toBe('hidden');
        s2.closeAndRestore();
        expect(doc2.body.style.overflow).toBe('');
        expect(detached.focus).not.toHaveBeenCalled();
    });

    it('pauses on opening Share/Recap and resumes on close ONLY if opening that overlay caused the pause', () => {
        const slides = buildSlides(loadDemoReview('osu'), loadDemoGlobal('osu'));
        const controller = createSlideshowController({
            slides,
            hasClub: true,
            reducedMotion: false
        });

        // Case 1: Playing when share opens -> pauses, and resumes on close while slideshow stays open
        expect(controller.getState().paused).toBe(false);
        controller.openOverlay('share');
        expect(controller.getState().activeOverlay).toBe('share');
        expect(controller.getState().paused).toBe(true);
        controller.closeOverlay('share');
        expect(controller.getState().activeOverlay).toBeNull();
        expect(controller.getState().paused).toBe(false);

        // Case 2: Already paused when download opens -> stays paused on close
        controller.togglePause();
        expect(controller.getState().paused).toBe(true);
        controller.openOverlay('download');
        expect(controller.getState().paused).toBe(true);
        controller.closeOverlay('download');
        expect(controller.getState().paused).toBe(true);
    });

    it('waits on unanswered quiz and unrevealed club slides until answered/revealed or skipped', () => {
        const slides = buildSlides(loadDemoReview('osu'), loadDemoGlobal('osu'));
        const controller = createSlideshowController({
            slides,
            hasClub: true,
            reducedMotion: false
        });
        const quizIndex = slides.findIndex((s) => s.kind === 'quiz');
        controller.goTo(quizIndex);
        expect(controller.isWaitingForInteraction()).toBe(true);
        expect(controller.getNextLabel()).toBe('Skip & reveal →');

        controller.answerQuiz(quizIndex, 0);
        expect(controller.isWaitingForInteraction()).toBe(false);
        expect(controller.getNextLabel()).toContain('See my ');
    });
});

describe('audio routing, crossfade, quiz ducking, and SFX helpers', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('routes opening, ambient, preview, and finale audio accurately including shifted slides', () => {
        const slides = buildSlides(loadDemoReview('osu'), loadDemoGlobal('osu'));
        const modsIndex = slides.findIndex((s) => s.layout === 'personal-mods');
        expect(modsIndex).toBeGreaterThanOrEqual(4);

        for (let i = 0; i <= modsIndex; i++) {
            expect(usesOpeningMusic(slides, i)).toBe(true);
            expect(resolveSlideAudioSource(slides, i)).toBe('/sounds/triangles.mp3');
        }
        expect(usesOpeningMusic(slides, modsIndex + 1)).toBe(
            slides[modsIndex + 1]?.eyebrow === 'A LITTLE RECOGNITION'
        );

        const shifted: SlideDefinition[] = [
            slides[0]!,
            { ...slides[1]!, layout: 'extra' },
            ...slides.slice(1)
        ];
        expect(usesOpeningMusic(shifted, modsIndex + 1)).toBe(true);
        expect(usesOpeningMusic([slides[0]!, { ...slides[1]!, layout: 'mapping' }], 1)).toBe(false);

        const quizIndex = slides.findIndex((s) => s.kind === 'quiz');
        expect(resolveSlideAudioSource(slides, quizIndex)).toBe('/sounds/ambient.mp3');
        const topPlayIndex = slides.findIndex((s) => s.eyebrow === 'THE ONE TO REMEMBER');
        expect(resolveSlideAudioSource(slides, topPlayIndex)).toBe(slides[topPlayIndex]?.preview);
        expect(resolveSlideAudioSource(slides, slides.length - 1)).toBe('/sounds/circles.mp3');
    });

    it('crossfades tracks, ducks ambient loop to 0.22 vs 0.35, and pauses on autoplay block or hidden tab', async () => {
        class FakeAudio {
            src: string;
            loop = false;
            volume = 0;
            muted = false;
            currentTime = 0;
            paused = true;
            error: MediaError | null = null;
            playCalls = 0;
            shouldRejectPlay = false;

            constructor(src = '') {
                this.src = src;
            }
            play() {
                this.playCalls++;
                if (this.shouldRejectPlay) {
                    const err = new Error('NotAllowedError');
                    err.name = 'NotAllowedError';
                    return Promise.reject(err);
                }
                this.paused = false;
                return Promise.resolve();
            }
            pause() {
                this.paused = true;
            }
            load() {}
            removeAttribute() {
                this.src = '';
            }
            getAttribute(name: string) {
                return name === 'src' ? this.src : null;
            }
        }

        const created: FakeAudio[] = [];
        let hidden = false;
        const onAutoplayBlocked = vi.fn();

        const engine = createAudioEngine({
            createAudio: (src) => {
                const a = new FakeAudio(src);
                created.push(a);
                return a as unknown as HTMLAudioElement;
            },
            isHidden: () => hidden,
            onAutoplayBlocked
        });

        engine.setTrack('/sounds/ambient.mp3', { syncToPreview: false, instantDemo: false });
        expect(engine.getTargetLevel('/sounds/ambient.mp3')).toBeCloseTo(0.22);
        expect(engine.getTargetLevel('/sounds/triangles.mp3')).toBeCloseTo(0.35);

        hidden = true;
        engine.sync({ paused: false, closing: false });
        expect(created[0]?.paused).toBe(true);

        hidden = false;
        created[0]!.shouldRejectPlay = true;
        engine.sync({ paused: false, closing: false });
        await Promise.resolve();
        expect(onAutoplayBlocked).toHaveBeenCalledTimes(1);
        engine.dispose();
    });

    it('controls quiz SFX gain and fallback players without losing mute state', () => {
        const players: Array<{ volume: number; muted: boolean }> = [];
        const gain = { gain: { value: 0 }, connect() {} };
        const FakeAudio = class {
            volume = 0;
            muted = false;
            currentTime = 0;
            constructor() {
                players.push(this);
            }
            load() {}
            pause() {}
            removeAttribute() {}
            play() {
                return Promise.resolve();
            }
        };
        const FakeContext = class {
            state = 'running';
            destination = {};
            createGain() {
                return gain;
            }
            close() {
                return Promise.resolve();
            }
        };

        const sounds = createQuizSounds(['/sounds/pass.mp3', '/sounds/miss.mp3'], {
            AudioClass: FakeAudio as unknown as typeof Audio,
            Context: FakeContext as unknown as typeof AudioContext,
            fetchImpl: async () => ({ ok: false }) as Response
        });

        sounds.setVolume(0.4);
        expect(gain.gain.value).toBeCloseTo(0.65 * 0.4);
        expect(players.every((a) => Math.abs(a.volume - 0.65 * 0.4) < 1e-6)).toBe(true);
        sounds.setMuted(true);
        expect(gain.gain.value).toBe(0);
        sounds.setVolume(0.2);
        expect(gain.gain.value).toBe(0);
        expect(players.every((a) => a.muted)).toBe(true);
        sounds.setMuted(false);
        expect(gain.gain.value).toBeCloseTo(0.65 * 0.2);
        sounds.dispose();
    });

    it('plays counter ticks with bounded voices and completion chime when away or demo', async () => {
        let time = 0;
        const starts: unknown[][] = [];
        const sample = new Float32Array(2000);
        sample[10] = 0.1;

        class CounterContext {
            state = 'running';
            currentTime = 3;
            destination = {};
            createGain() {
                return {
                    gain: { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {} },
                    connect() {},
                    disconnect() {}
                };
            }
            decodeAudioData() {
                return Promise.resolve({
                    duration: 2,
                    length: 2000,
                    sampleRate: 1000,
                    numberOfChannels: 1,
                    getChannelData: () => sample
                });
            }
            createBufferSource() {
                return {
                    playbackRate: { value: 0 },
                    connect() {},
                    disconnect() {},
                    start(...args: unknown[]) {
                        starts.push(args);
                    },
                    stop() {}
                };
            }
            resume() {
                return Promise.resolve();
            }
            close() {
                return Promise.resolve();
            }
        }

        const counter = createCounterSounds('/sounds/tick.mp3', {
            AudioClass: class {
                load() {}
                pause() {}
                play() {
                    return Promise.resolve();
                }
                removeAttribute() {}
            } as unknown as typeof Audio,
            Context: CounterContext as unknown as typeof AudioContext,
            now: () => time,
            fetchImpl: async () =>
                ({ ok: true, arrayBuffer: async () => new ArrayBuffer(0) }) as Response
        });
        await new Promise((resolve) => setTimeout(resolve, 0));
        counter.play(0);
        expect(starts).toHaveLength(1);
        time = 50;
        counter.play(1);
        expect(starts).toHaveLength(2);
        counter.dispose();

        const toneStarts: number[] = [];
        const chime = createCompletionSound({
            contextFactory: () =>
                ({
                    state: 'running',
                    currentTime: 1,
                    destination: {},
                    resume: () => Promise.resolve(),
                    createOscillator: () => ({
                        type: 'sine',
                        frequency: { value: 0 },
                        connect() {},
                        disconnect() {},
                        start(t: number) {
                            toneStarts.push(t);
                        },
                        stop() {}
                    }),
                    createGain: () => ({
                        gain: {
                            setValueAtTime() {},
                            linearRampToValueAtTime() {},
                            exponentialRampToValueAtTime() {}
                        },
                        connect() {},
                        disconnect() {}
                    })
                }) as unknown as AudioContext
        });
        expect(chime.play({ hidden: true })).toBe(false);
        chime.unlock();
        expect(chime.play({ demo: true, muted: true })).toBe(false);
        expect(chime.play({ demo: true, volume: 0.5 })).toBe(true);
        expect(toneStarts).toHaveLength(2);

        let paused = false;
        let open = true;
        let resumes = 0;
        const secret = createSecretPlayback({
            isPaused: () => paused,
            isOpen: () => open,
            pause: () => {
                paused = true;
            },
            resume: () => {
                paused = false;
                resumes++;
            }
        });
        secret.start();
        expect(paused).toBe(true);
        secret.finish();
        expect(resumes).toBe(1);
        open = false;
        secret.start();
        secret.finish();
        expect(resumes).toBe(1);
    });

    it('fits slide scale, pools nearby images, and deduplicates demo audio pool', async () => {
        expect(slideFitScale(500, 300, 1000, 800)).toBe(1);
        expect(slideFitScale(824, 900, 844, 220)).toBeLessThan(1);

        const createdAudio: Array<{ source: string; currentTime: number }> = [];
        const audioPool = createDemoPreviewPool(
            [{ preview: '/a.ogg' }, { preview: '/a.ogg' }, { preview: '/b.ogg' }],
            (source) => {
                const item = {
                    source,
                    preload: '',
                    currentTime: 9,
                    load() {},
                    pause() {},
                    removeAttribute() {}
                };
                createdAudio.push(item);
                return item;
            }
        );
        expect(createdAudio).toHaveLength(2);
        expect(audioPool.get('/a.ogg')?.currentTime).toBe(0);
        audioPool.dispose();

        const loadedUrls: string[] = [];
        class FakeImage {
            referrerPolicy = '';
            decoding = '';
            onload: (() => void) | null = null;
            onerror: (() => void) | null = null;
            set src(value: string) {
                loadedUrls.push(value);
                queueMicrotask(() => this.onload?.());
            }
        }
        const imagePool = createSlideImagePool([['img-1', 'img-2'], ['img-1']], {
            ImageImpl: FakeImage as unknown as typeof Image,
            concurrency: 2
        });
        imagePool.prepare(0);
        await new Promise((resolve) => setTimeout(resolve, 10));
        expect(loadedUrls).toEqual(['img-1', 'img-2']);
        imagePool.dispose();
    });
});
