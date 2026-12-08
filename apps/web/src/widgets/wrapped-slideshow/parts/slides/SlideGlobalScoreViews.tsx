'use client';

import { formatScoreAccuracy } from '@/entities/wrapped-review';
import { ComboBadge } from '@/entities/wrapped-review';
import { ModIcons } from '@/features/mod-breakdown';
import { formatScoreDate } from '@/shared/lib';
import { SafeImg } from '@/shared/ui';
import type { SlideDefinition } from '../../model/slide-types';
import { CrownDecoration } from '../SlideDecorations';
import { ExclamationDecoration, PodiumDecoration } from '../SlideGlobalDecorations';
import { SlideCountNumber, SlideDate, SlideGrade, StoryUserAvatar } from '../SlidePrimitives';

export function GlobalScoreSlideView({
    slide,
    gradeRevealed
}: {
    slide: Extract<SlideDefinition, { kind: 'global-score' }>;
    gradeRevealed: boolean;
}) {
    const score = slide.score;
    return (
        <>
            <CrownDecoration />
            {score ? (
                <>
                    <div className="story-score-heading">
                        <SlideCountNumber
                            value={Math.round(score.pp)}
                            suffix="pp"
                            title={`${score.pp} pp`}
                        />
                        <SlideGrade rank={score.rank} revealed={gradeRevealed} />
                    </div>
                    <a
                        className="global-featured-player"
                        href={`https://osu.ppy.sh/users/${encodeURIComponent(String(score.userId))}`}
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        <StoryUserAvatar username={score.username} src={score.userAvatarSrc} />
                        <b>{score.username}</b>
                    </a>
                    <a
                        className="global-featured-score-link"
                        href={`https://osu.ppy.sh/scores/${encodeURIComponent(String(score.scoreId))}`}
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        <b>{score.title}</b>
                        <span>{score.artist}</span>
                        <span>
                            {score.version}, mapped by {score.creator}
                        </span>
                    </a>
                    <div className="story-tags">
                        {score.mods}, {formatScoreAccuracy(score.accuracy)},{' '}
                        <ComboBadge combo={score.combo} fullCombo={score.fullCombo} />
                    </div>
                    <p className="story-score-date">
                        <SlideDate value={score.date} /> (Click the play to view score)
                    </p>
                </>
            ) : (
                <p>Global plays are temporarily unavailable.</p>
            )}
        </>
    );
}

export function GlobalPlaysSlideView({
    slide
}: {
    slide: Extract<SlideDefinition, { kind: 'global-plays' }>;
}) {
    let body: React.ReactNode;
    if (!slide.available) {
        body = (
            <div className="global-empty" role="status">
                Global plays are temporarily unavailable. Try the Global Stats tab again later.
            </div>
        );
    } else if (slide.scores.length === 0) {
        body = <div className="global-empty">No recorded 2026 plays returned for this mode.</div>;
    } else {
        body = (
            <ol className="global-plays global-plays-story">
                {slide.scores.map((row, index) => {
                    const url =
                        Number.isSafeInteger(row.scoreId) && row.scoreId > 0
                            ? `https://osu.ppy.sh/scores/${row.scoreId}`
                            : `https://osu.ppy.sh/beatmaps/${encodeURIComponent(String(row.beatmapId))}`;
                    return (
                        <li key={row.scoreId}>
                            <span className="global-place">
                                {String(index + 1).padStart(2, '0')}
                            </span>
                            <a
                                className="global-thumbnail"
                                href={url}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={`Open score for ${row.title}`}
                            >
                                {row.coverSrc ? (
                                    <SafeImg src={row.coverSrc} loading="eager" />
                                ) : null}
                                <SlideGrade rank={row.rank} revealed />
                            </a>
                            <div className="global-song">
                                <a
                                    className="global-score-link"
                                    href={url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                >
                                    {row.title}
                                </a>
                                <span>
                                    <a
                                        href={`https://osu.ppy.sh/users/${encodeURIComponent(String(row.userId))}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                    >
                                        {row.username}
                                    </a>{' '}
                                    [{row.mods}]
                                </span>
                                <small>
                                    {[row.artist, row.version].filter(Boolean).join(' / ')}
                                </small>
                            </div>
                            <div className="global-result">
                                <a
                                    className="global-pp-link"
                                    href={url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    title={`${row.pp} pp`}
                                >
                                    <strong>
                                        {Math.round(row.pp).toLocaleString('en-US')}{' '}
                                        <small>pp</small>
                                    </strong>
                                </a>
                                <span className="play-accuracy">
                                    {formatScoreAccuracy(row.accuracy)},{' '}
                                    <ComboBadge combo={row.combo} fullCombo={row.fullCombo} />
                                </span>
                                <span>{formatScoreDate(row.date)} UTC</span>
                            </div>
                        </li>
                    );
                })}
            </ol>
        );
    }

    return (
        <>
            <PodiumDecoration />
            {body}
        </>
    );
}

export function GlobalModsSlideView({
    slide
}: {
    slide: Extract<SlideDefinition, { kind: 'global-mods' }>;
}) {
    return (
        <>
            <ExclamationDecoration />
            {slide.mods.length === 0 ? (
                <p className="global-empty">No global scores are available to rank mods.</p>
            ) : (
                <ol className="global-mod-usage">
                    {slide.mods.map((row) => (
                        <li key={row.mod}>
                            <span className="global-place">
                                {String(row.rank).padStart(2, '0')}
                            </span>
                            <span className="global-mod-name">
                                <ModIcons mods={[row.mod]} />
                                <b>{row.mod === 'NM' ? 'No Mod' : row.mod}</b>
                            </span>
                            <span
                                className="global-mod-count"
                                title={`${row.percentage.toFixed(2)}% of ${row.total} scores`}
                            >
                                <strong>{row.count}</strong> {row.count === 1 ? 'play' : 'plays'}
                                <small>{row.percentage.toFixed(2)}%</small>
                            </span>
                        </li>
                    ))}
                </ol>
            )}
        </>
    );
}
