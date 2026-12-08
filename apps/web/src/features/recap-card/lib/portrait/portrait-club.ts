import { CLUBS, CLUB_COLORS } from '@/entities/club';
import type { WrappedReview } from '@osu-wrapped/contracts';
import { type CanvasPainter, RECAP_COLORS } from '../canvas-draw';

export function drawPortraitClubBox(painter: CanvasPainter, review: WrappedReview): void {
    const clubId = review.club?.id;
    const club =
        clubId && Object.hasOwn(CLUBS, clubId) ? CLUBS[clubId as keyof typeof CLUBS] : null;
    const secondaryResult = review.club?.secondary ?? null;
    const secondary =
        secondaryResult?.id && Object.hasOwn(CLUBS, secondaryResult.id)
            ? CLUBS[secondaryResult.id as keyof typeof CLUBS]
            : null;
    const clubColor =
        (clubId && Object.hasOwn(CLUB_COLORS, clubId)
            ? CLUB_COLORS[clubId as keyof typeof CLUB_COLORS]
            : null) ?? RECAP_COLORS.pink;
    const secondaryColor =
        (secondaryResult?.id && Object.hasOwn(CLUB_COLORS, secondaryResult.id)
            ? CLUB_COLORS[secondaryResult.id as keyof typeof CLUB_COLORS]
            : null) ?? RECAP_COLORS.pink;

    painter.box({ x: 64, y: 906, w: 1072, h: 150, fill: '#282231' });
    if (!club || !review.club) {
        painter.text('YOUR PLAYSTYLE CLUB', 88, 942, {
            size: 14,
            color: RECAP_COLORS.pink,
            weight: 700,
            maxWidth: 1000
        });
        painter.text('Your club is taking shape.', 88, 981, {
            size: 28,
            color: RECAP_COLORS.white,
            weight: 700,
            maxWidth: 1000
        });
        painter.text('One available 2026 score is needed to assign a playstyle club.', 88, 1015, {
            size: 17,
            color: RECAP_COLORS.muted,
            maxWidth: 1000
        });
        return;
    }

    painter.clubIcon({ iconPath: club.icon, x: 88, y: 936, size: 92, color: clubColor });
    const width = secondary ? 376 : 900;
    painter.text('YOUR PLAYSTYLE CLUB', 200, 936, {
        size: 14,
        color: clubColor,
        weight: 700,
        maxWidth: width
    });
    painter.text(club.name, 200, 973, {
        size: secondary ? 28 : 30,
        color: clubColor,
        weight: 700,
        maxWidth: width
    });
    painter.text(club.motto, 200, 1004, {
        size: secondary ? 17 : 20,
        color: RECAP_COLORS.white,
        weight: 500,
        maxWidth: width
    });
    painter.text(review.club.reason, 200, 1033, {
        size: secondary ? 13 : 15,
        color: RECAP_COLORS.muted,
        maxWidth: width
    });

    if (secondary && secondaryResult) {
        painter.vertical(600, 926, 110);
        painter.clubIcon({
            iconPath: secondary.icon,
            x: 1020,
            y: 936,
            size: 92,
            color: secondaryColor
        });
        painter.right('SECONDARY ARCHETYPE', 1000, 936, {
            size: 14,
            color: secondaryColor,
            weight: 700,
            maxWidth: 376
        });
        painter.right(secondary.name, 1000, 973, {
            size: 28,
            color: secondaryColor,
            weight: 700,
            maxWidth: 376
        });
        painter.right(secondary.motto, 1000, 1004, {
            size: 17,
            color: RECAP_COLORS.white,
            weight: 500,
            maxWidth: 376
        });
        painter.right(secondaryResult.reason, 1000, 1033, {
            size: 13,
            color: RECAP_COLORS.muted,
            maxWidth: 376
        });
    }
}
