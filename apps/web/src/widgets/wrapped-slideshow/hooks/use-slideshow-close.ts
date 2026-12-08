'use client';

import { type AudioEngine, type SlideImagePool, resolveSlideAudioSource } from '@/shared/audio';
import { useCallback, useEffect, useRef } from 'react';
import type { SlideDefinition } from '../model/slide-types';
import type { SlideshowController, SlideshowState } from '../model/slideshow-state';
import type { SlideshowSfxHandles } from './use-slideshow-sfx';

export function useSlideTrackAndOverlayEffects(opts: {
    open: boolean;
    demo: boolean;
    slides: ReadonlyArray<SlideDefinition>;
    currentSlide: SlideDefinition | undefined;
    state: SlideshowState;
    externalOverlayMode: 'download' | 'share' | null;
    controller: SlideshowController;
    audioEngineRef: { current: AudioEngine | null };
    imagePoolRef: { current: SlideImagePool | null };
    progressRefs: React.RefObject<Array<HTMLProgressElement | null>>;
    closingRef: { current: boolean };
    gradeBeatTimeRef: { current: number | null };
    lastTallyRef: { current: number };
    introClockRef: { current: number };
    swooshFallbackRef: { current: boolean };
    stopSlideSfx: () => void;
    setGradeRevealed: (revealed: boolean) => void;
}): void {
    const prevOverlayModeRef = useRef<'download' | 'share' | null>(null);
    const {
        open,
        demo,
        slides,
        currentSlide,
        state,
        externalOverlayMode,
        controller,
        audioEngineRef,
        imagePoolRef,
        progressRefs,
        closingRef,
        gradeBeatTimeRef,
        lastTallyRef,
        introClockRef,
        swooshFallbackRef,
        stopSlideSfx,
        setGradeRevealed
    } = opts;

    useEffect(() => {
        const prev = prevOverlayModeRef.current;
        prevOverlayModeRef.current = externalOverlayMode;
        if (externalOverlayMode && externalOverlayMode !== prev) {
            controller.openOverlay(externalOverlayMode);
        } else if (!externalOverlayMode && prev) {
            controller.closeOverlay(prev);
        }
    }, [controller, externalOverlayMode]);

    useEffect(() => {
        if (!open || !currentSlide) return;
        const latest = controller.getState();
        stopSlideSfx();
        gradeBeatTimeRef.current = null;
        lastTallyRef.current = 0;
        introClockRef.current = 0;
        swooshFallbackRef.current = false;
        setGradeRevealed(latest.animationsSkipped || state.reducedMotion);
        imagePoolRef.current?.prepare(state.index);

        const audioSrc = resolveSlideAudioSource(slides, state.index);
        audioEngineRef.current?.setTrack(audioSrc, {
            syncToPreview: currentSlide.syncToPreview,
            instantDemo: Boolean(demo && currentSlide.preview),
            resetToStart: state.index === 0 || latest.introActive
        });
        audioEngineRef.current?.sync({ paused: latest.paused, closing: closingRef.current });

        for (let i = 0; i < slides.length; i++) {
            const p = progressRefs.current[i];
            if (p) p.value = i < state.index ? 1000 : 0;
        }
    }, [
        audioEngineRef,
        closingRef,
        controller,
        currentSlide,
        demo,
        gradeBeatTimeRef,
        imagePoolRef,
        introClockRef,
        lastTallyRef,
        open,
        progressRefs,
        setGradeRevealed,
        slides,
        state.index,
        state.reducedMotion,
        stopSlideSfx,
        swooshFallbackRef
    ]);
}

export function useCloseExperienceAction(opts: {
    controller: SlideshowController;
    shellRef: React.RefObject<HTMLDivElement | null>;
    dialogRef: React.RefObject<HTMLDialogElement | null>;
    audioEngineRef: { current: AudioEngine | null };
    sfxRef: { current: SlideshowSfxHandles | null };
    stopSlideSfx: () => void;
    closingRef: { current: boolean };
    reducedMotion: boolean;
    muted: boolean;
    volume: number;
    setClosing: (closing: boolean) => void;
    onClose: () => void;
}) {
    const {
        controller,
        shellRef,
        dialogRef,
        audioEngineRef,
        sfxRef,
        stopSlideSfx,
        closingRef,
        reducedMotion,
        muted,
        volume,
        setClosing,
        onClose
    } = opts;

    const mountedRef = useRef(true);
    const closeAnimRef = useRef<Animation | null>(null);

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
            closeAnimRef.current?.cancel();
            closeAnimRef.current = null;
        };
    }, []);

    return useCallback(
        (afterClose?: () => void) => {
            if (closingRef.current) return;
            closingRef.current = true;
            setClosing(true);
            controller.setPaused(true);
            stopSlideSfx();
            sfxRef.current?.quizSounds.stop();
            audioEngineRef.current?.fadeOutAll(400);
            const closeAudio = sfxRef.current?.closeAudio;
            if (closeAudio) {
                closeAudio.muted = muted;
                closeAudio.volume = 0.65 * volume;
                closeAudio.currentTime = 0;
                closeAudio.play().catch(() => undefined);
            }
            const shell = shellRef.current;
            const dialog = dialogRef.current;
            const finish = () => {
                closeAudio?.pause();
                closeAnimRef.current = null;
                closingRef.current = false;
                if (!mountedRef.current) return;
                if (dialog?.open) dialog.close();
                setClosing(false);
                onClose();
                afterClose?.();
            };
            if (shell && typeof shell.animate === 'function' && !reducedMotion) {
                const anim = shell.animate(
                    [
                        { opacity: 1, transform: 'scale(1)' },
                        { opacity: 0.75, transform: 'scale(.99)', offset: 0.35 },
                        { opacity: 0, transform: 'scale(.96)' }
                    ],
                    { duration: 2847, easing: 'ease-in-out', fill: 'forwards' }
                );
                closeAnimRef.current = anim;
                anim.finished.then(finish, finish);
            } else {
                finish();
            }
        },
        [
            audioEngineRef,
            closingRef,
            controller,
            dialogRef,
            muted,
            onClose,
            reducedMotion,
            setClosing,
            sfxRef,
            shellRef,
            stopSlideSfx,
            volume
        ]
    );
}
