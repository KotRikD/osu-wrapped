import { CLUBS, CLUB_COLORS } from '@/entities/club';
import type { WrappedReview } from '@osu-wrapped/contracts';
import { type CanvasPainter, RECAP_COLORS } from '../canvas-draw';

function drawLandscapeClubTrait(
    painter: CanvasPainter,
    opts: {
        trait: { name: string; motto: string; icon: string };
        id: string;
        reason: string;
        label: string;
        y: number;
    }
): void {
    const color =
        (Object.hasOwn(CLUB_COLORS, opts.id)
            ? CLUB_COLORS[opts.id as keyof typeof CLUB_COLORS]
            : null) ?? RECAP_COLORS.pink;
    painter.clubIcon({ iconPath: opts.trait.icon, x: 80, y: opts.y + 2, size: 88, color });
    painter.text(opts.label, 184, opts.y + 13, { size: 12, color, weight: 700, maxWidth: 576 });
    painter.text(opts.trait.name, 184, opts.y + 42, {
        size: 27,
        color,
        weight: 700,
        maxWidth: 576
    });
    painter.text(opts.trait.motto, 184, opts.y + 67, {
        size: 17,
        color: RECAP_COLORS.white,
        weight: 500,
        maxWidth: 576
    });
    painter.wrap({
        value: opts.reason,
        x: 184,
        y: opts.y + 88,
        width: 576,
        size: 12,
        color: RECAP_COLORS.muted,
        maxLines: 1,
        lineHeight: 16
    });
}

export function drawLandscapeClubCard(painter: CanvasPainter, review: WrappedReview): void {
    painter.box({ x: 64, y: 762, w: 720, h: 224, fill: '#282231' });
    const clubId = review.club?.id;
    const club =
        clubId && Object.hasOwn(CLUBS, clubId) ? CLUBS[clubId as keyof typeof CLUBS] : null;
    const secondaryResult = review.club?.secondary ?? null;
    const secondary =
        secondaryResult?.id && Object.hasOwn(CLUBS, secondaryResult.id)
            ? CLUBS[secondaryResult.id as keyof typeof CLUBS]
            : null;
    if (!club || !review.club) {
        painter.text('YOUR PLAYSTYLE CLUB', 88, 853, {
            size: 14,
            color: RECAP_COLORS.pink,
            weight: 700
        });
        painter.text('Your club is taking shape.', 88, 899, {
            size: 29,
            color: RECAP_COLORS.white,
            weight: 700
        });
        return;
    }
    if (secondary && secondaryResult) {
        drawLandscapeClubTrait(painter, {
            trait: club,
            id: review.club.id,
            reason: review.club.reason,
            label: 'YOUR PLAYSTYLE CLUB',
            y: 774
        });
        painter.line({ x: 88, y: 874, w: 672 });
        drawLandscapeClubTrait(painter, {
            trait: secondary,
            id: secondaryResult.id,
            reason: secondaryResult.reason,
            label: 'SECONDARY ARCHETYPE',
            y: 880
        });
        return;
    }
    const color =
        (clubId && Object.hasOwn(CLUB_COLORS, clubId)
            ? CLUB_COLORS[clubId as keyof typeof CLUB_COLORS]
            : null) ?? RECAP_COLORS.pink;
    painter.clubIcon({ iconPath: club.icon, x: 80, y: 786, size: 176, color });
    painter.text('YOUR PLAYSTYLE CLUB', 264, 810, { size: 14, color, weight: 700, maxWidth: 496 });
    painter.text(club.name, 264, 854, { size: 33, color, weight: 700, maxWidth: 496 });
    painter.text(club.motto, 264, 892, {
        size: 21,
        color: RECAP_COLORS.white,
        weight: 500,
        maxWidth: 496
    });
    painter.wrap({
        value: review.club.reason,
        x: 264,
        y: 924,
        width: 496,
        size: 15,
        color: RECAP_COLORS.muted,
        maxLines: 2,
        lineHeight: 21
    });
}
