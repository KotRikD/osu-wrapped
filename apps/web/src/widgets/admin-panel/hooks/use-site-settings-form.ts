'use client';

import { apiClient } from '@/shared/api';
import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { type SiteSettings, SiteSettingsUpdateSchema } from '@osu-wrapped/contracts';

function validateNoticeMessage(message: string): string | null {
    const result = SiteSettingsUpdateSchema.shape.message.safeParse(message);
    return result.success ? null : (result.error.issues[0]?.message ?? 'Notice text is invalid.');
}

function confirmSiteLock(
    saved: SiteSettings | null,
    next: { maintenance: boolean; seasonClosed: boolean }
): boolean {
    if (next.seasonClosed && !saved?.seasonClosed) {
        return window.confirm(
            'Close osu! Wrapped for the season? Closing interrupts unfinished jobs.'
        );
    }
    if (!next.seasonClosed && next.maintenance && !saved?.maintenance) {
        return window.confirm(
            'Close osu! Wrapped for maintenance? Closing the site interrupts unfinished jobs.'
        );
    }
    return true;
}

export function useSiteSettingsForm(onSiteSettingsUpdated: (settings: SiteSettings) => void) {
    const [saved, setSaved] = useState<SiteSettings | null>(null);
    const [generationPaused, setGenerationPaused] = useState(false);
    const [maintenance, setMaintenance] = useState(false);
    const [seasonClosed, setSeasonClosed] = useState(false);
    const [noticeEnabled, setNoticeEnabled] = useState(false);
    const [message, setMessage] = useState('');
    const [busy, setBusy] = useState(true);
    const [status, setStatus] = useState('Loading settings…');

    const applySettings = (value: SiteSettings) => {
        setSaved(value);
        setGenerationPaused(value.generationPaused);
        setMaintenance(value.maintenance);
        setSeasonClosed(value.seasonClosed);
        setNoticeEnabled(value.noticeEnabled);
        setMessage(value.message);
    };

    const loadSettings = useCallback(async () => {
        setBusy(true);
        setStatus('Loading settings…');
        try {
            applySettings(await apiClient.getAdminSite());
            setStatus('');
        } catch (error) {
            setStatus(error instanceof Error ? error.message : 'Could not load site settings.');
        } finally {
            setBusy(false);
        }
    }, []);

    useEffect(() => {
        loadSettings().catch(() => undefined);
    }, [loadSettings]);

    const validationError = validateNoticeMessage(message);

    const handleSubmit = async (event: FormEvent) => {
        event.preventDefault();
        if (busy || validationError || !confirmSiteLock(saved, { maintenance, seasonClosed })) {
            return;
        }
        setBusy(true);
        setStatus('Saving…');
        try {
            const updated = await apiClient.saveAdminSite({
                generationPaused,
                maintenance,
                seasonClosed,
                noticeEnabled,
                message: message.trim()
            });
            applySettings(updated);
            onSiteSettingsUpdated(updated);
            setStatus('Settings saved. Open tabs may take up to a minute or two to update.');
        } catch (error) {
            setStatus(error instanceof Error ? error.message : 'Could not save site settings.');
        } finally {
            setBusy(false);
        }
    };

    return {
        saved,
        generationPaused,
        setGenerationPaused,
        maintenance,
        setMaintenance,
        seasonClosed,
        setSeasonClosed,
        noticeEnabled,
        setNoticeEnabled,
        message,
        setMessage,
        busy,
        status,
        validationError,
        loadSettings,
        handleSubmit
    };
}
