'use client';

import { useDialogSession } from '@/shared/lib';
import { type RefObject, useEffect, useRef } from 'react';
import type { useSlideshowRuntime } from './use-slideshow-runtime';

export function useSlideshowDialog(opts: {
    open: boolean;
    dialogRef: RefObject<HTMLDialogElement | null>;
    stageRef: RefObject<HTMLDivElement | null>;
    rt: ReturnType<typeof useSlideshowRuntime>;
}) {
    const { open, dialogRef, stageRef, rt } = opts;
    const rtRef = useRef(rt);
    rtRef.current = rt;

    const { restoreFocus } = useDialogSession({
        open,
        dialogRef,
        lockBodyOverflow: true,
        initialFocusRef: stageRef,
        closeOnBackdropClick: false
    });

    useEffect(() => {
        if (!open) return;
        const onKeyDown = (event: KeyboardEvent) => {
            const dialog = dialogRef.current;
            const current = rtRef.current;
            if (!dialog?.open || current.lightboxSource) return;
            if ([...document.querySelectorAll('dialog[open]')].at(-1) !== dialog) return;
            if (current.closing) {
                event.preventDefault();
                return;
            }
            const target = event.target as HTMLElement | null;
            if (
                target?.closest(
                    'input,textarea,select,[contenteditable]:not([contenteditable="false"])'
                )
            ) {
                return;
            }
            if (event.code === 'Space' && target?.closest('button,a')) return;
            current.sfx.sfxRef.current?.quizSounds.unlock();
            current.sfx.sfxRef.current?.counterSounds.unlock();
            if (event.key === 'ArrowRight') {
                event.preventDefault();
                if (!current.controller.next()) current.closeExperience();
            } else if (event.key === 'ArrowLeft') {
                event.preventDefault();
                current.controller.prev();
            } else if (event.code === 'Space') {
                event.preventDefault();
                if (!(current.secretActive && current.state.paused)) {
                    current.controller.togglePause();
                }
            }
        };
        document.addEventListener('keydown', onKeyDown);
        return () => document.removeEventListener('keydown', onKeyDown);
    }, [dialogRef, open]);

    return restoreFocus;
}
