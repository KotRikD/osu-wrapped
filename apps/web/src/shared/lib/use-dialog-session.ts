'use client';

import {
    type MouseEvent,
    type PointerEvent,
    type RefObject,
    useCallback,
    useEffect,
    useRef
} from 'react';
import { type DialogSession, type FocusableElement, openDialogSession } from './dialog-session';

function isOutsideDialogBounds(
    dialog: HTMLDialogElement,
    clientX: number,
    clientY: number
): boolean {
    const rect = dialog.getBoundingClientRect();
    return (
        clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom
    );
}

export interface UseDialogSessionOptions {
    open: boolean;
    dialogRef: RefObject<HTMLDialogElement | null>;
    onClose?: () => void;
    lockBodyOverflow?: boolean;
    initialFocusRef?: RefObject<FocusableElement | null>;
    closeOnBackdropClick?: boolean;
}

/**
 * Manage native `<dialog>` open/close lifecycle, focus restoration, optional body scroll lock,
 * and drag-safe backdrop dismissal (ignores text-selection drags ending outside the dialog box).
 */
export function useDialogSession(options: UseDialogSessionOptions) {
    const {
        open,
        dialogRef,
        onClose,
        lockBodyOverflow = false,
        initialFocusRef,
        closeOnBackdropClick = true
    } = options;
    const sessionRef = useRef<DialogSession | null>(null);
    const cleanedUpRef = useRef(false);
    const outsidePressRef = useRef(false);
    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;

    useEffect(() => {
        const dialog = dialogRef.current;
        if (!dialog || !open) return;
        cleanedUpRef.current = false;
        const session = openDialogSession({
            dialog,
            lockBodyOverflow,
            initialFocus: initialFocusRef?.current ?? null
        });
        sessionRef.current = session;
        return () => {
            cleanedUpRef.current = true;
            session.closeAndRestore();
            if (sessionRef.current === session) sessionRef.current = null;
        };
    }, [dialogRef, initialFocusRef, lockBodyOverflow, open]);

    const handleClose = useCallback(() => {
        if (dialogRef.current?.open) return;
        sessionRef.current?.restore();
        if (!cleanedUpRef.current) onCloseRef.current?.();
    }, [dialogRef]);

    const handlePointerDown = useCallback(
        (event: PointerEvent<HTMLDialogElement>) => {
            if (!closeOnBackdropClick) return;
            const dialog = dialogRef.current;
            outsidePressRef.current = Boolean(
                dialog &&
                event.target === dialog &&
                isOutsideDialogBounds(dialog, event.clientX, event.clientY)
            );
        },
        [closeOnBackdropClick, dialogRef]
    );

    const handlePointerCancel = useCallback(() => {
        outsidePressRef.current = false;
    }, []);

    const handleClick = useCallback(
        (event: MouseEvent<HTMLDialogElement>) => {
            if (!closeOnBackdropClick) return;
            const dialog = dialogRef.current;
            if (
                outsidePressRef.current &&
                dialog &&
                event.target === dialog &&
                isOutsideDialogBounds(dialog, event.clientX, event.clientY)
            ) {
                onCloseRef.current?.();
            }
            outsidePressRef.current = false;
        },
        [closeOnBackdropClick, dialogRef]
    );

    const restoreFocus = useCallback(() => {
        sessionRef.current?.restore();
    }, []);

    return {
        dialogProps: {
            onClose: handleClose,
            onPointerDown: handlePointerDown,
            onPointerCancel: handlePointerCancel,
            onClick: handleClick
        },
        restoreFocus
    };
}
