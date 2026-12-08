'use client';

import type { RecapLayout } from '@/shared/config';
import type { WrappedReview } from '@osu-wrapped/contracts';
import type { SlideDefinition } from '../model/slide-types';
import { ClubRevealSlide } from './ClubRevealSlide';
import { QuizSlide } from './QuizSlide';
import { SlideMultilineText, StoryUserAvatar } from './SlidePrimitives';
import { GlobalGenresSlideView, GlobalMappersSlideView } from './slides/SlideGlobalGenresViews';
import {
    GlobalCommunitySlideView,
    GlobalIntroSlideView,
    GlobalPeakSlideView
} from './slides/SlideGlobalIntroAndPeak';
import {
    GlobalHighlightSlideView,
    GlobalPlayersSlideView,
    GlobalPopularMappersSlideView,
    GlobalPopularSlideView
} from './slides/SlideGlobalMapViews';
import {
    GlobalModsSlideView,
    GlobalPlaysSlideView,
    GlobalScoreSlideView
} from './slides/SlideGlobalScoreViews';
import {
    BeatmapAveragesSlideView,
    MappingSlideView,
    SkillsetsSlideView
} from './slides/SlidePatternsAndMapping';
import {
    FlowSlideView,
    OpeningSlideView,
    PersonalModsSlideView,
    PlaycountSlideView
} from './slides/SlidePersonalViews';
import {
    ArtistsSlideView,
    MappersSlideView,
    PlaysSlideView
} from './slides/SlideRankingsAndMapping';
import { RecognitionSlideView, TopPlaySlideView } from './slides/SlideRecognitionAndTopPlay';

export interface SlideRendererProps {
    slide: SlideDefinition;
    slideIndex: number;
    review: WrappedReview;
    introActive: boolean;
    animationsSkipped: boolean;
    reducedMotion: boolean;
    gradeRevealed: boolean;
    clubRevealed: boolean;
    clubHatching: boolean;
    chosenQuizIndex: number | undefined;
    recapLayout: RecapLayout;
    onAnswerQuiz: (slideIndex: number, choiceIndex: number, correct: boolean) => void;
    onBeginClubReveal: () => void;
    onCompleteClubReveal: () => void;
    onFlipRecapLayout: () => void;
    onExpandRecapPreview: (source: string) => void;
    onSaveRecap: (layout: RecapLayout) => void;
    onShareRecap: (layout: RecapLayout) => void;
    onExploreNumbers: () => void;
}

const SLIDE_CLASS_BY_LAYOUT: Record<string, string> = {
    skillsets: 'story-slide-skillsets',
    'beatmap-averages': 'story-slide-beatmap-averages',
    club: 'story-slide-club',
    'personal-mods': 'story-slide-personal-mods',
    flow: 'story-slide-flow',
    plays: 'story-slide-plays',
    'global-intro': 'story-slide-global-intro',
    'global-plays': 'story-slide-global-plays',
    final: 'story-slide-final'
};

const GLOBAL_PLAYER_LAYOUTS = new Set([
    'global-players',
    'global-mappers',
    'global-popular',
    'global-popular-mappers',
    'global-highlight',
    'global-score',
    'global-community',
    'global-peak',
    'global-mods',
    'global-genres'
]);

export function buildSlideClassName(opts: {
    slide: SlideDefinition;
    clubRevealed: boolean;
    clubHatching: boolean;
}): string {
    const { slide, clubRevealed, clubHatching } = opts;
    const classes = ['story-slide'];
    const mapped = SLIDE_CLASS_BY_LAYOUT[slide.layout];
    if (mapped) classes.push(mapped);
    else if (GLOBAL_PLAYER_LAYOUTS.has(slide.layout)) {
        classes.push('story-slide-global-players', `story-slide-${slide.layout}`);
    } else if (slide.kind === 'quiz') {
        classes.push('story-slide-quiz');
    }
    if (slide.kind === 'club' && clubHatching) classes.push('club-reveal-animating');
    if (slide.kind === 'club' && clubRevealed) classes.push('club-unsealed');
    return classes.join(' ');
}

export function renderHeadingContent(
    slide: SlideDefinition,
    clubWaiting: boolean
): React.ReactNode {
    if (slide.kind === 'opening') {
        return (
            <span className="story-opening-heading">
                <StoryUserAvatar username={slide.username} src={slide.userAvatarSrc} />
                <span>
                    <SlideMultilineText text={slide.title} />
                </span>
            </span>
        );
    }
    if (clubWaiting) {
        return (
            <>
                Your club
                <br />
                is waiting.
            </>
        );
    }
    return <SlideMultilineText text={slide.title} />;
}

export function renderSlideBody(props: SlideRendererProps): React.ReactNode {
    const { slide, slideIndex, animationsSkipped, reducedMotion } = props;
    const gradeShown = props.gradeRevealed || animationsSkipped || reducedMotion;

    switch (slide.kind) {
        case 'opening':
            return <OpeningSlideView />;
        case 'playcount':
            return <PlaycountSlideView slide={slide} />;
        case 'flow':
            return <FlowSlideView slide={slide} gradeRevealed={gradeShown} />;
        case 'beatmap-averages':
            return <BeatmapAveragesSlideView slide={slide} />;
        case 'skillsets':
            return <SkillsetsSlideView slide={slide} />;
        case 'personal-mods':
            return <PersonalModsSlideView slide={slide} />;
        case 'recognition':
            return <RecognitionSlideView slide={slide} />;
        case 'top-play':
            return <TopPlaySlideView slide={slide} gradeRevealed={gradeShown} />;
        case 'plays':
            return <PlaysSlideView slide={slide} gradeRevealed={gradeShown} />;
        case 'quiz':
            return (
                <QuizSlide
                    slideIndex={slideIndex}
                    quiz={slide.quiz}
                    chosenIndex={props.chosenQuizIndex}
                    onAnswer={props.onAnswerQuiz}
                />
            );
        case 'mappers':
            return <MappersSlideView slide={slide} />;
        case 'artists':
            return <ArtistsSlideView slide={slide} />;
        case 'club':
            return (
                <ClubRevealSlide
                    club={slide.club}
                    clubCommunity={slide.clubCommunity}
                    demo={slide.demo}
                    revealed={props.clubRevealed}
                    hatching={props.clubHatching}
                    reducedMotion={props.reducedMotion}
                    onBeginReveal={props.onBeginClubReveal}
                    onCompleteReveal={props.onCompleteClubReveal}
                />
            );
        case 'mapping':
            return <MappingSlideView slide={slide} />;
        case 'global-intro':
            return <GlobalIntroSlideView />;
        case 'global-community':
            return <GlobalCommunitySlideView slide={slide} />;
        case 'global-peak':
            return <GlobalPeakSlideView />;
        case 'global-score':
            return <GlobalScoreSlideView slide={slide} gradeRevealed={gradeShown} />;
        case 'global-plays':
            return <GlobalPlaysSlideView slide={slide} />;
        case 'global-mods':
            return <GlobalModsSlideView slide={slide} />;
        case 'global-players':
            return <GlobalPlayersSlideView slide={slide} />;
        case 'global-highlight':
            return <GlobalHighlightSlideView slide={slide} />;
        case 'global-popular':
            return <GlobalPopularSlideView slide={slide} />;
        case 'global-popular-mappers':
            return <GlobalPopularMappersSlideView slide={slide} />;
        case 'global-genres':
            return <GlobalGenresSlideView slide={slide} />;
        case 'global-mappers':
            return <GlobalMappersSlideView slide={slide} />;
        case 'final':
            return null;
    }
}
