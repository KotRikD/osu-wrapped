'use client';

import type { AudioEngine, SlideImagePool } from '@/shared/audio';
import { formatNumber } from '@/shared/lib';
import { useEffect } from 'react';
import { type IntroSequenceHandle, startIntroSequence } from '../lib/intro-animations';
import { fitSlideStage } from '../lib/slide-fit-observer';
import type { SlideDefinition } from '../model/slide-types';
import type { SlideshowState } from '../model/slideshow-state';
import type { SlideshowSfxHandles } from './use-slideshow-sfx';

function syncClubAndHatchAudio(opts: {
    hiddenOrClosed: boolean;
    clubAudio: HTMLAudioElement | null;
    stage: HTMLElement | null;
}): void {
    const { hiddenOrClosed, clubAudio, stage } = opts;
    if (clubAudio) {
        if (hiddenOrClosed) clubAudio.pause();
        else if (!clubAudio.ended) clubAudio.play().catch(() => undefined);
    }
    const hatchingEl = stage?.querySelector('.club-hatching');
    if (!hatchingEl || typeof hatchingEl.getAnimations !== 'function') return;
    for (const anim of hatchingEl.getAnimations({ subtree: true })) {
        if (hiddenOrClosed) anim.pause();
        else anim.play();
    }
}

export function syncSfxPlayback(opts: {
    hiddenOrClosed: boolean;
    handles: Pick<SlideshowSfxHandles, 'impactAudio' | 'swooshAudio' | 'counterSounds'> | null;
    state: Pick<SlideshowState, 'animationsSkipped' | 'playedImpact' | 'playedSwoosh'>;
    swooshFallbackRef: { current: boolean };
}): void {
    const { hiddenOrClosed, handles, state, swooshFallbackRef } = opts;
    if (!handles) return;
    if (hiddenOrClosed) {
        handles.impactAudio.pause();
        handles.swooshAudio.pause();
        handles.counterSounds.stop();
        return;
    }
    if (state.animationsSkipped) return;
    if (state.playedImpact && !handles.impactAudio.ended) {
        handles.impactAudio.play().catch(() => undefined);
    }
    if (state.playedSwoosh && !handles.swooshAudio.ended) {
        handles.swooshAudio.play().catch(() => {
            swooshFallbackRef.current = true;
        });
    }
}

export function useSlidePauseSyncEffects(opts: {
    open: boolean;
    state: SlideshowState;
    closingRef: { current: boolean };
    audioEngineRef: { current: AudioEngine | null };
    activeClubAudioRef: { current: HTMLAudioElement | null };
    sfxRef: { current: SlideshowSfxHandles | null };
    stageRef: React.RefObject<HTMLDivElement | null>;
    swooshFallbackRef: { current: boolean };
}): void {
    const {
        open,
        state,
        closingRef,
        audioEngineRef,
        activeClubAudioRef,
        sfxRef,
        stageRef,
        swooshFallbackRef
    } = opts;

    useEffect(() => {
        if (!open) return;
        audioEngineRef.current?.sync({ paused: state.paused, closing: closingRef.current });
        const hiddenOrClosed = state.paused || document.hidden || closingRef.current;
        syncClubAndHatchAudio({
            hiddenOrClosed,
            clubAudio: activeClubAudioRef.current,
            stage: stageRef.current
        });
        syncSfxPlayback({
            hiddenOrClosed,
            handles: sfxRef.current,
            state: {
                animationsSkipped: state.animationsSkipped,
                playedImpact: state.playedImpact,
                playedSwoosh: state.playedSwoosh
            },
            swooshFallbackRef
        });
    }, [
        activeClubAudioRef,
        audioEngineRef,
        closingRef,
        open,
        sfxRef,
        stageRef,
        state.animationsSkipped,
        state.paused,
        state.playedImpact,
        state.playedSwoosh,
        swooshFallbackRef
    ]);
}

export function useSlideIntroAndPeakEffects(opts: {
    open: boolean;
    mobile: boolean;
    currentSlide: SlideDefinition | undefined;
    state: SlideshowState;
    shellRef: React.RefObject<HTMLDivElement | null>;
    stageRef: React.RefObject<HTMLDivElement | null>;
    introRef: { current: IntroSequenceHandle | null };
    peakMotionRef: { current: Animation | null };
}): void {
    const { open, mobile, currentSlide, state, shellRef, stageRef, introRef, peakMotionRef } = opts;

    useEffect(() => {
        const shell = shellRef.current;
        if (!open || !shell || !state.introActive || state.paused) {
            introRef.current?.remove();
            introRef.current = null;
            return;
        }
        if (currentSlide?.kind !== 'opening' && currentSlide?.kind !== 'final') return;
        introRef.current = startIntroSequence(shell, currentSlide.kind, mobile);
        return () => {
            introRef.current?.remove();
            introRef.current = null;
        };
    }, [currentSlide?.kind, introRef, mobile, open, shellRef, state.introActive, state.paused]);

    useEffect(() => {
        const stage = stageRef.current;
        peakMotionRef.current?.cancel();
        peakMotionRef.current = null;
        if (!open || !stage || currentSlide?.kind !== 'global-peak' || state.reducedMotion) return;
        const panel = stage.querySelector<HTMLElement>('.global-peak-story');
        if (!panel || typeof panel.animate !== 'function') return;
        if (mobile) panel.classList.add('peak-mobile-entering');
        const frames = mobile
            ? [
                  { opacity: 0, transform: 'translate3d(24px,0,0)' },
                  { opacity: 1, transform: 'translate3d(0,0,0)' }
              ]
            : [
                  { opacity: 0, transform: 'translateX(100px) rotate(4deg)' },
                  { opacity: 1, transform: 'translateX(0) rotate(0)' }
              ];
        const motion = panel.animate(frames, {
            duration: 648,
            fill: 'both',
            easing: 'cubic-bezier(.16,1,.3,1)'
        });
        if (mobile) motion.onfinish = () => panel.classList.remove('peak-mobile-entering');
        if (state.animationsSkipped) motion.currentTime = 648;
        else {
            motion.pause();
            motion.currentTime = 0;
        }
        peakMotionRef.current = motion;
        return () => motion.cancel();
    }, [
        currentSlide?.kind,
        mobile,
        open,
        peakMotionRef,
        stageRef,
        state.animationsSkipped,
        state.index,
        state.reducedMotion
    ]);
}

export function useSlideFitAndRevealEffects(opts: {
    open: boolean;
    currentSlide: SlideDefinition | undefined;
    state: SlideshowState;
    stageRef: React.RefObject<HTMLDivElement | null>;
    frameRef: React.RefObject<HTMLDivElement | null>;
    contentRef: React.RefObject<HTMLDivElement | null>;
    imagePoolRef: { current: SlideImagePool | null };
}): void {
    const { open, currentSlide, state, stageRef, frameRef, contentRef } = opts;

    useEffect(() => {
        const stage = stageRef.current;
        if (!open || !stage || !state.animationsSkipped) return;
        for (const el of stage.querySelectorAll<HTMLElement>('[data-count]')) {
            const val = Number(el.dataset.count);
            if (!Number.isFinite(val)) continue;
            el.textContent = el.dataset.countDecimals === '1' ? val.toFixed(1) : formatNumber(val);
        }
        if (typeof stage.getAnimations === 'function') {
            for (const anim of stage.getAnimations({ subtree: true })) {
                if (Number.isFinite(anim.effect?.getComputedTiming().endTime)) anim.finish();
            }
        }
    }, [open, stageRef, state.animationsSkipped, state.index]);

    useEffect(() => {
        const stage = stageRef.current;
        const frame = frameRef.current;
        const content = contentRef.current;
        if (!open || !stage || !frame || !content || !currentSlide) return;

        let cancelled = false;
        let rafFit = 0;
        const schedule = () => {
            if (cancelled || rafFit) return;
            rafFit = requestAnimationFrame(() => {
                rafFit = 0;
                if (cancelled) return;
                stage.style.setProperty('--story-stage-height', `${stage.clientHeight}px`);
                fitSlideStage({ stage, frame, content, layout: currentSlide.layout });
            });
        };
        schedule();
        const obsStage =
            typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
        const obsContent =
            typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
        obsStage?.observe(stage);
        obsContent?.observe(content);
        document.fonts?.ready.then(() => {
            if (!cancelled) schedule();
        });
        return () => {
            cancelled = true;
            cancelAnimationFrame(rafFit);
            obsStage?.disconnect();
            obsContent?.disconnect();
        };
    }, [contentRef, currentSlide, frameRef, open, stageRef, state.clubRevealed, state.index]);
}
