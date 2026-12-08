'use client';

import type { RecapLayout } from '@/shared/config';
import { ArrowLeftIcon, ArrowRightIcon, CloseIcon, PauseIcon, PlayTriangleIcon } from '@/shared/ui';
import { type PointerEvent, type ReactNode, useRef } from 'react';
import type { useSlideshowRuntime } from '../hooks/use-slideshow-runtime';

function VolumeControl(opts: {
    muted: boolean;
    volumePercent: number;
    onToggleMute: () => void;
    onChangeVolume: (percent: number) => void;
}) {
    const effective = opts.muted ? 0 : opts.volumePercent;

    return (
        <div className="story-volume-control">
            <button
                type="button"
                data-story-mute
                aria-label={opts.muted ? 'Unmute slide audio' : 'Mute slide audio'}
                title={opts.muted ? 'Unmute audio' : 'Mute audio'}
                aria-pressed={opts.muted}
                onClick={opts.onToggleMute}
            >
                <svg
                    viewBox="0 0 24 24"
                    width="18"
                    height="18"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                >
                    <path d="M11 5 6 9H3v6h3l5 4Z" />
                    <g className="story-speaker-waves">
                        <path d="M15 8a6 6 0 0 1 0 8M18 5a10 10 0 0 1 0 14" />
                    </g>
                    <path className="story-speaker-muted" d="m16 9 6 6m0-6-6 6" />
                </svg>
            </button>
            <div className="story-volume-popup">
                <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={effective}
                    data-story-volume
                    aria-label="Slide volume"
                    aria-valuetext={`${effective} percent`}
                    onChange={(event) => opts.onChangeVolume(Number(event.target.value))}
                />
                <output data-story-volume-value aria-hidden="true">
                    {effective}%
                </output>
            </div>
        </div>
    );
}

export function SlideshowTopChrome(opts: {
    year: number;
    demo: boolean;
    rt: ReturnType<typeof useSlideshowRuntime>;
    progressRefs: React.RefObject<Array<HTMLProgressElement | null>>;
}) {
    const { year, demo, rt, progressRefs } = opts;
    const waiting = rt.controller.isWaitingForInteraction();
    let pauseContent: React.ReactNode;
    if (waiting) {
        pauseContent = <span>Your turn</span>;
    } else if (rt.state.paused) {
        pauseContent = (
            <>
                <span>Play</span>
                <PlayTriangleIcon size={13} />
            </>
        );
    } else {
        pauseContent = (
            <>
                <span>Pause</span>
                <PauseIcon size={13} />
            </>
        );
    }

    return (
        <>
            <div className="story-progress" aria-label="Story slides">
                {rt.slides.map((s, i) => (
                    <button
                        key={s.id}
                        type="button"
                        data-story-step={i}
                        disabled={rt.closing}
                        aria-label={`Go to slide ${i + 1}`}
                        aria-current={i === rt.state.index ? 'step' : 'false'}
                        onClick={() => rt.controller.goTo(i)}
                    >
                        <progress
                            ref={(el) => {
                                progressRefs.current[i] = el;
                            }}
                            max={1000}
                        />
                    </button>
                ))}
            </div>
            <div className="story-top">
                <span>
                    osu! wrapped / {year}
                    {demo ? ' (DEMO)' : ''}
                </span>
                <div>
                    <VolumeControl
                        muted={rt.sfx.muted}
                        volumePercent={Math.round(rt.sfx.volume * 100)}
                        onToggleMute={rt.sfx.toggleMute}
                        onChangeVolume={rt.sfx.changeVolume}
                    />
                    <button
                        type="button"
                        data-story-pause
                        disabled={rt.closing || Boolean(waiting || rt.secretActive)}
                        aria-label={rt.controller.getPauseAriaLabel()}
                        onClick={() => {
                            if (!(rt.secretActive && rt.state.paused)) rt.controller.togglePause();
                        }}
                    >
                        {pauseContent}
                    </button>
                    <button
                        type="button"
                        data-story-close
                        disabled={rt.closing}
                        aria-label="Close experience"
                        onClick={() => rt.closeExperience()}
                    >
                        <span>Close</span>
                        <CloseIcon size={13} />
                    </button>
                </div>
            </div>
        </>
    );
}

export function SlideshowStageViewport(opts: {
    mobile: boolean;
    stageRef: React.RefObject<HTMLDivElement | null>;
    frameRef: React.RefObject<HTMLDivElement | null>;
    contentRef: React.RefObject<HTMLDivElement | null>;
    onNextOrClose: () => void;
    onPrev: () => void;
    children: ReactNode;
}) {
    const touchXRef = useRef<number | null>(null);

    return (
        <div
            ref={opts.stageRef}
            className="story-stage story-stage-fitted"
            tabIndex={0}
            onPointerDown={(event: PointerEvent<HTMLDivElement>) => {
                touchXRef.current = null;
                const target = event.target as HTMLElement | null;
                if (
                    opts.mobile &&
                    event.pointerType !== 'mouse' &&
                    !target?.closest('button,a,input,textarea,select')
                ) {
                    touchXRef.current = event.clientX;
                }
            }}
            onPointerUp={(event: PointerEvent<HTMLDivElement>) => {
                if (touchXRef.current === null) return;
                const delta = event.clientX - touchXRef.current;
                touchXRef.current = null;
                if (Math.abs(delta) > 45) {
                    if (delta < 0) opts.onNextOrClose();
                    else opts.onPrev();
                }
            }}
            onPointerCancel={() => {
                touchXRef.current = null;
            }}
        >
            <div ref={opts.frameRef} className="story-fit-frame">
                <div ref={opts.contentRef} className="story-fit-content">
                    {opts.children}
                </div>
            </div>
        </div>
    );
}

export function SlideshowBottomBar({ rt }: { rt: ReturnType<typeof useSlideshowRuntime> }) {
    return (
        <div className="story-bottom">
            <button
                type="button"
                data-story-prev
                disabled={rt.state.index === 0 || rt.closing}
                aria-label="Previous slide"
                onClick={() => rt.controller.prev()}
            >
                <ArrowLeftIcon size={14} />
                <span>Back</span>
            </button>
            <span className="story-counter" role="status" aria-live="polite">
                {rt.state.index + 1} / {rt.slides.length}
            </span>
            <button
                type="button"
                data-story-next
                disabled={rt.closing}
                onClick={() => {
                    if (!rt.controller.next()) rt.closeExperience();
                }}
            >
                <span>
                    {rt.controller.getNextLabel().replace(' →', '').replace(' ✓', '').trim()}
                </span>
                {rt.state.index < rt.slides.length - 1 ? <ArrowRightIcon size={14} /> : null}
            </button>
        </div>
    );
}

export type SlideshowRecapSetter = React.Dispatch<React.SetStateAction<RecapLayout>>;
