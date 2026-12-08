'use client';

import { useDialogSession } from '@/shared/lib';
import { type ReactNode, useId, useRef } from 'react';
import { CloseIcon } from './UiIcons';

export interface ModalDialogProps {
    open: boolean;
    onClose: () => void;
    title: string;
    className?: string;
    closeAriaLabel?: string;
    children: ReactNode;
}

/** Accessible native `<dialog>` wrapper with focus restoration and drag-safe backdrop dismissal. */
export function ModalDialog({
    open,
    onClose,
    title,
    className = '',
    closeAriaLabel,
    children
}: ModalDialogProps) {
    const dialogRef = useRef<HTMLDialogElement | null>(null);
    const titleId = useId();
    const { dialogProps } = useDialogSession({ open, dialogRef, onClose });

    return (
        <dialog
            ref={dialogRef}
            className={`replay-dialog ${className}`.trim()}
            aria-labelledby={titleId}
            {...dialogProps}
        >
            {open ? (
                <>
                    <div className="replay-header">
                        <h2 id={titleId}>{title}</h2>
                        <button type="button" aria-label={closeAriaLabel} onClick={onClose}>
                            <span>Close</span>
                            <CloseIcon size={14} />
                        </button>
                    </div>
                    {children}
                </>
            ) : null}
        </dialog>
    );
}
