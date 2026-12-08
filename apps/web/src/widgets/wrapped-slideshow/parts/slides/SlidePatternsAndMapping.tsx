'use client';

import { assignMappingClub, mappingClubArtwork } from '@/entities/club';
import { skillsetCoverage } from '@/entities/wrapped-review';
import { formatNumber } from '@/shared/lib';
import { ExternalArrowIcon, MusicNoteIcon, SafeImg, StarIcon } from '@/shared/ui';
import { GAME_MODE_IDS } from '@osu-wrapped/contracts';
import type { SlideDefinition } from '../../model/slide-types';
import { BlueprintDecoration, ChartDecoration, PieDecoration } from '../SlideDecorations';
import { SlideCountNumber } from '../SlidePrimitives';

export function BeatmapAveragesSlideView({
    slide
}: {
    slide: Extract<SlideDefinition, { kind: 'beatmap-averages' }>;
}) {
    return (
        <>
            <ChartDecoration />
            <section className="panel beatmap-averages">
                <div className="panel-heading">
                    <h3>Your average beatmap</h3>
                    <span className="panel-meta">
                        {formatNumber(slide.totalScores)} selected scores
                    </span>
                </div>
                <div className="beatmap-average-grid">
                    {slide.rows.map((row) => {
                        const isStar = row.label === 'Star rating';
                        const val = slide.essentialsOnly ? row.base : row.adjusted;
                        return (
                            <article
                                key={row.label}
                                className={isStar ? 'beatmap-star-row' : undefined}
                            >
                                <div className="beatmap-metric-primary">
                                    <span>{row.label}</span>
                                    <strong>
                                        {isStar && val !== '-' ? (
                                            <span className="metric-star-value">
                                                <span>{val}</span>
                                                <StarIcon size={18} />
                                            </span>
                                        ) : (
                                            val
                                        )}
                                    </strong>
                                </div>
                                <div className="beatmap-metric-meta">
                                    {slide.essentialsOnly ? (
                                        <small>Base ({formatNumber(row.count)} scores)</small>
                                    ) : (
                                        <>
                                            <small>
                                                Mod-adjusted ({formatNumber(row.count)} scores)
                                            </small>
                                            <p>
                                                Base: <b>{row.base}</b>
                                            </p>
                                        </>
                                    )}
                                </div>
                            </article>
                        );
                    })}
                </div>
            </section>
        </>
    );
}

export function SkillsetsSlideView({
    slide
}: {
    slide: Extract<SlideDefinition, { kind: 'skillsets' }>;
}) {
    const modeId = GAME_MODE_IDS[slide.mode] ?? 0;
    const rows = slide.skillsetData.rows.slice(0, 5);
    return (
        <>
            <PieDecoration />
            <section className="panel skillsets-panel">
                <div className="panel-heading">
                    <h3>Your main skillsets</h3>
                    <span className="panel-meta">Community tags</span>
                </div>
                <ol className="skillset-list">
                    {rows.map((row, index) => {
                        const rawTag = `tag=""${row.tag}""`;
                        const tagHref = `https://osu.ppy.sh/beatmapsets?q=${encodeURIComponent(rawTag)}&m=${modeId}`;
                        return (
                            <li key={row.tag}>
                                <span className="position">0{index + 1}</span>
                                <strong>
                                    <a href={tagHref} target="_blank" rel="noopener noreferrer">
                                        {row.name}
                                    </a>
                                </strong>
                                <span className="skillset-numbers">
                                    <b>{row.percentage.toFixed(1)}%</b>
                                    <small>
                                        {formatNumber(row.count)}{' '}
                                        {row.count === 1 ? 'score' : 'scores'}
                                    </small>
                                </span>
                            </li>
                        );
                    })}
                </ol>
                <p className="skillset-coverage">{skillsetCoverage(slide.skillsetData)}</p>
            </section>
        </>
    );
}

export function MappingSlideView({
    slide
}: {
    slide: Extract<SlideDefinition, { kind: 'mapping' }>;
}) {
    const { mapping, demo } = slide;
    const club = assignMappingClub({ status: 'ready', ...mapping, mostPopular: null });
    const artwork = club ? mappingClubArtwork(club.id) : null;
    const showcase = mapping.showcase;
    const showcaseHeading =
        showcase && demo
            ? `Example mapset (original mapper: ${showcase.creator})`
            : 'Your most-played 2026 mapset';

    return (
        <>
            <BlueprintDecoration />
            <div className="story-duo mapping-story-counts">
                <div>
                    <SlideCountNumber value={mapping.created} />
                    <span>mapsets first submitted in 2026</span>
                </div>
                <div>
                    <SlideCountNumber value={mapping.ranked} />
                    <span>of those are currently ranked</span>
                </div>
                <div>
                    <SlideCountNumber value={mapping.totalPlays} />
                    <span>all-time plays on these mapsets</span>
                </div>
            </div>
            {club && artwork ? (
                <div className={`mapping-club-badge mapping-club-${club.id}`}>
                    <span className="mapping-club-symbol" aria-hidden="true">
                        <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.8"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                        >
                            <path
                                transform={`translate(${artwork.x} ${artwork.y})`}
                                d={artwork.path}
                            />
                        </svg>
                    </span>
                    <div>
                        <small>YOUR MAPPING CLUB</small>
                        <strong>{club.name}</strong>
                        <p>{club.motto}</p>
                        <p className="mapping-club-criteria">{club.rule}</p>
                    </div>
                </div>
            ) : (
                <div className="mapping-club-badge">
                    <div>
                        <small>YOUR MAPPING CLUB</small>
                        <strong>Your mapping identity is taking shape.</strong>
                        <p>None of the six club requirements are met yet. Keep creating!</p>
                    </div>
                </div>
            )}
            {showcase && Number.isSafeInteger(showcase.id) && showcase.id > 0 ? (
                <a
                    className="mapping-story-showcase"
                    href={`https://osu.ppy.sh/beatmapsets/${showcase.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                >
                    {showcase.coverSrc ? (
                        <SafeImg src={showcase.coverSrc} loading="eager" />
                    ) : (
                        <span className="mapping-story-placeholder" aria-hidden="true">
                            <MusicNoteIcon size={24} />
                        </span>
                    )}
                    <div>
                        <small>{showcaseHeading}</small>
                        <b>{showcase.title}</b>
                        <span>
                            {showcase.artist} ({formatNumber(showcase.plays)} lifetime plays)
                        </span>
                    </div>
                    <span className="mapping-story-open" aria-hidden="true">
                        <ExternalArrowIcon size={16} />
                    </span>
                </a>
            ) : null}
        </>
    );
}
