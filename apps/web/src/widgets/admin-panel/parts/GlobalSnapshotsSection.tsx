'use client';

import { apiClient } from '@/shared/api';
import { useState } from 'react';
import type { AdminSnapshotRefreshResponse } from '@osu-wrapped/contracts';

const JOB_LABELS: Record<string, string> = {
    'refresh-global-top-plays': 'top plays',
    'refresh-osekai-medals': 'Osekai medals',
    'refresh-ranked-mappers': 'ranked mappers',
    'refresh-popular-beatmapsets': 'popular mapsets'
};

function formatJobNames(names: ReadonlyArray<string>): string {
    return names.map((name) => JOB_LABELS[name] ?? name).join(', ');
}

function summarizeRefresh(result: AdminSnapshotRefreshResponse): string {
    if (result.queued.length === 0 && result.alreadyRunning.length > 0) {
        return `Refresh already running in background (${formatJobNames(result.alreadyRunning)}).`;
    }
    if (result.alreadyRunning.length > 0) {
        return `Queued ${formatJobNames(result.queued)} (${formatJobNames(result.alreadyRunning)} already running).`;
    }
    if (result.queued.length > 0) {
        return `Queued background refresh (${formatJobNames(result.queued)}). Global stats update automatically when finished.`;
    }
    return 'No snapshot jobs were queued.';
}

/** Owner control to enqueue an immediate background refresh of all global stats snapshots. */
export function GlobalSnapshotsSection() {
    const [busy, setBusy] = useState(false);
    const [status, setStatus] = useState('');

    const handleRefresh = async () => {
        if (busy) return;
        setBusy(true);
        setStatus('Queueing global snapshot refresh…');
        try {
            const result = await apiClient.refreshAdminSnapshots();
            setStatus(summarizeRefresh(result));
        } catch (error) {
            setStatus(
                error instanceof Error ? error.message : 'Could not queue global snapshot refresh.'
            );
        } finally {
            setBusy(false);
        }
    };

    return (
        <section className="notice" aria-label="Global stats snapshots">
            <p>
                <strong>Global stats snapshots:</strong> top plays, Osekai medals, popular mapsets,
                and ranked mappers refresh automatically on schedule. Trigger a background refresh
                now if snapshots are stale.
            </p>
            <button
                type="button"
                className="button secondary"
                disabled={busy}
                onClick={() => {
                    handleRefresh().catch(() => undefined);
                }}
            >
                {busy ? 'Queueing refresh…' : 'Refresh global snapshots'}
            </button>
            {status ? (
                <p className="admin-status" role="status">
                    {status}
                </p>
            ) : null}
        </section>
    );
}
