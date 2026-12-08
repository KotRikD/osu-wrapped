'use client';

import { useEffect, useState } from 'react';

/** SSR-safe reactive hook subscribing to a CSS `window.matchMedia` query. */
export function useMediaQuery(query: string): boolean {
    const [matches, setMatches] = useState(false);

    useEffect(() => {
        if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
            return;
        }
        const mql = window.matchMedia(query);
        setMatches(mql.matches);
        const onChange = (event: MediaQueryListEvent) => setMatches(event.matches);
        mql.addEventListener('change', onChange);
        return () => mql.removeEventListener('change', onChange);
    }, [query]);

    return matches;
}
