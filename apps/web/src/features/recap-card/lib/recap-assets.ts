import { loadSafeImage } from '@/shared/lib';
import type { WrappedReview } from '@osu-wrapped/contracts';
import { type RecapAssets, resolveRecapAssetsPolicy } from '../model/recap-policy';

let fontLoadPromise: Promise<void> | null = null;

const TORUS_FONT_FACES: ReadonlyArray<{ url: string; weight: string }> = [
    { url: '/fonts/torus/Torus-Regular.otf', weight: '400' },
    { url: '/fonts/torus/Torus-SemiBold.otf', weight: '600' },
    { url: '/fonts/torus/Torus-Bold.otf', weight: '700' },
    { url: '/fonts/torus/Torus-Heavy.otf', weight: '800' }
];

async function registerFontIfMissing(family: string, url: string, weight: string): Promise<void> {
    if (typeof FontFace === 'undefined') return;
    const alreadyLoaded = [...document.fonts].some(
        (face) => face.family.replace(/['"]/g, '') === family && face.weight === weight
    );
    if (alreadyLoaded) return;
    const face = new FontFace(family, `url(${url})`, { weight, style: 'normal' });
    const loaded = await face.load();
    document.fonts.add(loaded);
}

/** Ensure the bundled Aller brand font and Torus weights are loaded before drawing onto Canvas. */
export async function ensureRecapFontLoaded(fontUrl = '/fonts/Aller_Std_Bd.ttf'): Promise<void> {
    if (typeof document === 'undefined' || !document.fonts) return;
    fontLoadPromise ??= (async () => {
        try {
            await Promise.all([
                registerFontIfMissing('Aller Logo', fontUrl, '700'),
                ...TORUS_FONT_FACES.map(({ url, weight }) =>
                    registerFontIfMissing('Torus', url, weight)
                )
            ]);
            await Promise.all([
                document.fonts.load('700 28px "Aller Logo"'),
                document.fonts.load('400 24px "Torus"'),
                document.fonts.load('600 24px "Torus"'),
                document.fonts.load('700 28px "Torus"'),
                document.fonts.load('800 32px "Torus"')
            ]);
            await document.fonts.ready;
        } catch {
            // Fall back gracefully to system sans-serif if font load fails
        }
    })();
    await fontLoadPromise;
}

/** Preload all recap artwork cleanly in parallel using Demo-safe or BFF URLs. */
export async function loadRecapAssets(review: WrappedReview): Promise<RecapAssets> {
    const policy = resolveRecapAssetsPolicy(review);
    const [avatar, covers, mapperAvatars, artistAvatars, medalArt, modArt, mappingCover] =
        await Promise.all([
            loadSafeImage(policy.avatar, { timeoutMs: 12_000 }),
            Promise.all(policy.covers.map((url) => loadSafeImage(url, { timeoutMs: 12_000 }))),
            Promise.all(
                policy.mapperAvatars.map((url) => loadSafeImage(url, { timeoutMs: 12_000 }))
            ),
            Promise.all(
                policy.artistMedia.map((media) =>
                    loadSafeImage(media.primary, {
                        fallbackSrc: media.fallback,
                        timeoutMs: 10_000
                    })
                )
            ),
            loadSafeImage(policy.medalArt, { timeoutMs: 7_000 }),
            Promise.all(policy.modArt.map((url) => loadSafeImage(url, { timeoutMs: 5_000 }))),
            loadSafeImage(policy.mappingCover, { timeoutMs: 12_000 })
        ]);

    return {
        avatar,
        covers,
        mapperAvatars,
        artistAvatars,
        medalArt,
        modArt,
        mappingCover
    };
}
