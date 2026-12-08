'use client';

import { formatNumber, gradeColorTone, gradeLabel } from '@/shared/lib';
import { SafeImg } from '@/shared/ui';
import { Fragment } from 'react';

export function SlideMultilineText({ text }: { text: string }) {
    const lines = text.split('\n');
    return (
        <>
            {lines.map((line, idx) => (
                <Fragment key={`${idx}-${line}`}>
                    {idx > 0 ? <br /> : null}
                    {line}
                </Fragment>
            ))}
        </>
    );
}

export function SlideCountNumber({
    value,
    suffix,
    decimals = 0,
    title
}: {
    value: number | null | undefined;
    suffix?: string;
    decimals?: 0 | 1;
    title?: string;
}) {
    const valid = value != null && Number.isFinite(value);
    let formatted = '-';
    if (valid) formatted = decimals === 1 ? value.toFixed(1) : formatNumber(value);

    return (
        <>
            <strong
                className="story-number"
                data-count={valid ? value : undefined}
                data-count-decimals={decimals === 1 ? '1' : undefined}
                title={title}
            >
                {formatted}
            </strong>
            {suffix ? <span className="story-unit">{suffix}</span> : null}
        </>
    );
}

export function SlideGrade({
    rank,
    revealed = false
}: {
    rank: string | null | undefined;
    revealed?: boolean;
}) {
    const label = gradeLabel(rank) || '-';
    const tone = gradeColorTone(rank) || 'silver';
    return (
        <span
            className={`story-score-grade story-grade-${tone}${revealed ? ' story-grade-revealed' : ''}`}
            aria-label={`Grade ${label}`}
        >
            {label}
        </span>
    );
}

export function SlideDate({ value }: { value: string | null | undefined }) {
    const date = value ? new Date(value) : null;
    if (!date || Number.isNaN(date.getTime())) return <>Date unavailable</>;
    const formatted = new Intl.DateTimeFormat('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC'
    }).format(date);
    return (
        <>
            Set <time dateTime={date.toISOString()}>{formatted}</time> (UTC)
        </>
    );
}

export function StoryUserAvatar({ username, src }: { username: string; src: string }) {
    return (
        <span className="story-user-avatar" aria-hidden="true">
            <span>{[...username][0] ?? '?'}</span>
            {src ? <SafeImg src={src} loading="eager" /> : null}
        </span>
    );
}
