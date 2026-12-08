import type { SlideDefinition } from './slide-types';

export type SlideshowOverlayKind = 'share' | 'download' | 'lightbox';

export interface SlideshowState {
    index: number;
    elapsed: number;
    paused: boolean;
    reducedMotion: boolean;
    introActive: boolean;
    introEnd: number;
    animationsSkipped: boolean;
    clubRevealed: boolean;
    clubHatching: boolean;
    playedImpact: boolean;
    playedStamp: boolean;
    playedSwoosh: boolean;
    activeOverlay: SlideshowOverlayKind | null;
    answers: Map<number, number>;
}

export interface SlideshowControllerOptions {
    slides: ReadonlyArray<SlideDefinition>;
    hasClub: boolean;
    reducedMotion: boolean;
}

export interface SlideshowController {
    getState(): SlideshowState;
    subscribe(listener: (state: SlideshowState) => void): () => void;
    goTo(targetIndex: number): void;
    next(): boolean;
    prev(): void;
    togglePause(): void;
    setPaused(paused: boolean): void;
    setElapsed(ms: number): void;
    finishIntro(): void;
    answerQuiz(slideIndex: number, choiceIndex: number): boolean;
    beginClubReveal(): boolean;
    completeClubReveal(): void;
    markSfxTriggered(flags: { impact?: boolean; stamp?: boolean; swoosh?: boolean }): void;
    openOverlay(kind: SlideshowOverlayKind): void;
    closeOverlay(kind: SlideshowOverlayKind): void;
    isWaitingForInteraction(): boolean;
    getNextLabel(): string;
    getPauseLabel(): string;
    getPauseAriaLabel(): string;
}

function introDurationFor(
    slide: SlideDefinition | undefined,
    reducedMotion: boolean,
    paused: boolean
): number {
    if (!slide || reducedMotion || paused) return 0;
    if (slide.kind === 'opening') return 4200;
    if (slide.kind === 'final') return 13000;
    return 0;
}

function createInitialState(options: SlideshowControllerOptions): SlideshowState {
    const initialIntroEnd = introDurationFor(
        options.slides[0],
        options.reducedMotion,
        options.reducedMotion
    );
    return {
        index: 0,
        elapsed: 0,
        paused: options.reducedMotion,
        reducedMotion: options.reducedMotion,
        introActive: initialIntroEnd > 0,
        introEnd: initialIntroEnd,
        animationsSkipped: options.reducedMotion,
        clubRevealed: false,
        clubHatching: false,
        playedImpact: false,
        playedStamp: options.reducedMotion,
        playedSwoosh: false,
        activeOverlay: null,
        answers: new Map()
    };
}

function applyGoToState(
    state: SlideshowState,
    slides: ReadonlyArray<SlideDefinition>,
    hasClub: boolean,
    targetIndex: number
): void {
    const clamped = Math.max(0, Math.min(slides.length - 1, targetIndex));
    const slide = slides[clamped];
    state.index = clamped;
    state.elapsed = 0;
    state.clubHatching = false;
    state.animationsSkipped = state.paused || state.reducedMotion;
    const nextIntro = introDurationFor(slide, state.reducedMotion, state.paused);
    state.introActive = nextIntro > 0;
    state.introEnd = nextIntro;
    if (state.animationsSkipped && slide?.layout === 'club' && hasClub) state.clubRevealed = true;
    state.playedImpact = false;
    state.playedStamp = state.animationsSkipped;
    state.playedSwoosh = false;
}

function computeWaiting(
    state: SlideshowState,
    slides: ReadonlyArray<SlideDefinition>,
    hasClub: boolean
): boolean {
    const slide = slides[state.index];
    if (!slide) return false;
    if (slide.kind === 'quiz' && !state.answers.has(state.index)) return true;
    return slide.layout === 'club' && hasClub && !state.clubRevealed;
}

function formatNextLabel(
    state: SlideshowState,
    slides: ReadonlyArray<SlideDefinition>,
    hasClub: boolean
): string {
    const slide = slides[state.index];
    if (!slide) return 'Next →';
    if (slide.kind === 'quiz') {
        return state.answers.has(state.index) ? `See my ${slide.quiz.kind}s →` : 'Skip & reveal →';
    }
    if (slide.layout === 'club' && hasClub && !state.clubRevealed) return 'Skip reveal →';
    return state.index >= slides.length - 1 ? 'Done ✓' : 'Next →';
}

function applyOverlayChange(
    state: SlideshowState,
    kind: SlideshowOverlayKind,
    open: boolean,
    ownedRef: { owned: boolean }
): boolean {
    if (open) {
        if (state.activeOverlay === null) {
            ownedRef.owned = !state.paused;
            if (ownedRef.owned) state.paused = true;
        }
        state.activeOverlay = kind;
        return true;
    }
    if (state.activeOverlay !== kind) return false;
    state.activeOverlay = null;
    if (ownedRef.owned && state.paused) state.paused = false;
    ownedRef.owned = false;
    return true;
}

/** Pure state machine controller for 29/30-slide navigation, quiz gating, club hatch, and pause ownership. */
export function createSlideshowController(
    options: SlideshowControllerOptions
): SlideshowController {
    const { slides, hasClub } = options;
    const listeners = new Set<(state: SlideshowState) => void>();
    const state = createInitialState(options);
    const ownedRef = { owned: false };

    const notify = () => {
        const snapshot: SlideshowState = { ...state, answers: new Map(state.answers) };
        for (const listener of listeners) listener(snapshot);
    };
    const goTo = (targetIndex: number) => {
        if (slides.length === 0) return;
        applyGoToState(state, slides, hasClub, targetIndex);
        notify();
    };
    const isWaitingForInteraction = () => computeWaiting(state, slides, hasClub);

    return {
        getState: () => ({ ...state, answers: new Map(state.answers) }),
        subscribe: (listener) => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        goTo,
        next: () => (state.index < slides.length - 1 ? (goTo(state.index + 1), true) : false),
        prev: () => goTo(state.index - 1),
        togglePause: () => {
            state.paused = !state.paused;
            notify();
        },
        setPaused: (paused) => {
            if (state.paused !== paused) {
                state.paused = paused;
                notify();
            }
        },
        setElapsed: (ms) => {
            state.elapsed = Math.max(0, ms);
        },
        finishIntro: () => {
            if (!state.introActive) return;
            state.introActive = false;
            state.introEnd = 0;
            state.elapsed = 0;
            notify();
        },
        answerQuiz: (slideIndex, choiceIndex) => {
            if (state.answers.has(slideIndex)) return false;
            state.answers.set(slideIndex, choiceIndex);
            state.elapsed = 0;
            notify();
            return true;
        },
        beginClubReveal: () => {
            const slide = slides[state.index];
            if (slide?.layout !== 'club' || !hasClub || state.clubRevealed || state.clubHatching) {
                return false;
            }
            if (state.reducedMotion) {
                state.clubRevealed = true;
                state.elapsed = 0;
            } else {
                state.clubHatching = true;
            }
            notify();
            return true;
        },
        completeClubReveal: () => {
            state.clubHatching = false;
            state.clubRevealed = true;
            state.elapsed = 0;
            notify();
        },
        markSfxTriggered: (flags) => {
            if (flags.impact) state.playedImpact = true;
            if (flags.stamp) state.playedStamp = true;
            if (flags.swoosh) state.playedSwoosh = true;
        },
        openOverlay: (kind) => {
            applyOverlayChange(state, kind, true, ownedRef);
            notify();
        },
        closeOverlay: (kind) => {
            if (applyOverlayChange(state, kind, false, ownedRef)) notify();
        },
        isWaitingForInteraction,
        getNextLabel: () => formatNextLabel(state, slides, hasClub),
        getPauseLabel: () => {
            if (isWaitingForInteraction()) return 'Your turn';
            return state.paused ? 'Play' : 'Pause';
        },
        getPauseAriaLabel: () => {
            if (!isWaitingForInteraction())
                return state.paused ? 'Play experience' : 'Pause experience';
            return slides[state.index]?.layout === 'club'
                ? 'Reveal your club or skip'
                : 'Choose an answer or skip';
        }
    };
}
