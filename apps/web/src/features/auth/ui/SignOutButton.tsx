'use client';

import { ExternalArrowIcon } from '@/shared/ui';
import { useState } from 'react';
import { performSignOut } from '../lib/auth-actions';

export interface SignOutButtonProps {
    queued: boolean;
    onBeforeLogout: () => void;
    onLoggedOut: () => void;
    onError: (message: string) => void;
}

/** Sign-out button with queue-departure confirmation and `/api/auth/logout` request. */
export function SignOutButton({
    queued,
    onBeforeLogout,
    onLoggedOut,
    onError
}: SignOutButtonProps) {
    const [pending, setPending] = useState(false);

    const handleClick = async () => {
        if (pending) return;
        setPending(true);
        try {
            const confirmed = await performSignOut({ queued, beforeLogout: onBeforeLogout });
            if (confirmed) {
                onLoggedOut();
            }
        } catch (error) {
            onError(error instanceof Error ? error.message : 'Could not sign out. Try again.');
        } finally {
            setPending(false);
        }
    };

    return (
        <button
            type="button"
            className="quiet"
            id="logout"
            disabled={pending}
            onClick={() => {
                handleClick();
            }}
        >
            <span>Sign out</span>
            <ExternalArrowIcon size={13} />
        </button>
    );
}
