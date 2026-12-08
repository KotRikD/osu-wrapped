'use client';

import type { ReleaseStatus } from '@/entities/site-settings';
import { LOGIN_HREF } from '@/features/auth';
import { useEffect, useState } from 'react';

export interface ReleaseCountdownProps {
    release: ReleaseStatus;
    errorMessage?: string | null;
    onRefreshStatus: () => void;
}

const DEFAULT_RELEASE_MS = Date.parse('2026-11-29T00:00:00.000Z');
const LABELS = ['Days', 'Hours', 'Minutes', 'Seconds'] as const;

function computeClockValues(targetMs: number, offsetMs: number): [number, number, number, number] {
    const seconds = Math.max(0, Math.ceil((targetMs - Date.now() - offsetMs) / 1000));
    return [
        Math.floor(seconds / 86400),
        Math.floor(seconds / 3600) % 24,
        Math.floor(seconds / 60) % 60,
        seconds % 60
    ];
}

/** Pre-release countdown view synced to server time with admin early-access login link. */
export function ReleaseCountdown({
    release,
    errorMessage,
    onRefreshStatus
}: ReleaseCountdownProps) {
    const targetMs = Date.parse(release.releaseAt) || DEFAULT_RELEASE_MS;
    const offsetMs = release.serverNow - Date.now();
    const [values, setValues] = useState<[number, number, number, number]>(() =>
        computeClockValues(targetMs, offsetMs)
    );

    useEffect(() => {
        setValues(computeClockValues(targetMs, offsetMs));
        const timer = setInterval(() => {
            const next = computeClockValues(targetMs, offsetMs);
            setValues(next);
            if (next.every((unit) => unit === 0)) {
                onRefreshStatus();
            }
        }, 1000);
        return () => clearInterval(timer);
    }, [targetMs, offsetMs, onRefreshStatus]);

    return (
        <main className="release-screen">
            <div className="release-orbit" aria-hidden="true" />
            <section className="release-card">
                <h1>
                    <span className="release-osu">osu!</span> Wrapped <span>2026</span>
                </h1>
                <p className="release-intro">Your year. One more countdown.</p>
                <div className="release-clock" role="timer" aria-label="Time until release">
                    {LABELS.map((label, index) => (
                        <div key={label}>
                            <strong>{String(values[index]).padStart(2, '0')}</strong>
                            <span>{label}</span>
                        </div>
                    ))}
                </div>
                <p className="release-date">November 29, 2026 at 00:00 UTC</p>
                <p className="release-message" role="status">
                    {errorMessage ?? ''}
                </p>
                <a className="release-admin" href={LOGIN_HREF}>
                    If you&#39;re an admin, login here.
                </a>
            </section>
        </main>
    );
}
