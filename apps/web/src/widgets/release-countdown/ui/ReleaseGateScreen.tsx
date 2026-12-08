'use client';

import type { ReleaseStatus } from '@/entities/site-settings';
import { LOGIN_HREF } from '@/features/auth';
import { PlayTriangleIcon } from '@/shared/ui';
import { ReleaseCountdown } from './ReleaseCountdown';

export interface ReleaseGateScreenProps {
    release: ReleaseStatus | null;
    loadError: boolean;
    oauthErrorMessage?: string | null;
    onRetry: () => void;
    onEnterOfflineDemo: () => void;
}

/** Render pre-release countdown, maintenance, season-closed, or initial loading gate screen. */
export function ReleaseGateScreen({
    release,
    loadError,
    oauthErrorMessage,
    onRetry,
    onEnterOfflineDemo
}: ReleaseGateScreenProps) {
    if (!release) {
        return (
            <main className="release-screen release-loading">
                <section className="release-card" role="status" aria-live="polite" aria-busy="true">
                    <h1>
                        <span className="release-osu">osu!</span> Wrapped <span>2026</span>
                    </h1>
                    <span className="spinner" aria-hidden="true" />
                    <p className="release-intro">Preparing your 2026 in rhythm...</p>
                    <p className="release-message">
                        {loadError ? 'Unable to check release access. Retrying shortly.' : ''}
                    </p>
                    {loadError ? (
                        <div className="actions" style={{ justifyContent: 'center' }}>
                            <button type="button" className="button secondary" onClick={onRetry}>
                                Retry connection
                            </button>
                            <button
                                type="button"
                                className="button primary"
                                onClick={onEnterOfflineDemo}
                            >
                                <span>Explore offline demo</span>
                                <PlayTriangleIcon size={15} />
                            </button>
                        </div>
                    ) : null}
                </section>
            </main>
        );
    }

    if (release.seasonClosed) {
        return (
            <main className="release-screen release-goodbye">
                <section className="release-card">
                    <span className="release-wave" aria-hidden="true">
                        👋
                    </span>
                    <h1>See you next time!</h1>
                    <p>
                        osu! Wrapped 2026 has concluded. Thank you to everyone who tried it and
                        shared their Wrapped.
                    </p>
                    <p>
                        This was the first web app I’ve shipped to an audience this size. I learned
                        a lot, and if I make a 2027 edition, I hope to put those lessons to good
                        use.
                    </p>
                    <p>In the meantime, look forward to the official osu! Wrapped 2026!</p>
                    <p>
                        For the nerds, you can still run osu! Wrapped 2026 locally by cloning the{' '}
                        <a
                            className="release-repo-link"
                            href="https://github.com/ronaldonater/osu-Wrapped"
                        >
                            GitHub repository
                        </a>
                        .
                    </p>
                    <a className="release-admin" href={LOGIN_HREF}>
                        Admin sign-in
                    </a>
                </section>
            </main>
        );
    }

    if (release.maintenance) {
        return (
            <main className="release-screen release-maintenance">
                <section className="release-card">
                    <h1>osu! Wrapped is under maintenance</h1>
                    <p className="release-message" role="status">
                        {release.notice ||
                            'osu! Wrapped will be briefly unavailable for scheduled maintenance. Please check back soon.'}
                    </p>
                    <a className="release-admin" href={LOGIN_HREF}>
                        Admin sign-in
                    </a>
                </section>
            </main>
        );
    }

    return (
        <ReleaseCountdown
            release={release}
            errorMessage={oauthErrorMessage}
            onRefreshStatus={onRetry}
        />
    );
}
