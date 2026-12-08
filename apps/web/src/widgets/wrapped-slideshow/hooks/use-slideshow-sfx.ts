'use client';

import {
    type AudioEngine,
    type CounterSoundsHandle,
    type QuizSoundsHandle,
    createCounterSounds,
    createQuizSounds
} from '@/shared/audio';
import {
    getStoredAudioMuted,
    getStoredAudioVolume,
    setStoredAudioMuted,
    setStoredAudioVolume
} from '@/shared/lib';
import { useCallback, useEffect, useRef, useState } from 'react';

export interface SlideshowSfxHandles {
    clubCharge: HTMLAudioElement;
    clubArrival: HTMLAudioElement;
    impactAudio: HTMLAudioElement;
    swooshAudio: HTMLAudioElement;
    stampAudio: HTMLAudioElement;
    closeAudio: HTMLAudioElement;
    quizSounds: QuizSoundsHandle;
    counterSounds: CounterSoundsHandle;
}

const SFX_BASE_LEVELS: ReadonlyArray<
    readonly [keyof Omit<SlideshowSfxHandles, 'quizSounds' | 'counterSounds'>, number]
> = [
    ['clubCharge', 0.6],
    ['clubArrival', 0.6],
    ['stampAudio', 0.65],
    ['closeAudio', 0.65],
    ['swooshAudio', 0.5],
    ['impactAudio', 0.55]
];

function createAudio(src: string, volume: number): HTMLAudioElement {
    const audio = new Audio(src);
    audio.preload = 'auto';
    audio.volume = volume;
    return audio;
}

function createSfxBundle(): SlideshowSfxHandles {
    return {
        clubCharge: createAudio('/sounds/club-charge.wav', 0.6),
        clubArrival: createAudio('/sounds/club-reveal.wav', 0.6),
        impactAudio: createAudio('/sounds/impact.mp3', 0.55),
        swooshAudio: createAudio('/sounds/swoosh.mp3', 0.5),
        stampAudio: createAudio('/sounds/hit.mp3', 0.65),
        closeAudio: createAudio('/sounds/close.mp3', 0.65),
        quizSounds: createQuizSounds(['/sounds/pass.mp3', '/sounds/miss.mp3']),
        counterSounds: createCounterSounds('/sounds/tick.mp3')
    };
}

function disposeSfxBundle(handles: SlideshowSfxHandles): void {
    for (const [key] of SFX_BASE_LEVELS) handles[key].pause();
    handles.quizSounds.dispose();
    handles.counterSounds.dispose();
}

export function useSlideshowSfx(
    open: boolean,
    audioEngineRef: React.RefObject<AudioEngine | null>
) {
    const [muted, setMutedState] = useState(false);
    const [volume, setVolumeState] = useState(1);
    const lastNonZeroVolumeRef = useRef(1);
    const activeClubAudioRef = useRef<HTMLAudioElement | null>(null);
    const sfxRef = useRef<SlideshowSfxHandles | null>(null);

    useEffect(() => {
        if (!open) return;
        const storedPct = getStoredAudioVolume();
        const normalized = storedPct / 100;
        if (normalized > 0) lastNonZeroVolumeRef.current = normalized;
        setMutedState(getStoredAudioMuted());
        setVolumeState(normalized);
        const handles = createSfxBundle();
        sfxRef.current = handles;
        return () => {
            activeClubAudioRef.current = null;
            disposeSfxBundle(handles);
            sfxRef.current = null;
        };
    }, [open]);

    useEffect(() => {
        const handles = sfxRef.current;
        if (!handles) return;
        handles.quizSounds.setVolume(volume);
        handles.quizSounds.setMuted(muted);
        handles.counterSounds.setVolume(volume);
        handles.counterSounds.setMuted(muted);
        for (const [key, base] of SFX_BASE_LEVELS) {
            handles[key].volume = base * volume;
            handles[key].muted = muted;
        }
        audioEngineRef.current?.setVolumeState(volume, muted);
    }, [audioEngineRef, muted, open, volume]);

    const toggleMute = useCallback(() => {
        setMutedState((prev) => {
            const nextMuted = !prev;
            setStoredAudioMuted(nextMuted);
            if (!nextMuted && volume === 0) {
                const restored = lastNonZeroVolumeRef.current || 1;
                setVolumeState(restored);
                setStoredAudioVolume(Math.round(restored * 100));
            }
            return nextMuted;
        });
    }, [volume]);

    const changeVolume = useCallback((percent: number) => {
        const clampedPct = Math.max(0, Math.min(100, Math.round(percent)));
        const nextVol = clampedPct / 100;
        if (nextVol > 0) lastNonZeroVolumeRef.current = nextVol;
        setVolumeState(nextVol);
        setMutedState(clampedPct === 0);
        setStoredAudioVolume(clampedPct);
        setStoredAudioMuted(clampedPct === 0);
    }, []);

    const stopClubSound = useCallback(() => {
        const handles = sfxRef.current;
        if (!handles) return;
        handles.clubCharge.pause();
        handles.clubCharge.currentTime = 0;
        handles.clubArrival.pause();
        handles.clubArrival.currentTime = 0;
        activeClubAudioRef.current = null;
    }, []);

    const playClubSound = useCallback(
        (kind: 'charge' | 'reveal', paused: boolean) => {
            const handles = sfxRef.current;
            if (!handles) return;
            stopClubSound();
            const audio = kind === 'charge' ? handles.clubCharge : handles.clubArrival;
            activeClubAudioRef.current = audio;
            audio.muted = muted;
            if (!paused && !document.hidden) audio.play().catch(() => undefined);
        },
        [muted, stopClubSound]
    );

    const stopSlideSfx = useCallback(() => {
        stopClubSound();
        const handles = sfxRef.current;
        if (!handles) return;
        for (const audio of [handles.impactAudio, handles.swooshAudio, handles.stampAudio]) {
            audio.pause();
            audio.currentTime = 0;
        }
        handles.counterSounds.stop();
    }, [stopClubSound]);

    return {
        muted,
        volume,
        sfxRef,
        activeClubAudioRef,
        toggleMute,
        changeVolume,
        playClubSound,
        stopSlideSfx
    };
}
