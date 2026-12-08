'use client';

import { LOGIN_HREF, SignOutButton } from '@/features/auth';
import { ExternalArrowIcon } from '@/shared/ui';

export interface SiteHeaderProps {
    owner: boolean;
    connected: boolean;
    queued: boolean;
    showLookup: boolean;
    previewPlayer: string | null;
    onOpenAdmin: () => void;
    onOpenCredits: () => void;
    onLookupPlayer: () => void;
    onBeforeLogout: () => void;
    onLoggedOut: () => void;
    onLogoutError: (message: string) => void;
}

/** Top navigation header preserving the v1.2.25 layout, links, and auth actions. */
export function SiteHeader({
    owner,
    connected,
    queued,
    showLookup,
    previewPlayer,
    onOpenAdmin,
    onOpenCredits,
    onLookupPlayer,
    onBeforeLogout,
    onLoggedOut,
    onLogoutError
}: SiteHeaderProps) {
    return (
        <header>
            <a href="/" className="brand">
                <span className="brand-circle">osu!</span> wrapped
                <span className="edition">/ 2026</span>
            </a>
            <nav>
                {owner ? (
                    <button
                        type="button"
                        className="nav-credits"
                        aria-haspopup="dialog"
                        onClick={onOpenAdmin}
                    >
                        Admin
                    </button>
                ) : null}
                <a href="#inside">The experience</a>
                <a href="#data-notes">About the data</a>
                <button
                    type="button"
                    className="nav-credits"
                    aria-haspopup="dialog"
                    onClick={onOpenCredits}
                >
                    Credits &amp; Thanks
                </button>
                {showLookup && connected ? (
                    <button type="button" className="nav-credits" onClick={onLookupPlayer}>
                        Look up player
                    </button>
                ) : null}
                {previewPlayer ? <a href="/">My Wrapped</a> : null}
                {connected ? (
                    <SignOutButton
                        queued={queued}
                        onBeforeLogout={onBeforeLogout}
                        onLoggedOut={onLoggedOut}
                        onError={onLogoutError}
                    />
                ) : (
                    <a className="nav-login" href={LOGIN_HREF}>
                        <span>Connect osu!</span>
                        <ExternalArrowIcon size={14} />
                    </a>
                )}
            </nav>
        </header>
    );
}
