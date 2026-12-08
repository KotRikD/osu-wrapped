'use client';

import { useEffect, useRef } from 'react';
import {
    type SlideRendererProps,
    buildSlideClassName,
    renderHeadingContent,
    renderSlideBody
} from './SlideBodySwitch';
import { SlideFinaleView } from './SlideFinaleView';

export type { SlideRendererProps };

export function SlideRenderer(props: SlideRendererProps) {
    const { slide, clubRevealed, clubHatching, reducedMotion } = props;
    const slideRef = useRef<HTMLDivElement | null>(null);
    const headingRef = useRef<HTMLHeadingElement | null>(null);
    const prevRevealedRef = useRef(clubRevealed);

    useEffect(() => {
        if (slide.kind !== 'club') return;
        const wasRevealed = prevRevealedRef.current;
        prevRevealedRef.current = clubRevealed;
        if (!wasRevealed && clubRevealed && headingRef.current) {
            headingRef.current.tabIndex = -1;
            headingRef.current.focus({ preventScroll: true });
        }
        const el = slideRef.current;
        if (!el || reducedMotion || !clubRevealed || typeof el.getAnimations !== 'function') return;
        el.classList.add('club-reveal-animating');
        const animations = el
            .getAnimations({ subtree: true })
            .filter((anim) => Number.isFinite(anim.effect?.getComputedTiming().endTime));
        Promise.allSettled(animations.map((anim) => anim.finished)).then(() => {
            if (el.isConnected) el.classList.remove('club-reveal-animating');
        });
    }, [clubRevealed, reducedMotion, slide.kind]);

    const className = buildSlideClassName({ slide, clubRevealed, clubHatching });

    if (slide.kind === 'final') {
        return (
            <div ref={slideRef} className={className}>
                <SlideFinaleView
                    slide={slide}
                    review={props.review}
                    introActive={props.introActive}
                    reducedMotion={props.reducedMotion}
                    recapLayout={props.recapLayout}
                    onFlipLayout={props.onFlipRecapLayout}
                    onExpandPreview={props.onExpandRecapPreview}
                    onSave={props.onSaveRecap}
                    onShare={props.onShareRecap}
                    onReview={props.onExploreNumbers}
                />
            </div>
        );
    }

    const clubWaiting = slide.kind === 'club' && Boolean(slide.club) && !clubRevealed;

    return (
        <div ref={slideRef} className={className}>
            <span className="story-eyebrow">{slide.eyebrow}</span>
            <h2 ref={headingRef}>{renderHeadingContent(slide, clubWaiting)}</h2>
            <div className="story-body" aria-live={slide.kind === 'club' ? 'polite' : undefined}>
                {renderSlideBody(props)}
            </div>
            <p className="story-footnote">{slide.note}</p>
        </div>
    );
}
