import {
    type AudioContextCtor,
    applyPlayersVolume,
    clampUnit,
    createHtmlAudioPlayer,
    decodeAudioUrl,
    defaultAudioContextCtor,
    defaultAudioCtor,
    disposeAudioResources,
    initWebAudioGain,
    resumeSuspendedContext
} from './sfx-helpers';

export type { AudioContextCtor };

export interface QuizSoundsOptions {
    AudioClass?: typeof Audio;
    Context?: AudioContextCtor | null;
    fetchImpl?: typeof fetch;
}

export interface QuizSoundsHandle {
    play(correct: boolean, muted?: boolean): void;
    stop(): void;
    unlock(): void;
    setVolume(value: number): void;
    setMuted(muted: boolean): void;
    dispose(): void;
}

export interface CompletionSoundPlayOptions {
    hidden?: boolean;
    demo?: boolean;
    muted?: boolean;
    volume?: number;
}

export interface CompletionSoundHandle {
    unlock(): void;
    play(options?: CompletionSoundPlayOptions): boolean;
}

class QuizSoundsController implements QuizSoundsHandle {
    private readonly context: AudioContext | null = null;
    private readonly gain: GainNode | null = null;
    private readonly players: HTMLAudioElement[];
    private readonly buffers: Array<AudioBuffer | undefined> = [];
    private source: AudioBufferSourceNode | null = null;
    private disposed = false;
    private generation = 0;
    private volume = 1;
    private isMuted = false;

    constructor(urls: ReadonlyArray<string>, options: QuizSoundsOptions) {
        const AudioClass = options.AudioClass ?? defaultAudioCtor();
        const Context = options.Context === undefined ? defaultAudioContextCtor() : options.Context;
        const fetchImpl = options.fetchImpl ?? fetch;
        this.players = urls
            .map((url) => createHtmlAudioPlayer(AudioClass, url, 0.65))
            .filter((player): player is HTMLAudioElement => player !== null);

        const graph = initWebAudioGain(Context, 0.65);
        if (graph) {
            this.context = graph.context;
            this.gain = graph.gain;
            urls.forEach((url, index) => {
                decodeAudioUrl(graph.context, url, fetchImpl)
                    .then((decoded) => {
                        if (!this.disposed) this.buffers[index] = decoded;
                    })
                    .catch(() => undefined);
            });
        }
        this.unlock();
    }

    unlock = (): void => {
        resumeSuspendedContext(this.context);
    };

    stop = (): void => {
        this.generation++;
        if (this.source) {
            try {
                this.source.stop();
            } catch {
                // Ignore stopped source
            }
            this.source.disconnect();
            this.source = null;
        }
        for (const audio of this.players) {
            audio.pause();
            audio.currentTime = 0;
        }
    };

    setMuted = (muted: boolean): void => {
        this.isMuted = Boolean(muted);
        this.applyVolume();
    };

    setVolume = (value: number): void => {
        this.volume = clampUnit(value);
        this.applyVolume();
    };

    play = (correct: boolean, muted = false): void => {
        if (this.disposed) return;
        this.stop();
        this.setMuted(muted);
        if (muted) return;

        const index = correct ? 0 : 1;
        const buffer = this.buffers[index];
        const token = this.generation;
        if (this.context && buffer && this.gain) {
            const start = () => {
                if (this.disposed || this.generation !== token || !this.context || !this.gain) {
                    return;
                }
                this.source = this.context.createBufferSource();
                this.source.buffer = buffer;
                this.source.connect(this.gain);
                this.source.start();
            };
            if (this.context.state === 'running') start();
            else
                this.context
                    .resume()
                    .then(start)
                    .catch(() => undefined);
            return;
        }
        this.unlock();
        this.players[index]?.play().catch(() => undefined);
    };

    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.stop();
        disposeAudioResources(this.players, this.context);
    }

    private applyVolume(): void {
        applyPlayersVolume({
            gain: this.gain,
            players: this.players,
            baseVolume: 0.65,
            volume: this.volume,
            muted: this.isMuted
        });
    }
}

/** Pre-decode pass/miss quiz feedback sounds while retaining HTMLAudio fallbacks. */
export function createQuizSounds(
    urls: ReadonlyArray<string>,
    options: QuizSoundsOptions = {}
): QuizSoundsHandle {
    return new QuizSoundsController(urls, options);
}

/** Local two-tone oscillator chime when a queued/demo review finishes away or in demo mode. */
export function createCompletionSound(
    options: { contextFactory?: () => AudioContext | null } = {}
): CompletionSoundHandle {
    const contextFactory =
        options.contextFactory ??
        (() => {
            const Ctor = defaultAudioContextCtor();
            return Ctor ? new Ctor() : null;
        });
    let context: AudioContext | null = null;

    const unlock = () => {
        try {
            context ??= contextFactory();
            resumeSuspendedContext(context);
        } catch {
            // Ignore blocked audio context creation
        }
    };

    const play = ({
        hidden = false,
        demo = false,
        muted = false,
        volume = 1
    }: CompletionSoundPlayOptions = {}) => {
        if ((!hidden && !demo) || muted || !context || context.state !== 'running') {
            return false;
        }
        const level = clampUnit(volume);
        if (!level) return false;
        try {
            const start = context.currentTime + 0.02;
            for (const [offset, frequency] of [
                [0, 659.25],
                [0.15, 987.77]
            ] as const) {
                const tone = context.createOscillator();
                const toneGain = context.createGain();
                tone.type = 'sine';
                tone.frequency.value = frequency;
                toneGain.gain.setValueAtTime(0, start + offset);
                toneGain.gain.linearRampToValueAtTime(0.13 * level, start + offset + 0.012);
                toneGain.gain.exponentialRampToValueAtTime(0.0001, start + offset + 0.42);
                tone.connect(toneGain);
                toneGain.connect(context.destination);
                tone.onended = () => {
                    tone.disconnect();
                    toneGain.disconnect();
                };
                tone.start(start + offset);
                tone.stop(start + offset + 0.45);
            }
            return true;
        } catch {
            return false;
        }
    };

    return { unlock, play };
}
