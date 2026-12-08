'use client';

import {
    accuracyRank,
    favoriteModLabel,
    favoriteModNote,
    favoriteModPercentage
} from '@/entities/wrapped-review';
import { ModIcons } from '@/features/mod-breakdown';
import { MONTH_FULL_NAMES, formatNumber } from '@/shared/lib';
import { ExternalArrowIcon, SafeImg } from '@/shared/ui';
import type { SlideDefinition } from '../../model/slide-types';
import { BookDecoration, CrosshairDecoration, PlayDecoration } from '../SlideDecorations';
import { SlideCountNumber, SlideGrade } from '../SlidePrimitives';

export function OpeningSlideView() {
    return (
        <>
            <div className="story-record" aria-hidden="true">
                <svg
                    viewBox="0 0 24 24"
                    width={28}
                    height={28}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={1.75}
                >
                    <circle cx="12" cy="12" r="9.5" />
                    <circle cx="12" cy="12" r="3" />
                </svg>
            </div>
            <p>
                One more try.
                <br />A whole year of you.
            </p>
        </>
    );
}

export function PlaycountSlideView({
    slide
}: {
    slide: Extract<SlideDefinition, { kind: 'playcount' }>;
}) {
    const peakName = slide.peakMonth != null ? MONTH_FULL_NAMES[slide.peakMonth] : null;
    return (
        <>
            <PlayDecoration />
            <SlideCountNumber value={slide.playcount} suffix="plays in 2026" />
            <p>
                {peakName && slide.peakCount != null ? (
                    <>
                        <b>{peakName}</b> led the way with{' '}
                        <b>{formatNumber(slide.peakCount)} plays.</b>
                    </>
                ) : (
                    'No monthly activity returned yet.'
                )}
            </p>
        </>
    );
}

export function FlowSlideView({
    slide,
    gradeRevealed
}: {
    slide: Extract<SlideDefinition, { kind: 'flow' }>;
    gradeRevealed: boolean;
}) {
    const accuracyDisplay = slide.accuracy == null ? '-' : `${slide.accuracy.toFixed(2)}%`;
    const accuracyGrade =
        slide.accuracy != null && Number.isFinite(slide.accuracy)
            ? accuracyRank(slide.accuracy)
            : null;
    const cs = slide.comboScore;
    const linked = Boolean(cs && !slide.demo && /^[1-9]\d*$/.test(String(cs.id)));

    const comboCardContent = cs ? (
        <>
            {cs.coverSrc ? (
                <SafeImg className="story-combo-cover" src={cs.coverSrc} loading="eager" />
            ) : null}
            <b>{cs.title}</b>
            <small>{[cs.artist, cs.version].filter(Boolean).join(' / ')}</small>
            <small>Mapped by {cs.creator || 'Unknown mapper'}</small>
        </>
    ) : null;

    let comboScoreEl: React.ReactNode = null;
    if (cs && linked) {
        comboScoreEl = (
            <a
                className="story-combo-score"
                href={`https://osu.ppy.sh/scores/${encodeURIComponent(String(cs.id))}`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`View highest combo score: ${cs.title}`}
            >
                {comboCardContent}
                <small className="story-inline-link">
                    View score <ExternalArrowIcon size={13} />
                </small>
            </a>
        );
    } else if (cs) {
        comboScoreEl = <div className="story-combo-score">{comboCardContent}</div>;
    }

    return (
        <>
            <CrosshairDecoration />
            <div className="story-duo">
                <div>
                    <strong>{accuracyDisplay}</strong>
                    <span className="story-accuracy-label">
                        average accuracy
                        {accuracyGrade ? (
                            <SlideGrade rank={accuracyGrade} revealed={gradeRevealed} />
                        ) : null}
                    </span>
                    <div className="story-favorite-mod">
                        <span>FAVORITE MOD</span>
                        <b>
                            <ModIcons mods={slide.favoriteMod?.mods ?? []} />
                            {favoriteModLabel(slide.favoriteMod)}
                        </b>
                        <small>
                            <span
                                className="favorite-mod-count"
                                title={favoriteModPercentage(slide.favoriteMod)}
                            >
                                {favoriteModNote(slide.favoriteMod)}
                            </span>{' '}
                            (2026 selection)
                        </small>
                    </div>
                </div>
                <div>
                    <strong>{formatNumber(slide.combo)}×</strong>
                    <span>highest combo</span>
                    {comboScoreEl}
                </div>
            </div>
        </>
    );
}

export function PersonalModsSlideView({
    slide
}: {
    slide: Extract<SlideDefinition, { kind: 'personal-mods' }>;
}) {
    return (
        <>
            <BookDecoration />
            {slide.rows.length === 0 ? (
                <p className="global-empty">No selected scores available to rank mods.</p>
            ) : (
                <ol className="global-mod-usage personal-mod-usage">
                    {slide.rows.map((row) => (
                        <li key={row.mod}>
                            <span className="global-place">
                                {String(row.rank).padStart(2, '0')}
                            </span>
                            <span className="global-mod-name">
                                <ModIcons mods={[row.mod]} />
                                <b>{row.mod === 'NM' ? 'No Mod' : row.mod}</b>
                            </span>
                            <span className="global-mod-count">
                                <strong>{row.count}</strong> {row.count === 1 ? 'score' : 'scores'}
                                <small>
                                    {row.percentage.toFixed(2)}% of {row.total}
                                </small>
                            </span>
                        </li>
                    ))}
                </ol>
            )}
        </>
    );
}
