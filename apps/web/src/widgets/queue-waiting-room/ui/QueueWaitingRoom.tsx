'use client';

import type { WrapLoaderTransport } from '@/features/wrap-loader';
import { formatNumber } from '@/shared/lib';
import type { WrappedJobCheck, WrappedJobStage, WrappedJobStatus } from '@osu-wrapped/contracts';

export interface QueueWaitingRoomProps {
    job: WrappedJobStatus | null;
    transport: WrapLoaderTransport;
    onSwitchEssential?: () => void;
    onExploreDemo?: () => void;
}

const STAGES: ReadonlyArray<{ id: WrappedJobStage; label: string }> = [
    { id: 'core', label: 'Loading profile and current top 200 scores' },
    { id: 'enrich', label: 'Enriching mapper credits, map dates, and tags' },
    { id: 'compute', label: 'Computing club identity, skillsets, and averages' },
    { id: 'persist', label: 'Preparing your Wrapped summary' }
];

function formatCheckState(check: WrappedJobCheck): string {
    if (check.unavailableCount && check.unavailableCount > 0 && !check.complete) {
        return 'Temporarily unavailable';
    }
    if (check.complete) {
        return 'Ready';
    }
    if (typeof check.checked === 'number') {
        if (typeof check.total === 'number') {
            return `${formatNumber(check.checked)} / ${formatNumber(check.total)}`;
        }
        return `${formatNumber(check.checked)} ${check.unit ?? 'checked'}`;
    }
    return 'Waiting';
}

function formatWaitEstimate(seconds: number | null | undefined): string {
    if (typeof seconds !== 'number' || !Number.isFinite(seconds)) {
        return 'Estimating wait time…';
    }
    const rounded = Math.max(1, Math.round(seconds));
    if (rounded < 60) {
        return `Estimated wait: ~${rounded}s`;
    }
    const mins = Math.floor(rounded / 60);
    const rem = rounded % 60;
    return rem > 0 ? `Estimated wait: ~${mins}m ${rem}s` : `Estimated wait: ~${mins}m`;
}

/** Live queue status room showing position, estimated wait, SSE/polling indicator, and checks. */
export function QueueWaitingRoom({ job, transport, onSwitchEssential }: QueueWaitingRoomProps) {
    const activeStage: WrappedJobStage = job?.progress?.stage ?? 'core';
    const stageIndex = Math.max(
        0,
        STAGES.findIndex((stage) => stage.id === activeStage)
    );
    const isQueuedPosition =
        job !== null &&
        job.status === 'queued' &&
        typeof job.position === 'number' &&
        job.position > 0;
    const checks = job?.progress?.checks ?? [];
    const canSwitchEssential = Boolean(job && job.detail !== 'essential' && onSwitchEssential);

    const heading = isQueuedPosition ? 'Profile queue' : STAGES[stageIndex].label;
    const detailLine = isQueuedPosition
        ? `Queue position #${formatNumber(job.position)} of ${formatNumber(job.totalQueued)}. ${formatWaitEstimate(job.estimatedWaitSec)}`
        : (job?.progress?.message ??
          'Fetching and enriching your 2026 scores while respecting osu! API rate limits.');

    return (
        <div className="loading review-loading" role="status" aria-live="polite">
            <span className="spinner" aria-hidden="true" />
            <strong>{heading}</strong>
            <p>{detailLine}</p>

            {transport ? (
                <div className="queue-transport-row">
                    <span className="pill queue-transport-pill">
                        {transport === 'sse'
                            ? 'Live updates (SSE)'
                            : 'Live updates (Polling fallback)'}
                    </span>
                    {!isQueuedPosition && job?.estimatedWaitSec != null ? (
                        <span className="pill">{formatWaitEstimate(job.estimatedWaitSec)}</span>
                    ) : null}
                </div>
            ) : null}

            <ol>
                {STAGES.map((stage, index) => {
                    let stepClass = '';
                    if (index < stageIndex) stepClass = 'complete';
                    else if (index === stageIndex) stepClass = 'active';
                    return (
                        <li key={stage.id} className={stepClass}>
                            <span className="loading-step-marker" aria-hidden="true">
                                {index < stageIndex ? '✓' : `${index + 1}.`}
                            </span>
                            <span>{stage.label}</span>
                        </li>
                    );
                })}
            </ol>

            {checks.length > 0 ? (
                <ul className="loading-details">
                    {checks.map((check) => (
                        <li key={check.name} className={check.complete ? 'complete' : 'active'}>
                            {check.name}: {formatCheckState(check)}
                        </li>
                    ))}
                </ul>
            ) : null}

            {canSwitchEssential ? (
                <div className="essential-choice-actions">
                    <button type="button" className="button secondary" onClick={onSwitchEssential}>
                        Switch to Essential (skip tags &amp; mod stats)
                    </button>
                </div>
            ) : null}

            <small>
                Keep this page open while your Wrapped loads. Requests are paced to respect osu! API
                limits.
            </small>
        </div>
    );
}
