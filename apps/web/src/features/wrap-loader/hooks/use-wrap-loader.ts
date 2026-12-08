'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameMode, WrappedJobRequest } from '@osu-wrapped/contracts';
import {
    type WrapLoaderController,
    type WrapLoaderState,
    createWrapLoaderController
} from '../model/wrap-loader-controller';

const INITIAL_STATE: WrapLoaderState = {
    status: 'idle',
    review: null,
    job: null,
    transport: null,
    error: null,
    refreshing: false
};

export interface UseWrapLoaderResult extends WrapLoaderState {
    load: (request: WrappedJobRequest) => Promise<void>;
    refresh: (mode: GameMode, upgrade?: boolean) => Promise<void>;
    reset: () => void;
}

/** React hook binding `createWrapLoaderController` lifecycle cleanly to component mount/unmount. */
export function useWrapLoader(): UseWrapLoaderResult {
    const controllerRef = useRef<WrapLoaderController | null>(null);
    const [state, setState] = useState<WrapLoaderState>(INITIAL_STATE);

    useEffect(() => {
        const controller = createWrapLoaderController();
        controllerRef.current = controller;
        setState(controller.getState());
        const unsubscribe = controller.subscribe(setState);
        return () => {
            unsubscribe();
            controller.dispose();
            if (controllerRef.current === controller) {
                controllerRef.current = null;
            }
        };
    }, []);

    const load = useCallback(async (request: WrappedJobRequest) => {
        await controllerRef.current?.load(request);
    }, []);

    const refresh = useCallback(async (mode: GameMode, upgrade = false) => {
        await controllerRef.current?.refresh(mode, upgrade);
    }, []);

    const reset = useCallback(() => {
        controllerRef.current?.reset();
    }, []);

    return {
        ...state,
        load,
        refresh,
        reset
    };
}
