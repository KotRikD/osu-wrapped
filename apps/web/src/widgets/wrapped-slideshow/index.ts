export { WrappedSlideshow, type WrappedSlideshowProps } from './ui/WrappedSlideshow';
export { buildSlides, quizOptions, slideFitScale } from './model/slide-builders';
export type {
    QuizChoiceItem,
    QuizSlideData,
    SlideDefinition,
    SlideTheme
} from './model/slide-types';
export {
    createSlideshowController,
    type SlideshowController,
    type SlideshowControllerOptions,
    type SlideshowOverlayKind,
    type SlideshowState
} from './model/slideshow-state';
