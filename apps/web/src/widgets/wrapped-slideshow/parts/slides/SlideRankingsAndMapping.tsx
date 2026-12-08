'use client';

import { formatScoreAccuracy } from '@/entities/wrapped-review';
import { ComboBadge } from '@/entities/wrapped-review';
import { formatNumber } from '@/shared/lib';
import { SafeImg } from '@/shared/ui';
import type { SlideDefinition } from '../../model/slide-types';
import { BlueprintDecoration, MicrophoneDecoration, PersonDecoration } from '../SlideDecorations';
import { SlideDate, SlideGrade } from '../SlidePrimitives';

export function PlaysSlideView({
    slide,
    gradeRevealed
}: {
    slide: Extract<SlideDefinition, { kind: 'plays' }>;
    gradeRevealed: boolean;
}) {
    return (
        <>
            <PersonDecoration />
            <ol className="story-plays">
                {slide.scores.map((score, i) => {
                    const linked = !slide.demo && /^[1-9]\d*$/.test(String(score.id));
                    const body = (
                        <>
                            <span className="story-place">0{i + 1}</span>
                            <span className="story-map-thumb">
                                {score.coverSrc ? (
                                    <SafeImg src={score.coverSrc} loading="eager" />
                                ) : null}
                                <SlideGrade rank={score.rank} revealed={gradeRevealed} />
                            </span>
                            <div className="story-map-info">
                                <b>{score.title}</b>
                                <span>
                                    {score.artist}{' '}
                                    <span className="story-map-mods">{score.mods || 'NM'}</span>
                                </span>
                                <span>
                                    {score.version || 'Unknown difficulty'}, Mapped by{' '}
                                    {score.creator}
                                </span>
                            </div>
                            <div className="story-map-result">
                                <strong className="story-map-pp" title={`${score.pp} pp`}>
                                    {formatNumber(Math.round(score.pp))} <small>pp</small>
                                </strong>
                                <span className="play-accuracy">
                                    {formatScoreAccuracy(score.accuracy)},{' '}
                                    <ComboBadge combo={score.combo} fullCombo={score.fullCombo} />
                                </span>
                                <span className="story-map-date">
                                    <SlideDate value={score.date} />
                                </span>
                            </div>
                        </>
                    );

                    return (
                        <li key={`${score.id}-${i}`}>
                            {linked ? (
                                <a
                                    className="story-play-link"
                                    href={`https://osu.ppy.sh/scores/${encodeURIComponent(String(score.id))}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                >
                                    {body}
                                </a>
                            ) : (
                                body
                            )}
                        </li>
                    );
                })}
            </ol>
            {slide.scores.length === 0 ? <p>No 2026 PP scores available.</p> : null}
        </>
    );
}

export function MappersSlideView({
    slide
}: {
    slide: Extract<SlideDefinition, { kind: 'mappers' }>;
}) {
    return (
        <>
            <BlueprintDecoration />
            <ol className="story-ranking story-mapper-ranking">
                {slide.rows.map((row, i) => {
                    const userParam =
                        typeof row.userId === 'number' &&
                        Number.isSafeInteger(row.userId) &&
                        row.userId > 0
                            ? String(row.userId)
                            : row.name;
                    return (
                        <li key={`${row.userId ?? 'name'}-${row.name}`}>
                            <span className="story-place">0{i + 1}</span>
                            <span className="story-mapper-avatar" aria-hidden="true">
                                {[...row.name][0] ?? '?'}
                                {row.avatarSrc ? (
                                    <SafeImg
                                        src={row.avatarSrc}
                                        width={40}
                                        height={40}
                                        loading="eager"
                                    />
                                ) : null}
                            </span>
                            <b>
                                <a
                                    className="story-mapper-profile"
                                    href={`https://osu.ppy.sh/users/${encodeURIComponent(userParam)}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                >
                                    {row.name}
                                </a>
                            </b>
                            <span>
                                {formatNumber(row.count)} {row.count === 1 ? 'score' : 'scores'}
                            </span>
                        </li>
                    );
                })}
            </ol>
            {slide.rows.length === 0 ? <p>No mapper rankings available.</p> : null}
        </>
    );
}

export function ArtistsSlideView({
    slide
}: {
    slide: Extract<SlideDefinition, { kind: 'artists' }>;
}) {
    return (
        <>
            <MicrophoneDecoration />
            <ol className="story-ranking story-mapper-ranking">
                {slide.rows.map((row, i) => (
                    <li key={row.name}>
                        <span className="story-place">0{i + 1}</span>
                        <span
                            className="story-mapper-avatar story-artist-avatar"
                            aria-hidden="true"
                        >
                            {[...row.name][0] ?? '?'}
                            {row.primarySrc || row.fallbackSrc ? (
                                <SafeImg
                                    src={row.primarySrc}
                                    fallbackSrc={row.fallbackSrc}
                                    width={40}
                                    height={40}
                                    loading="eager"
                                />
                            ) : null}
                        </span>
                        <b>
                            <a
                                className="story-artist-search"
                                href={`https://osu.ppy.sh/beatmapsets?q=${encodeURIComponent(row.name)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                            >
                                {row.name}
                            </a>
                        </b>
                        <span>
                            {formatNumber(row.count)} {row.count === 1 ? 'score' : 'scores'}
                        </span>
                    </li>
                ))}
            </ol>
            {slide.rows.length === 0 ? <p>No artist rankings available.</p> : null}
        </>
    );
}
