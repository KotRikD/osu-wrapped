import { comboInfo, comboLabel, formatScoreAccuracy } from '@/entities/wrapped-review';
import type { WrappedReview } from '@osu-wrapped/contracts';
import {
    type CanvasPainter,
    RECAP_COLORS,
    RECAP_GRADE_COLORS,
    formatRecapDate,
    formatRecapNumber,
    normalizeRecapGrade
} from '../canvas-draw';

export function drawLandscapeTopPlayRow(
    painter: CanvasPainter,
    opts: {
        score: WrappedReview['top'][number];
        index: number;
        totalCount: number;
        cover: HTMLImageElement | null | undefined;
    }
): void {
    const { score, index, totalCount, cover } = opts;
    const { ctx } = painter;
    const count = Math.max(1, Math.min(5, totalCount));
    const rowHeight = 96;
    const step =
        count >= 5 ? 137 : Math.min(180, Math.floor((640 - rowHeight) / Math.max(1, count - 1)));
    const blockHeight = (count - 1) * step + rowHeight;
    const startY = count >= 5 ? 326 : 326 + Math.round((640 - blockHeight) / 2);
    const y = startY + index * step;
    painter.text(String(index + 1).padStart(2, '0'), 836, y + 51, {
        size: 17,
        color: RECAP_COLORS.muted,
        weight: 600,
        maxWidth: 34
    });
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(880, y + 10, 104, 76, 9);
    ctx.clip();
    ctx.fillStyle = '#68445f';
    ctx.fillRect(880, y + 10, 104, 76);
    painter.image({ img: cover, x: 880, y: y + 10, w: 104, h: 76 });
    ctx.fillStyle = '#15131b66';
    ctx.fillRect(880, y + 10, 104, 76);
    ctx.textAlign = 'center';
    ctx.shadowColor = '#000';
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 2;
    painter.text(normalizeRecapGrade(score.rank), 932, y + 61, {
        size: 34,
        color: RECAP_GRADE_COLORS[score.rank] ?? RECAP_COLORS.white,
        weight: 800,
        maxWidth: 94
    });
    ctx.restore();
    painter.text(score.title, 1004, y + 30, {
        size: 24,
        color: RECAP_COLORS.white,
        weight: 600,
        maxWidth: 350
    });
    painter.text(`${score.artist} - ${score.version || 'Unknown difficulty'}`, 1004, y + 58, {
        size: 16,
        color: RECAP_COLORS.muted,
        maxWidth: 350
    });
    painter.text(`Mapped by ${score.creator} (${score.mods})`, 1004, y + 84, {
        size: 15,
        color: RECAP_COLORS.muted,
        maxWidth: 350
    });

    painter.right(`${formatRecapNumber(Math.round(score.pp))} pp`, 1548, y + 30, {
        size: 26,
        color: RECAP_COLORS.pink,
        weight: 700,
        maxWidth: 170
    });
    painter.right(comboLabel(score), 1548, y + 58, {
        size: 15,
        color: comboInfo(score).fullCombo ? RECAP_COLORS.green : RECAP_COLORS.white,
        weight: 500,
        maxWidth: 170
    });
    ctx.font = '500 15px "Torus", sans-serif';
    const comboWidth = ctx.measureText(comboLabel(score)).width;
    painter.right(`${formatScoreAccuracy(score.accuracy)} /`, 1548 - comboWidth - 8, y + 58, {
        size: 15,
        color: RECAP_COLORS.white,
        weight: 500,
        maxWidth: 170 - comboWidth - 8
    });
    painter.right(formatRecapDate(score.date, '-'), 1548, y + 84, {
        size: 13,
        color: RECAP_COLORS.muted,
        maxWidth: 170
    });
    if (index < totalCount - 1) {
        const dividerY = y + rowHeight + Math.round((step - rowHeight) / 2);
        painter.line({ x: 836, y: dividerY, w: 712 });
    }
}
