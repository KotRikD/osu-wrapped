import { ExternalArrowIcon } from '@/shared/ui';

const DATA_PILLARS: ReadonlyArray<{
    id: string;
    metric: string;
    scope: string;
    title: string;
    summary: string;
    icon: string;
}> = [
    {
        id: 'scores',
        metric: 'Top 200',
        scope: 'Selected mode',
        title: 'Selected 2026 scores',
        summary: '2026 plays from your current top 200 drive accuracy, mods, skillsets, and clubs.',
        icon: 'M3 17l4-4 3 3 7-8 4 4'
    },
    {
        id: 'profile',
        metric: '12 mo',
        scope: 'All modes',
        title: 'Profile history & medals',
        summary: 'Monthly playcounts, replay views, and dated medals come from your full profile.',
        icon: 'M4 19h16M7 16V9m5 7V5m5 11v-5'
    },
    {
        id: 'mapping',
        metric: '2026 UTC',
        scope: 'Hosted sets',
        title: 'Mapping submissions',
        summary: 'Hosted mapsets first submitted in 2026 across all modes, with live playcounts.',
        icon: 'M4 7h16M4 12h10M4 17h7m7-3 3 3-3 3'
    }
];

const FAQ_ITEMS: ReadonlyArray<{ question: string; paragraphs: ReadonlyArray<string> }> = [
    {
        question: 'Why are some of my 2026 plays missing?',
        paragraphs: [
            'osu! only exposes your current top 200 best plays per mode, not a full annual archive. Eligible 2026 scores still inside your top 200 (stable or lazer) are included.'
        ]
    },
    {
        question: 'Which year and game mode do my numbers cover?',
        paragraphs: [
            'January 1 to December 31, 2026 (UTC). Score stats follow the selected mode; monthly plays, replays, medals, and hosted mapsets are profile-wide.'
        ]
    },
    {
        question: 'What do mod-adjusted averages and favorite mods mean?',
        paragraphs: [
            'Beatmap averages show mod-adjusted values with base values underneath for comparison. Favorite mods count each individual mod once per score (CL excluded), so percentages can exceed 100%.'
        ]
    },
    {
        question: 'How are my playstyle club and skillsets calculated?',
        paragraphs: [
            'Clubs score your 2026 top-200 patterns out of 100; the strongest signal becomes your primary club and the next becomes your secondary. Skillsets reflect community beatmap tags, not measured skill.'
        ]
    },
    {
        question: 'What is saved, and do you see my osu! password?',
        paragraphs: [
            'You sign in directly on osu!. Your password is never seen. Sessions live in an encrypted HttpOnly cookie, and reviews cache briefly to respect API rate limits.'
        ]
    }
];

/** Visual "How your Wrapped is built" data architecture overview and concise FAQ. */
export function DataNotesSection() {
    return (
        <section className="data-notes" id="data-notes" aria-labelledby="data-notes-title">
            <div className="data-notes-header">
                <h2 id="data-notes-title">How your Wrapped is built</h2>
                <p className="data-notes-intro">
                    Three osu! data sources combined into one 2026 snapshot.
                </p>
            </div>

            <div className="notes-grid data-coverage-cards">
                {DATA_PILLARS.map((pillar) => (
                    <article key={pillar.id} className="data-pillar-card">
                        <div className="data-pillar-head">
                            <span className="data-pillar-icon" aria-hidden="true">
                                <svg
                                    viewBox="0 0 24 24"
                                    width={20}
                                    height={20}
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="2"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                >
                                    <path d={pillar.icon} />
                                </svg>
                            </span>
                            <div className="data-pillar-metric">
                                <strong>{pillar.metric}</strong>
                                <span>{pillar.scope}</span>
                            </div>
                        </div>
                        <h3>{pillar.title}</h3>
                        <p>{pillar.summary}</p>
                    </article>
                ))}
            </div>

            <h3 className="data-faq-heading">Quick answers</h3>
            <div className="data-faq">
                {FAQ_ITEMS.map((item) => (
                    <details key={item.question}>
                        <summary>{item.question}</summary>
                        <div>
                            {item.paragraphs.map((text) => (
                                <p key={text}>{text}</p>
                            ))}
                        </div>
                    </details>
                ))}
            </div>
            <a
                className="data-api-link"
                href="https://osu.ppy.sh/docs/index.html"
                target="_blank"
                rel="noopener noreferrer"
            >
                <span>Explore the osu! API documentation</span>
                <ExternalArrowIcon size={14} />
            </a>
        </section>
    );
}
