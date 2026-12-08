import { loadDemoReview } from '@/entities/wrapped-review';
import { clearRecapBlobCache, getOrCreateRecapBlob } from '@/features/recap-card';
import { describe, expect, it, vi } from 'vitest';

describe('recap-card shared blob cache', () => {
    it('deduplicates concurrent and repeated renders for the same (review, layout)', async () => {
        const review = loadDemoReview('osu');
        clearRecapBlobCache(review);

        const blob = new Blob(['png'], { type: 'image/png' });
        const renderer = vi.fn(async () => blob);

        const [first, second] = await Promise.all([
            getOrCreateRecapBlob(review, 'portrait', renderer),
            getOrCreateRecapBlob(review, 'portrait', renderer)
        ]);
        const third = await getOrCreateRecapBlob(review, 'portrait', renderer);

        expect(first).toBe(blob);
        expect(second).toBe(blob);
        expect(third).toBe(blob);
        expect(renderer).toHaveBeenCalledTimes(1);
    });

    it('caches portrait and landscape layouts independently', async () => {
        const review = loadDemoReview('osu');
        clearRecapBlobCache(review);

        const portrait = new Blob(['portrait'], { type: 'image/png' });
        const landscape = new Blob(['landscape'], { type: 'image/png' });
        const renderer = vi.fn(async (_r, opts: { layout: 'portrait' | 'landscape' }) =>
            opts.layout === 'portrait' ? portrait : landscape
        );

        expect(await getOrCreateRecapBlob(review, 'portrait', renderer)).toBe(portrait);
        expect(await getOrCreateRecapBlob(review, 'landscape', renderer)).toBe(landscape);
        expect(renderer).toHaveBeenCalledTimes(2);
    });

    it('evicts failed promises so subsequent retries can succeed', async () => {
        const review = loadDemoReview('osu');
        clearRecapBlobCache(review);

        const okBlob = new Blob(['ok'], { type: 'image/png' });
        const renderer = vi
            .fn()
            .mockRejectedValueOnce(new Error('canvas failure'))
            .mockResolvedValueOnce(okBlob);

        await expect(getOrCreateRecapBlob(review, 'portrait', renderer)).rejects.toThrow(
            'canvas failure'
        );
        await expect(getOrCreateRecapBlob(review, 'portrait', renderer)).resolves.toBe(okBlob);
        expect(renderer).toHaveBeenCalledTimes(2);
    });
});
