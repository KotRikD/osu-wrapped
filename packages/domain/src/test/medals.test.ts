import { describe, expect, it } from 'vitest';
import { medalImageUrl, rarityText, selectRarestMedal } from '../index.js';

const row = (id: number, rarity: unknown) => ({
    MedalID: id,
    Name: 'Medal ' + id,
    Rarity: rarity,
    Link: 'https://assets.ppy.sh/medals/web/test-' + id + '.png'
});

const earned = (id: number, date = '2026-06-01T00:00:00Z') => ({
    achievement_id: id,
    achieved_at: date
});

describe('medals', () => {
    it('selects rarest medal using UTC year and smallest finite ownership percentage', () => {
        const result = selectRarestMedal(
            [
                earned(1),
                earned(2),
                earned(3, '2025-12-31T23:59:59Z'),
                earned(4, '2027-01-01T00:00:00Z')
            ],
            [row(1, 5), row(2, 0.03), row(3, 0.001), row(4, 0.0001)]
        );
        expect(result.rarestMedal?.id).toBe(2);
        expect(result.rarestMedal?.rarityPercent).toBe(0.03);
        expect(result.rarestMedalStatus).toBe('available');
        expect(
            selectRarestMedal([earned(1, '2025-12-31T23:30:00-01:00')], [row(1, 0)]).rarestMedal
                ?.rarityPercent
        ).toBe(0);
    });

    it('supports custom year parameter', () => {
        const result = selectRarestMedal(
            [earned(1, '2025-06-01T00:00:00Z'), earned(2, '2026-06-01T00:00:00Z')],
            [row(1, 0.5), row(2, 0.1)],
            2025
        );
        expect(result.rarestMedal?.id).toBe(1);
    });

    it('never fabricates missing, partial, or invalid rarity data', () => {
        expect(selectRarestMedal([], []).rarestMedalStatus).toBe('none');
        expect(selectRarestMedal(undefined, []).rarestMedalStatus).toBe('unavailable');
        expect(selectRarestMedal([earned(1), earned(2)], [row(1, 2)]).rarestMedalStatus).toBe(
            'partial'
        );
        for (const value of [null, '', NaN, Infinity, -1, 101]) {
            expect(selectRarestMedal([earned(1)], [row(1, value)]).rarestMedal).toBeNull();
        }
        const badLink = selectRarestMedal(
            [earned(1)],
            [{ ...row(1, 2), Link: 'https://evil.example/medal.png' }]
        );
        expect(badLink.rarestMedal).toBeNull();
    });

    it('formats rarity percentages and validates safe medal image URLs', () => {
        expect(rarityText(0.039)).toBe('0.03%');
        expect(rarityText(null)).toBe('Unavailable');
        const data = selectRarestMedal([earned(1)], [row(1, 0.2)]);
        expect(medalImageUrl(data.rarestMedal)).toMatch(/\/api\/medal-image\?file=test-1\.png$/);
        expect(medalImageUrl({ image: 'https://evil.example/test.png' })).toBe('');
    });
});
