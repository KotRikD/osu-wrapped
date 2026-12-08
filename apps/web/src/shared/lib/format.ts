import type { GameMode } from '@osu-wrapped/contracts';

export const GAME_MODE_LABELS: Record<GameMode, string> = {
    osu: 'osu!',
    taiko: 'osu!taiko',
    fruits: 'osu!catch',
    mania: 'osu!mania'
};

export const MONTH_SHORT_LABELS = [
    'JAN',
    'FEB',
    'MAR',
    'APR',
    'MAY',
    'JUN',
    'JUL',
    'AUG',
    'SEP',
    'OCT',
    'NOV',
    'DEC'
] as const;

export const MONTH_FULL_NAMES = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December'
] as const;

export type GradeTone = 'silver' | 'gold' | 'green' | 'blue' | 'purple' | 'red' | '';

const GRADE_TONES: Record<string, GradeTone> = {
    XH: 'silver',
    SSH: 'silver',
    SH: 'silver',
    X: 'gold',
    SS: 'gold',
    S: 'gold',
    A: 'green',
    B: 'blue',
    C: 'purple',
    D: 'red'
};

const GRADE_LABELS: Record<string, string> = {
    SH: 'S',
    XH: 'SS',
    SSH: 'SS',
    X: 'SS'
};

const ALLOWED_AVATAR_HOSTS = new Set(['a.ppy.sh', 'assets.ppy.sh', 'osu.ppy.sh']);
const ALLOWED_COVER_HOSTS = new Set(['assets.ppy.sh', 'osu.ppy.sh']);

/** Format a whole integer with US thousands separators, returning `'-'` for missing values. */
export function formatNumber(value: number | null | undefined): string {
    if (value == null || !Number.isFinite(value)) {
        return '-';
    }
    return new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(value);
}

/** Format a percentage value with fixed decimal places, returning `'-'` for missing values. */
export function formatPercent(value: number | null | undefined, digits = 2): string {
    if (value == null || !Number.isFinite(value)) {
        return '-';
    }
    return `${value.toFixed(digits)}%`;
}

/** Format a UTC timestamp into `MMM D, YYYY` display text. */
export function formatScoreDate(value: string | null | undefined): string {
    if (!value) {
        return 'Date unavailable';
    }
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        return 'Date unavailable';
    }
    return new Intl.DateTimeFormat('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC'
    }).format(date);
}

/** Format seconds into `m:ss` duration display text. */
export function formatDurationSec(seconds: number | null | undefined): string {
    if (seconds == null || !Number.isFinite(seconds) || seconds < 0) {
        return '-';
    }
    const total = Math.round(seconds);
    const mins = Math.floor(total / 60);
    const secs = String(total % 60).padStart(2, '0');
    return `${mins}:${secs}`;
}

/** Normalize osu! rank codes (`XH`, `SSH`, `SH`, `X`) to visible grade labels (`SS`, `S`). */
export function gradeLabel(rank: string | null | undefined): string {
    if (!rank) {
        return '';
    }
    return GRADE_LABELS[rank] ?? rank;
}

/** Map an osu! score rank to its CSS color tone token. */
export function gradeColorTone(rank: string | null | undefined): GradeTone {
    if (!rank) {
        return '';
    }
    return GRADE_TONES[rank] ?? '';
}

/** Validate an avatar URL against allowed osu! HTTPS hosts without embedded credentials. */
export function safeAvatarUrl(value: string | null | undefined): string {
    if (!value) {
        return '';
    }
    try {
        const url = new URL(value);
        if (
            url.protocol === 'https:' &&
            ALLOWED_AVATAR_HOSTS.has(url.hostname) &&
            !url.username &&
            !url.password
        ) {
            return url.href;
        }
    } catch {
        return '';
    }
    return '';
}

/** Validate a beatmap cover URL against allowed osu! HTTPS hosts without embedded credentials. */
export function safeCoverUrl(value: string | null | undefined): string {
    if (!value) {
        return '';
    }
    try {
        const url = new URL(value);
        if (
            url.protocol === 'https:' &&
            ALLOWED_COVER_HOSTS.has(url.hostname) &&
            !url.username &&
            !url.password
        ) {
            return url.href;
        }
    } catch {
        return '';
    }
    return '';
}
