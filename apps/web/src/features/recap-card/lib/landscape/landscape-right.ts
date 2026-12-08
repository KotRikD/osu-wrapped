import { rarityText } from '@/entities/wrapped-review';
import type { WrappedReview } from '@osu-wrapped/contracts';
import { type RecapAssets, computeArtistCreditFontSize } from '../../model/recap-policy';
import {
    type CanvasPainter,
    MODE_DISPLAY_NAMES,
    RECAP_COLORS,
    drawCircleProfileAvatar,
    formatRecapDate,
    formatRecapNumber
} from '../canvas-draw';
import { drawLandscapeTopPlayRow } from './landscape-top-plays';

function formatRankHeading(count: number, singular: string, plural: string): string {
    if (count <= 0 || count >= 5) return `TOP 5 ${plural}`;
    return `TOP ${count} ${count === 1 ? singular : plural}`;
}

function drawLandscapeRankBox(
    painter: CanvasPainter,
    opts: {
        title: string;
        list: ReadonlyArray<{ name: string; count: number }>;
        x: number;
        avatars: Array<HTMLImageElement | null>;
    }
): void {
    const { title, list, x, avatars } = opts;
    const items = list.slice(0, 5);
    painter.box({ x, y: 252, w: 354, h: 454 });
    painter.text(title, x + 20, 286, {
        size: 19,
        color: RECAP_COLORS.pink,
        weight: 700,
        maxWidth: 314
    });
    if (items.length === 0) {
        painter.text('No scores to rank.', x + 20, 365, {
            size: 19,
            color: RECAP_COLORS.muted,
            maxWidth: 314
        });
        return;
    }
    const count = items.length;
    const step = count >= 5 ? 85 : Math.min(118, Math.floor(340 / Math.max(1, count)));
    const startY = count >= 5 ? 333 : 308 + Math.round((386 - (count - 1) * step) / 2);
    items.forEach((row, i) => {
        const y = startY + i * step;
        painter.text(String(i + 1).padStart(2, '0'), x + 20, y + 4, {
            size: 14,
            color: RECAP_COLORS.muted,
            weight: 600,
            maxWidth: 27
        });
        drawCircleProfileAvatar(painter, {
            img: avatars[i],
            name: row.name,
            x: x + 53,
            y: y - 24,
            size: 42
        });
        painter.text(row.name, x + 107, y + 4, {
            size: 20,
            color: RECAP_COLORS.white,
            weight: 600,
            maxWidth: 188
        });
        painter.right(formatRecapNumber(row.count), x + 334, y + 4, {
            size: 21,
            color: RECAP_COLORS.pink,
            weight: 700,
            maxWidth: 30
        });
        if (i < count - 1) painter.line({ x: x + 20, y: y + Math.round(step / 2) - 3, w: 314 });
    });
}

function drawLandscapeMedalCard(
    painter: CanvasPainter,
    review: WrappedReview,
    medalArt: HTMLImageElement | null
): void {
    const { ctx } = painter;
    painter.box({ x: 1600, y: 808, w: 736, h: 178, fill: '#282231' });
    const medal = review.rarestMedal;
    let fallbackName = 'Medal rarity unavailable';
    if (review.rarestMedalStatus === 'none') fallbackName = 'No medals earned in 2026';
    const medalTitle = medal?.name ?? fallbackName;

    const medalLines: Array<[string, number, number]> = [
        [medalTitle, 32, 700],
        [
            medal
                ? `${rarityText(medal.rarityPercent)} of Osekai-tracked users (current estimate)`
                : '',
            16,
            400
        ],
        [
            medal ? `Earned ${formatRecapDate(medal.earnedAt, '-')} / Source: osekai.net` : '',
            15,
            400
        ],
        ['RAREST MEDAL EARNED - 2026', 13, 700]
    ];
    const medalWidth = Math.min(
        medal ? 536 : 688,
        Math.max(
            ...medalLines.map(([label, size, weight]) => {
                ctx.font = `${weight} ${size}px "Torus", sans-serif`;
                return ctx.measureText(label).width;
            })
        )
    );
    const medalX = 1624 + (medal ? 144 : 0);
    painter.image({ img: medalArt, x: 1624, y: 837, w: 120, h: 120, contain: true });
    let medalHeading = 'RAREST MEDAL EARNED - 2026';
    if (review.demo) medalHeading = 'EXAMPLE MEDAL / DEMO';
    else if (review.rarestMedalStatus === 'partial') medalHeading = 'RAREST MATCHED MEDAL - 2026';
    painter.text(medalHeading, medalX, 842, {
        size: 14,
        color: RECAP_COLORS.pink,
        weight: 700,
        maxWidth: medalWidth
    });
    painter.text(medalTitle, medalX, 886, {
        size: 32,
        color: RECAP_COLORS.white,
        weight: 700,
        maxWidth: medalWidth
    });
    if (medal) {
        painter.text(
            `${rarityText(medal.rarityPercent)} of Osekai-tracked users (current estimate)`,
            medalX,
            923,
            {
                size: 16,
                color: RECAP_COLORS.muted,
                maxWidth: medalWidth
            }
        );
        painter.text(
            `Earned ${formatRecapDate(medal.earnedAt, '-')} / Source: osekai.net`,
            medalX,
            957,
            {
                size: 15,
                color: RECAP_COLORS.muted,
                maxWidth: medalWidth
            }
        );
    }
}

export function drawLandscapeRightColumns(
    painter: CanvasPainter,
    review: WrappedReview,
    assets: RecapAssets
): void {
    const { ctx } = painter;
    const modeName = MODE_DISPLAY_NAMES[review.mode] ?? review.mode;
    const top = review.top.slice(0, 5);
    let topHeading = 'YOUR TOP 5 PLAYS';
    if (top.length > 0 && top.length < 5) {
        topHeading = `YOUR TOP ${top.length} ${top.length === 1 ? 'PLAY' : 'PLAYS'}`;
    }
    painter.box({ x: 812, y: 252, w: 760, h: 734 });
    painter.text(topHeading, 836, 287, {
        size: 22,
        color: RECAP_COLORS.pink,
        weight: 700,
        maxWidth: 700
    });
    painter.text(`2026 scores in your current top 200 / ${modeName}`, 836, 312, {
        size: 14,
        color: RECAP_COLORS.muted,
        maxWidth: 700
    });
    if (top.length === 0) {
        painter.text('No 2026 PP scores found in your current top 200.', 836, 385, {
            size: 22,
            color: RECAP_COLORS.muted,
            maxWidth: 710
        });
    }
    top.forEach((score, i) =>
        drawLandscapeTopPlayRow(painter, {
            score,
            index: i,
            totalCount: top.length,
            cover: assets.covers[i]
        })
    );

    drawLandscapeRankBox(painter, {
        title: formatRankHeading(review.mappers.length, 'MAPPER', 'MAPPERS'),
        list: review.mappers,
        x: 1600,
        avatars: assets.mapperAvatars
    });
    drawLandscapeRankBox(painter, {
        title: formatRankHeading(review.artists.length, 'ARTIST', 'ARTISTS'),
        list: review.artists,
        x: 1982,
        avatars: assets.artistAvatars
    });

    painter.text('Ranked by selected score count, not yearly attempts.', 1600, 740, {
        size: 14,
        color: RECAP_COLORS.muted,
        maxWidth: 736
    });
    const credit =
        'Artist images: TheAudioDB, with beatmap artwork as a fallback. TheAudioDB images may not match the intended artist.';
    const creditSize = computeArtistCreditFontSize(
        (text, size) => {
            ctx.font = `${size}px "Torus", sans-serif`;
            return ctx.measureText(text).width;
        },
        credit,
        736,
        { initialSize: 14, minSize: 10 }
    );
    painter.text(credit, 1600, 764, { size: creditSize, color: RECAP_COLORS.muted, maxWidth: 736 });
    drawLandscapeMedalCard(painter, review, assets.medalArt);
}
