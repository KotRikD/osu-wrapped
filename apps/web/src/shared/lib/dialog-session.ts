export interface FocusableElement {
    isConnected?: boolean;
    focus(options?: FocusOptions): void;
}

export interface DialogLike {
    open: boolean;
    showModal(): void;
    close(): void;
}

export interface DialogSessionOptions {
    dialog: DialogLike;
    lockBodyOverflow?: boolean;
    initialFocus?: FocusableElement | null;
    doc?: {
        activeElement: unknown;
        body: { style: { overflow: string } };
    };
}

export interface DialogSession {
    restore(): void;
    closeAndRestore(): void;
}

function isFocusableElement(value: unknown): value is FocusableElement {
    return (
        typeof value === 'object' &&
        value !== null &&
        typeof (value as FocusableElement).focus === 'function'
    );
}

/**
 * Open a modal `<dialog>` and capture body overflow and active focus for idempotent
 * restoration on either a native `close` event or synchronous React effect unmount.
 */
export function openDialogSession(options: DialogSessionOptions): DialogSession {
    const { dialog, lockBodyOverflow = false, initialFocus = null } = options;
    const hostDoc =
        options.doc ??
        (typeof document !== 'undefined'
            ? (document as unknown as NonNullable<DialogSessionOptions['doc']>)
            : null);

    let prevFocus: FocusableElement | null =
        hostDoc && isFocusableElement(hostDoc.activeElement) ? hostDoc.activeElement : null;
    const overflowBefore = lockBodyOverflow && hostDoc ? hostDoc.body.style.overflow : '';
    let active = true;

    if (!dialog.open) {
        dialog.showModal();
    }
    if (lockBodyOverflow && hostDoc) {
        hostDoc.body.style.overflow = 'hidden';
    }
    initialFocus?.focus({ preventScroll: true });

    const restore = () => {
        if (!active) return;
        active = false;
        if (lockBodyOverflow && hostDoc) {
            hostDoc.body.style.overflow = overflowBefore;
        }
        const focusTarget = prevFocus;
        prevFocus = null;
        if (focusTarget && focusTarget.isConnected !== false) {
            focusTarget.focus();
        }
    };

    return {
        restore,
        closeAndRestore() {
            if (dialog.open) {
                dialog.close();
            }
            restore();
        }
    };
}
