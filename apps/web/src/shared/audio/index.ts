export {
    AMBIENT_MUSIC_SRC,
    FINALE_MUSIC_SRC,
    OPENING_MUSIC_SRC,
    createAudioEngine,
    resolveSlideAudioSource,
    usesOpeningMusic,
    type AudioEngine,
    type AudioEngineOptions,
    type AudioSlideMeta,
    type SetTrackOptions
} from './audio-engine';

export {
    createCounterSounds,
    type CounterSoundsHandle,
    type CounterSoundsOptions
} from './counter-sounds';

export {
    createSecretPlayback,
    createSlideImagePool,
    type SecretPlaybackHandle,
    type SecretPlaybackOptions,
    type SlideImagePool,
    type SlideImagePoolOptions
} from './preview-pool';

export { installSecret } from './secret-rain';

export {
    createCompletionSound,
    createQuizSounds,
    type AudioContextCtor,
    type CompletionSoundHandle,
    type CompletionSoundPlayOptions,
    type QuizSoundsHandle,
    type QuizSoundsOptions
} from './sound-effects';
