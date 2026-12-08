import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

const DEFAULT_SITE_URL = 'https://wrapped.kotworks.cyou';
const SITE_TITLE = 'osu! Wrapped 2026 | Your year in rhythm';
const SITE_DESCRIPTION =
    'Your circles. Your soundtrack. Your osu! year. Discover your 2026 osu! Wrapped.';

function resolveMetadataBase(): URL {
    const raw = process.env.SITE_URL?.trim();
    if (raw) {
        try {
            const url = new URL(raw);
            if (url.protocol === 'http:' || url.protocol === 'https:') {
                return url;
            }
        } catch {
            // Fall back to canonical production domain
        }
    }
    return new URL(DEFAULT_SITE_URL);
}

export const viewport: Viewport = {
    width: 'device-width',
    initialScale: 1,
    viewportFit: 'cover',
    themeColor: '#ff66ab',
    colorScheme: 'dark'
};

export const metadata: Metadata = {
    metadataBase: resolveMetadataBase(),
    title: {
        default: SITE_TITLE,
        template: '%s | osu! Wrapped 2026'
    },
    description: SITE_DESCRIPTION,
    applicationName: 'osu! Wrapped 2026',
    alternates: {
        canonical: '/'
    },
    openGraph: {
        type: 'website',
        siteName: 'osu! Wrapped 2026',
        url: '/',
        title: SITE_TITLE,
        description: SITE_DESCRIPTION,
        images: [
            {
                url: '/osu-wrapped-preview.png',
                width: 1254,
                height: 1254,
                alt: 'osu! Wrapped logo on a dark background'
            }
        ]
    },
    twitter: {
        card: 'summary',
        title: SITE_TITLE,
        description: SITE_DESCRIPTION,
        images: [
            {
                url: '/osu-wrapped-preview.png',
                alt: 'osu! Wrapped logo on a dark background'
            }
        ]
    }
};

export default function RootLayout({ children }: { children: ReactNode }) {
    return (
        <html lang="en">
            <head>
                <link
                    rel="preload"
                    href="/fonts/torus/Torus-Regular.otf"
                    as="font"
                    type="font/otf"
                    crossOrigin="anonymous"
                />
                <link
                    rel="preload"
                    href="/fonts/torus/Torus-SemiBold.otf"
                    as="font"
                    type="font/otf"
                    crossOrigin="anonymous"
                />
                <link
                    rel="preload"
                    href="/fonts/torus/Torus-Bold.otf"
                    as="font"
                    type="font/otf"
                    crossOrigin="anonymous"
                />
            </head>
            <body className="min-h-dvh bg-canvas text-ink antialiased">{children}</body>
        </html>
    );
}
