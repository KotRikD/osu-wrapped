'use client';

import {
    type AudioEngine,
    type SlideImagePool,
    createAudioEngine,
    createSecretPlayback,
    createSlideImagePool
} from '@/shared/audio';
import { getStoredAudioMuted, getStoredAudioVolume } from '@/shared/lib';
import { useEffect, useRef } from 'react';
import { createDemoPreviewPool } from '@osu-wrapped/domain';
import type { IntroSequenceHandle } from '../lib/intro-animations';
import {
    advanceCountersAndSfx,
    advancePeakAndStampSfx,
    advanceSlideClock
} from '../model/slide-tick-helpers';
import { type SlideDefinition, slideImageUrls } from '../model/slide-types';
import type { SlideshowController } from '../model/slideshow-state';
import type { SlideshowSfxHandles } from './use-slideshow-sfx';

interface SlideshowLifecycleOpts {
    open: boolean;
    demo: boolean;
    slides: ReadonlyArray<SlideDefinition>;
    controller: SlideshowController;
    dialogRef: React.RefObject<HTMLDialogElement | null>;
    audioEngineRef: { current: AudioEngine | null };
    imagePoolRef: { current: SlideImagePool | null };
    introRef: { current: IntroSequenceHandle | null };
    peakMotionRef: { current: Animation | null };
    sfxRef: { current: SlideshowSfxHandles | null };
    closingRef: { current: boolean };
    lastTimeRef: { current: number };
    setClosing: (closing: boolean) => void;
    setSecretActive: (active: boolean) => void;
}

function mountSlideshowResources(opts: SlideshowLifecycleOpts): () => void {
    const {
        demo,
        slides,
        controller,
        dialogRef,
        audioEngineRef,
        imagePoolRef,
        introRef,
        peakMotionRef,
        sfxRef,
        closingRef,
        lastTimeRef,
        setClosing,
        setSecretActive
    } = opts;

    closingRef.current = false;
    setClosing(false);
    const demoPool = demo
        ? createDemoPreviewPool<HTMLAudioElement>(slides, (src) => new Audio(src))
        : null;
    const engine = createAudioEngine({
        getDemoAudio: (src) => demoPool?.get(src),
        isHidden: () => typeof document !== 'undefined' && document.hidden,
        onAutoplayBlocked: () => controller.setPaused(true)
    });
    audioEngineRef.current = engine;
    engine.setVolumeState(getStoredAudioVolume() / 100, getStoredAudioMuted());

    const pool = createSlideImagePool(slides.map(slideImageUrls));
    imagePoolRef.current = pool;
    pool.prepare(0);
    const finalePreload = new Audio('/sounds/circles.mp3');
    finalePreload.preload = 'auto';

    const onVisible = () => {
        lastTimeRef.current = performance.now();
        engine.sync({ paused: controller.getState().paused, closing: closingRef.current });
    };
    document.addEventListener('visibilitychange', onVisible);

    const secretPlayback = createSecretPlayback({
        isPaused: () => controller.getState().paused,
        pause: () => {
            controller.setPaused(true);
            sfxRef.current?.quizSounds.stop();
            sfxRef.current?.stampAudio.pause();
        },
        resume: () => controller.setPaused(false),
        isOpen: () => Boolean(dialogRef.current?.open && !closingRef.current)
    });
    const onSecretStart = () => {
        secretPlayback.start();
        setSecretActive(secretPlayback.active);
    };
    const onSecretEnd = () => {
        secretPlayback.finish();
        setSecretActive(secretPlayback.active);
    };
    window.addEventListener('osu-wrapped:secret-start', onSecretStart);
    window.addEventListener('osu-wrapped:secret-end', onSecretEnd);

    return () => {
        document.removeEventListener('visibilitychange', onVisible);
        window.removeEventListener('osu-wrapped:secret-start', onSecretStart);
        window.removeEventListener('osu-wrapped:secret-end', onSecretEnd);
        introRef.current?.remove();
        introRef.current = null;
        peakMotionRef.current?.cancel();
        peakMotionRef.current = null;
        engine.dispose();
        audioEngineRef.current = null;
        demoPool?.dispose();
        pool.dispose();
        imagePoolRef.current = null;
        finalePreload.pause();
    };
}

export function useSlideshowLifecycle(opts: SlideshowLifecycleOpts): void {
    const optsRef = useRef(opts);
    optsRef.current = opts;
    const { open, demo, slides, controller, dialogRef } = opts;

    useEffect(() => {
        if (!open) return;
        return mountSlideshowResources(optsRef.current);
    }, [controller, demo, dialogRef, open, slides]);
}

interface SlideshowRafOpts {
    open: boolean;
    mobile: boolean;
    slides: ReadonlyArray<SlideDefinition>;
    controller: SlideshowController;
    stageRef: React.RefObject<HTMLDivElement | null>;
    progressRefs: React.RefObject<Array<HTMLProgressElement | null>>;
    audioEngineRef: { current: AudioEngine | null };
    introRef: { current: IntroSequenceHandle | null };
    peakMotionRef: { current: Animation | null };
    sfxRef: { current: SlideshowSfxHandles | null };
    closingRef: { current: boolean };
    lastTimeRef: { current: number };
    gradeBeatTimeRef: { current: number | null };
    lastTallyRef: { current: number };
    introClockRef: { current: number };
    swooshFallbackRef: { current: boolean };
    muted: boolean;
    onGradeReveal: () => void;
}

function stepSlideshowFrame(opts: SlideshowRafOpts, dt: number): void {
    const { controller, audioEngineRef, introClockRef, introRef, slides } = opts;
    const cur = controller.getState();
    const currentAudio = audioEngineRef.current?.getCurrentAudio() ?? null;
    if (cur.introActive && !cur.paused && !document.hidden) {
        introClockRef.current += Math.min(dt, 200);
        const audioMs = currentAudio ? currentAudio.currentTime * 1000 : 0;
        const t = audioMs > 0 ? audioMs : introClockRef.current;
        introRef.current?.setTime(t);
        if (t >= cur.introEnd || currentAudio?.error) controller.finishIntro();
    }

    const ctx = {
        slides,
        state: cur,
        controller,
        stage: opts.stageRef.current,
        currentAudio,
        sfx: opts.sfxRef.current,
        progressEl: opts.progressRefs.current[cur.index] ?? undefined,
        muted: opts.muted,
        mobile: opts.mobile,
        peakMotion: opts.peakMotionRef.current,
        gradeBeatTimeRef: opts.gradeBeatTimeRef,
        lastTallyRef: opts.lastTallyRef,
        introClockRef,
        swooshFallbackRef: opts.swooshFallbackRef,
        onGradeReveal: opts.onGradeReveal,
        onAdvanceSlide: () => controller.next()
    };
    const elapsed = advanceSlideClock(ctx, dt);
    advanceCountersAndSfx(ctx, elapsed);
    advancePeakAndStampSfx(ctx, elapsed);
}

export function useSlideshowRafLoop(opts: SlideshowRafOpts): void {
    const optsRef = useRef(opts);
    optsRef.current = opts;
    const { open, controller, slides } = opts;

    useEffect(() => {
        if (!open) return;
        let rafId = 0;
        optsRef.current.lastTimeRef.current = performance.now();

        const loop = (now: number) => {
            const current = optsRef.current;
            const dt = now - current.lastTimeRef.current;
            current.lastTimeRef.current = now;
            if (!current.closingRef.current) {
                stepSlideshowFrame(current, dt);
            }
            rafId = requestAnimationFrame(loop);
        };
        rafId = requestAnimationFrame(loop);
        return () => cancelAnimationFrame(rafId);
    }, [controller, open, slides]);
}
