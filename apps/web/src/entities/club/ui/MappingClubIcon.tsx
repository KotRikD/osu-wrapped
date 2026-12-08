'use client';

import { mappingClubArtwork } from '../model/club';

export function MappingClubIcon({ id }: { id: string }) {
    const artwork = mappingClubArtwork(id);
    return (
        <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            focusable="false"
        >
            <path transform={`translate(${artwork.x} ${artwork.y})`} d={artwork.path} />
        </svg>
    );
}
