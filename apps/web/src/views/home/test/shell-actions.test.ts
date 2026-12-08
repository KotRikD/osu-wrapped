import { loadDemoReview } from '@/entities/wrapped-review';
import type { UseWrapLoaderResult } from '@/features/wrap-loader';
import { describe, expect, it, vi } from 'vitest';
import { createWrappedShellActions } from '../model/shell-actions';

function makeLoader(overrides: Partial<UseWrapLoaderResult> = {}): UseWrapLoaderResult {
    return {
        status: 'idle',
        review: null,
        job: null,
        transport: null,
        error: null,
        refreshing: false,
        load: vi.fn(async () => undefined),
        refresh: vi.fn(async () => undefined),
        reset: vi.fn(),
        ...overrides
    };
}

describe('createWrappedShellActions', () => {
    it('loads the selected mode and fetches global stats when switching modes in global view', () => {
        const wrapLoader = makeLoader();
        const setMode = vi.fn();
        const fetchGlobal = vi.fn(async () => null);
        const actions = createWrappedShellActions({
            wrapLoader,
            mode: 'osu',
            demoMode: false,
            statsView: 'global',
            connected: true,
            previewPlayer: 'peppy',
            activeReview: null,
            liveLoading: false,
            setDemoMode: vi.fn(),
            setOauthError: vi.fn(),
            setStatsView: vi.fn(),
            setMode,
            fetchGlobal
        });

        actions.handleModeChange('mania');

        expect(setMode).toHaveBeenCalledWith('mania');
        expect(fetchGlobal).toHaveBeenCalledWith('mania');
        expect(wrapLoader.load).toHaveBeenCalledWith({
            mode: 'mania',
            detail: 'full',
            playerLookup: 'peppy'
        });
    });

    it('does not trigger live loads when changing modes in demo mode', () => {
        const wrapLoader = makeLoader();
        const fetchGlobal = vi.fn(async () => null);
        const actions = createWrappedShellActions({
            wrapLoader,
            mode: 'osu',
            demoMode: true,
            statsView: 'global',
            connected: true,
            previewPlayer: null,
            activeReview: loadDemoReview('osu'),
            liveLoading: false,
            setDemoMode: vi.fn(),
            setOauthError: vi.fn(),
            setStatsView: vi.fn(),
            setMode: vi.fn(),
            fetchGlobal
        });

        actions.handleModeChange('taiko');

        expect(fetchGlobal).not.toHaveBeenCalled();
        expect(wrapLoader.load).not.toHaveBeenCalled();
    });

    it('ignores refresh requests while in demo mode or while live loading', () => {
        const wrapLoader = makeLoader();
        const actions = createWrappedShellActions({
            wrapLoader,
            mode: 'osu',
            demoMode: true,
            statsView: 'user',
            connected: false,
            previewPlayer: null,
            activeReview: loadDemoReview('osu'),
            liveLoading: false,
            setDemoMode: vi.fn(),
            setOauthError: vi.fn(),
            setStatsView: vi.fn(),
            setMode: vi.fn(),
            fetchGlobal: vi.fn(async () => null)
        });

        actions.handleRefreshWrapped(false);
        expect(wrapLoader.refresh).not.toHaveBeenCalled();
    });
});
