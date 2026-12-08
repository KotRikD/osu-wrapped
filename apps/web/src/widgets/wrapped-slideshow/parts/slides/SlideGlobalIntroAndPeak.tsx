'use client';

import { ExternalArrowIcon } from '@/shared/ui';
import type { SlideDefinition } from '../../model/slide-types';
import { BlueprintDecoration } from '../SlideDecorations';
import {
    GlobalGlobeDecoration,
    GrowthDecoration,
    SubmissionsDecoration
} from '../SlideGlobalDecorations';
import { SlideCountNumber } from '../SlidePrimitives';

export function GlobalIntroSlideView() {
    return (
        <>
            <GlobalGlobeDecoration />
            <p>
                One game. Millions of stories.
                <br />
                Let’s look at the wider rhythm.
            </p>
        </>
    );
}

export function GlobalCommunitySlideView({
    slide
}: {
    slide: Extract<SlideDefinition, { kind: 'global-community' }>;
}) {
    if (slide.variant === 'accounts') {
        return (
            <>
                <GrowthDecoration />
                <div className="global-community-reveal">
                    <SlideCountNumber value={12} suffix="M+" />
                    <p>new accounts created in 2026</p>
                    <aside className="story-community-fact">
                        <span>PUT THAT INTO PERSPECTIVE</span>
                        <p>
                            More new accounts than the entire population of <b>Belgium</b>.
                        </p>
                        <small>
                            <a
                                href="https://statbel.fgov.be/en/news/1-january-2026-belgium-had-11867634-inhabitants"
                                target="_blank"
                                rel="noopener noreferrer"
                            >
                                <span>
                                    Belgium: 11.87 million residents on January 1, 2026 (Statbel)
                                </span>{' '}
                                <ExternalArrowIcon size={12} />
                            </a>
                        </small>
                    </aside>
                </div>
            </>
        );
    }
    if (slide.variant === 'plays') {
        return (
            <>
                <SubmissionsDecoration />
                <div className="global-community-reveal">
                    <SlideCountNumber value={1.7} suffix="B+" decimals={1} />
                    <p>TOTAL PLAYS RECORDED IN 2026</p>
                    <aside className="story-community-fact">
                        <span>ONE BIG COMMUNITY</span>
                        <p>
                            There were about <b>142 plays</b> for every new account.
                        </p>
                        <small>Comparing community totals, not just plays from new accounts.</small>
                    </aside>
                </div>
            </>
        );
    }
    return (
        <>
            <BlueprintDecoration />
            <SlideCountNumber value={slide.rankedSets} suffix="mapsets ranked in 2026" />
        </>
    );
}

export function GlobalPeakSlideView() {
    return (
        <>
            <GrowthDecoration />
            <a
                className="global-community-reveal global-community-source"
                href="https://www.reddit.com/r/osugame/comments/1weff89/osu_has_peaked_above_21k_users_online_today/"
                target="_blank"
                rel="noopener noreferrer"
            >
                <SlideCountNumber value={21} suffix="K+" />
                <p>
                    concurrent users
                    <br />
                    <small>
                        <span>September 9, 2026, View Reddit source</span>{' '}
                        <ExternalArrowIcon size={12} />
                    </small>
                </p>
            </a>
            <aside className="global-peak-story">
                <a
                    className="global-peak-thumbnail"
                    href="https://www.youtube.com/watch?v=GcwvzPE-02s"
                    target="_blank"
                    rel="noopener noreferrer"
                >
                    <img
                        src="/images/ohnepixel-peak-thumbnail.jpg"
                        alt="OhnePixel reacting to osu!’s concurrent player surge"
                        width={1280}
                        height={720}
                    />
                </a>
                <div>
                    <span className="global-peak-kicker">THE OHNEPIXEL EFFECT</span>
                    <p>
                        OhnePixel discovered osu! and streamed it to his viewers, helping push the
                        online player count past 21,000.
                    </p>
                    <a
                        className="global-peak-credit"
                        href="https://www.youtube.com/watch?v=GcwvzPE-02s"
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        <span>Thumbnail by sst3w / Watch video</span>{' '}
                        <ExternalArrowIcon size={12} />
                    </a>
                </div>
            </aside>
        </>
    );
}
