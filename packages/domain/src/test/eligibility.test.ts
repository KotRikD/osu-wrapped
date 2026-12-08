import { describe, expect, it } from 'vitest';
import {
    canViewWrapped,
    hasEligibleMapping,
    hasEligibleScores,
    isEligibleReview,
    mappingOnly
} from '../index.js';

describe('eligibility', () => {
    it('evaluates score and mapping eligibility consistently', () => {
        expect(hasEligibleScores({ sampleCount: 1 })).toBe(true);
        expect(hasEligibleScores({ sampleCount: 0 })).toBe(false);
        expect(hasEligibleScores(null)).toBe(false);

        expect(
            hasEligibleMapping({
                mapping: {
                    status: 'ready',
                    genreCount: 1,
                    created: 2,
                    totalPlays: 0,
                    ranked: 0,
                    mostPopular: null
                }
            })
        ).toBe(true);
        expect(
            hasEligibleMapping({
                mapping: {
                    status: 'ready',
                    genreCount: 0,
                    created: 0,
                    totalPlays: 0,
                    ranked: 0,
                    mostPopular: null
                }
            })
        ).toBe(false);
        expect(hasEligibleMapping({ mapping: { status: 'unavailable' } })).toBe(false);
    });

    it('detects mapping-only and combined eligibility via single or two-argument API', () => {
        const readyMapping = {
            status: 'ready' as const,
            genreCount: 1,
            created: 2,
            totalPlays: 419,
            ranked: 0,
            mostPopular: null
        };
        expect(mappingOnly({ sampleCount: 0, mapping: readyMapping })).toBe(true);
        expect(mappingOnly({ sampleCount: 5, mapping: readyMapping })).toBe(false);
        expect(canViewWrapped({ sampleCount: 0, mapping: readyMapping })).toBe(true);
        expect(canViewWrapped({ sampleCount: 0, mapping: { status: 'unavailable' } })).toBe(false);

        expect(isEligibleReview({ sampleCount: 0 }, readyMapping)).toBe(true);
        expect(isEligibleReview({ sampleCount: 0 }, { status: 'pending' })).toBe(false);
        expect(isEligibleReview({ sampleCount: 1, mapping: { status: 'pending' } })).toBe(true);
    });
});
