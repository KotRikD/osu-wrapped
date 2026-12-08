import { beatmapAverageRows } from '@/entities/wrapped-review';
import type { WrappedReview } from '@osu-wrapped/contracts';
import { type CanvasPainter, RECAP_COLORS } from '../canvas-draw';

export function drawPortraitAverages(painter: CanvasPainter, review: WrappedReview): void {
    painter.box({ x: 64, y: 1848, w: 1072, h: 250, fill: '#202934' });
    painter.text('YOUR AVERAGE BEATMAP', 88, 1878, {
        size: 16,
        color: RECAP_COLORS.blue,
        weight: 700,
        maxWidth: 760
    });
    painter.right(`${review.beatmapAverages.total} selected scores`, 1112, 1878, {
        size: 15,
        color: RECAP_COLORS.muted,
        maxWidth: 280
    });
    const rows = beatmapAverageRows(review);
    rows.forEach((row, i) => {
        const x = 88 + (i % 4) * 258;
        const y = 1910 + Math.floor(i / 4) * 95;
        painter.text(row.label, x, y, {
            size: 14,
            color: RECAP_COLORS.muted,
            weight: 500,
            maxWidth: 240
        });
        painter.text(review.essentialsOnly ? row.base : row.adjusted, x, y + 30, {
            size: 26,
            color: RECAP_COLORS.blue,
            weight: 700,
            maxWidth: 240
        });
        if (!review.essentialsOnly)
            painter.text(`Base: ${row.base}`, x, y + 51, {
                size: 13,
                color: RECAP_COLORS.muted,
                maxWidth: 240
            });
        painter.text(`${row.count} scores`, x, y + 69, {
            size: 12,
            color: RECAP_COLORS.muted,
            maxWidth: 240
        });
    });
    const noteCol = rows.length % 4;
    if (!noteCol) return;
    const nx = 88 + noteCol * 258;
    const ny = 1910 + Math.floor(rows.length / 4) * 95;
    painter.text(review.essentialsOnly ? 'Base values' : 'Mod-adjusted values', nx, ny + 10, {
        size: 13,
        color: RECAP_COLORS.muted,
        weight: 500,
        maxWidth: 240
    });
    painter.text('Unweighted means', nx, ny + 32, {
        size: 13,
        color: RECAP_COLORS.muted,
        maxWidth: 240
    });
    painter.text('Coverage varies', nx, ny + 54, {
        size: 13,
        color: RECAP_COLORS.muted,
        maxWidth: 240
    });
    painter.text('by metric', nx, ny + 72, { size: 13, color: RECAP_COLORS.muted, maxWidth: 240 });
}

export function drawPortraitSkillsets(painter: CanvasPainter, review: WrappedReview): void {
    painter.box({ x: 64, y: 1848, w: 1072, h: 190, fill: '#282231' });
    painter.text('YOUR MAIN SKILLSETS', 88, 1879, {
        size: 16,
        color: RECAP_COLORS.purple,
        weight: 700,
        maxWidth: 1000
    });
    const skills = review.skillsets.rows.slice(0, 5);
    const width = 1024 / skills.length;
    skills.forEach((row, i) => {
        const x = 88 + i * width;
        painter.text(row.name, x, 1916, {
            size: 18,
            color: RECAP_COLORS.white,
            weight: 700,
            maxWidth: width - 16
        });
        painter.text(`${row.percentage.toFixed(1)}%`, x, 1954, {
            size: 27,
            color: RECAP_COLORS.purple,
            weight: 700,
            maxWidth: width - 16
        });
        painter.text(`${row.count} scores`, x, 1979, {
            size: 13,
            color: RECAP_COLORS.muted,
            maxWidth: width - 16
        });
    });
    painter.text(
        `${review.skillsets.tagged} of ${review.skillsets.total} selected scores tagged (${review.skillsets.checked} checked) - Community map patterns`,
        88,
        2011,
        { size: 12, color: RECAP_COLORS.muted, maxWidth: 1024 }
    );
}
