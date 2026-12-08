'use client';

import { resolveUserAvatarSrc } from '@/entities/wrapped-review';
import { SafeImg } from '@/shared/ui';
import type { FormEvent } from 'react';
import type { AdminReleaseStatus, AdminUser } from '@osu-wrapped/contracts';
import { useEarlyAccessState } from '../hooks/use-early-access-state';

export interface EarlyAccessSectionProps {
    onReleaseUpdated?: (status: AdminReleaseStatus) => void;
}

function describeReleaseStatus(
    releaseInfo: AdminReleaseStatus | null,
    releaseError: string | null
): { text: string; buttonLabel: string } {
    if (releaseError) {
        return { text: releaseError, buttonLabel: 'Reload release settings' };
    }
    if (!releaseInfo) {
        return { text: 'Loading countdown settings…', buttonLabel: 'Reload release settings' };
    }
    if (releaseInfo.scheduledRelease) {
        return {
            text: 'Official release is public.',
            buttonLabel: releaseInfo.publicAccess
                ? 'Restore countdown'
                : 'Disable countdown and open access'
        };
    }
    return releaseInfo.publicAccess
        ? {
              text: 'Countdown disabled - all visitors have access.',
              buttonLabel: 'Restore countdown'
          }
        : {
              text: 'Countdown enabled - only early access admins can enter.',
              buttonLabel: 'Disable countdown and open access'
          };
}

function AdminUserRow({
    user,
    busy,
    onRemove
}: {
    user: AdminUser;
    busy: boolean;
    onRemove: (id: number) => void;
}) {
    const initial = ([...String(user.username || '?')][0] ?? '?').toUpperCase();
    const roleLabel = user.owner ? ' (Permanent owner)' : ' (Early access)';

    return (
        <div className="admin-row">
            <div className="admin-identity">
                <span className="admin-avatar" aria-hidden="true">
                    {initial}
                    <SafeImg
                        src={resolveUserAvatarSrc(user.id, false)}
                        width={40}
                        height={40}
                        loading="lazy"
                    />
                </span>
                <div>
                    <strong>{user.username}</strong>
                    <small>
                        osu! ID {user.id}
                        {roleLabel}
                    </small>
                </div>
            </div>
            {user.owner ? (
                <span className="pill">Owner</span>
            ) : (
                <button
                    type="button"
                    disabled={busy}
                    aria-label={`Remove ${user.username} from admins`}
                    onClick={() => onRemove(user.id)}
                >
                    Remove
                </button>
            )}
        </div>
    );
}

/** Owner controls for pre-release countdown override (`open`/`restore`) and admin allowlist (`add`/`remove`). */
export function EarlyAccessSection({ onReleaseUpdated }: EarlyAccessSectionProps) {
    const state = useEarlyAccessState(onReleaseUpdated);
    const { text: releaseText, buttonLabel: releaseBtnLabel } = describeReleaseStatus(
        state.releaseInfo,
        state.releaseError
    );

    const handleAddSubmit = (event: FormEvent) => {
        event.preventDefault();
        const trimmed = state.userInput.trim();
        if (trimmed) {
            state.mutateUser('add', trimmed).catch(() => undefined);
        }
    };

    return (
        <div>
            <p className="replay-note">
                Give users early access through their osu! account and manage the pre-release
                countdown override. Only the permanent owner can manage this list.
            </p>

            <section className="notice">
                <p>{releaseText}</p>
                <button
                    type="button"
                    className="button secondary"
                    disabled={state.releaseBusy || state.releaseInfo?.scheduledRelease === true}
                    onClick={() => {
                        state.toggleRelease().catch(() => undefined);
                    }}
                >
                    {releaseBtnLabel}
                </button>
            </section>

            <form className="admin-add" onSubmit={handleAddSubmit}>
                <input
                    type="text"
                    name="user"
                    placeholder="osu! username or user ID"
                    aria-label="osu! username or user ID"
                    required
                    maxLength={32}
                    autoComplete="off"
                    disabled={state.usersBusy}
                    value={state.userInput}
                    onChange={(e) => state.setUserInput(e.target.value)}
                />
                <button type="submit" disabled={state.usersBusy || !state.userInput.trim()}>
                    Add admin
                </button>
            </form>

            <p className="admin-status" role="status">
                {state.status}
            </p>

            <div className="admin-list">
                {state.users.map((user) => (
                    <AdminUserRow
                        key={user.id}
                        user={user}
                        busy={state.usersBusy}
                        onRemove={(id) => {
                            state.mutateUser('remove', String(id)).catch(() => undefined);
                        }}
                    />
                ))}
            </div>
        </div>
    );
}
