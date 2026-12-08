import { describe, expect, it } from 'vitest';
import { mappingCounts } from '../index.js';

const row = (id: number, extra: Record<string, unknown> = {}) => ({
    id,
    user_id: 42,
    submitted_date: '2026-05-01T00:00:00Z',
    status: 'pending',
    ...extra
});

describe('mapping', () => {
    it('deduplicates hosted mapsets and uses submission year, not ranking year', () => {
        const data = mappingCounts(
            [
                row(1, { status: 'ranked', ranked_date: '2027-01-01' }),
                row(1, { status: 'ranked' }),
                row(2),
                row(3, { status: 'loved' }),
                row(4, { user_id: 99 }),
                row(5, {
                    submitted_date: '2025-12-31T23:59:59Z',
                    status: 'ranked',
                    ranked_date: '2026-01-01'
                }),
                row(6, { submitted_date: null })
            ],
            42
        );
        expect(data.status).toBe('ready');
        if (data.status === 'ready') {
            expect(data.created).toBe(3);
            expect(data.ranked).toBe(1);
        }
    });

    it('supports custom year parameter', () => {
        const data = mappingCounts(
            [
                row(1, { submitted_date: '2025-05-01T00:00:00Z', status: 'ranked' }),
                row(2, { submitted_date: '2026-05-01T00:00:00Z', status: 'ranked' })
            ],
            42,
            2025
        );
        expect(data.status).toBe('ready');
        if (data.status === 'ready') {
            expect(data.created).toBe(1);
            expect(data.mostPopular?.id).toBe(1);
        }
    });

    it('selects the most played eligible mapset for preview', () => {
        const result = mappingCounts(
            [
                row(1, { play_count: 50 }),
                row(2, { play_count: 900 }),
                row(3, { play_count: 99999, submitted_date: '2025-01-01' })
            ],
            42
        );
        expect(result.status).toBe('ready');
        if (result.status === 'ready') {
            expect(result.mostPopular?.id).toBe(2);
            expect(result.mostPopular?.previewUrl).toBe('https://b.ppy.sh/preview/2.mp3');
        }
        const empty = mappingCounts([], 42);
        if (empty.status === 'ready') {
            expect(empty.mostPopular).toBeNull();
        }
    });

    it('sums lifetime plays for the eligible cohort and preserves missing metadata', () => {
        const sumResult = mappingCounts(
            [
                row(1, { play_count: 20 }),
                row(1, { play_count: 20 }),
                row(2, { play_count: 30 }),
                row(3, { play_count: 900, submitted_date: '2025-01-01' })
            ],
            42
        );
        const missingResult = mappingCounts([row(1)], 42);
        const emptyResult = mappingCounts([], 42);

        if (
            sumResult.status === 'ready' &&
            missingResult.status === 'ready' &&
            emptyResult.status === 'ready'
        ) {
            expect(sumResult.totalPlays).toBe(50);
            expect(missingResult.totalPlays).toBeNull();
            expect(emptyResult.totalPlays).toBe(0);
        }
    });

    it('counts identified genres once within the eligible upload cohort', () => {
        const genreRow = (id: number, genre: number | null, user = 42) => ({
            id,
            user_id: user,
            submitted_date: '2026-04-01T00:00:00Z',
            status: 'pending',
            play_count: 0,
            genre_id: genre
        });
        const counts = mappingCounts(
            [
                genreRow(1, 5),
                genreRow(2, 5),
                genreRow(3, 2),
                genreRow(4, 1),
                genreRow(5, null),
                genreRow(6, 3, 99),
                { ...genreRow(7, 4), submitted_date: '2025-01-01T00:00:00Z' }
            ],
            42
        );
        if (counts.status === 'ready') {
            expect(counts.genreCount).toBe(2);
        }
    });
});
