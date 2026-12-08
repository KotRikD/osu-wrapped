'use client';

import { ModalDialog } from '@/shared/ui';
import { useState } from 'react';
import type { AdminReleaseStatus, SiteSettings } from '@osu-wrapped/contracts';
import { EarlyAccessSection } from '../parts/EarlyAccessSection';
import { GlobalSnapshotsSection } from '../parts/GlobalSnapshotsSection';
import { SiteSettingsSection } from '../parts/SiteSettingsSection';

export interface AdminPanelProps {
    open: boolean;
    owner: boolean;
    scheduledRelease: boolean;
    onClose: () => void;
    onSiteSettingsUpdated: (settings: SiteSettings) => void;
    onReleaseUpdated?: (status: AdminReleaseStatus) => void;
}

/** Owner-only modal providing `site_settings`, pre-release countdown, and admin allowlist controls. */
export function AdminPanel({
    open,
    owner,
    scheduledRelease,
    onClose,
    onSiteSettingsUpdated,
    onReleaseUpdated
}: AdminPanelProps) {
    const [tab, setTab] = useState<'site' | 'access'>(scheduledRelease ? 'site' : 'access');

    if (!owner) {
        return null;
    }

    return (
        <ModalDialog open={open} onClose={onClose} title="Site admin" className="admin-dialog">
            <div className="tabs admin-tabs" role="tablist" aria-label="Admin sections">
                <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'site'}
                    onClick={() => setTab('site')}
                >
                    Site settings
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'access'}
                    onClick={() => setTab('access')}
                >
                    Release &amp; admins
                </button>
            </div>

            {tab === 'site' ? (
                <>
                    <SiteSettingsSection onSiteSettingsUpdated={onSiteSettingsUpdated} />
                    <GlobalSnapshotsSection />
                </>
            ) : (
                <EarlyAccessSection onReleaseUpdated={onReleaseUpdated} />
            )}
        </ModalDialog>
    );
}
