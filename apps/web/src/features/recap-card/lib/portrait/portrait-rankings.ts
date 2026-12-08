import { comboInfo, comboLabel, formatScoreAccuracy } from '@/entities/wrapped-review';
import type { WrappedReview } from '@osu-wrapped/contracts';
import {
    type RecapAssets,
    computeArtistCreditFontSize,
    computePortraitTopPlaysMetrics
} from '../../model/recap-policy';
import {
    type CanvasPainter,
    MODE_DISPLAY_NAMES,
    RECAP_COLORS,
    RECAP_GRADE_COLORS,
    drawCircleProfileAvatar,
    formatRecapDate,
    formatRecapNumber,
    normalizeRecapGrade
} from '../canvas-draw';
import { drawPortraitMedalPanel } from './portrait-medal';

function drawPortraitTopPlayRow(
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
    const y = 892 + index * 87;
    painter.text(String(index + 1).padStart(2, '0'), 88, y + 43, {
        size: 18,
        color: RECAP_COLORS.muted,
        weight: 600,
        maxWidth: 34
    });

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(130, y + 6, 96, 64, 9);
    ctx.clip();
    ctx.fillStyle = '#68445f';
    ctx.fillRect(130, y + 6, 96, 64);
    painter.image({ img: cover, x: 130, y: y + 6, w: 96, h: 64, radius: 0 });
    ctx.fillStyle = '#15131b66';
    ctx.fillRect(130, y + 6, 96, 64);
    ctx.textAlign = 'center';
    ctx.shadowColor = '#000';
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 2;
    painter.text(normalizeRecapGrade(score.rank), 178, y + 49, {
        size: 32,
        color: RECAP_GRADE_COLORS[score.rank] ?? RECAP_COLORS.white,
        weight: 800,
        maxWidth: 86
    });
    ctx.restore();

    painter.text(score.title, 246, y + 24, {
        size: 24,
        color: RECAP_COLORS.white,
        weight: 600,
        maxWidth: 662
    });
    painter.text(`${score.artist} - ${score.version || 'Unknown difficulty'}`, 246, y + 47, {
        size: 15,
        color: RECAP_COLORS.muted,
        maxWidth: 662
    });
    painter.text(`Mapped by ${score.creator} (${score.mods})`, 246, y + 68, {
        size: 15,
        color: RECAP_COLORS.muted,
        maxWidth: 662
    });
    painter.right(`${Math.round(score.pp)} pp`, 1112, y + 24, {
        size: 26,
        color: RECAP_COLORS.pink,
        weight: 700,
        maxWidth: 174
    });
    painter.right(comboLabel(score), 1112, y + 47, {
        size: 15,
        color: comboInfo(score).fullCombo ? RECAP_COLORS.green : RECAP_COLORS.white,
        weight: 500,
        maxWidth: 174
    });
    const comboWidth = ctx.measureText(comboLabel(score)).width;
    painter.right(`${formatScoreAccuracy(score.accuracy)} /`, 1112 - comboWidth - 8, y + 47, {
        size: 15,
        color: RECAP_COLORS.white,
        weight: 500,
        maxWidth: 174 - comboWidth - 8
    });
    painter.right(formatRecapDate(score.date), 1112, y + 68, {
        size: 13,
        color: RECAP_COLORS.muted,
        maxWidth: 174
    });
    if (index < totalCount - 1) painter.line({ x: 88, y: y + 82, w: 1024, stroke: '#ffffff15' });
}

function formatPortraitRankTitle(count: number, singular: string, plural: string): string {
    if (count <= 0 || count >= 5) return `TOP 5 ${plural}`;
    return `TOP ${count} ${count === 1 ? singular : plural}`;
}

function drawPortraitRankingPanel(
    painter: CanvasPainter,
    opts: {
        title: string;
        rows: ReadonlyArray<{ name: string; count: number }>;
        x: number;
        boxHeight: number;
        avatars: Array<HTMLImageElement | null>;
    }
): void {
    const { title, rows, x, boxHeight, avatars } = opts;
    const items = rows.slice(0, 5);
    painter.text(title, x, 1416, {
        size: 22,
        color: RECAP_COLORS.pink,
        weight: 700,
        maxWidth: 510
    });
    painter.box({ x, y: 1440, w: 524, h: boxHeight });
    if (items.length === 0) {
        painter.text('No 2026 scores to rank.', x + 24, 1500, {
            size: 20,
            color: RECAP_COLORS.muted,
            maxWidth: 476
        });
        return;
    }
    const count = items.length;
    const blockH = (count - 1) * 64 + 42;
    const startY = 1440 + Math.round((boxHeight - blockH) / 2) + 29;
    items.forEach((row, i) => {
        const y = startY + i * 64;
        painter.text(String(i + 1).padStart(2, '0'), x + 24, y, {
            size: 17,
            color: RECAP_COLORS.muted,
            weight: 600,
            maxWidth: 35
        });
        drawCircleProfileAvatar(painter, {
            img: avatars[i],
            name: row.name,
            x: x + 64,
            y: y - 29,
            size: 42
        });
        painter.text(row.name, x + 120, y, {
            size: 23,
            color: RECAP_COLORS.white,
            weight: 600,
            maxWidth: 292
        });
        painter.right(formatRecapNumber(row.count), x + 500, y, {
            size: 23,
            color: RECAP_COLORS.pink,
            weight: 700,
            maxWidth: 56
        });
        if (i < count - 1) painter.line({ x: x + 24, y: y + 23, w: 476, stroke: '#ffffff15' });
    });
}

export function drawPortraitTopAndRankings(
    painter: CanvasPainter,
    review: WrappedReview,
    assets: RecapAssets
): void {
    const { ctx } = painter;
    const modeName = MODE_DISPLAY_NAMES[review.mode] ?? review.mode;
    const topPlays = review.top.slice(0, 5);

    const { boxHeight, yDelta, rankBoxHeight, rankYDelta } = computePortraitTopPlaysMetrics(review);
    let topHeading = 'YOUR TOP 5 PLAYS';
    if (topPlays.length > 0 && topPlays.length < 5) {
        topHeading = `YOUR TOP ${topPlays.length} ${topPlays.length === 1 ? 'PLAY' : 'PLAYS'}`;
    }

    ctx.save();
    ctx.translate(0, 290);
    painter.text(topHeading, 64, 831, { size: 23, color: RECAP_COLORS.pink, weight: 700 });
    painter.text(`2026 scores found in your current top 200 / ${modeName}`, 64, 863, {
        size: 17,
        color: RECAP_COLORS.muted
    });
    painter.box({ x: 64, y: 884, w: 1072, h: boxHeight });
    if (topPlays.length === 0) {
        painter.text('No 2026 PP scores found in your current top 200.', 88, 950, {
            size: 22,
            color: RECAP_COLORS.muted
        });
    }
    topPlays.forEach((score, i) =>
        drawPortraitTopPlayRow(painter, {
            score,
            index: i,
            totalCount: topPlays.length,
            cover: assets.covers[i]
        })
    );

    ctx.translate(0, -24 + yDelta);
    drawPortraitRankingPanel(painter, {
        title: formatPortraitRankTitle(review.mappers.length, 'MAPPER', 'MAPPERS'),
        rows: review.mappers,
        x: 64,
        boxHeight: rankBoxHeight,
        avatars: assets.mapperAvatars
    });
    drawPortraitRankingPanel(painter, {
        title: formatPortraitRankTitle(review.artists.length, 'ARTIST', 'ARTISTS'),
        rows: review.artists,
        x: 612,
        boxHeight: rankBoxHeight,
        avatars: assets.artistAvatars
    });

    ctx.translate(0, rankYDelta);

    const creditText =
        'Ranked by selected score count, not yearly attempts. Artist images: TheAudioDB, with beatmap artwork as a fallback. TheAudioDB images may not match the intended artist.';
    const creditSize = computeArtistCreditFontSize(
        (text, size) => {
            ctx.font = `${size}px "Torus", sans-serif`;
            return ctx.measureText(text).width;
        },
        creditText,
        1072,
        { initialSize: 17, minSize: 10 }
    );
    painter.text(creditText, 64, 1820, {
        size: creditSize,
        color: RECAP_COLORS.muted,
        maxWidth: 1072
    });
    drawPortraitMedalPanel(painter, review, assets.medalArt);
    ctx.restore();
}
