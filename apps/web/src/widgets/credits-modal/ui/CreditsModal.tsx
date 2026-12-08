'use client';

import { ExternalArrowIcon, ModalDialog } from '@/shared/ui';

interface CreditEntry {
    name: string;
    note: string;
    url?: string;
}

interface CreditSection {
    title: string;
    entries: ReadonlyArray<CreditEntry>;
}

const CREDIT_SECTIONS: ReadonlyArray<CreditSection> = [
    {
        title: 'Made by',
        entries: [
            {
                name: 'ronaldonater',
                note: 'Original author — design, development, animations, and the osu! Wrapped experience.',
                url: 'https://ronaldonater.com/'
            },
            {
                name: 'kotrik',
                note: 'Fork maintainer. For any questions or issues, reach out to kotrik on Discord or x.com/kotrik0.',
                url: 'https://x.com/kotrik0'
            }
        ]
    },
    {
        title: 'Sponsored by',
        entries: [
            {
                name: 'play-osu.pro',
                note: 'Supporting this osu! Wrapped fork.',
                url: 'https://lazer.play-osu.pro'
            }
        ]
    },
    {
        title: 'Music & sound',
        entries: [
            { name: 'cYsmix - Triangles', note: 'Opening music.' },
            { name: 'nekodex - circles!', note: 'Finale music.' },
            {
                name: 'Beatmap artists & rights holders',
                note: 'Song previews come from the featured osu! beatmaps. Music belongs to its respective creators.'
            },
            {
                name: 'nekodex - osu!lazer ambient & reveal sounds',
                note: 'Ambient and reveal sound effects.'
            },
            { name: 'pola[r]is - “See you next time!”', note: 'Closing sound effect.' },
            { name: 'Aireu', note: 'Easter Egg.' }
        ]
    },
    {
        title: 'Game, data & artwork',
        entries: [
            {
                name: 'osu! / ppy',
                note: 'The game, OAuth, profile statistics, scores, beatmap metadata, previews, avatars, and medal artwork.',
                url: 'https://osu.ppy.sh/'
            },
            {
                name: 'Beatmap creators & contributors',
                note: 'Mapset hosts, guest difficulty creators, players, artists, and cover-art creators whose work appears throughout the review.'
            },
            {
                name: 'Osekai',
                note: 'Medal metadata and current rarity estimates from its tracked user population.',
                url: 'https://osekai.net/'
            },
            {
                name: 'TheAudioDB',
                note: 'Artist images where available. Matches may be incorrect or show a different artist.',
                url: 'https://www.theaudiodb.com/'
            },
            {
                name: 'Official osu! mod icons',
                note: 'Bundled from the osu!web project; original rights and upstream licensing apply.',
                url: 'https://github.com/ppy/osu-web/tree/master/public/images/badges/mods'
            }
        ]
    },
    {
        title: 'In-browser viewers',
        entries: [
            {
                name: 'ReplayViewer',
                note: 'Embedded score replay playback.',
                url: 'https://www.replayviewer.com/'
            },
            {
                name: 'JoSu beatmap viewer',
                note: 'Embedded beatmap previews.',
                url: 'https://preview.tryz.id.vn/'
            }
        ]
    },
    {
        title: 'Special thanks',
        entries: [
            {
                name: 'peppy',
                note: 'For creating osu! and helping with community-stat information.'
            },
            {
                name: 'sst3w',
                note: 'OhnePixel video thumbnail and the linked video.',
                url: 'https://www.youtube.com/watch?v=GcwvzPE-02s'
            },
            { name: 'OhnePixel', note: 'Featured in the community peak-user story.' },
            {
                name: 'The osu! community',
                note: 'Players, mappers, musicians, tool creators, and everyone sharing another year of rhythm.'
            },
            {
                name: 'Community peak report',
                note: 'Community-reported September 9, 2026 concurrent-user peak.',
                url: 'https://www.reddit.com/r/osugame/comments/1weff89/osu_has_peaked_above_21k_users_online_today/'
            },
            {
                name: 'Statbel',
                note: 'Population figure used for the new-account comparison.',
                url: 'https://statbel.fgov.be/en/news/1-january-2026-belgium-had-11867634-inhabitants'
            }
        ]
    }
];

export interface CreditsModalProps {
    open: boolean;
    onClose: () => void;
}

/** Modal attributing music, data sources, third-party viewers, and community contributors. */
export function CreditsModal({ open, onClose }: CreditsModalProps) {
    return (
        <ModalDialog
            open={open}
            onClose={onClose}
            title="Credits & special thanks"
            className="credits-dialog"
        >
            <div className="credits-content">
                <p className="replay-note">
                    The people, music, services, and community behind your year in rhythm.
                </p>
                <div className="credits-grid">
                    {CREDIT_SECTIONS.map((section) => (
                        <section key={section.title} className="credits-section">
                            <h3>{section.title}</h3>
                            <ul>
                                {section.entries.map((entry) => (
                                    <li key={entry.name}>
                                        <b>
                                            {entry.url ? (
                                                <a
                                                    href={entry.url}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                >
                                                    <span>{entry.name}</span>{' '}
                                                    <ExternalArrowIcon size={12} />
                                                </a>
                                            ) : (
                                                entry.name
                                            )}
                                        </b>
                                        <p>{entry.note}</p>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    ))}
                </div>
                <p className="replay-note">
                    An independent fan project, not affiliated with or endorsed by ppy / osu! or the
                    people and services listed here. All music, artwork, names, and assets belong to
                    their respective owners. Credit does not imply endorsement or transfer of usage
                    rights.
                </p>
            </div>
        </ModalDialog>
    );
}
