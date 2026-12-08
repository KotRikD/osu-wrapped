'use client';

import { useEffect, useState } from 'react';

export interface SafeImgProps {
    src: string;
    fallbackSrc?: string;
    alt?: string;
    className?: string;
    width?: number;
    height?: number;
    loading?: 'lazy' | 'eager';
}

/** Render an `<img>` that safely tries an optional fallback URL and hides cleanly on load failure. */
export function SafeImg({
    src,
    fallbackSrc = '',
    alt = '',
    className,
    width,
    height,
    loading
}: SafeImgProps) {
    const [useFallback, setUseFallback] = useState(false);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        setUseFallback(false);
        setFailed(false);
    }, [src, fallbackSrc]);

    const activeSrc = useFallback ? fallbackSrc : src || fallbackSrc;
    if (!activeSrc || failed) {
        return null;
    }

    return (
        <img
            src={activeSrc}
            alt={alt}
            className={className}
            width={width}
            height={height}
            loading={loading}
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => {
                if (!useFallback && fallbackSrc && activeSrc !== fallbackSrc) {
                    setUseFallback(true);
                    return;
                }
                setFailed(true);
            }}
        />
    );
}
