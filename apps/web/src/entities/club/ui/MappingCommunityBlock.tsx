'use client';

import { formatNumber } from '@/shared/lib';
import type { MappingStats } from '@osu-wrapped/contracts';

export function mapperCountLabel(count: number, total: number): string {
    const population = `${formatNumber(total)} ${total === 1 ? 'mapper' : 'mappers'}`;
    if (!Number.isSafeInteger(count) || count < 0 || count > total) {
        return population;
    }
    return `${formatNumber(count)} of ${population}`;
}

export function MappingCommunityBlock({
    mapping,
    clubId,
    compact = false
}: {
    mapping: MappingStats | null | undefined;
    clubId?: string;
    compact?: boolean;
}) {
    const community = mapping?.community;
    if (!community) return null;
    if (community.status !== 'ready') {
        return (
            <p className="mapping-community">
                Mapping community percentages are temporarily unavailable.
            </p>
        );
    }
    const row = community.clubs.find((entry) => entry.id === clubId);
    if (!row || !Number.isFinite(row.percentage) || community.total < 1) {
        return null;
    }

    return (
        <div className="mapping-community">
            {compact ? null : <span className="mapping-community-label">COMMUNITY SHARE</span>}
            <strong>
                {row.percentage.toFixed(1)}
                <span>%</span>
            </strong>
            <span className="mapping-community-description">
                of participating mappers share this club
            </span>
            <small>{mapperCountLabel(row.count, community.total)} (all modes, 2026)</small>
            <span className="mapping-community-refresh">
                Refresh the page for updated counts. Figures may be up to a minute old.
            </span>
        </div>
    );
}
