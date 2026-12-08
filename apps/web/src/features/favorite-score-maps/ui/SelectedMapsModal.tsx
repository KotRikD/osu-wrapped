'use client';

import { resolveCoverSrc } from '@/entities/wrapped-review';
import { ModalDialog, SafeImg } from '@/shared/ui';
import type { GameMode, SelectedBeatmapEntry } from '@osu-wrapped/contracts';

export interface SelectedMapsSelection {
    title: string;
    description: string;
    maps: ReadonlyArray<SelectedBeatmapEntry>;
}

export interface SelectedMapsModalProps {
    selection: SelectedMapsSelection | null;
    mode: GameMode;
    demo?: boolean;
    onClose: () => void;
}

function buildBeatmapHref(entry: SelectedBeatmapEntry, mode: GameMode): string {
    if (typeof entry.setId === 'number' && Number.isSafeInteger(entry.setId) && entry.setId > 0) {
        return `https://osu.ppy.sh/beatmapsets/${entry.setId}#${mode}/${entry.id}`;
    }
    return `https://osu.ppy.sh/beatmaps/${entry.id}`;
}

/** Modal displaying selected beatmap difficulties for a mapper, artist, or skillset. */
export function SelectedMapsModal({
    selection,
    mode,
    demo = false,
    onClose
}: SelectedMapsModalProps) {
    const validMaps = (selection?.maps ?? []).filter(
        (entry) => Number.isSafeInteger(entry.id) && entry.id > 0
    );

    return (
        <ModalDialog
            open={selection !== null}
            onClose={onClose}
            title={selection?.title ?? 'Selected beatmaps'}
            className="skillset-maps-dialog"
        >
            {selection ? (
                <>
                    <p className="replay-note">{selection.description}</p>
                    <div>
                        {validMaps.length === 0 ? (
                            <p className="muted">
                                Refresh your Wrapped to load matching beatmap details.
                            </p>
                        ) : (
                            <ol className="skillset-map-list">
                                {validMaps.map((entry) => {
                                    const fallbackRawCover =
                                        !entry.cover &&
                                        typeof entry.setId === 'number' &&
                                        entry.setId > 0
                                            ? `https://assets.ppy.sh/beatmaps/${entry.setId}/covers/cover@2x.jpg`
                                            : entry.cover;
                                    const coverSrc = resolveCoverSrc(fallbackRawCover, {
                                        demo,
                                        thumbnail: true
                                    });

                                    return (
                                        <li key={entry.id}>
                                            <a
                                                href={buildBeatmapHref(entry, mode)}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                            >
                                                <SafeImg
                                                    src={coverSrc}
                                                    className="skillset-map-cover"
                                                    width={88}
                                                    height={60}
                                                    loading="lazy"
                                                />
                                                <div className="skillset-map-copy">
                                                    <strong>{entry.title}</strong>
                                                    <span>{entry.artist}</span>
                                                    <small>Mapped by {entry.creator}</small>
                                                </div>
                                            </a>
                                            <span className="skillset-map-difficulty">
                                                {entry.version}
                                            </span>
                                        </li>
                                    );
                                })}
                            </ol>
                        )}
                    </div>
                </>
            ) : null}
        </ModalDialog>
    );
}
