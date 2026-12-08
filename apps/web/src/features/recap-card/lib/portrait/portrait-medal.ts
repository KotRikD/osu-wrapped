import { rarityText } from '@/entities/wrapped-review';
import type { WrappedReview } from '@osu-wrapped/contracts';
import { type CanvasPainter, RECAP_COLORS } from '../canvas-draw';

export function drawPortraitMedalPanel(
    painter: CanvasPainter,
    review: WrappedReview,
    medalArt: HTMLImageElement | null
): void {
    painter.box({ x: 64, y: 1845, w: 1072, h: 128, fill: '#282231' });
    const medal = review.rarestMedal;
    if (medalArt) {
        painter.image({ img: medalArt, x: 84, y: 1860, w: 96, h: 96, contain: true, radius: 0 });
    }
    const medalX = medalArt ? 200 : 88;
    let medalHeading = 'RAREST MEDAL EARNED - 2026';
    if (review.demo) medalHeading = 'EXAMPLE MEDAL / DEMO';
    else if (review.rarestMedalStatus === 'partial') medalHeading = 'RAREST MATCHED MEDAL - 2026';
    painter.text(medalHeading, medalX, 1875, {
        size: 14,
        color: RECAP_COLORS.pink,
        weight: 700,
        maxWidth: 900
    });

    const fallback =
        review.rarestMedalStatus === 'none'
            ? 'No medals earned in 2026'
            : 'Medal rarity unavailable';
    painter.text(medal ? medal.name : fallback, medalX, 1910, {
        size: 28,
        color: RECAP_COLORS.white,
        weight: 700,
        maxWidth: 900
    });
    if (medal) {
        const rarityDesc = review.demo
            ? `${rarityText(medal.rarityPercent)} of Osekai-tracked users (snapshot ${medal.raritySnapshot ?? ''})`
            : `${rarityText(medal.rarityPercent)} of Osekai-tracked users (current estimate)`;
        painter.text(rarityDesc, medalX, 1936, {
            size: 16,
            color: RECAP_COLORS.muted,
            maxWidth: 900
        });
        painter.text(
            `Earned ${new Date(medal.earnedAt).toISOString().slice(0, 10)} UTC / Source: osekai.net`,
            medalX,
            1958,
            { size: 15, color: RECAP_COLORS.muted, maxWidth: 900 }
        );
    }
}
