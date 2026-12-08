import { HeartIcon } from '@/shared/ui';

export interface SiteFooterProps {
    appVersion?: string;
}

/** Site footer preserving credits, contact link, and version badge. */
export function SiteFooter({ appVersion = '2.0.0' }: SiteFooterProps) {
    return (
        <footer className="site-footer">
            <a className="brand" href="/">
                <span className="footer-osu-logo">osu!</span>
                <b>wrapped</b> <span className="edition">2026</span>
            </a>
            <span>
                An independent fan project. Not affiliated with ppy or osu!.
                <br />
                For any questions, contact <strong>kotrik</strong> on Discord or{' '}
                <a href="https://x.com/kotrik0" target="_blank" rel="noopener noreferrer">
                    x.com/kotrik0
                </a>
                .
            </span>
            <span className="footer-meta">
                <span className="footer-love">
                    <span>Made for the love of the game.</span>
                    <HeartIcon size={13} />
                </span>
                <span className="app-version" aria-label={`App version ${appVersion}`}>
                    v{appVersion}
                </span>
            </span>
        </footer>
    );
}
