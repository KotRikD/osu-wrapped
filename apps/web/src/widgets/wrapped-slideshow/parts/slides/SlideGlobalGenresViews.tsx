'use client';

import { formatNumber } from '@/shared/lib';
import { SafeImg } from '@/shared/ui';
import { GAME_MODE_IDS } from '@osu-wrapped/contracts';
import type { SlideDefinition } from '../../model/slide-types';
import { BlueprintDecoration } from '../SlideDecorations';
import { MusicNoteDecoration } from '../SlideGlobalDecorations';

export function GlobalLeaderRows({
    rows,
    unitSingular,
    unitPlural
}: {
    rows: ReadonlyArray<{
        rank: number;
        userId: number;
        username: string;
        count: number;
        avatarSrc: string;
    }>;
    unitSingular: string;
    unitPlural: string;
}) {
    return (
        <ol className="global-player-leaders">
            {rows.map((row) => (
                <li key={row.userId}>
                    <span className="global-player-place">{String(row.rank).padStart(2, '0')}</span>
                    <a
                        href={`https://osu.ppy.sh/users/${row.userId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        {row.avatarSrc ? (
                            <SafeImg src={row.avatarSrc} width={40} height={40} loading="eager" />
                        ) : null}
                        <b>{row.username}</b>
                    </a>
                    <span>
                        <strong>{formatNumber(row.count)}</strong>{' '}
                        {row.count === 1 ? unitSingular : unitPlural}
                    </span>
                </li>
            ))}
        </ol>
    );
}

export function GlobalGenresSlideView({
    slide
}: {
    slide: Extract<SlideDefinition, { kind: 'global-genres' }>;
}) {
    const modeId = GAME_MODE_IDS[slide.mode];
    const modeSuffix = modeId !== undefined ? `&m=${modeId}` : '';
    let body: React.ReactNode;
    if (!slide.available) {
        body = <p className="global-empty">Genre rankings are temporarily unavailable.</p>;
    } else if (slide.genres.length === 0) {
        body = <p className="global-empty">No ranked 2026 mapsets available to rank genres.</p>;
    } else {
        body = (
            <ol className="global-genre-list">
                {slide.genres.map((row) => (
                    <li key={`${row.id ?? 'unknown'}-${row.name}`}>
                        <span className="global-place">0{row.rank}</span>
                        <b>
                            {row.id !== null ? (
                                <a
                                    className="global-genre-link"
                                    href={`https://osu.ppy.sh/beatmapsets?g=${row.id}${modeSuffix}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                >
                                    {row.name}
                                </a>
                            ) : (
                                row.name
                            )}
                        </b>
                        <span className="global-genre-count">
                            <strong>{row.count}</strong> {row.count === 1 ? 'mapset' : 'mapsets'}
                            <small>
                                {row.percentage.toFixed(2)}% of {row.total}
                            </small>
                        </span>
                    </li>
                ))}
            </ol>
        );
    }

    return (
        <>
            <MusicNoteDecoration />
            {body}
        </>
    );
}

export function GlobalMappersSlideView({
    slide
}: {
    slide: Extract<SlideDefinition, { kind: 'global-mappers' }>;
}) {
    let body: React.ReactNode;
    if (!slide.ranking?.top) {
        body = <p className="global-empty">Mapper rankings are temporarily unavailable.</p>;
    } else if (slide.ranking.top.length === 0) {
        body = <p className="global-empty">No matching ranked mapsets were found for this mode.</p>;
    } else {
        body = (
            <GlobalLeaderRows
                rows={slide.ranking.top.slice(0, 5).map((r) => ({
                    ...r,
                    avatarSrc: slide.avatars[r.userId] ?? ''
                }))}
                unitSingular="set"
                unitPlural="sets"
            />
        );
    }

    return (
        <>
            <BlueprintDecoration />
            {body}
        </>
    );
}
