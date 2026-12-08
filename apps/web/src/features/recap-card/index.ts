export { loadSafeImage, type LoadSafeImageOptions } from '@/shared/lib';
export {
    useRecapCard,
    type UseRecapCardOptions,
    type UseRecapCardResult
} from './hooks/use-recap-card';
export { renderLandscapeRecap } from './lib/landscape/recap-landscape';
export { renderPortraitRecap } from './lib/portrait/recap-portrait';
export { ensureRecapFontLoaded, loadRecapAssets } from './lib/recap-assets';
export { clearRecapBlobCache, createRecapBlob, getOrCreateRecapBlob } from './model/recap-cache';
export {
    DEFAULT_RECAP_SITE_LABEL,
    canvasToPngBlob,
    computeArtistCreditFontSize,
    computeLandscapeCanvasHeight,
    computePortraitCanvasHeight,
    hasRecapMapping,
    resolveRecapAssetsPolicy,
    resolveRecapVariant,
    type RecapAssetUrlPolicy,
    type RecapAssets,
    type RecapLayout,
    type RecapRenderOptions,
    type RecapVariant
} from './model/recap-policy';
