'use client';

import type { AudioEngine, SlideImagePool } from '@/shared/audio';
import { useMediaQuery } from '@/shared/lib';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { GlobalStatsResponse, WrappedReview } from '@osu-wrapped/contracts';
import type { IntroSequenceHandle } from '../lib/intro-animations';
import { buildSlides } from '../model/slide-builders';
import { createSlideshowController } from '../model/slideshow-state';
import { useCloseExperienceAction, useSlideTrackAndOverlayEffects } from './use-slideshow-close';
import {
    useSlideFitAndRevealEffects,
    useSlideIntroAndPeakEffects,
    useSlidePauseSyncEffects
} from './use-slideshow-effects';
import { useSlideshowLifecycle, useSlideshowRafLoop } from './use-slideshow-lifecycle';
import { useSlideshowSfx } from './use-slideshow-sfx';

interface SlideshowRuntimeInput {
    open: boolean;
    review: WrappedReview;
    globalStats: GlobalStatsResponse | null;
    externalOverlayMode: 'download' | 'share' | null;
    shellRef: React.RefObject<HTMLDivElement | null>;
    stageRef: React.RefObject<HTMLDivElement | null>;
    frameRef: React.RefObject<HTMLDivElement | null>;
    contentRef: React.RefObject<HTMLDivElement | null>;
    dialogRef: React.RefObject<HTMLDialogElement | null>;
    progressRefs: React.RefObject<Array<HTMLProgressElement | null>>;
    onClose: () => void;
}

function useSlideshowCore(review: WrappedReview, globalStats: GlobalStatsResponse | null) {
    const slides = useMemo(() => buildSlides(review, globalStats), [globalStats, review]);
    const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
    const mobile = useMediaQuery('(max-width: 720px)');
    const controller = useMemo(
        () => createSlideshowController({ slides, hasClub: Boolean(review.club), reducedMotion }),
        [reducedMotion, review.club, slides]
    );
    const [state, setState] = useState(() => controller.getState());
    useEffect(() => {
        setState(controller.getState());
        return controller.subscribe((nextState) => setState(nextState));
    }, [controller]);

    return {
        slides,
        reducedMotion,
        mobile,
        controller,
        state,
        refs: {
            audioEngineRef: useRef<AudioEngine | null>(null),
            imagePoolRef: useRef<SlideImagePool | null>(null),
            introRef: useRef<IntroSequenceHandle | null>(null),
            peakMotionRef: useRef<Animation | null>(null),
            gradeBeatTimeRef: useRef<number | null>(null),
            lastTallyRef: useRef(0),
            introClockRef: useRef(0),
            swooshFallbackRef: useRef(false),
            closingRef: useRef(false),
            lastTimeRef: useRef(0)
        }
    };
}

function useBindRuntimeEffects(opts: {
    input: SlideshowRuntimeInput;
    core: ReturnType<typeof useSlideshowCore>;
    sfx: ReturnType<typeof useSlideshowSfx>;
    setClosing: (closing: boolean) => void;
    setSecretActive: (active: boolean) => void;
    setGradeRevealed: (revealed: boolean) => void;
}) {
    const { input, core, sfx, setClosing, setSecretActive, setGradeRevealed } = opts;
    const { slides, mobile, controller, state, refs } = core;
    const currentSlide = slides[state.index];
    const shared = { open: input.open, slides, state, controller, ...refs };

    useSlideshowLifecycle({
        ...shared,
        demo: Boolean(input.review.demo),
        dialogRef: input.dialogRef,
        sfxRef: sfx.sfxRef,
        setClosing,
        setSecretActive
    });
    useSlideTrackAndOverlayEffects({
        ...shared,
        demo: Boolean(input.review.demo),
        currentSlide,
        externalOverlayMode: input.externalOverlayMode,
        progressRefs: input.progressRefs,
        stopSlideSfx: sfx.stopSlideSfx,
        setGradeRevealed
    });
    useSlidePauseSyncEffects({
        open: input.open,
        state,
        closingRef: refs.closingRef,
        audioEngineRef: refs.audioEngineRef,
        activeClubAudioRef: sfx.activeClubAudioRef,
        sfxRef: sfx.sfxRef,
        stageRef: input.stageRef,
        swooshFallbackRef: refs.swooshFallbackRef
    });
    useSlideIntroAndPeakEffects({
        open: input.open,
        mobile,
        currentSlide,
        state,
        shellRef: input.shellRef,
        stageRef: input.stageRef,
        introRef: refs.introRef,
        peakMotionRef: refs.peakMotionRef
    });
    useSlideFitAndRevealEffects({
        open: input.open,
        currentSlide,
        state,
        stageRef: input.stageRef,
        frameRef: input.frameRef,
        contentRef: input.contentRef,
        imagePoolRef: refs.imagePoolRef
    });
    useSlideshowRafLoop({
        ...shared,
        mobile,
        stageRef: input.stageRef,
        progressRefs: input.progressRefs,
        sfxRef: sfx.sfxRef,
        muted: sfx.muted,
        onGradeReveal: () => setGradeRevealed(true)
    });
}

export function useSlideshowRuntime(opts: SlideshowRuntimeInput) {
    const core = useSlideshowCore(opts.review, opts.globalStats);
    const { slides, reducedMotion, mobile, controller, state, refs } = core;

    const [closing, setClosing] = useState(false);
    const [gradeRevealed, setGradeRevealed] = useState(false);
    const [lightboxSource, setLightboxSource] = useState<string | null>(null);
    const [secretActive, setSecretActive] = useState(false);

    const sfx = useSlideshowSfx(opts.open, refs.audioEngineRef);

    useBindRuntimeEffects({
        input: opts,
        core,
        sfx,
        setClosing,
        setSecretActive,
        setGradeRevealed
    });

    const closeExperience = useCloseExperienceAction({
        controller,
        shellRef: opts.shellRef,
        dialogRef: opts.dialogRef,
        audioEngineRef: refs.audioEngineRef,
        sfxRef: sfx.sfxRef,
        stopSlideSfx: sfx.stopSlideSfx,
        closingRef: refs.closingRef,
        reducedMotion,
        muted: sfx.muted,
        volume: sfx.volume,
        setClosing,
        onClose: opts.onClose
    });

    return {
        slides,
        state,
        mobile,
        closing,
        gradeRevealed,
        secretActive,
        lightboxSource,
        sfx,
        controller,
        closeExperience,
        openLightbox: useCallback(
            (source: string) => {
                if (
                    lightboxSource ||
                    refs.closingRef.current ||
                    controller.getState().introActive
                ) {
                    return;
                }
                controller.openOverlay('lightbox');
                setLightboxSource(source);
            },
            [controller, lightboxSource, refs.closingRef]
        ),
        closeLightbox: useCallback(() => {
            setLightboxSource(null);
            controller.closeOverlay('lightbox');
        }, [controller])
    };
}
