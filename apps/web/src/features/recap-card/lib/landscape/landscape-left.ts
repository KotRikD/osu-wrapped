import { accuracyRank, favoriteModLabel, favoriteModNote } from '@/entities/wrapped-review';
import { MONTH_FULL_NAMES } from '@/shared/lib';
import type { WrappedReview } from '@osu-wrapped/contracts';
import type { RecapAssets } from '../../model/recap-policy';
import {
    type CanvasPainter,
    RECAP_COLORS,
    RECAP_GRADE_COLORS,
    findPeakActivityMonth,
    formatRecapNumber
} from '../canvas-draw';
import { drawLandscapeClubCard } from './landscape-club';

function drawLandscapeAccuracyStat(
    painter: CanvasPainter,
    opts: { x: number; y: number; w: number; value: string; accuracy: number | null }
): void {
    const { ctx } = painter;
    const { x, y, w, value, accuracy } = opts;
    ctx.save();
    ctx.textBaseline = 'alphabetic';
    ctx.font = '700 30px "Torus", sans-serif';
    const b = ctx.measureText(value);
    const ascent = b.actualBoundingBoxAscent ?? 23;
    const descent = b.actualBoundingBoxDescent ?? 0;
    painter.text(value, x + 16, y + 64 + (ascent - descent) / 2, {
        size: 30,
        color: RECAP_COLORS.white,
        weight: 700,
        maxWidth: 155
    });
    ctx.restore();

    const rank = accuracyRank(accuracy);
    if (!rank) return;
    ctx.fillStyle = RECAP_COLORS.bg;
    ctx.beginPath();
    ctx.roundRect(x + w - 52, y + 46, 36, 36, 7);
    ctx.fill();
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = '800 23px "Torus", sans-serif';
    const rb = ctx.measureText(rank);
    const left = rb.actualBoundingBoxLeft ?? 0;
    const rightEdge = rb.actualBoundingBoxRight ?? rb.width;
    const rAscent = rb.actualBoundingBoxAscent ?? 17;
    const rDescent = rb.actualBoundingBoxDescent ?? 0;
    painter.text(rank, x + w - 34 - (rightEdge - left) / 2, y + 64 + (rAscent - rDescent) / 2, {
        size: 23,
        color: RECAP_GRADE_COLORS[rank] ?? RECAP_COLORS.white,
        weight: 800,
        maxWidth: 32
    });
    ctx.restore();
}

function drawLandscapeStatsGrid(painter: CanvasPainter, review: WrappedReview): void {
    const top = review.top.slice(0, 5);
    const accLabel = review.accuracy == null ? 'Unavailable' : `${review.accuracy.toFixed(2)}%`;
    const comboLabel = review.combo == null ? 'Unavailable' : `${formatRecapNumber(review.combo)}×`;
    const stats: Array<[string, string, string]> = [
        [
            'PLAYS IN 2026',
            formatRecapNumber(review.playcount, 'Unavailable'),
            'Monthly profile history, all modes'
        ],
        ['AVERAGE ACCURACY', accLabel, '2026 scores in current top 200'],
        ['HIGHEST COMBO', comboLabel, '2026 scores in current top 200'],
        [
            'MEDALS UNLOCKED',
            formatRecapNumber(review.medals, 'Unavailable'),
            'Dated achievements, all modes'
        ],
        [
            'REPLAYS WATCHED',
            formatRecapNumber(review.replayViews, 'Unavailable'),
            'Monthly profile history, all modes'
        ],
        [
            'HIGHEST PP',
            top[0] ? `${formatRecapNumber(Math.round(top[0].pp))} pp` : 'Unavailable',
            '2026 score in current top 200'
        ]
    ];

    stats.forEach(([label, value, note], i) => {
        const x = 64 + (i % 3) * 246;
        const y = 252 + Math.floor(i / 3) * 137;
        const w = 228;
        painter.box({ x, y, w, h: 121, fill: i === 0 ? RECAP_COLORS.pink : '#241d2d' });
        painter.text(label, x + 16, y + 28, {
            size: 13,
            color: i === 0 ? '#563045' : RECAP_COLORS.muted,
            weight: 700,
            maxWidth: w - 32
        });
        if (i === 1) {
            drawLandscapeAccuracyStat(painter, { x, y, w, value, accuracy: review.accuracy });
        } else {
            painter.text(value, x + 16, y + 78, {
                size: 37,
                color: i === 0 ? '#281820' : RECAP_COLORS.white,
                weight: 700,
                maxWidth: w - 32
            });
        }
        painter.wrap({
            value: note,
            x: x + 16,
            y: y + 105,
            width: w - 32,
            size: 12,
            color: i === 0 ? '#633b50' : RECAP_COLORS.muted,
            maxLines: 2,
            lineHeight: 16
        });
    });
}

function drawLandscapePeakAndMod(
    painter: CanvasPainter,
    review: WrappedReview,
    modArt: Array<HTMLImageElement | null>
): void {
    const { ctx } = painter;
    const peak = findPeakActivityMonth(review);
    const month = peak ? MONTH_FULL_NAMES[peak.month] : 'Unavailable';
    painter.box({ x: 64, y: 526, w: 720, h: 110, fill: '#282231' });
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(64, 526, 720, 110, 18);
    ctx.clip();
    ctx.fillStyle = RECAP_COLORS.pink;
    ctx.fillRect(64, 526, 5, 110);
    ctx.restore();
    painter.text('MOST ACTIVE MONTH', 88, 556, {
        size: 14,
        color: RECAP_COLORS.pink,
        weight: 700,
        maxWidth: 430
    });
    painter.text(month, 88, 595, {
        size: 32,
        color: RECAP_COLORS.white,
        weight: 700,
        maxWidth: 430
    });
    painter.text('Monthly profile history, all modes', 88, 624, {
        size: 14,
        color: RECAP_COLORS.muted,
        maxWidth: 430
    });
    painter.vertical(548, 548, 66);
    ctx.save();
    ctx.textAlign = 'center';
    painter.text(peak ? formatRecapNumber(peak.count) : 'Unavailable', 654, 580, {
        size: 33,
        color: '#c5eda7',
        weight: 700,
        maxWidth: 190
    });
    painter.text(peak ? `plays in ${month}` : 'No history returned', 654, 609, {
        size: 14,
        color: RECAP_COLORS.muted,
        maxWidth: 190
    });
    ctx.restore();

    painter.box({ x: 64, y: 652, w: 720, h: 94, fill: '#282231' });
    painter.text('FAVORITE MOD', 88, 680, {
        size: 14,
        color: RECAP_COLORS.pink,
        weight: 700,
        maxWidth: 660
    });
    let modX = 88;
    for (const art of modArt) {
        if (!art) continue;
        painter.image({ img: art, x: modX, y: 696, w: 52, h: 36, contain: true });
        modX += 58;
    }
    painter.text(favoriteModLabel(review.favoriteMod), modX, 725, {
        size: 28,
        color: RECAP_COLORS.white,
        weight: 700,
        maxWidth: Math.max(120, 440 - modX)
    });
    painter.wrap({
        value: `${favoriteModNote(review.favoriteMod)} - Individual mods in your 2026 selection`,
        x: 460,
        y: 705,
        width: 300,
        size: 13,
        color: RECAP_COLORS.muted,
        maxLines: 2,
        lineHeight: 19
    });
}

export function drawLandscapeLeftColumn(
    painter: CanvasPainter,
    review: WrappedReview,
    assets: RecapAssets
): void {
    drawLandscapeStatsGrid(painter, review);
    drawLandscapePeakAndMod(painter, review, assets.modArt);
    drawLandscapeClubCard(painter, review);
}
