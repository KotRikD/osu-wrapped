'use client';

import { resolveCoverSrc, resolvePreviewAudioSrc } from '@/entities/wrapped-review';
import { formatNumber } from '@/shared/lib';
import { ExternalArrowIcon, MusicNoteIcon, PlayTriangleIcon, SafeImg } from '@/shared/ui';
import { useEffect, useRef, useState } from 'react';
import type { MappingMostPopular } from '@osu-wrapped/contracts';

export function MappingShowcase({ popular, demo }: { popular: MappingMostPopular; demo: boolean }) {
    const audioRef = useRef<HTMLAudioElement | null>(null);
    const [playing, setPlaying] = useState(false);

    const coverSrc = resolveCoverSrc(popular.cover, { demo });
    const previewSrc = resolvePreviewAudioSrc(popular.previewUrl, demo);

    useEffect(() => {
        setPlaying(false);
        return () => {
            if (audioRef.current) {
                audioRef.current.pause();
                audioRef.current = null;
            }
        };
    }, [previewSrc]);

    const togglePreview = () => {
        if (!previewSrc) return;
        if (playing && audioRef.current) {
            audioRef.current.pause();
            audioRef.current.currentTime = 0;
            setPlaying(false);
            return;
        }
        if (!audioRef.current) {
            const audio = new Audio(previewSrc);
            audio.addEventListener('ended', () => setPlaying(false));
            audio.addEventListener('error', () => setPlaying(false));
            audioRef.current = audio;
        }
        audioRef.current.currentTime = 0;
        audioRef.current.play().then(
            () => setPlaying(true),
            () => setPlaying(false)
        );
    };

    return (
        <div className="mapping-story-showcase mapping-dashboard-showcase">
            <a
                href={`https://osu.ppy.sh/beatmapsets/${popular.id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="mapping-showcase-link"
            >
                {coverSrc ? (
                    <SafeImg src={coverSrc} width={110} height={78} loading="lazy" />
                ) : (
                    <span className="mapping-story-placeholder" aria-hidden="true">
                        <MusicNoteIcon size={24} />
                    </span>
                )}
                <div>
                    <small>
                        {demo
                            ? `Example uploaded mapset (original mapper: ${popular.creator ?? ''})`
                            : 'Your most-played 2026 upload'}
                    </small>
                    <b>{popular.title}</b>
                    <span>
                        {popular.artist} ({formatNumber(popular.plays)} lifetime plays)
                    </span>
                </div>
                <span className="mapping-story-open" aria-hidden="true">
                    <ExternalArrowIcon size={16} />
                </span>
            </a>
            {previewSrc ? (
                <button
                    type="button"
                    className="watch-beatmap mapping-preview-btn"
                    aria-pressed={playing}
                    aria-label={
                        playing ? `Stop preview for ${popular.title}` : `Preview ${popular.title}`
                    }
                    onClick={togglePreview}
                >
                    {playing ? (
                        <span>Stop</span>
                    ) : (
                        <>
                            <PlayTriangleIcon size={12} />
                            <span>Preview</span>
                        </>
                    )}
                </button>
            ) : null}
        </div>
    );
}
