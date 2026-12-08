'use client';

import type { SiteSettings } from '@osu-wrapped/contracts';
import { useSiteSettingsForm } from '../hooks/use-site-settings-form';

export interface SiteSettingsSectionProps {
    onSiteSettingsUpdated: (settings: SiteSettings) => void;
}

/** Owner controls for `site_settings` (pause generation, maintenance, season close, notice banner). */
export function SiteSettingsSection({ onSiteSettingsUpdated }: SiteSettingsSectionProps) {
    const form = useSiteSettingsForm(onSiteSettingsUpdated);

    const checkboxes = [
        {
            name: 'generationPaused',
            checked: form.generationPaused,
            onChange: form.setGenerationPaused,
            title: 'Pause new generations',
            hint: 'People already queued can finish. New requests and refreshes are paused.'
        },
        {
            name: 'maintenance',
            checked: form.maintenance,
            onChange: form.setMaintenance,
            title: 'Close for maintenance',
            hint: 'Visitors see a maintenance screen. Wait for the queue to finish before closing.'
        },
        {
            name: 'seasonClosed',
            checked: form.seasonClosed,
            onChange: form.setSeasonClosed,
            title: 'Close for the season',
            hint: 'Visitors see the goodbye screen. Wait for the queue to finish before closing.'
        }
    ] as const;

    return (
        <form
            className="site-admin-form"
            onSubmit={(event) => {
                form.handleSubmit(event).catch(() => undefined);
            }}
        >
            <fieldset disabled={form.busy || !form.saved}>
                {checkboxes.map((box) => (
                    <label key={box.name}>
                        <input
                            type="checkbox"
                            name={box.name}
                            checked={box.checked}
                            onChange={(e) => box.onChange(e.target.checked)}
                        />
                        <span>
                            <strong>{box.title}</strong>
                            <small>{box.hint}</small>
                        </span>
                    </label>
                ))}

                <label>
                    <input
                        type="checkbox"
                        name="noticeEnabled"
                        checked={form.noticeEnabled}
                        onChange={(e) => form.setNoticeEnabled(e.target.checked)}
                    />
                    <strong>Show a site-wide notice</strong>
                </label>

                <label htmlFor="site-notice-text">
                    Notice text ({form.message.trim().length}/500)
                </label>
                <textarea
                    id="site-notice-text"
                    name="message"
                    maxLength={500}
                    rows={3}
                    required
                    value={form.message}
                    onChange={(e) => form.setMessage(e.target.value)}
                />
                {form.validationError ? (
                    <p className="admin-validation-error" role="alert">
                        {form.validationError}
                    </p>
                ) : null}

                <button
                    className="button secondary"
                    type="submit"
                    disabled={form.busy || !form.saved || form.validationError !== null}
                >
                    Save settings
                </button>
            </fieldset>

            <p className="admin-status" role="status">
                {form.status}
            </p>
            {!form.saved && !form.busy ? (
                <button
                    className="button secondary"
                    type="button"
                    onClick={() => {
                        form.loadSettings().catch(() => undefined);
                    }}
                >
                    Reload settings
                </button>
            ) : null}
        </form>
    );
}
