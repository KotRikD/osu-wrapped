'use client';

import { LOGIN_HREF } from '@/features/auth';
import { formatNumber } from '@/shared/lib';
import { ExternalArrowIcon } from '@/shared/ui';
import { type MouseEvent, useEffect, useRef, useState } from 'react';

export interface HeroSectionProps {
    connected: boolean;
    liveActive: boolean;
    previewPlayer: string | null;
    generatedCount: number | null;
    onPrimaryClick: (event: MouseEvent<HTMLAnchorElement>) => void;
    onDemoClick?: () => void;
}

function useAnimatedCount(target: number | null): { value: number | null; animating: boolean } {
    const [display, setDisplay] = useState<number | null>(target);
    const [animating, setAnimating] = useState(false);
    const prevRef = useRef<number>(0);

    useEffect(() => {
        if (target === null || !Number.isFinite(target)) {
            setDisplay(null);
            setAnimating(false);
            return;
        }
        const reduced =
            typeof window !== 'undefined' &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (reduced || target <= 0) {
            prevRef.current = target;
            setDisplay(target);
            setAnimating(false);
            return;
        }

        const from = prevRef.current === target ? 0 : prevRef.current;
        const duration = 700;
        const start = performance.now();
        let rafId = 0;
        setAnimating(true);

        const step = (now: number) => {
            const progress = Math.min(1, (now - start) / duration);
            const eased = 1 - Math.pow(1 - progress, 3);
            const nextVal = Math.round(from + (target - from) * eased);
            setDisplay(nextVal);
            if (progress < 1) {
                rafId = window.requestAnimationFrame(step);
            } else {
                prevRef.current = target;
                setDisplay(target);
                setAnimating(false);
            }
        };

        rafId = window.requestAnimationFrame(step);
        return () => window.cancelAnimationFrame(rafId);
    }, [target]);

    return { value: display, animating };
}

/** Landing hero section with primary OAuth CTA, animated live wrap counter, and osu! pattern artwork. */
export function HeroSection({
    connected,
    liveActive,
    previewPlayer,
    generatedCount,
    onPrimaryClick
}: HeroSectionProps) {
    const primaryLabel = previewPlayer ? 'View player Wrapped' : 'Get my Wrapped';
    const interceptHref = connected || liveActive;
    const { value: animatedCount, animating } = useAnimatedCount(generatedCount);
    const wrapWord = (animatedCount ?? generatedCount) === 1 ? 'wrap' : 'wraps';

    return (
        <section className="hero">
            <div className="hero-copy">
                <h1>
                    One more try.
                    <br />
                    One <em>unforgettable</em>
                    <br />
                    year.
                </h1>
                <p>
                    See your standout 2026 plays, discover your playstyle club, and replay your year
                    in rhythm from the 2026 scores in your current top 200.
                </p>
                <div className="actions">
                    <a
                        className="button primary"
                        id="get-wrapped"
                        href={interceptHref ? '#inside' : LOGIN_HREF}
                        onClick={onPrimaryClick}
                    >
                        <span>{primaryLabel}</span>
                        <ExternalArrowIcon size={16} />
                    </a>
                </div>
                <div className="small-note">
                    <span>Free, fan-made, powered by your osu! profile.</span>
                    {animatedCount !== null ? (
                        <span
                            id="wrap-counter"
                            className={animating ? 'is-counting' : undefined}
                            aria-live="polite"
                        >
                            <strong className="wrap-counter-num">
                                {formatNumber(animatedCount)}
                            </strong>{' '}
                            {wrapWord} generated worldwide
                        </span>
                    ) : null}
                </div>
            </div>

            <div className="hero-art" aria-label="Decorative osu hit circles">
                <div className="orbit orbit-a" />
                <div className="orbit orbit-b" />
                <span className="art-label">KEEP YOUR RHYTHM.</span>
                <div className="trail" />
                <div className="hit hit-one">1</div>
                <div className="hit hit-two">2</div>
                <div className="hit hit-three">3</div>
                <div className="hit hit-four">4</div>
                <span className="art-star" aria-hidden="true">
                    <svg
                        viewBox="0 0 40 40"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="4"
                        strokeLinecap="round"
                    >
                        <path d="M20 4V36M4 20H36M9 9L31 31M9 31L31 9" />
                    </svg>
                </span>
                <span className="art-score">
                    <span className="hit-result-50">50</span> <i>300</i> 100
                </span>
                <div className="art-bottom">
                    <span>A YEAR WORTH PLAYING BACK</span>
                    <ExternalArrowIcon size={12} />
                </div>
            </div>
        </section>
    );
}
