'use client';

import type { RecapLayout } from '@/shared/config';
import { ImageLightbox } from '@/shared/ui';
import { useEffect, useRef, useState } from 'react';
import type { GlobalStatsResponse, WrappedReview } from '@osu-wrapped/contracts';
import { useSlideshowDialog } from '../hooks/use-slideshow-dialog';
import { useSlideshowRuntime } from '../hooks/use-slideshow-runtime';
import { SlideRenderer } from '../parts/SlideRenderer';
import {
    SlideshowBottomBar,
    type SlideshowRecapSetter,
    SlideshowStageViewport,
    SlideshowTopChrome
} from '../parts/SlideshowChrome';

export interface WrappedSlideshowProps {
    open: boolean;
    review: WrappedReview;
    globalStats: GlobalStatsResponse | null;
    externalOverlayMode?: 'download' | 'share' | null;
    onClose: () => void;
    onOpenRecap: (mode: 'download' | 'share', layout: RecapLayout) => void;
    onExploreNumbers?: () => void;
}

function SlideshowStageContent(opts: {
    review: WrappedReview;
    rt: ReturnType<typeof useSlideshowRuntime>;
    recapLayout: RecapLayout;
    setRecapLayout: SlideshowRecapSetter;
    onOpenRecap: (mode: 'download' | 'share', layout: RecapLayout) => void;
    onExploreNumbers?: () => void;
}) {
    const { review, rt, recapLayout, setRecapLayout, onOpenRecap, onExploreNumbers } = opts;
    const slide = rt.slides[rt.state.index];
    if (!slide) return null;
    return (
        <SlideRenderer
            key={slide.id}
            slide={slide}
            slideIndex={rt.state.index}
            review={review}
            introActive={rt.state.introActive}
            animationsSkipped={rt.state.animationsSkipped}
            reducedMotion={rt.state.reducedMotion}
            gradeRevealed={rt.gradeRevealed}
            clubRevealed={rt.state.clubRevealed}
            clubHatching={rt.state.clubHatching}
            chosenQuizIndex={rt.state.answers.get(rt.state.index)}
            recapLayout={recapLayout}
            onAnswerQuiz={(idx, choice, correct) => {
                if (rt.controller.answerQuiz(idx, choice)) {
                    rt.sfx.sfxRef.current?.quizSounds.play(correct, rt.sfx.muted);
                }
            }}
            onBeginClubReveal={() => {
                if (rt.controller.beginClubReveal()) {
                    rt.sfx.playClubSound(
                        rt.state.reducedMotion ? 'reveal' : 'charge',
                        rt.state.paused
                    );
                }
            }}
            onCompleteClubReveal={() => {
                rt.sfx.playClubSound('reveal', rt.state.paused);
                rt.controller.completeClubReveal();
            }}
            onFlipRecapLayout={() =>
                setRecapLayout((prev) => (prev === 'portrait' ? 'landscape' : 'portrait'))
            }
            onExpandRecapPreview={rt.openLightbox}
            onSaveRecap={(layout) => onOpenRecap('download', layout)}
            onShareRecap={(layout) => onOpenRecap('share', layout)}
            onExploreNumbers={() => rt.closeExperience(onExploreNumbers)}
        />
    );
}

function useSlideshowDomRefs() {
    return {
        dialogRef: useRef<HTMLDialogElement | null>(null),
        shellRef: useRef<HTMLDivElement | null>(null),
        stageRef: useRef<HTMLDivElement | null>(null),
        frameRef: useRef<HTMLDivElement | null>(null),
        contentRef: useRef<HTMLDivElement | null>(null),
        progressRefs: useRef<Array<HTMLProgressElement | null>>([])
    };
}

/** Interactive 29/30-slide fullscreen wrapped experience with crossfading audio & recap cards. */
export function WrappedSlideshow(props: WrappedSlideshowProps) {
    const {
        open,
        review,
        globalStats,
        externalOverlayMode = null,
        onClose,
        onOpenRecap,
        onExploreNumbers
    } = props;
    const refs = useSlideshowDomRefs();
    const { dialogRef, shellRef, stageRef, frameRef, contentRef, progressRefs } = refs;
    const [recapLayout, setRecapLayout] = useState<RecapLayout>('landscape');
    const [backdropFailed, setBackdropFailed] = useState(false);

    const rt = useSlideshowRuntime({
        open,
        review,
        globalStats,
        externalOverlayMode,
        ...refs,
        onClose
    });

    const slide = rt.slides[rt.state.index];
    useEffect(() => setBackdropFailed(false), [slide?.artwork, slide?.id]);
    const restoreDialogFocus = useSlideshowDialog({ open, dialogRef, stageRef, rt });

    if (!open || !slide) return null;
    const showArtwork = Boolean(slide.artwork && !backdropFailed);

    return (
        <>
            <dialog
                ref={dialogRef}
                className={`story-dialog${rt.mobile ? ' story-mobile' : ''}${rt.closing ? ' story-closing' : ''}`}
                aria-label="Your osu! Wrapped experience"
                onCancel={(event) => {
                    event.preventDefault();
                    rt.closeExperience();
                }}
                onClose={() => {
                    if (dialogRef.current?.open) return;
                    restoreDialogFocus();
                }}
            >
                <div
                    ref={shellRef}
                    className={`story-shell story-theme-${slide.theme}${showArtwork ? ' story-has-artwork' : ''}${rt.state.paused ? ' story-paused' : ''}`}
                    onPointerDown={() => {
                        rt.sfx.sfxRef.current?.quizSounds.unlock();
                        rt.sfx.sfxRef.current?.counterSounds.unlock();
                    }}
                >
                    {showArtwork ? (
                        <img
                            key={slide.artwork}
                            className="story-backdrop"
                            src={slide.artwork}
                            alt=""
                            referrerPolicy="no-referrer"
                            onError={() => setBackdropFailed(true)}
                        />
                    ) : null}
                    <div className="story-orb story-orb-one" />
                    <div className="story-orb story-orb-two" />
                    <SlideshowTopChrome
                        year={review.year}
                        demo={Boolean(review.demo)}
                        rt={rt}
                        progressRefs={progressRefs}
                    />
                    <SlideshowStageViewport
                        mobile={rt.mobile}
                        stageRef={stageRef}
                        frameRef={frameRef}
                        contentRef={contentRef}
                        onNextOrClose={() => {
                            if (!rt.controller.next()) rt.closeExperience();
                        }}
                        onPrev={() => rt.controller.prev()}
                    >
                        <SlideshowStageContent
                            review={review}
                            rt={rt}
                            recapLayout={recapLayout}
                            setRecapLayout={setRecapLayout}
                            onOpenRecap={onOpenRecap}
                            onExploreNumbers={onExploreNumbers}
                        />
                    </SlideshowStageViewport>
                    <SlideshowBottomBar rt={rt} />
                </div>
            </dialog>
            <ImageLightbox
                open={Boolean(rt.lightboxSource)}
                source={rt.lightboxSource}
                alt={`${review.user.username}’s ${review.year} recap card`}
                onClose={rt.closeLightbox}
            />
        </>
    );
}
