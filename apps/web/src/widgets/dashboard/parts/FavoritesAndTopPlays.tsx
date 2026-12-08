'use client';

import {
    resolveArtistMedia,
    resolveUserAvatarSrc,
    uniqueCountText
} from '@/entities/wrapped-review';
import type { BeatmapViewerTarget } from '@/features/beatmap-viewer';
import type { SelectedMapsSelection } from '@/features/favorite-score-maps';
import type { ReplayTarget } from '@/features/replay-viewer';
import { formatNumber } from '@/shared/lib';
import { ExternalArrowIcon, SafeImg } from '@/shared/ui';
import { useState } from 'react';
import type { WrappedReview } from '@osu-wrapped/contracts';
import { TopPlaysPanel } from './TopPlaysPanel';

export interface FavoritesAndTopPlaysProps {
    review: WrappedReview;
    onSelectFavoriteMaps: (selection: SelectedMapsSelection) => void;
    onWatchReplay: (target: ReplayTarget) => void;
    onWatchBeatmap: (target: BeatmapViewerTarget) => void;
}

interface FavoriteCreditRowProps {
    index: number;
    name: string;
    count: number;
    href: string;
    avatarSrc: string;
    avatarFallbackSrc?: string;
    avatarClassName: string;
    onOpenMaps: () => void;
}

function FavoriteCreditRow({
    index,
    name,
    count,
    href,
    avatarSrc,
    avatarFallbackSrc,
    avatarClassName,
    onOpenMaps
}: FavoriteCreditRowProps) {
    const initial = [...name][0] ?? '?';
    const scoreWord = count === 1 ? 'score' : 'scores';

    return (
        <li>
            <span className="position">{String(index + 1).padStart(2, '0')}</span>
            <a
                className="favorite-name mapper-link"
                href={href}
                target="_blank"
                rel="noopener noreferrer"
            >
                <span className={avatarClassName} aria-hidden="true">
                    {initial}
                    <SafeImg
                        src={avatarSrc}
                        fallbackSrc={avatarFallbackSrc}
                        width={32}
                        height={32}
                        loading="lazy"
                    />
                </span>
                <span className="mapper-label">{name}</span> <ExternalArrowIcon size={12} />
            </a>
            <button
                type="button"
                className="favorite-score-count"
                aria-haspopup="dialog"
                aria-label={`View ${formatNumber(count)} selected ${scoreWord} for ${name}`}
                onClick={onOpenMaps}
            >
                <b>{formatNumber(count)}</b> {scoreWord}
            </button>
        </li>
    );
}

function FavoritesListBody({
    tab,
    review,
    onSelectFavoriteMaps
}: {
    tab: 'mappers' | 'artists';
    review: WrappedReview;
    onSelectFavoriteMaps: (selection: SelectedMapsSelection) => void;
}) {
    const demo = Boolean(review.demo);
    if (tab === 'mappers') {
        if (review.mappers.length === 0) return <li>No available scores to rank yet.</li>;
        return (
            <>
                {review.mappers.map((row, idx) => (
                    <FavoriteCreditRow
                        key={`${row.userId ?? 'name'}-${row.name}`}
                        index={idx}
                        name={row.name}
                        count={row.count}
                        href={`https://osu.ppy.sh/users/${encodeURIComponent(String(row.userId ?? row.name))}`}
                        avatarSrc={resolveUserAvatarSrc(row.userId, demo)}
                        avatarClassName="mapper-avatar"
                        onOpenMaps={() =>
                            onSelectFavoriteMaps({
                                title: `${row.name} - selected scores`,
                                description: `Your selected beatmap difficulties credited to ${row.name}.`,
                                maps: review.favoriteScoreMaps.mappers[idx] ?? []
                            })
                        }
                    />
                ))}
            </>
        );
    }

    if (review.artists.length === 0) return <li>No available scores to rank yet.</li>;
    return (
        <>
            {review.artists.map((row, idx) => {
                const media = resolveArtistMedia(row, demo);
                return (
                    <FavoriteCreditRow
                        key={row.name}
                        index={idx}
                        name={row.name}
                        count={row.count}
                        href={`https://osu.ppy.sh/beatmapsets?q=${encodeURIComponent(row.name)}`}
                        avatarSrc={media.primary}
                        avatarFallbackSrc={media.fallback}
                        avatarClassName="mapper-avatar artist-avatar"
                        onOpenMaps={() =>
                            onSelectFavoriteMaps({
                                title: `${row.name} - selected scores`,
                                description: `Your selected beatmap difficulties featuring music by ${row.name}.`,
                                maps: review.favoriteScoreMaps.artists[idx] ?? []
                            })
                        }
                    />
                );
            })}
        </>
    );
}

/** Top 10 Mappers / Artists tabs and Top 25 PP plays list. */
export function FavoritesAndTopPlays({
    review,
    onSelectFavoriteMaps,
    onWatchReplay,
    onWatchBeatmap
}: FavoritesAndTopPlaysProps) {
    const [tab, setTab] = useState<'mappers' | 'artists'>('mappers');
    const uniqueTabText = uniqueCountText(review, tab);

    return (
        <div className="bottom-grid">
            <article className="panel favorites">
                <div className="tabs" role="tablist" aria-label="Favorite mappers and artists">
                    <button
                        type="button"
                        role="tab"
                        aria-selected={tab === 'mappers'}
                        onClick={() => setTab('mappers')}
                    >
                        Favorite mappers
                    </button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={tab === 'artists'}
                        onClick={() => setTab('artists')}
                    >
                        Favorite artists
                    </button>
                </div>

                <h3>The {tab} behind your best plays.</h3>
                <p className="muted unique-selection-count">
                    {uniqueTabText
                        ? `${uniqueTabText} across ${formatNumber(review.sampleCount)} selected 2026 plays`
                        : 'Top 10 counts from your 2026 top-200 plays'}
                </p>

                <ol className="favorites-list">
                    <FavoritesListBody
                        tab={tab}
                        review={review}
                        onSelectFavoriteMaps={onSelectFavoriteMaps}
                    />
                </ol>

                <small className="favorites-footnote">
                    Ranked by 2026 top-200 scores (guest diffs included). Artist photos via{' '}
                    <a href="https://www.theaudiodb.com" target="_blank" rel="noopener noreferrer">
                        TheAudioDB
                    </a>
                    .
                </small>
            </article>

            <TopPlaysPanel
                review={review}
                onWatchReplay={onWatchReplay}
                onWatchBeatmap={onWatchBeatmap}
            />
        </div>
    );
}
