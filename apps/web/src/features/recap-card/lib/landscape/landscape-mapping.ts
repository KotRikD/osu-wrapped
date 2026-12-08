import { assignMappingClub, mappingClubArtwork } from '@/entities/club';
import type { WrappedReview } from '@osu-wrapped/contracts';
import { type CanvasPainter, RECAP_COLORS, formatRecapNumber } from '../canvas-draw';

function drawLandscapeMappingUpload(
    painter: CanvasPainter,
    review: WrappedReview,
    opts: { bodyY: number; onlyMapping: boolean; upload: HTMLImageElement | null }
): void {
    if (review.mapping?.status !== 'ready' || !review.mapping.mostPopular) return;
    const { ctx } = painter;
    const { bodyY, onlyMapping, upload } = opts;
    painter.vertical(1198, bodyY - 6, onlyMapping ? 370 : 96);
    const popular = review.mapping.mostPopular;
    const imgW = onlyMapping ? 320 : 120;
    const imgH = onlyMapping ? 220 : 82;
    const mapY = bodyY + 4;
    const titleSize = onlyMapping ? 31 : 24;
    const heading = review.demo ? 'EXAMPLE UPLOADED MAPSET' : 'MOST-PLAYED 2026 UPLOAD';
    const plays = `${formatRecapNumber(popular.plays)} all-time plays`;
    const available = 1082 - (upload ? imgW + 24 : 0);
    const width = Math.min(
        available,
        Math.max(
            ...(
                [
                    [heading, 12, 700],
                    [popular.title, titleSize, 700],
                    [popular.artist, 16, 400],
                    [plays, 17, 600]
                ] as const
            ).map(([label, size, weight]) => {
                ctx.font = `${weight} ${size}px "Torus", sans-serif`;
                return ctx.measureText(String(label || '')).width;
            })
        )
    );
    const textRight = upload ? 2312 - imgW - 24 : 2312;
    if (upload) painter.image({ img: upload, x: 2312 - imgW, y: mapY, w: imgW, h: imgH });
    painter.right(heading, textRight, mapY + 10, {
        size: 12,
        color: RECAP_COLORS.blue,
        weight: 700,
        maxWidth: width
    });
    painter.right(popular.title, textRight, mapY + 41, {
        size: titleSize,
        color: RECAP_COLORS.white,
        weight: 700,
        maxWidth: width
    });
    painter.right(popular.artist, textRight, mapY + 67, {
        size: 16,
        color: RECAP_COLORS.muted,
        maxWidth: width
    });
    painter.right(plays, textRight, mapY + 92, {
        size: 17,
        color: RECAP_COLORS.blue,
        weight: 600,
        maxWidth: width
    });
}

export function drawLandscapeMappingBand(
    painter: CanvasPainter,
    review: WrappedReview,
    opts: { y: number; onlyMapping: boolean; upload: HTMLImageElement | null }
): void {
    if (review.mapping?.status !== 'ready') return;
    const { ctx } = painter;
    const { y, onlyMapping, upload } = opts;
    const mapping = review.mapping;
    const h = onlyMapping ? 640 : 300;
    painter.box({ x: 64, y, w: 2272, h, fill: '#202934' });
    painter.text('YOUR MAPPING YEAR / ALL MODES', 88, y + 33, {
        size: 18,
        color: RECAP_COLORS.blue,
        weight: 700,
        maxWidth: 2000
    });
    const mStats: Array<[number | null, string, string]> = [
        [mapping.created, 'mapsets submitted in 2026', RECAP_COLORS.blue],
        [mapping.ranked, 'of those currently ranked', RECAP_COLORS.green],
        [mapping.totalPlays, 'all-time plays on these mapsets', RECAP_COLORS.gold]
    ];
    mStats.forEach(([val, label, color], i) => {
        if (i) painter.vertical(60 + i * 760, y + 58, 66);
        ctx.save();
        let align: CanvasTextAlign = 'left';
        let x = 88;
        if (i === 1) {
            align = 'center';
            x = 1200;
        } else if (i === 2) {
            align = 'right';
            x = 2312;
        }
        ctx.textAlign = align;
        painter.text(formatRecapNumber(val, 'Unavailable'), x, y + 91, {
            size: 40,
            color,
            weight: 700,
            maxWidth: 700
        });
        painter.text(label, x, y + 121, { size: 17, color: RECAP_COLORS.white, maxWidth: 700 });
        ctx.restore();
    });
    painter.text(
        'Hosted mapsets only. First submission date (UTC); current ranked status.',
        88,
        y + 147,
        { size: 14, color: RECAP_COLORS.muted, maxWidth: 2200 }
    );
    painter.line({ x: 88, y: y + 166, w: 2224 });
    const bodyY = y + 190;
    const club = assignMappingClub(mapping);
    if (club) {
        painter.mappingIcon({
            artwork: mappingClubArtwork(club.id),
            x: 88,
            y: bodyY + 8,
            size: 80,
            color: club.color
        });
        painter.text('YOUR MAPPING CLUB', 192, bodyY + 9, {
            size: 12,
            color: club.color,
            weight: 700,
            maxWidth: 940
        });
        painter.text(club.name, 192, bodyY + 40, {
            size: 28,
            color: club.color,
            weight: 700,
            maxWidth: 940
        });
        painter.text(club.motto, 192, bodyY + 67, {
            size: 18,
            color: RECAP_COLORS.white,
            weight: 500,
            maxWidth: 940
        });
        painter.wrap({
            value: club.rule,
            x: 192,
            y: bodyY + 92,
            width: 940,
            size: 14,
            color: RECAP_COLORS.muted,
            maxLines: onlyMapping ? 3 : 1,
            lineHeight: 20
        });
    }
    drawLandscapeMappingUpload(painter, review, { bodyY, onlyMapping, upload });
}
