import { assignMappingClub, mappingClubArtwork } from '@/entities/club';
import type { WrappedReview } from '@osu-wrapped/contracts';
import {
    type ReadyMappingStats,
    type RecapAssets,
    computePortraitTopPlaysMetrics,
    hasRecapMapping
} from '../../model/recap-policy';
import { type CanvasPainter, RECAP_COLORS, formatRecapNumber } from '../canvas-draw';
import { drawPortraitMappingOnly } from './portrait-mapping-only';
import { drawPortraitAverages, drawPortraitSkillsets } from './portrait-patterns';

export { drawPortraitMappingOnly };

function drawPortraitMappingClubAndUpload(
    painter: CanvasPainter,
    mapping: ReadyMappingStats,
    demo: boolean,
    mappingCover: HTMLImageElement | null
): void {
    const mappingClub = assignMappingClub(mapping);
    if (mappingClub) {
        painter.mappingIcon({
            artwork: mappingClubArtwork(mappingClub.id),
            x: 88,
            y: 2026,
            size: 72,
            color: mappingClub.color
        });
        painter.text('YOUR MAPPING CLUB', 180, 2024, {
            size: 12,
            color: mappingClub.color,
            weight: 700,
            maxWidth: 410
        });
        painter.text(mappingClub.name, 180, 2053, {
            size: 24,
            color: mappingClub.color,
            weight: 700,
            maxWidth: 410
        });
        painter.text(mappingClub.motto, 180, 2078, {
            size: 15,
            color: RECAP_COLORS.white,
            maxWidth: 410
        });
        painter.text(`${mappingClub.rule.split('. ')[0]}.`, 180, 2100, {
            size: 13,
            color: RECAP_COLORS.muted,
            maxWidth: 410
        });
    } else {
        painter.text('YOUR MAPPING CLUB', 88, 2023, {
            size: 12,
            color: RECAP_COLORS.blue,
            weight: 700,
            maxWidth: 1000
        });
        painter.text('Your mapping identity is taking shape.', 88, 2054, {
            size: 24,
            color: RECAP_COLORS.white,
            weight: 700,
            maxWidth: 1000
        });
    }

    const popular = mapping.mostPopular;
    if (!popular) return;
    painter.vertical(618, 2018, 84);
    painter.text(demo ? 'EXAMPLE UPLOADED MAPSET' : 'MOST-PLAYED 2026 UPLOAD', 642, 2024, {
        size: 12,
        color: RECAP_COLORS.blue,
        weight: 700,
        maxWidth: 470
    });
    painter.image({ img: mappingCover, x: 642, y: 2038, w: 94, h: 64, radius: 8 });
    const mapX = mappingCover ? 752 : 642;
    const mapW = 1112 - mapX;
    painter.text(popular.title, mapX, 2057, {
        size: 20,
        color: RECAP_COLORS.white,
        weight: 700,
        maxWidth: mapW
    });
    painter.text(popular.artist, mapX, 2079, {
        size: 14,
        color: RECAP_COLORS.muted,
        maxWidth: mapW
    });
    painter.text(`${formatRecapNumber(popular.plays)} all-time plays`, mapX, 2100, {
        size: 14,
        color: RECAP_COLORS.blue,
        weight: 600,
        maxWidth: mapW
    });
}

function drawPortraitMappingSection(
    painter: CanvasPainter,
    review: WrappedReview,
    mappingCover: HTMLImageElement | null
): void {
    if (review.mapping?.status !== 'ready') return;
    const mapping = review.mapping;
    painter.box({ x: 64, y: 1848, w: 1072, h: 270, fill: '#202934' });
    painter.text(
        review.demo ? 'DEMO MAPPING STATS / FICTIONAL' : 'YOUR MAPPING YEAR / ALL MODES',
        88,
        1876,
        {
            size: 14,
            color: RECAP_COLORS.blue,
            weight: 700,
            maxWidth: 1000
        }
    );
    painter.text(formatRecapNumber(mapping.created), 88, 1932, {
        size: 42,
        color: RECAP_COLORS.blue,
        weight: 700,
        maxWidth: 300
    });
    painter.text('mapsets submitted in 2026', 88, 1960, {
        size: 15,
        color: RECAP_COLORS.white,
        maxWidth: 300
    });
    painter.vertical(420, 1900, 67);
    painter.vertical(776, 1900, 67);
    painter.text(formatRecapNumber(mapping.ranked), 448, 1932, {
        size: 42,
        color: RECAP_COLORS.green,
        weight: 700,
        maxWidth: 300
    });
    painter.text('of those currently ranked', 448, 1960, {
        size: 15,
        color: RECAP_COLORS.white,
        maxWidth: 300
    });
    painter.text(formatRecapNumber(mapping.totalPlays), 804, 1932, {
        size: 38,
        color: RECAP_COLORS.gold,
        weight: 700,
        maxWidth: 304
    });
    painter.text('all-time plays on these mapsets', 804, 1960, {
        size: 15,
        color: RECAP_COLORS.white,
        maxWidth: 304
    });
    painter.text(
        'Hosted mapsets only. First submission date (UTC); current ranked status.',
        88,
        1984,
        {
            size: 13,
            color: RECAP_COLORS.muted,
            maxWidth: 1000
        }
    );
    painter.line({ x: 88, y: 2000, w: 1024, stroke: '#ffffff15' });
    drawPortraitMappingClubAndUpload(painter, mapping, Boolean(review.demo), mappingCover);
}

export function drawPortraitLowerSections(
    painter: CanvasPainter,
    review: WrappedReview,
    assets: RecapAssets
): void {
    const { ctx } = painter;
    const { yDelta, rankYDelta } = computePortraitTopPlaysMetrics(review);
    ctx.save();
    ctx.translate(0, 266 + 150 + yDelta + rankYDelta);

    if (review.beatmapAverages?.total) {
        drawPortraitAverages(painter, review);
        ctx.translate(0, 270);
    }
    if (review.skillsets?.rows?.length) {
        drawPortraitSkillsets(painter, review);
        ctx.translate(0, 210);
    }
    if (hasRecapMapping(review)) {
        drawPortraitMappingSection(painter, review, assets.mappingCover);
        ctx.translate(0, 290);
    }

    painter.line({ x: 64, y: 1848, w: 1072, stroke: '#ffffff15' });
    painter.text('SCORE COVERAGE', 64, 1883, { size: 14, color: RECAP_COLORS.pink, weight: 700 });
    painter.text(
        `${formatRecapNumber(review.sampleCount)} scores dated in 2026 from your current top 200; not a full annual archive.`,
        64,
        1912,
        {
            size: 17,
            color: RECAP_COLORS.muted,
            maxWidth: 1072
        }
    );
    painter.text(
        'Mapper rankings use difficulty credits with host fallback. Profile history may be incomplete. Year to date until 2027.',
        64,
        1940,
        {
            size: 16,
            color: RECAP_COLORS.muted,
            maxWidth: 1072
        }
    );
    painter.text('Independent fan project - Not affiliated with ppy / osu!', 64, 1980, {
        size: 15,
        color: RECAP_COLORS.muted,
        maxWidth: 1072
    });
    ctx.restore();
}
