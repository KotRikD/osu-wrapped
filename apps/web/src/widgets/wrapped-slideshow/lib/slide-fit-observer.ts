import { slideFitScale } from '../model/slide-builders';

const WIDE_MOBILE_LAYOUTS = new Set([
    'beatmap-averages',
    'skillsets',
    'mapping',
    'global-plays',
    'global-popular',
    'global-genres'
]);

function shrinkMobileQuizButtons(content: HTMLElement, compact: boolean): void {
    for (const label of content.querySelectorAll<HTMLElement>('.story-quiz-options button > b')) {
        if (!compact) {
            label.style.removeProperty('font-size');
            continue;
        }
        let size = 15;
        label.style.fontSize = `${size}px`;
        while (
            size > 11 &&
            (label.scrollHeight > size * 1.25 * 3 + 1 || label.scrollWidth > label.clientWidth + 1)
        ) {
            size -= 0.5;
            label.style.fontSize = `${size}px`;
        }
    }
}

/** Reflow and scale `.story-fit-content` inside `.story-stage` matching responsive viewport bounds. */
export function fitSlideStage(opts: {
    stage: HTMLElement | null;
    frame: HTMLElement | null;
    content: HTMLElement | null;
    layout: string;
}): void {
    const { stage, frame, content, layout } = opts;
    if (!stage || !frame || !content || !stage.clientWidth || !stage.clientHeight) return;

    let naturalWidth = Math.max(1, stage.clientWidth - 16);
    content.style.width = `${naturalWidth}px`;
    const compact =
        typeof window !== 'undefined' && window.matchMedia('(max-width: 720px)').matches;
    shrinkMobileQuizButtons(content, compact);

    if (
        compact &&
        WIDE_MOBILE_LAYOUTS.has(layout) &&
        stage.clientHeight > 16 &&
        content.offsetHeight > stage.clientHeight - 16
    ) {
        const availableWidth = naturalWidth;
        const availableHeight = stage.clientHeight - 16;
        let low = availableWidth;
        let high = Math.max(low, 900);
        for (let step = 0; step < 8; step++) {
            const width = (low + high) / 2;
            content.style.width = `${width}px`;
            if ((content.offsetHeight * availableWidth) / width > availableHeight) low = width;
            else high = width;
        }
        naturalWidth = high;
        content.style.width = `${naturalWidth}px`;
    }

    const naturalHeight = content.offsetHeight;
    const effectiveWidth = Math.max(naturalWidth, content.scrollWidth);
    const scale = slideFitScale(
        effectiveWidth,
        naturalHeight,
        stage.clientWidth,
        stage.clientHeight
    );
    frame.style.width = `${effectiveWidth * scale}px`;
    frame.style.height = `${naturalHeight * scale}px`;
    content.style.transform = `scale(${scale})`;
}
