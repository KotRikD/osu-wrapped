import { openDialogSession, safeAvatarUrl, safeCoverUrl } from '@/shared/lib';
import { describe, expect, it, vi } from 'vitest';

describe('openDialogSession', () => {
    it('opens the modal, locks body overflow, and restores focus idempotently', () => {
        const prevFocus = { isConnected: true, focus: vi.fn() };
        const initialFocus = { isConnected: true, focus: vi.fn() };
        const doc = { activeElement: prevFocus, body: { style: { overflow: 'auto' } } };
        const dialog = {
            open: false,
            showModal: vi.fn(function (this: { open: boolean }) {
                this.open = true;
            }),
            close: vi.fn(function (this: { open: boolean }) {
                this.open = false;
            })
        };

        const session = openDialogSession({
            dialog,
            lockBodyOverflow: true,
            initialFocus,
            doc
        });

        expect(dialog.open).toBe(true);
        expect(doc.body.style.overflow).toBe('hidden');
        expect(initialFocus.focus).toHaveBeenCalledWith({ preventScroll: true });

        session.closeAndRestore();
        session.restore();

        expect(dialog.open).toBe(false);
        expect(doc.body.style.overflow).toBe('auto');
        expect(prevFocus.focus).toHaveBeenCalledTimes(1);
    });
});

describe('safe URL validators', () => {
    it('accepts only allowed osu! HTTPS hosts without embedded credentials', () => {
        expect(safeCoverUrl('https://assets.ppy.sh/beatmaps/123/covers/cover.jpg')).toBe(
            'https://assets.ppy.sh/beatmaps/123/covers/cover.jpg'
        );
        const insecureScheme = 'http';
        expect(
            safeCoverUrl(`${insecureScheme}://assets.ppy.sh/beatmaps/123/covers/cover.jpg`)
        ).toBe('');
        expect(safeCoverUrl('https://evil.example/cover.jpg')).toBe('');
        expect(safeCoverUrl('https://user:pass@assets.ppy.sh/cover.jpg')).toBe('');
        expect(safeAvatarUrl('https://a.ppy.sh/123')).toBe('https://a.ppy.sh/123');
        expect(safeAvatarUrl('https://evil.example/123')).toBe('');
    });
});
