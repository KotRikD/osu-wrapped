/** Crisp uniform-stroke inline SVG UI icons replacing raw Unicode symbols. */

interface IconProps {
    size?: number;
}

export function ExternalArrowIcon({ size = 14 }: IconProps) {
    return (
        <svg
            className="ui-icon"
            viewBox="0 0 16 16"
            width={size}
            height={size}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            <path d="M5 11L11 5M6 5h5v5" />
        </svg>
    );
}

export function PlayTriangleIcon({ size = 14 }: IconProps) {
    return (
        <svg
            className="ui-icon"
            viewBox="0 0 16 16"
            width={size}
            height={size}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            <path d="M5.25 3.75L12.25 8l-7 4.25z" />
        </svg>
    );
}

export function PauseIcon({ size = 14 }: IconProps) {
    return (
        <svg
            className="ui-icon"
            viewBox="0 0 16 16"
            width={size}
            height={size}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            aria-hidden="true"
        >
            <path d="M5.75 3.75v8.5M10.25 3.75v8.5" />
        </svg>
    );
}

export function CloseIcon({ size = 14 }: IconProps) {
    return (
        <svg
            className="ui-icon"
            viewBox="0 0 16 16"
            width={size}
            height={size}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            aria-hidden="true"
        >
            <path d="M4.25 4.25l7.5 7.5M11.75 4.25l-7.5 7.5" />
        </svg>
    );
}

export function ArrowLeftIcon({ size = 14 }: IconProps) {
    return (
        <svg
            className="ui-icon"
            viewBox="0 0 16 16"
            width={size}
            height={size}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            <path d="M12.5 8h-9M7.25 4.25L3.5 8l3.75 3.75" />
        </svg>
    );
}

export function ArrowRightIcon({ size = 14 }: IconProps) {
    return (
        <svg
            className="ui-icon"
            viewBox="0 0 16 16"
            width={size}
            height={size}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            <path d="M3.5 8h9M8.75 4.25L12.5 8l-3.75 3.75" />
        </svg>
    );
}

export function DownloadArrowIcon({ size = 14 }: IconProps) {
    return (
        <svg
            className="ui-icon"
            viewBox="0 0 16 16"
            width={size}
            height={size}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            <path d="M8 3v7.5M4.75 7.75L8 11l3.25-3.25M3.5 13h9" />
        </svg>
    );
}

export function ChevronRightIcon({ size = 14 }: IconProps) {
    return (
        <svg
            className="ui-icon"
            viewBox="0 0 16 16"
            width={size}
            height={size}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            <path d="M6 3.5L10.5 8 6 12.5" />
        </svg>
    );
}

export function StarIcon({ size = 18 }: IconProps) {
    return (
        <svg
            className="ui-icon ui-star-icon"
            viewBox="0 0 16 16"
            width={size}
            height={size}
            fill="currentColor"
            aria-hidden="true"
        >
            <path d="M8 1.5l1.95 4.02 4.43.62-3.22 3.1.78 4.41L8 11.54l-3.94 2.11.78-4.41-3.22-3.1 4.43-.62L8 1.5z" />
        </svg>
    );
}

export function MusicNoteIcon({ size = 20 }: IconProps) {
    return (
        <svg
            className="ui-icon"
            viewBox="0 0 16 16"
            width={size}
            height={size}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            <path d="M6.5 12V4.5l6-1.5v7.5" />
            <circle cx="4.75" cy="12" r="1.75" />
            <circle cx="10.75" cy="10.5" r="1.75" />
        </svg>
    );
}

export function HeartIcon({ size = 13 }: IconProps) {
    return (
        <svg
            className="ui-icon"
            viewBox="0 0 16 16"
            width={size}
            height={size}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            <path d="M8 13.4s-4.75-2.95-4.75-6.4A2.75 2.75 0 0 1 8 5.25 2.75 2.75 0 0 1 12.75 7c0 3.45-4.75 6.4-4.75 6.4z" />
        </svg>
    );
}
