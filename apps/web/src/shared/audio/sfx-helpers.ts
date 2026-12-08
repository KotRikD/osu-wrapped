export type AudioContextCtor = new (options?: AudioContextOptions) => AudioContext;

export function clampUnit(value: number): number {
    return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
}

export function unitRandom(): number {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return (arr[0] ?? 0) / 4_294_967_296;
}

export function defaultAudioContextCtor(): AudioContextCtor | undefined {
    const host = globalThis as typeof globalThis & {
        webkitAudioContext?: AudioContextCtor;
        window?: { AudioContext?: AudioContextCtor; webkitAudioContext?: AudioContextCtor };
    };
    return (
        host.AudioContext ??
        host.webkitAudioContext ??
        host.window?.AudioContext ??
        host.window?.webkitAudioContext
    );
}

export function defaultAudioCtor(): typeof Audio | undefined {
    const host = globalThis as typeof globalThis & { window?: { Audio?: typeof Audio } };
    return host.Audio ?? host.window?.Audio;
}

export function createHtmlAudioPlayer(
    AudioClass: typeof Audio | undefined,
    url: string,
    volume: number
): HTMLAudioElement | null {
    if (!AudioClass) return null;
    const audio = new AudioClass(url) as HTMLAudioElement & { webkitPreservesPitch?: boolean };
    audio.preload = 'auto';
    audio.volume = volume;
    audio.preservesPitch = false;
    audio.webkitPreservesPitch = false;
    audio.load();
    return audio;
}

export function initWebAudioGain(
    Context: AudioContextCtor | undefined | null,
    initialGain: number
): { context: AudioContext; gain: GainNode } | null {
    if (!Context) return null;
    let context: AudioContext | null = null;
    try {
        context = new Context({ latencyHint: 'interactive' });
        const gain = context.createGain();
        gain.gain.value = initialGain;
        gain.connect(context.destination);
        return { context, gain };
    } catch {
        context?.close().catch(() => undefined);
        return null;
    }
}

export function applyPlayersVolume(opts: {
    gain: GainNode | null;
    players: ReadonlyArray<HTMLAudioElement>;
    baseVolume: number;
    volume: number;
    muted: boolean;
}): void {
    const effective = opts.muted ? 0 : opts.baseVolume * opts.volume;
    if (opts.gain) opts.gain.gain.value = effective;
    for (const audio of opts.players) {
        audio.volume = opts.baseVolume * opts.volume;
        audio.muted = opts.muted;
    }
}

export function resumeSuspendedContext(context: AudioContext | null): void {
    if (context?.state === 'suspended') {
        context.resume().catch(() => undefined);
    }
}

export function disposeAudioResources(
    players: ReadonlyArray<HTMLAudioElement>,
    context: AudioContext | null
): void {
    for (const audio of players) {
        audio.removeAttribute('src');
        audio.load();
    }
    context?.close().catch(() => undefined);
}

export function decodeAudioUrl(
    context: AudioContext,
    url: string,
    fetchImpl: typeof fetch
): Promise<AudioBuffer> {
    return fetchImpl(url)
        .then((res) =>
            res.ok ? res.arrayBuffer() : Promise.reject(new Error('Audio unavailable'))
        )
        .then((bytes) => context.decodeAudioData(bytes));
}
