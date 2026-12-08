import { beatmapAverageRows } from '@/entities/wrapped-review';
import type { WrappedReview } from '@osu-wrapped/contracts';
import { type RecapAssets, hasRecapMapping } from '../../model/recap-policy';
import { type CanvasPainter, RECAP_COLORS, formatRecapNumber } from '../canvas-draw';
import { drawLandscapeMappingBand } from './landscape-mapping';

function drawLandscapeAveragesBand(painter: CanvasPainter, review: WrappedReview): void {
    const rows = beatmapAverageRows(review);
    painter.box({ x: 64, y: 1016, w: 2272, h: 206, fill: '#202934' });
    painter.text('YOUR AVERAGE BEATMAP', 88, 1049, {
        size: 17,
        color: RECAP_COLORS.blue,
        weight: 700,
        maxWidth: 1600
    });
    painter.right(`${review.beatmapAverages.total} selected scores`, 2312, 1049, {
        size: 16,
        color: RECAP_COLORS.muted,
        maxWidth: 350
    });
    const width = 2224 / rows.length;
    rows.forEach((row, i) => {
        const x = 88 + i * width;
        painter.text(row.label, x, 1084, {
            size: 15,
            color: RECAP_COLORS.muted,
            weight: 500,
            maxWidth: width - 20
        });
        painter.text(review.essentialsOnly ? row.base : row.adjusted, x, 1125, {
            size: 32,
            color: RECAP_COLORS.blue,
            weight: 700,
            maxWidth: width - 20
        });
        if (!review.essentialsOnly)
            painter.text(`Base: ${row.base}`, x, 1156, {
                size: 16,
                color: RECAP_COLORS.muted,
                maxWidth: width - 20
            });
        painter.text(`${row.count} scores`, x, 1182, {
            size: 14,
            color: RECAP_COLORS.muted,
            maxWidth: width - 20
        });
    });
    painter.text(
        review.essentialsOnly
            ? 'Base values / unweighted means / coverage varies by metric'
            : 'Mod-adjusted values / unweighted means / coverage varies by metric',
        88,
        1206,
        { size: 12, color: RECAP_COLORS.muted, maxWidth: 2200 }
    );
}

function drawLandscapeSkillsetsBand(
    painter: CanvasPainter,
    review: WrappedReview,
    y: number
): void {
    painter.box({ x: 64, y, w: 2272, h: 162, fill: '#282231' });
    painter.text('YOUR MAIN SKILLSETS', 88, y + 33, {
        size: 17,
        color: RECAP_COLORS.purple,
        weight: 700,
        maxWidth: 1800
    });
    const skills = review.skillsets.rows.slice(0, 5);
    const width = 2224 / skills.length;
    skills.forEach((row, i) => {
        const x = 88 + i * width;
        painter.text(row.name, x, y + 69, {
            size: 22,
            color: RECAP_COLORS.white,
            weight: 700,
            maxWidth: width - 24
        });
        painter.text(`${row.percentage.toFixed(1)}%`, x, y + 108, {
            size: 32,
            color: RECAP_COLORS.purple,
            weight: 700,
            maxWidth: width - 24
        });
        painter.text(`${row.count} scores`, x + 120, y + 108, {
            size: 14,
            color: RECAP_COLORS.muted,
            maxWidth: width - 144
        });
    });
    painter.text(
        `${review.skillsets.tagged} of ${review.skillsets.total} selected scores tagged (${review.skillsets.checked} checked) - Community map patterns, not measured proficiency`,
        88,
        y + 143,
        { size: 13, color: RECAP_COLORS.muted, maxWidth: 2200 }
    );
}

export function drawLandscapeFooterBands(
    painter: CanvasPainter,
    review: WrappedReview,
    assets: RecapAssets,
    onlyMapping: boolean
): void {
    const { ctx } = painter;
    const rows = onlyMapping ? [] : beatmapAverageRows(review);
    const hasSkillsets = !onlyMapping && Boolean(review.skillsets?.rows?.length);
    const skillsetsY = 1016 + (rows.length ? 234 : 0);
    const mappingY = skillsetsY + (hasSkillsets ? 190 : 0);

    if (!onlyMapping && rows.length > 0) drawLandscapeAveragesBand(painter, review);
    if (hasSkillsets) drawLandscapeSkillsetsBand(painter, review, skillsetsY);
    if (hasRecapMapping(review)) {
        drawLandscapeMappingBand(painter, review, {
            y: onlyMapping ? 252 : mappingY,
            onlyMapping,
            upload: assets.mappingCover
        });
    }

    const footerY = (ctx.canvas?.height ?? 1000) - 48;
    painter.line({ x: 64, y: footerY - (onlyMapping ? 24 : 56), w: 2272 });
    if (!onlyMapping) {
        painter.text('SCORE COVERAGE', 64, footerY - 22, {
            size: 14,
            color: RECAP_COLORS.pink,
            weight: 700,
            maxWidth: 1450
        });
    }
    painter.text(
        onlyMapping
            ? 'Hosted mapsets first submitted in 2026 (UTC); ranked status and playcounts are current.'
            : `${formatRecapNumber(review.sampleCount)} scores dated in 2026 from your current top 200; not a full annual archive.`,
        64,
        footerY,
        { size: 17, color: RECAP_COLORS.muted, maxWidth: 1450 }
    );
    if (!onlyMapping) {
        painter.text(
            'Mapper rankings use difficulty credits with host fallback. Profile history may be incomplete. Year to date until 2027.',
            64,
            footerY + 25,
            { size: 15, color: RECAP_COLORS.muted, maxWidth: 1450 }
        );
    }
    painter.right(
        'Independent fan project - Not affiliated with ppy / osu!',
        2336,
        footerY + (onlyMapping ? 0 : 4),
        {
            size: 16,
            color: RECAP_COLORS.muted,
            maxWidth: 736
        }
    );
}
