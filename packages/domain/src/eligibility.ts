import type { MappingStats, WrappedReview } from '@osu-wrapped/contracts';

export interface EligibilityData {
    sampleCount?: number | null;
    mapping?: MappingStats | null;
}

/** Whether the review has at least one eligible score. */
export function hasEligibleScores(data: EligibilityData | null | undefined): boolean {
    return (
        typeof data?.sampleCount === 'number' &&
        Number.isSafeInteger(data.sampleCount) &&
        data.sampleCount > 0
    );
}

/** Whether the review has ready mapping stats with at least one created mapset. */
export function hasEligibleMapping(data: EligibilityData | null | undefined): boolean {
    return (
        data?.mapping?.status === 'ready' &&
        Number.isSafeInteger(data.mapping.created) &&
        data.mapping.created > 0
    );
}

/** Whether the user qualifies for Wrapped solely via mapping submissions. */
export function mappingOnly(data: EligibilityData | null | undefined): boolean {
    return !hasEligibleScores(data) && hasEligibleMapping(data);
}

/** Whether the review has enough score or mapping data to render Wrapped. */
export function canViewWrapped(data: EligibilityData | null | undefined): boolean {
    return hasEligibleScores(data) || hasEligibleMapping(data);
}

/** Check review eligibility with optional separate mapping stats. */
export function isEligibleReview(
    summary: Pick<WrappedReview, 'sampleCount'> | EligibilityData | null | undefined,
    mapping?: MappingStats | null
): boolean {
    const merged: EligibilityData | null | undefined =
        mapping !== undefined
            ? { ...summary, mapping }
            : (summary as EligibilityData | null | undefined);
    return canViewWrapped(merged);
}
