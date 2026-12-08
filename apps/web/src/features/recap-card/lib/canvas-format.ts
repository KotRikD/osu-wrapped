import { formatNumber, gradeLabel } from '@/shared/lib';
import type { WrappedReview } from '@osu-wrapped/contracts';

export const RECAP_COLORS = {
    bg: '#15131b',
    pink: '#fa82b5',
    muted: '#b6a9c2',
    white: '#f6f0fa',
    blue: '#8edcff',
    green: '#b7e58b',
    gold: '#ffd46b',
    purple: '#bd9aff'
} as const;

export const RECAP_GRADE_COLORS: Record<string, string> = {
    X: '#ffd46b',
    SS: '#ffd46b',
    S: '#ffd46b',
    XH: '#dce2e8',
    SSH: '#dce2e8',
    SH: '#dce2e8',
    A: '#b8eb9d',
    B: '#84caff',
    C: '#c292f2',
    D: '#ff7b86'
};

export const MODE_DISPLAY_NAMES: Record<string, string> = {
    osu: 'osu!',
    taiko: 'osu!taiko',
    fruits: 'osu!catch',
    mania: 'osu!mania'
};

export function formatRecapNumber(value: number | null | undefined, fallback = '-'): string {
    if (value == null || !Number.isFinite(value)) return fallback;
    return formatNumber(value);
}

export function formatRecapDate(value: string | null | undefined, separator = '-'): string {
    if (!value) return 'Date unavailable';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return 'Date unavailable';
    const formatted = new Intl.DateTimeFormat('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC'
    }).format(date);
    return `${formatted} ${separator} UTC`;
}

export function normalizeRecapGrade(rank: string | null | undefined): string {
    return gradeLabel(rank) || '-';
}

export function findPeakActivityMonth(review: WrappedReview) {
    return review.months
        .filter((m) => m.available)
        .reduce<(typeof review.months)[number] | null>(
            (best, m) => (!best || m.count > best.count ? m : best),
            null
        );
}

export interface TextDrawOptions {
    size?: number;
    color?: string;
    weight?: number;
    maxWidth?: number;
    fontFamily?: string;
}

export interface RectBoxOptions {
    x: number;
    y: number;
    w: number;
    h: number;
    fill?: string;
}

export interface WrapTextOptions {
    value: unknown;
    x: number;
    y: number;
    width: number;
    size?: number;
    color?: string;
    maxLines?: number;
    lineHeight?: number;
}

export interface ImageDrawOptions {
    img: HTMLImageElement | null | undefined;
    x: number;
    y: number;
    w: number;
    h: number;
    contain?: boolean;
    circle?: boolean;
    radius?: number;
}

export interface CanvasPainter {
    ctx: CanvasRenderingContext2D;
    text(value: unknown, x: number, y: number, opts?: TextDrawOptions): void;
    right(value: unknown, x: number, y: number, opts?: TextDrawOptions): void;
    wrap(opts: WrapTextOptions): void;
    box(opts: RectBoxOptions): void;
    line(opts: { x: number; y: number; w: number; stroke?: string }): void;
    vertical(x: number, y: number, h: number): void;
    image(opts: ImageDrawOptions): void;
    clubIcon(opts: { iconPath: string; x: number; y: number; size: number; color: string }): void;
    mappingIcon(opts: {
        artwork: { path: string; x: number; y: number };
        x: number;
        y: number;
        size: number;
        color: string;
    }): void;
}
