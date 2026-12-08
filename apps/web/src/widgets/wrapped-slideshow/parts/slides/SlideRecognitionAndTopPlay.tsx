import { rarityText } from '@/entities/wrapped-review';
import { ComboBadge } from '@/entities/wrapped-review';
import { formatPercent, formatScoreDate } from '@/shared/lib';
import { SafeImg } from '@/shared/ui';
import type { SlideDefinition } from '../../model/slide-types';
import { CrownDecoration, DetectiveDecoration } from '../SlideDecorations';
import { SlideCountNumber, SlideDate, SlideGrade } from '../SlidePrimitives';

export function RecognitionSlideView({
    slide
}: {
    slide: Extract<SlideDefinition, { kind: 'recognition' }>;
}) {
    const medal = slide.rarestMedal;
    let caption = 'Rarest medal earned in 2026';
    if (slide.demo) caption = 'Example medal (Demo)';
    else if (slide.rarestMedalStatus === 'partial') caption = 'Rarest matched medal earned in 2026';

    return (
        <>
            <DetectiveDecoration />
            <div className="story-duo">
                <div>
                    <SlideCountNumber value={slide.medals} />
                    <span>medals unlocked</span>
                </div>
                <div>
                    <SlideCountNumber value={slide.replayViews} />
                    <span>replay watches</span>
                </div>
            </div>
            <div className="rarest-medal">
                {medal && slide.medalImgSrc ? (
                    <SafeImg src={slide.medalImgSrc} width={88} height={88} loading="eager" />
                ) : null}
                <div>
                    <span className="medal-caption">{caption}</span>
                    {medal ? (
                        <>
                            <b>{medal.name}</b>
                            <span>
                                <span title={`${medal.rarityPercent}%`}>
                                    {rarityText(medal.rarityPercent)}
                                </span>{' '}
                                of Osekai-tracked users (
                                {slide.demo
                                    ? `snapshot ${medal.raritySnapshot ?? ''}`
                                    : 'current estimate'}
                                )
                            </span>
                            <span>
                                {slide.demo
                                    ? 'Fictional demo achievement.'
                                    : `Earned ${formatScoreDate(medal.earnedAt)} (UTC)`}
                            </span>
                        </>
                    ) : (
                        <b>
                            {slide.rarestMedalStatus === 'none'
                                ? 'No medals earned in 2026'
                                : 'Medal rarity unavailable'}
                        </b>
                    )}
                </div>
            </div>
        </>
    );
}

export function TopPlaySlideView({
    slide,
    gradeRevealed
}: {
    slide: Extract<SlideDefinition, { kind: 'top-play' }>;
    gradeRevealed: boolean;
}) {
    const best = slide.score;
    return (
        <>
            <CrownDecoration />
            {best ? (
                <>
                    <div className="story-score-heading">
                        <SlideCountNumber value={Math.round(best.pp)} suffix="pp" />
                        <SlideGrade rank={best.rank} revealed={gradeRevealed} />
                    </div>
                    <p>
                        <b>{best.artist}</b>
                        <br />
                        {best.version}
                        <br />
                        Mapped by {best.creator}
                    </p>
                    <div className="story-tags">
                        {best.mods} / {formatPercent(best.accuracy)} /{' '}
                        <ComboBadge combo={best.combo} fullCombo={best.fullCombo} />
                    </div>
                    <p className="story-score-date">
                        <SlideDate value={best.date} />
                    </p>
                </>
            ) : (
                <p>No 2026 PP scores were found in your current top 200.</p>
            )}
        </>
    );
}
