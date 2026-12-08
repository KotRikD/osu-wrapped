import { beatmapAverageRows, mappingOnly, resolveCoverSrc } from '@/entities/wrapped-review';
import type { GlobalStatsResponse, WrappedReview } from '@osu-wrapped/contracts';
import { resolveSlidePreviewUrl } from '../lib/slide-media';
import { buildGlobalSlides } from './slide-global-builders';
import { buildPersonalHighlightSlides, buildPersonalIntroSlides } from './slide-personal-builders';
import type { QuizChoiceItem, SlideDefinition } from './slide-types';

export type { SlideDefinition };

function cryptoUnitRandom(): number {
    if (typeof globalThis.crypto?.getRandomValues === 'function') {
        const buffer = new Uint32Array(1);
        globalThis.crypto.getRandomValues(buffer);
        return (buffer[0] ?? 0) / 2 ** 32;
    }
    return 0.5;
}

/** Pick up to 4 deduplicated quiz options (always including the #1 entry) in random order. */
export function quizOptions<T extends QuizChoiceItem>(
    rows: ReadonlyArray<T>,
    random: () => number = cryptoUnitRandom
): T[] {
    const uniqueByName = new Map<string, T>();
    for (const row of rows) {
        if (row?.name && Number.isFinite(row.count) && !uniqueByName.has(row.name)) {
            uniqueByName.set(row.name, row);
        }
    }
    const unique = [...uniqueByName.values()].sort((a, b) => b.count - a.count);
    if (unique.length < 2) return [];

    const shuffle = (list: T[]) => {
        for (let i = list.length - 1; i > 0; i--) {
            const j = Math.floor(random() * (i + 1));
            const tmp = list[i]!;
            list[i] = list[j]!;
            list[j] = tmp;
        }
        return list;
    };

    const rest = shuffle(unique.slice(1)).slice(0, 3);
    return shuffle([unique[0]!, ...rest]);
}

/** Compute uniform fit scale so a slide's natural dimensions fit comfortably inside the stage. */
export function slideFitScale(
    contentWidth: number,
    contentHeight: number,
    viewportWidth: number,
    viewportHeight: number
): number {
    if (contentWidth <= 0 || contentHeight <= 0 || viewportWidth <= 0 || viewportHeight <= 0) {
        return 1;
    }
    const gutter = 8;
    const maxW = Math.max(1, viewportWidth - gutter * 2);
    const maxH = Math.max(1, viewportHeight - gutter * 2);
    return Math.min(1, maxW / contentWidth, maxH / contentHeight);
}

function makeQuizSlide(
    rows: ReadonlyArray<QuizChoiceItem>,
    kind: 'mapper' | 'artist'
): SlideDefinition | null {
    const sampled = quizOptions(rows);
    if (sampled.length === 0) return null;
    const options = sampled.map((row) => ({ name: row.name, count: row.count }));
    const topCount = Math.max(...options.map((r) => r.count));
    const tied = rows.filter((r) => r.count === topCount).length > 1;
    return {
        id: `quiz-${kind}`,
        kind: 'quiz',
        hasQuiz: true,
        theme: kind === 'mapper' ? 'lime' : 'lavender',
        layout: 'quiz',
        eyebrow: 'BEFORE THE REVEAL / TAKE A GUESS',
        title: `Who was your\ntop ${kind}?`,
        duration: 3200,
        preview: null,
        artwork: '',
        quiz: { kind, options, topCount, tied },
        note: 'Based on 2026 scores in your current top 200. Choose an answer or skip to the rankings.'
    };
}

function insertOptionalPersonalSlides(
    slides: SlideDefinition[],
    review: WrappedReview,
    isDemo: boolean,
    isMappingOnly: boolean
): SlideDefinition | null {
    const avgRows = !isMappingOnly ? beatmapAverageRows(review) : [];
    if (avgRows.length > 0 && review.beatmapAverages.total > 0) {
        const modsPos = slides.findIndex((s) => s.layout === 'personal-mods');
        slides.splice(modsPos, 0, {
            id: 'beatmap-averages',
            kind: 'beatmap-averages',
            theme: 'night',
            layout: 'beatmap-averages',
            eyebrow: 'THE PATTERNS YOU PLAYED',
            title: 'Your average beatmap.',
            totalScores: review.beatmapAverages.total,
            essentialsOnly: Boolean(review.essentialsOnly),
            rows: avgRows,
            note: review.essentialsOnly
                ? 'Base averages across selected 2026 scores.'
                : 'Base and mod-adjusted averages across selected 2026 scores.',
            duration: 10000,
            preview: null,
            artwork: ''
        });
    }

    if (review.skillsets?.rows?.length && !isMappingOnly) {
        const modsPos = slides.findIndex((s) => s.layout === 'personal-mods');
        slides.splice(modsPos, 0, {
            id: 'skillsets',
            kind: 'skillsets',
            theme: 'night',
            layout: 'skillsets',
            eyebrow: 'YOUR SIGNATURE PATTERNS',
            title: 'Your main skillsets.',
            skillsetData: review.skillsets,
            mode: review.mode,
            note: 'Community tags describe map patterns, not measured proficiency. Percentages use all selected scores; each skillset counts once per score.',
            duration: 9000,
            preview: null,
            artwork: ''
        });
    }

    if (review.mapping?.status !== 'ready' || review.mapping.created <= 0) return null;
    const popular = review.mapping.mostPopular;
    const preview = resolveSlidePreviewUrl(popular, isDemo);
    const demoNotePrefix = isDemo
        ? 'Demo: fictional mapping counts and playcounts. The featured real mapset belongs to its original mapper. '
        : '';

    const mappingSlide: SlideDefinition = {
        id: 'mapping',
        kind: 'mapping',
        theme: 'lime',
        layout: 'mapping',
        preview,
        syncToPreview: Boolean(preview),
        artwork: '',
        eyebrow: 'YOUR IDEAS. THEIR NEXT FAVORITE.',
        title: 'You made\nnew patterns.',
        mapping: {
            created: review.mapping.created,
            ranked: review.mapping.ranked,
            totalPlays: review.mapping.totalPlays,
            genreCount: review.mapping.genreCount,
            showcase:
                popular && typeof popular.id === 'number'
                    ? {
                          id: popular.id,
                          title: popular.title,
                          artist: popular.artist,
                          creator: popular.creator ?? '',
                          plays: popular.plays ?? 0,
                          coverSrc: resolveCoverSrc(popular.cover, { demo: isDemo })
                      }
                    : null
        },
        demo: isDemo,
        note: `${demoNotePrefix}Hosted mapsets first submitted in 2026 (UTC), across all modes. Each set counts once. Excludes guest difficulties hosted by others, deleted sets, and local-only maps. Ranked status is current.`,
        duration: 7000
    };
    const beforeCommunity = slides.findIndex((s) => s.layout === 'global-intro');
    slides.splice(beforeCommunity, 0, mappingSlide);
    return mappingSlide;
}

/** Build the ordered 29/30-slide sequence (or 17-slide mapping-only flow) for the experience. */
export function buildSlides(
    review: WrappedReview,
    globalStats: GlobalStatsResponse | null = null
): SlideDefinition[] {
    const isDemo = Boolean(review.demo);
    const isMappingOnly = mappingOnly(review);
    const slides: SlideDefinition[] = [
        ...buildPersonalIntroSlides(review, isDemo),
        ...buildPersonalHighlightSlides(review, isDemo, isMappingOnly)
    ];
    slides.splice(slides.length - 1, 0, ...buildGlobalSlides(review, globalStats));

    const mappingSlide = insertOptionalPersonalSlides(slides, review, isDemo, isMappingOnly);
    for (const [kind, title, rows] of [
        ['mapper', 'Your mappers.', review.mappers],
        ['artist', 'Your artists.', review.artists]
    ] as const) {
        const quiz = makeQuizSlide(rows, kind);
        const revealPos = quiz ? slides.findIndex((s) => s.title === title) : -1;
        if (quiz && revealPos >= 0) slides.splice(revealPos, 0, quiz);
    }

    if (isMappingOnly) {
        const communityStart = slides.findIndex((s) => s.layout === 'global-intro');
        const opening = slides[0]!;
        const filtered: SlideDefinition[] = [opening];
        if (mappingSlide) filtered.push(mappingSlide);
        filtered.push(...slides.slice(communityStart));
        return filtered;
    }

    return slides;
}
