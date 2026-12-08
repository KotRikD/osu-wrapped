export const OPENING_MUSIC_SRC = '/sounds/triangles.mp3';
export const AMBIENT_MUSIC_SRC = '/sounds/ambient.mp3';
export const FINALE_MUSIC_SRC = '/sounds/circles.mp3';

export interface AudioSlideMeta {
    layout: string;
    eyebrow?: string;
    title?: string;
    preview?: string | null;
    syncToPreview?: boolean;
    hasQuiz?: boolean;
}

const AMBIENT_LAYOUTS = new Set([
    'personal-mods',
    'club',
    'mapping',
    'global-intro',
    'global-plays',
    'global-players',
    'global-popular',
    'global-mappers',
    'global-popular-mappers',
    'global-highlight',
    'global-score',
    'global-community',
    'global-peak',
    'global-mods',
    'global-genres'
]);

const PREVIEW_OR_AMBIENT_LAYOUTS = new Set([
    'mapping',
    'global-score',
    'global-plays',
    'global-highlight',
    'global-popular'
]);

/** Determine whether a slide index falls within the opening Triangles sequence. */
export function usesOpeningMusic(slides: ReadonlyArray<AudioSlideMeta>, index: number): boolean {
    const personalModsIndex = slides.findIndex((slide) => slide.layout === 'personal-mods');
    return (
        index <= Math.max(0, personalModsIndex) || slides[index]?.eyebrow === 'A LITTLE RECOGNITION'
    );
}

/** Route the background/preview audio file path for any slide in the sequence. */
export function resolveSlideAudioSource(
    slides: ReadonlyArray<AudioSlideMeta>,
    index: number
): string | null {
    const slide = slides[index];
    if (!slide) return null;
    if (slide.layout === 'final') return FINALE_MUSIC_SRC;
    if (usesOpeningMusic(slides, index)) return OPENING_MUSIC_SRC;
    if (PREVIEW_OR_AMBIENT_LAYOUTS.has(slide.layout)) {
        return slide.preview || AMBIENT_MUSIC_SRC;
    }
    if (slide.hasQuiz || slide.title === 'Your mappers.' || AMBIENT_LAYOUTS.has(slide.layout)) {
        return AMBIENT_MUSIC_SRC;
    }
    return slide.preview ?? null;
}

export interface AudioEngineOptions {
    createAudio?: (src: string) => HTMLAudioElement;
    getDemoAudio?: (src: string) => HTMLAudioElement | undefined;
    isHidden?: () => boolean;
    now?: () => number;
    onAutoplayBlocked?: () => void;
}

export interface SetTrackOptions {
    syncToPreview?: boolean;
    instantDemo?: boolean;
    resetToStart?: boolean;
}

export interface AudioEngine {
    getCurrentAudio(): HTMLAudioElement | null;
    getTargetLevel(source: string | null): number;
    setVolumeState(volume: number, muted: boolean): void;
    setTrack(source: string | null, options?: SetTrackOptions): void;
    sync(state: { paused: boolean; closing: boolean }): void;
    fadeOutAll(duration?: number): void;
    dispose(): void;
}

class SlideshowAudioEngine implements AudioEngine {
    private readonly createAudio: (src: string) => HTMLAudioElement;
    private readonly isHidden: () => boolean;
    private readonly now: () => number;
    private readonly options: AudioEngineOptions;

    private openingAudio: HTMLAudioElement | null = null;
    private ambientAudio: HTMLAudioElement | null = null;
    private finaleAudio: HTMLAudioElement | null = null;
    private previewAudio: HTMLAudioElement | null = null;
    private currentSource: string | null = null;
    private currentInstantDemo = false;
    private volume = 1;
    private muted = false;
    private readonly fadeTimers = new Map<HTMLAudioElement, ReturnType<typeof setInterval>>();
    private readonly fadeLevels = new WeakMap<HTMLAudioElement, number>();

    constructor(options: AudioEngineOptions) {
        this.options = options;
        this.createAudio = options.createAudio ?? ((src) => new Audio(src));
        this.isHidden =
            options.isHidden ?? (() => typeof document !== 'undefined' && document.hidden);
        this.now = options.now ?? (() => performance.now());
    }

    getCurrentAudio(): HTMLAudioElement | null {
        return this.previewAudio;
    }

    getTargetLevel(source: string | null): number {
        return source === AMBIENT_MUSIC_SRC ? 0.22 : 0.35;
    }

    setVolumeState(nextVolume: number, nextMuted: boolean): void {
        this.volume = Math.max(0, Math.min(1, Number(nextVolume) || 0));
        this.muted = Boolean(nextMuted);
        for (const audio of this.activePlayers()) {
            audio.volume = (this.fadeLevels.get(audio) ?? 0) * this.volume;
            audio.muted = this.muted;
        }
    }

    setTrack(source: string | null, trackOptions: SetTrackOptions = {}): void {
        this.currentInstantDemo = Boolean(trackOptions.instantDemo);
        if (source !== this.currentSource) {
            if (this.previewAudio) this.fadePreview(this.previewAudio, 0);
            this.previewAudio = null;
            this.currentSource = source;
            if (source) {
                this.previewAudio = this.resolvePlayer(source);
                this.previewAudio.loop = true;
                this.previewAudio.volume = 0;
                this.fadeLevels.set(this.previewAudio, 0);
                this.previewAudio.muted = this.muted;
            }
        }
        if (this.previewAudio) {
            if (trackOptions.syncToPreview) {
                this.previewAudio.currentTime = 0;
                this.previewAudio.loop = false;
            } else if (trackOptions.resetToStart) {
                this.previewAudio.currentTime = 0;
            }
        }
    }

    sync({ paused, closing }: { paused: boolean; closing: boolean }): void {
        if (closing || !this.previewAudio) return;
        const audio = this.previewAudio;
        if (this.isHidden()) {
            this.clearFade(audio);
            audio.pause();
            audio.volume = 0;
            this.fadeLevels.set(audio, 0);
            return;
        }
        if (paused) {
            this.fadePreview(audio, 0, 350);
            return;
        }
        audio.play().catch((error: { name?: string }) => {
            if (
                error?.name !== 'AbortError' &&
                this.previewAudio === audio &&
                !this.isHidden() &&
                !closing
            ) {
                this.options.onAutoplayBlocked?.();
            }
        });
        this.fadePreview(
            audio,
            this.getTargetLevel(this.currentSource),
            this.currentInstantDemo ? 150 : 650
        );
    }

    fadeOutAll(duration = 400): void {
        for (const audio of this.activePlayers()) {
            this.fadePreview(audio, 0, duration);
        }
        this.previewAudio = null;
        this.currentSource = null;
    }

    dispose(): void {
        for (const audio of [...this.fadeTimers.keys()]) {
            this.clearFade(audio);
        }
        for (const audio of this.activePlayers()) {
            audio.pause();
        }
        this.previewAudio = null;
        this.currentSource = null;
    }

    private activePlayers(): Set<HTMLAudioElement> {
        const players = new Set<HTMLAudioElement>();
        for (const audio of [
            this.previewAudio,
            this.openingAudio,
            this.ambientAudio,
            this.finaleAudio,
            ...this.fadeTimers.keys()
        ]) {
            if (audio) players.add(audio);
        }
        return players;
    }

    private clearFade(audio: HTMLAudioElement): void {
        const existing = this.fadeTimers.get(audio);
        if (existing !== undefined) {
            clearInterval(existing);
            this.fadeTimers.delete(audio);
        }
    }

    private fadePreview(audio: HTMLAudioElement, target: number, duration = 650): void {
        this.clearFade(audio);
        const start = this.fadeLevels.get(audio) ?? audio.volume / Math.max(this.volume, 0.001);
        const began = this.now();
        const timer = setInterval(() => {
            const fraction = Math.min(1, (this.now() - began) / Math.max(1, duration));
            const eased = fraction * fraction * (3 - 2 * fraction);
            const level = start + (target - start) * eased;
            this.fadeLevels.set(audio, level);
            audio.volume = level * this.volume;
            if (fraction === 1) {
                this.clearFade(audio);
                if (target === 0) audio.pause();
            }
        }, 20);
        this.fadeTimers.set(audio, timer);
    }

    private resolvePlayer(source: string): HTMLAudioElement {
        if (source === OPENING_MUSIC_SRC) {
            this.openingAudio ??= this.createAudio(OPENING_MUSIC_SRC);
            return this.openingAudio;
        }
        if (source === AMBIENT_MUSIC_SRC) {
            this.ambientAudio ??= this.createAudio(AMBIENT_MUSIC_SRC);
            return this.ambientAudio;
        }
        if (source === FINALE_MUSIC_SRC) {
            this.finaleAudio ??= this.createAudio(FINALE_MUSIC_SRC);
            return this.finaleAudio;
        }
        return this.options.getDemoAudio?.(source) ?? this.createAudio(source);
    }
}

/** Manage track reuse, crossfading, visibility pausing, volume ducking, and autoplay errors. */
export function createAudioEngine(options: AudioEngineOptions = {}): AudioEngine {
    return new SlideshowAudioEngine(options);
}
