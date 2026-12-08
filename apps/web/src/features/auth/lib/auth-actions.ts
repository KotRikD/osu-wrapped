import { apiClient } from '@/shared/api';

export const LOGIN_HREF = '/api/auth/login';

export interface OAuthLandingInfo {
    connected: boolean;
    errorMessage: string | null;
    playerLookup: string | null;
}

/** Parse OAuth callback / player-lookup query parameters from `window.location.search`. */
export function parseOAuthLandingParams(search: string): OAuthLandingInfo {
    const params = new URLSearchParams(search);
    const errorCode = params.get('error');
    const rawPlayer = params.get('player')?.trim() || null;

    let errorMessage: string | null = null;
    if (errorCode === 'busy') {
        errorMessage = 'Sign-in is temporarily busy. Please wait a moment and connect again.';
    } else if (errorCode === 'admin') {
        errorMessage = 'This account does not have early access. See you at release!';
    } else if (errorCode !== null) {
        errorMessage = 'osu! sign-in was cancelled or expired. Please connect again.';
    }

    return {
        connected: params.has('connected'),
        errorMessage,
        playerLookup: rawPlayer
    };
}

/** Confirm queue interruption if needed, abort active requests, and post `/api/auth/logout`. */
export async function performSignOut(options: {
    queued: boolean;
    beforeLogout?: () => void;
}): Promise<boolean> {
    if (
        options.queued &&
        typeof window !== 'undefined' &&
        !window.confirm(
            'Your Wrapped is currently in the queue. Signing out will remove you from the queue. You will have to join again when you return. Are you sure you want to sign out?'
        )
    ) {
        return false;
    }
    options.beforeLogout?.();
    await apiClient.logout();
    return true;
}
