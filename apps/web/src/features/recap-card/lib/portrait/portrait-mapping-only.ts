import { assignMappingClub, mappingClubArtwork } from '@/entities/club';
import type { WrappedReview } from '@osu-wrapped/contracts';
import {
    DEFAULT_RECAP_SITE_LABEL,
    type ReadyMappingStats,
    type RecapAssets
} from '../../model/recap-policy';
import {
    type CanvasPainter,
    RECAP_COLORS,
    drawCircleProfileAvatar,
    formatRecapNumber
} from '../canvas-draw';

function drawMappingOnlyHeaderAndStats(
    painter: CanvasPainter,
    review: WrappedReview,
    assets: RecapAssets,
    opts: { mapping: ReadyMappingStats; siteLabel: string }
): void {
    const { mapping, siteLabel } = opts;
    const { ctx } = painter;
    ctx.fillStyle = RECAP_COLORS.bg;
    ctx.fillRect(0, 0, 1200, 1060);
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
    painter.text('YOUR YEAR BEHIND THE PATTERNS', 64, 117, {
        size: 14,
        color: RECAP_COLORS.blue,
        weight: 700
    });

    if (assets.avatar) {
        drawCircleProfileAvatar(painter, {
            img: assets.avatar,
            name: review.user.username,
            x: 64,
            y: 156,
            size: 106
        });
    }
    const nameX = assets.avatar ? 196 : 64;
    painter.text(`${review.user.username}’s 2026`, nameX, 211, {
        size: 46,
        color: RECAP_COLORS.white,
        weight: 700,
        maxWidth: 940
    });
    painter.text('Mapping recap - January 1 - December 31, 2026 (UTC)', nameX, 249, {
        size: 18,
        color: RECAP_COLORS.muted,
        maxWidth: 940
    });

    painter.box({ x: 64, y: 304, w: 1072, h: 170, fill: '#202934' });
    const metrics: Array<[number | null, string, string]> = [
        [mapping.created, 'mapsets submitted in 2026', RECAP_COLORS.blue],
        [mapping.ranked, 'of those currently ranked', RECAP_COLORS.green],
        [mapping.totalPlays, 'all-time plays on these mapsets', RECAP_COLORS.gold]
    ];
    metrics.forEach(([val, label, color], i) => {
        const x = 88 + i * 356;
        painter.text(formatRecapNumber(val), x, 385, {
            size: 48,
            color,
            weight: 700,
            maxWidth: 320
        });
        painter.text(label, x, 423, { size: 16, color: RECAP_COLORS.white, maxWidth: 320 });
    });
    painter.text('Hosted mapsets across all modes. Ranked status is current.', 88, 454, {
        size: 13,
        color: RECAP_COLORS.muted
    });
}

function drawMappingOnlyShowcaseAndFooter(
    painter: CanvasPainter,
    mapping: ReadyMappingStats,
    assets: RecapAssets
): void {
    const club = assignMappingClub(mapping);
    if (club) {
        painter.box({ x: 64, y: 494, w: 1072, h: 146, fill: '#202934' });
        painter.mappingIcon({
            artwork: mappingClubArtwork(club.id),
            x: 88,
            y: 527,
            size: 88,
            color: club.color
        });
        painter.text('YOUR MAPPING CLUB', 196, 528, { size: 12, color: club.color, weight: 700 });
        painter.text(club.name, 196, 565, {
            size: 29,
            color: club.color,
            weight: 700,
            maxWidth: 910
        });
        painter.text(club.motto, 196, 594, { size: 18, color: RECAP_COLORS.white, maxWidth: 910 });
        painter.text(club.rule, 196, 624, { size: 14, color: RECAP_COLORS.muted, maxWidth: 910 });
    }

    const popular = mapping.mostPopular;
    painter.box({ x: 64, y: 660, w: 1072, h: 190, fill: '#202934' });
    painter.text('YOUR MOST-PLAYED 2026 UPLOAD', 88, 694, {
        size: 13,
        color: RECAP_COLORS.blue,
        weight: 700
    });
    if (popular) {
        painter.image({ img: assets.mappingCover, x: 88, y: 718, w: 180, h: 120, radius: 12 });
        const x = assets.mappingCover ? 292 : 88;
        painter.text(popular.title, x, 755, {
            size: 27,
            color: RECAP_COLORS.white,
            weight: 700,
            maxWidth: 1112 - x
        });
        painter.text(popular.artist, x, 791, {
            size: 18,
            color: RECAP_COLORS.muted,
            maxWidth: 1112 - x
        });
        painter.text(`${formatRecapNumber(popular.plays)} all-time plays`, x, 826, {
            size: 20,
            color: RECAP_COLORS.blue,
            weight: 700,
            maxWidth: 1112 - x
        });
    } else {
        painter.text('Upload artwork and details unavailable', 88, 760, {
            size: 22,
            color: RECAP_COLORS.muted
        });
    }

    painter.text('MAPPING COVERAGE', 64, 896, { size: 13, color: RECAP_COLORS.blue, weight: 700 });
    painter.text(
        'Unique hosted mapsets first submitted in 2026 (UTC); guest, deleted and local-only maps excluded.',
        64,
        925,
        {
            size: 15,
            color: RECAP_COLORS.muted,
            maxWidth: 1072
        }
    );
    painter.text(
        'No eligible scores in the selected mode. Score-based statistics and playstyle clubs are omitted.',
        64,
        953,
        {
            size: 15,
            color: RECAP_COLORS.muted,
            maxWidth: 1072
        }
    );
    painter.text('Independent fan project - Not affiliated with ppy / osu!', 64, 987, {
        size: 14,
        color: RECAP_COLORS.muted,
        maxWidth: 1072
    });
}

export function drawPortraitMappingOnly(
    painter: CanvasPainter,
    review: WrappedReview,
    assets: RecapAssets,
    siteLabel = DEFAULT_RECAP_SITE_LABEL
): void {
    if (review.mapping?.status !== 'ready') return;
    drawMappingOnlyHeaderAndStats(painter, review, assets, { mapping: review.mapping, siteLabel });
    drawMappingOnlyShowcaseAndFooter(painter, review.mapping, assets);
}
