import type { WrappedReview } from '@osu-wrapped/contracts';
import { DEFAULT_RECAP_SITE_LABEL, type RecapAssets } from '../../model/recap-policy';
import {
    type CanvasPainter,
    MODE_DISPLAY_NAMES,
    RECAP_COLORS,
    drawCircleProfileAvatar
} from '../canvas-draw';

export function drawLandscapeHeader(
    painter: CanvasPainter,
    review: WrappedReview,
    assets: RecapAssets,
    siteLabel = DEFAULT_RECAP_SITE_LABEL
): void {
    const { ctx } = painter;
    ctx.fillStyle = RECAP_COLORS.bg;
    ctx.fillRect(0, 0, ctx.canvas?.width ?? 2400, ctx.canvas?.height ?? 1000);
    const glow = ctx.createRadialGradient(2250, 0, 0, 2250, 0, 1150);
    glow.addColorStop(0, '#71334d70');
    glow.addColorStop(1, '#15131b00');
    ctx.fillStyle = glow;
    ctx.fillRect(1100, 0, 1300, 1000);

    painter.text('osu! wrapped / 2026', 64, 66, {
        size: 28,
        color: RECAP_COLORS.pink,
        weight: 700,
        fontFamily: '"Aller Logo", "Torus", sans-serif'
    });
    painter.right(siteLabel, 2336, 66, {
        size: 21,
        color: RECAP_COLORS.muted,
        weight: 500,
        maxWidth: 650
    });
    painter.text(review.demo ? 'DEMO - FICTIONAL EXAMPLE' : 'YOUR YEAR IN RHYTHM', 64, 103, {
        size: 14,
        color: RECAP_COLORS.muted,
        weight: 600
    });
    drawCircleProfileAvatar(painter, {
        img: assets.avatar,
        name: review.user.username,
        x: 64,
        y: 126,
        size: 100
    });
    painter.text(`${review.user.username}’s 2026`, 192, 171, {
        size: 46,
        color: RECAP_COLORS.white,
        weight: 700,
        maxWidth: 2040
    });
    const modeName = MODE_DISPLAY_NAMES[review.mode] ?? review.mode ?? 'All modes';
    painter.text(`${modeName} - January 1 - December 31, 2026 (UTC)`, 192, 211, {
        size: 21,
        color: RECAP_COLORS.muted,
        maxWidth: 2000
    });
}
