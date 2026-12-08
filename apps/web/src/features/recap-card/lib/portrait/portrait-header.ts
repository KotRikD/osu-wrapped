import { accuracyRank, favoriteModLabel, favoriteModNote } from '@/entities/wrapped-review';
import { MONTH_FULL_NAMES } from '@/shared/lib';
import type { WrappedReview } from '@osu-wrapped/contracts';
import { DEFAULT_RECAP_SITE_LABEL, type RecapAssets } from '../../model/recap-policy';
import {
    type CanvasPainter,
    MODE_DISPLAY_NAMES,
    RECAP_COLORS,
    RECAP_GRADE_COLORS,
    drawCircleProfileAvatar,
    findPeakActivityMonth,
    formatRecapNumber
} from '../canvas-draw';
import { drawPortraitClubBox } from './portrait-club';

export { drawPortraitClubBox };

function drawPortraitStatCards(painter: CanvasPainter, review: WrappedReview): void {
    const { ctx } = painter;
    const stats: Array<[string, string, string]> = [
        [
            'PLAYS IN 2026',
            formatRecapNumber(review.playcount),
            'Monthly profile history, all modes'
        ],
        [
            'AVERAGE ACCURACY',
            review.accuracy == null ? '-' : `${review.accuracy.toFixed(2)}%`,
            '2026 scores in current top 200'
        ],
        [
            'HIGHEST COMBO',
            review.combo == null ? '-' : `${formatRecapNumber(review.combo)}×`,
            '2026 scores in current top 200'
        ],
        ['MEDALS UNLOCKED', formatRecapNumber(review.medals), 'Dated achievements, all modes'],
        [
            'REPLAYS WATCHED',
            formatRecapNumber(review.replayViews),
            'Monthly profile history, all modes'
        ],
        [
            'HIGHEST PP',
            review.top[0] ? `${Math.round(review.top[0].pp)} pp` : '-',
            '2026 score in current top 200'
        ]
    ];

    stats.forEach(([label, value, note], i) => {
        const x = 64 + (i % 3) * 365;
        const y = 310 + Math.floor(i / 3) * 157;
        painter.box({ x, y, w: 342, h: 137, fill: i === 0 ? RECAP_COLORS.pink : '#241d2d' });
        painter.text(label, x + 20, y + 30, {
            size: 14,
            color: i === 0 ? '#563045' : RECAP_COLORS.muted,
            weight: 700,
            maxWidth: 302
        });
        painter.text(value, x + 20, y + 83, {
            size: 43,
            color: i === 0 ? '#281820' : RECAP_COLORS.white,
            weight: 700,
            maxWidth: i === 1 ? 225 : 302
        });
        if (i === 1) {
            const rank = accuracyRank(review.accuracy);
            if (rank) {
                painter.box({ x: x + 270, y: y + 49, w: 52, h: 44, fill: RECAP_COLORS.bg });
                ctx.save();
                ctx.textAlign = 'center';
                painter.text(rank, x + 296, y + 80, {
                    size: 28,
                    color: RECAP_GRADE_COLORS[rank] ?? RECAP_COLORS.white,
                    weight: 800,
                    maxWidth: 46
                });
                ctx.restore();
            }
        }
        painter.text(note, x + 20, y + 115, {
            size: 13,
            color: i === 0 ? '#633b50' : RECAP_COLORS.muted,
            maxWidth: 302
        });
    });
}

export function drawPortraitHeaderAndStats(
    painter: CanvasPainter,
    review: WrappedReview,
    assets: RecapAssets,
    siteLabel = DEFAULT_RECAP_SITE_LABEL
): void {
    const { ctx } = painter;
    ctx.fillStyle = RECAP_COLORS.bg;
    ctx.fillRect(0, 0, 1200, ctx.canvas?.height ?? 2434);
    const glow = ctx.createRadialGradient(1100, 0, 0, 1100, 0, 900);
    glow.addColorStop(0, '#71334d70');
    glow.addColorStop(1, '#15131b00');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 1200, 900);

    painter.text('osu! wrapped / 2026', 64, 78, {
        size: 27,
        color: RECAP_COLORS.pink,
        weight: 700,
        fontFamily: '"Aller Logo", "Torus", sans-serif'
    });
    painter.right(siteLabel, 1136, 78, {
        size: 20,
        color: RECAP_COLORS.muted,
        weight: 500,
        maxWidth: 650
    });
    painter.text(review.demo ? 'DEMO / FICTIONAL EXAMPLE' : 'YOUR YEAR IN RHYTHM', 64, 117, {
        size: 15,
        color: RECAP_COLORS.muted,
        weight: 600
    });

    drawCircleProfileAvatar(painter, {
        img: assets.avatar,
        name: review.user.username,
        x: 64,
        y: 157,
        size: 112
    });
    painter.text(`${review.user.username}’s 2026`, 200, 213, {
        size: 48,
        color: RECAP_COLORS.white,
        weight: 700,
        maxWidth: 936
    });
    const modeName = MODE_DISPLAY_NAMES[review.mode] ?? review.mode;
    painter.text(`${modeName} / January 1 - December 31, 2026 (UTC)`, 200, 251, {
        size: 20,
        color: RECAP_COLORS.muted,
        maxWidth: 930
    });

    drawPortraitStatCards(painter, review);
}

export function drawPortraitHighlights(
    painter: CanvasPainter,
    review: WrappedReview,
    assets: RecapAssets
): void {
    const { ctx } = painter;
    const peak = findPeakActivityMonth(review);
    painter.box({ x: 64, y: 640, w: 1072, h: 135, fill: '#282231' });
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(64, 640, 1072, 135, 18);
    ctx.clip();
    ctx.fillStyle = RECAP_COLORS.pink;
    ctx.fillRect(64, 640, 5, 135);
    ctx.restore();

    painter.text('MOST ACTIVE MONTH', 92, 671, {
        size: 14,
        color: RECAP_COLORS.pink,
        weight: 700,
        maxWidth: 620
    });
    painter.text(peak ? MONTH_FULL_NAMES[peak.month] : 'Unavailable', 92, 715, {
        size: 36,
        color: RECAP_COLORS.white,
        weight: 700,
        maxWidth: 620
    });
    painter.text('Monthly profile history, all modes', 92, 748, {
        size: 15,
        color: RECAP_COLORS.muted,
        maxWidth: 620
    });
    painter.vertical(790, 666, 83);
    painter.right(peak ? formatRecapNumber(peak.count) : '-', 1108, 711, {
        size: 40,
        color: '#c5eda7',
        weight: 700,
        maxWidth: 280
    });
    painter.right(
        peak ? `plays in ${MONTH_FULL_NAMES[peak.month]}` : 'No history returned',
        1108,
        743,
        {
            size: 15,
            color: RECAP_COLORS.muted,
            maxWidth: 280
        }
    );

    painter.box({ x: 64, y: 790, w: 1072, h: 96, fill: '#282231' });
    painter.text('FAVORITE MOD', 88, 818, {
        size: 14,
        color: RECAP_COLORS.pink,
        weight: 700,
        maxWidth: 300
    });
    let modX = 88;
    for (const icon of assets.modArt) {
        if (!icon) continue;
        ctx.drawImage(icon, modX, 830, 60, 42);
        modX += 66;
    }
    ctx.save();
    ctx.textBaseline = 'middle';
    painter.text(favoriteModLabel(review.favoriteMod), modX, 851, {
        size: 32,
        color: RECAP_COLORS.white,
        weight: 700,
        maxWidth: Math.max(100, 580 - modX)
    });
    ctx.restore();
    painter.text(
        `${favoriteModNote(review.favoriteMod)} - Individual mods in your 2026 selection`,
        600,
        846,
        {
            size: 16,
            color: RECAP_COLORS.muted,
            maxWidth: 510
        }
    );
}
