'use client';

import { popularBeatmapUrl } from '@/entities/global-stats';
import { formatNumber, formatScoreDate } from '@/shared/lib';
import { ExternalArrowIcon, SafeImg } from '@/shared/ui';
import type { SlideDefinition } from '../../model/slide-types';
import { CrownDecoration } from '../SlideDecorations';
import { PodiumDecoration } from '../SlideGlobalDecorations';
import { SlideCountNumber } from '../SlidePrimitives';
import { GlobalLeaderRows } from './SlideGlobalGenresViews';

export function GlobalPlayersSlideView({
    slide
}: {
    slide: Extract<SlideDefinition, { kind: 'global-players' }>;
}) {
    let body: React.ReactNode;
    if (!slide.available) {
        body = <p className="global-empty">Global player rankings are temporarily unavailable.</p>;
    } else if (slide.leaders.length === 0) {
        body = <p className="global-empty">No eligible 2026 plays available to rank players.</p>;
    } else {
        body = <GlobalLeaderRows rows={slide.leaders} unitSingular="play" unitPlural="plays" />;
    }
    return (
        <>
            <PodiumDecoration />
            {body}
        </>
    );
}

export function GlobalHighlightSlideView({
    slide
}: {
    slide: Extract<SlideDefinition, { kind: 'global-highlight' }>;
}) {
    const map = slide.map;
    return (
        <>
            <CrownDecoration />
            {map ? (
                <a
                    className="global-featured-card global-popular-feature"
                    href={popularBeatmapUrl(map, slide.mode)}
                    target="_blank"
                    rel="noopener noreferrer"
                >
                    {map.coverSrc ? (
                        <div className="global-popular-art">
                            <SafeImg src={map.coverSrc} loading="eager" />
                            <span className="global-popular-badge">#1 RANKED IN 2026</span>
                            <span className="global-popular-rings" aria-hidden="true" />
                        </div>
                    ) : null}
                    <div className="global-featured-details">
                        <span className="global-popular-caption">ON REPEAT, WORLDWIDE</span>
                        <div className="global-popular-count">
                            <SlideCountNumber value={map.plays} />
                            <small>lifetime plays</small>
                        </div>
                        <b>{map.title}</b>
                        <span>{map.artist}</span>
                        <span>Mapped by {map.creator}</span>
                        <small className="story-external-meta">
                            <span>Ranked {formatScoreDate(map.rankedDate)} UTC</span>
                            <span className="story-inline-link">
                                <span>View beatmap</span>
                                <ExternalArrowIcon size={13} />
                            </span>
                        </small>
                    </div>
                </a>
            ) : (
                <p>Popular beatmaps are temporarily unavailable.</p>
            )}
        </>
    );
}

export function GlobalPopularSlideView({
    slide
}: {
    slide: Extract<SlideDefinition, { kind: 'global-popular' }>;
}) {
    let body: React.ReactNode;
    if (!slide.available) {
        body = <p className="global-empty">Popular beatmaps are temporarily unavailable.</p>;
    } else if (slide.maps.length === 0) {
        body = (
            <p className="global-empty">No beatmapsets ranked in 2026 were found for this mode.</p>
        );
    } else {
        body = (
            <ol className="global-popular-list">
                {slide.maps.map((row, index) => (
                    <li key={row.id}>
                        <div className="popular-map-row">
                            <span className="global-place">0{index + 1}</span>
                            {row.coverSrc ? (
                                <SafeImg src={row.coverSrc} loading="eager" />
                            ) : (
                                <span className="popular-cover-placeholder" />
                            )}
                            <span className="popular-map-info">
                                <b>
                                    <a
                                        className="popular-map-link"
                                        href={popularBeatmapUrl(row, slide.mode)}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                    >
                                        {row.title}
                                    </a>
                                </b>
                                <small>
                                    {row.artist}, mapped by{' '}
                                    <a
                                        className="popular-mapper-link"
                                        href={`https://osu.ppy.sh/users/${encodeURIComponent(String(row.creatorId ?? row.creator))}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                    >
                                        {row.creator}
                                    </a>
                                </small>
                                <small>Ranked {formatScoreDate(row.rankedDate)} UTC</small>
                            </span>
                            <span className="popular-play-count">
                                <b>{formatNumber(row.plays)}</b>
                                <small>lifetime plays</small>
                            </span>
                        </div>
                    </li>
                ))}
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

export function GlobalPopularMappersSlideView({
    slide
}: {
    slide: Extract<SlideDefinition, { kind: 'global-popular-mappers' }>;
}) {
    return (
        <>
            <PodiumDecoration />
            <section
                className="popular-mapper-leaders"
                aria-label="Mapper appearances in popular beatmaps"
            >
                {slide.leaders.length > 0 ? (
                    <GlobalLeaderRows rows={slide.leaders} unitSingular="set" unitPlural="sets" />
                ) : (
                    <p className="global-empty">
                        Popular mapper rankings are temporarily unavailable.
                    </p>
                )}
            </section>
        </>
    );
}
