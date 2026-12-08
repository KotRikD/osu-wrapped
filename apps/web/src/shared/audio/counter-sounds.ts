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

export interface CounterSoundsOptions {
    AudioClass?: typeof Audio;
    Context?: AudioContextCtor | null;
    fetchImpl?: typeof fetch;
    now?: () => number;
}

export interface CounterSoundsHandle {
    play(progress: number): void;
    stop(): void;
    unlock(): void;
    setVolume(value: number): void;
    setMuted(value: boolean): void;
    dispose(): void;
}

function findLeadingAudioOffset(decoded: AudioBuffer): number {
    let first = decoded.length;
    const scanLimit = Math.min(decoded.length, Math.floor(decoded.sampleRate * 0.15));
    for (let ch = 0; ch < decoded.numberOfChannels; ch++) {
        const samples = decoded.getChannelData(ch);
        for (let i = 0; i < scanLimit; i++) {
            if (Math.abs(samples[i] ?? 0) > 0.008) {
                first = Math.min(first, i);
                break;
            }
        }
    }
    return first < decoded.length ? Math.max(0, first / decoded.sampleRate - 0.002) : 0;
}

class CounterSoundsController implements CounterSoundsHandle {
    private readonly context: AudioContext | null = null;
    private readonly gain: GainNode | null = null;
    private buffer: AudioBuffer | null = null;
    private offset = 0;
    private volume = 1;
    private muted = false;
    private disposed = false;
    private lastTick = -Infinity;
    private readonly voices = new Set<AudioBufferSourceNode>();
    private readonly players: HTMLAudioElement[];
    private readonly now: () => number;

    constructor(url: string, options: CounterSoundsOptions) {
        const AudioClass = options.AudioClass ?? defaultAudioCtor();
        const Context = options.Context === undefined ? defaultAudioContextCtor() : options.Context;
        const fetchImpl = options.fetchImpl ?? fetch;
        this.now = options.now ?? (() => performance.now());
        this.players = Array.from({ length: 4 }, () =>
            createHtmlAudioPlayer(AudioClass, url, 0.3)
        ).filter((player): player is HTMLAudioElement => player !== null);

        const graph = initWebAudioGain(Context, 0.3);
        if (graph) {
            this.context = graph.context;
            this.gain = graph.gain;
            this.applyGain();
            decodeAudioUrl(graph.context, url, fetchImpl)
                .then((decoded) => {
                    if (this.disposed) return;
                    this.buffer = decoded;
                    this.offset = findLeadingAudioOffset(decoded);
                })
                .catch(() => undefined);
        }
        this.unlock();
    }

    unlock = (): void => {
        resumeSuspendedContext(this.context);
    };

    setVolume(value: number): void {
        this.volume = clampUnit(value);
        this.applyGain();
    }

    setMuted(value: boolean): void {
        this.muted = Boolean(value);
        this.applyGain();
    }

    stop = (): void => {
        this.lastTick = -Infinity;
        for (const voice of this.voices) {
            try {
                voice.stop();
            } catch {
                // Ignore already-stopped nodes
            }
            voice.disconnect();
        }
        this.voices.clear();
        for (const audio of this.players) {
            audio.pause();
            audio.currentTime = 0;
        }
    };

    play = (progress: number): void => {
        const time = this.now();
        if (this.disposed || this.muted || this.volume === 0 || time - this.lastTick < 40) return;
        this.lastTick = time;
        const rate = 0.5 + clampUnit(progress) * 1.1;

        if (this.context && this.buffer && this.gain) {
            this.playWebAudioVoice(rate);
            return;
        }
        const player = this.players.find((item) => item.paused || item.ended);
        if (!player) return;
        player.playbackRate = rate;
        player.currentTime = 0;
        player.play().catch(() => undefined);
    };

    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.stop();
        disposeAudioResources(this.players, this.context);
    }

    private applyGain(): void {
        applyPlayersVolume({
            gain: this.gain,
            players: this.players,
            baseVolume: 0.3,
            volume: this.volume,
            muted: this.muted
        });
    }

    private playWebAudioVoice(rate: number): void {
        if (!this.context || !this.buffer || !this.gain) return;
        if (this.context.state !== 'running') {
            this.unlock();
            return;
        }
        if (this.voices.size >= 6) return;
        const length = Math.min(0.1, this.buffer.duration - this.offset);
        if (length <= 0) return;
        const duration = length / rate;
        const start = this.context.currentTime;
        const voice = this.context.createBufferSource();
        const envelope = this.context.createGain();
        voice.buffer = this.buffer;
        voice.playbackRate.value = rate;
        voice.connect(envelope);
        envelope.connect(this.gain);
        envelope.gain.setValueAtTime(0, start);
        envelope.gain.linearRampToValueAtTime(1, start + 0.002);
        envelope.gain.setValueAtTime(1, start + Math.max(0.002, duration - 0.008));
        envelope.gain.linearRampToValueAtTime(0, start + duration);
        this.voices.add(voice);
        voice.onended = () => {
            this.voices.delete(voice);
            voice.disconnect();
            envelope.disconnect();
        };
        voice.start(start, this.offset, length);
    }
}

/** Decode a short counter tick sample once and play pitch-ramped bounded voices. */
export function createCounterSounds(
    url: string,
    options: CounterSoundsOptions = {}
): CounterSoundsHandle {
    return new CounterSoundsController(url, options);
}
