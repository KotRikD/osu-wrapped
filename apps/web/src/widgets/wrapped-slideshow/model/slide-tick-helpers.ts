import { formatNumber } from '@/shared/lib';
import type { SlideshowSfxHandles } from '../hooks/use-slideshow-sfx';
import type { SlideDefinition } from './slide-types';
import type { SlideshowController, SlideshowState } from './slideshow-state';

export interface TickContext {
    slides: ReadonlyArray<SlideDefinition>;
    state: SlideshowState;
    controller: SlideshowController;
    stage: HTMLElement | null;
    currentAudio: HTMLAudioElement | null;
    sfx: SlideshowSfxHandles | null;
    progressEl: HTMLProgressElement | undefined;
    muted: boolean;
    mobile: boolean;
    peakMotion: Animation | null;
    gradeBeatTimeRef: { current: number | null };
    lastTallyRef: { current: number };
    introClockRef: { current: number };
    swooshFallbackRef: { current: boolean };
    onGradeReveal: () => void;
    onAdvanceSlide: () => void;
}

function updateCounterElement(
    el: HTMLElement,
    slide: SlideDefinition,
    ctx: TickContext,
    elapsed: number
): void {
    const value = Number(el.dataset.count);
    if (!Number.isFinite(value)) return;
    const { state, sfx, muted } = ctx;
    const precision = el.dataset.countDecimals === '1' ? 10 : 1;
    const snap = state.animationsSkipped || (state.paused && !slide.tallySound);
    const fraction = snap ? 1 : Math.min(1, elapsed / 1100);
    const current = Math.round(value * fraction * precision);
    el.textContent = precision === 10 ? (current / 10).toFixed(1) : formatNumber(current);
    if (!slide.tallySound || state.animationsSkipped || current === ctx.lastTallyRef.current) {
        return;
    }
    ctx.lastTallyRef.current = current;
    if (!state.paused && !document.hidden && !muted) {
        sfx?.counterSounds.play(current / Math.max(1, value * precision));
    }
}

export function advanceCountersAndSfx(ctx: TickContext, elapsed: number): void {
    const { stage, state, sfx, muted, controller } = ctx;
    const slide = ctx.slides[state.index];
    if (!slide || !stage || !sfx) return;

    const counters = stage.querySelectorAll<HTMLElement>('[data-count]');
    if (!state.reducedMotion) {
        for (const el of counters) updateCounterElement(el, slide, ctx, elapsed);
    }

    const canImpact =
        !state.animationsSkipped &&
        slide.countImpact &&
        !state.playedImpact &&
        !state.paused &&
        !document.hidden &&
        elapsed >= 1100 &&
        counters.length > 0;
    if (!canImpact) return;

    controller.markSfxTriggered({ impact: true });
    sfx.impactAudio.muted = muted;
    sfx.impactAudio.play().catch(() => undefined);
    if (!state.reducedMotion) {
        for (const el of counters) el.classList.add('story-count-impact');
    }
}

function updateMobilePeak(ctx: TickContext, elapsed: number): void {
    const { state, sfx, muted, peakMotion, controller } = ctx;
    if (!peakMotion || !sfx || state.animationsSkipped) return;
    if (state.paused || document.hidden) {
        if (peakMotion.playState === 'running') peakMotion.pause();
        return;
    }
    if (elapsed < 1500) return;
    if (!state.playedSwoosh) {
        controller.markSfxTriggered({ swoosh: true });
        sfx.swooshAudio.muted = muted;
        sfx.swooshAudio.play().catch(() => undefined);
        peakMotion.play();
    } else if (peakMotion.playState === 'paused') {
        peakMotion.play();
    }
}

function updateDesktopPeak(ctx: TickContext, elapsed: number): void {
    const { state, sfx, muted, peakMotion, controller } = ctx;
    if (!peakMotion || !sfx || state.animationsSkipped || state.paused || document.hidden) return;
    if (elapsed < 1500) return;
    if (!state.playedSwoosh) {
        controller.markSfxTriggered({ swoosh: true });
        sfx.swooshAudio.muted = muted;
        sfx.swooshAudio.play().catch(() => {
            ctx.swooshFallbackRef.current = true;
        });
    }
    const fallback = ctx.swooshFallbackRef.current || Boolean(sfx.swooshAudio.error);
    peakMotion.currentTime = fallback
        ? Math.min(648, elapsed - 1500)
        : sfx.swooshAudio.currentTime * 1000;
}

export function advancePeakAndStampSfx(ctx: TickContext, elapsed: number): void {
    const { state, sfx, muted, mobile, currentAudio, controller } = ctx;
    const slide = ctx.slides[state.index];
    if (!slide || !sfx) return;

    if (mobile) updateMobilePeak(ctx, elapsed);
    else updateDesktopPeak(ctx, elapsed);

    const gradeSelector =
        '.story-score-heading .story-score-grade, .story-accuracy-label .story-score-grade';
    const hasGradeEl = Boolean(ctx.stage?.querySelector(gradeSelector));
    if (
        !hasGradeEl ||
        state.animationsSkipped ||
        state.playedStamp ||
        state.paused ||
        document.hidden ||
        elapsed < 1100
    ) {
        return;
    }

    const beatBpm = slide.beatBpm;
    const beatTimed =
        typeof beatBpm === 'number' &&
        Number.isFinite(beatBpm) &&
        beatBpm > 0 &&
        Boolean(currentAudio && !currentAudio.error);

    if (beatTimed && currentAudio) {
        if (ctx.gradeBeatTimeRef.current === null) {
            const period = 60 / beatBpm;
            ctx.gradeBeatTimeRef.current =
                (Math.floor(currentAudio.currentTime / period) + 1) * period;
        }
        if (currentAudio.currentTime < (ctx.gradeBeatTimeRef.current ?? 0)) return;
    }

    controller.markSfxTriggered({ stamp: true });
    sfx.stampAudio.muted = muted;
    sfx.stampAudio.play().catch(() => undefined);
    ctx.onGradeReveal();
}

export function advanceSlideClock(ctx: TickContext, dt: number): number {
    const { state, controller, currentAudio, progressEl } = ctx;
    const slide = ctx.slides[state.index];
    if (!slide || state.introActive || state.paused || document.hidden) return state.elapsed;
    if (controller.isWaitingForInteraction()) return state.elapsed;

    const audioTimed = Boolean(
        slide.syncToPreview &&
        currentAudio &&
        !currentAudio.error &&
        Number.isFinite(currentAudio.duration) &&
        currentAudio.duration > 0
    );
    const duration = audioTimed && currentAudio ? currentAudio.duration * 1000 : slide.duration;
    const nextElapsed =
        audioTimed && currentAudio
            ? currentAudio.currentTime * 1000
            : state.elapsed + Math.min(dt, 200);

    controller.setElapsed(nextElapsed);
    if (progressEl && duration > 0) {
        progressEl.value = Math.min(1000, (nextElapsed / duration) * 1000);
    }

    if ((audioTimed && currentAudio?.ended) || nextElapsed >= duration) {
        if (state.index === ctx.slides.length - 1) controller.setElapsed(slide.duration);
        else ctx.onAdvanceSlide();
    }
    return nextElapsed;
}
