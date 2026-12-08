import { describe, expect, it } from 'vitest';
import { accuracyGrade, accuracyRank, formatScoreAccuracy } from '../index.js';

describe('accuracy', () => {
    it('assigns letter ranks at exact boundaries and rejects non-finite values', () => {
        expect(accuracyRank(100)).toBe('SS');
        expect(accuracyRank(100.5)).toBe('SS');
        expect(accuracyRank(99.99)).toBe('S');
        expect(accuracyRank(95)).toBe('S');
        expect(accuracyRank(94.99)).toBe('A');
        expect(accuracyRank(90)).toBe('A');
        expect(accuracyRank(89.99)).toBe('B');
        expect(accuracyRank(85)).toBe('B');
        expect(accuracyRank(84.99)).toBe('C');
        expect(accuracyRank(70)).toBe('C');
        expect(accuracyRank(69.99)).toBe('D');
        expect(accuracyRank(0)).toBe('D');
        expect(accuracyRank(NaN)).toBeNull();
        expect(accuracyRank(Infinity)).toBeNull();
        expect(accuracyRank(null)).toBeNull();
        expect(accuracyRank(undefined)).toBeNull();
        expect(accuracyGrade(97.5)).toBe('S');
    });

    it('formats bounded finite accuracy percentages and falls back to hyphen', () => {
        expect(formatScoreAccuracy(98.765)).toBe('98.77%');
        expect(formatScoreAccuracy(0)).toBe('0.00%');
        expect(formatScoreAccuracy(100)).toBe('100.00%');
        expect(formatScoreAccuracy(-0.01)).toBe('-');
        expect(formatScoreAccuracy(100.01)).toBe('-');
        expect(formatScoreAccuracy(NaN)).toBe('-');
        expect(formatScoreAccuracy(null)).toBe('-');
    });
});
