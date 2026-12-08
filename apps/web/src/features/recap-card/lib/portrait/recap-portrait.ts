import type { WrappedReview } from '@osu-wrapped/contracts';
import { mappingOnly } from '@osu-wrapped/domain';
import {
    DEFAULT_RECAP_SITE_LABEL,
    type RecapRenderOptions,
    computePortraitCanvasHeight
} from '../../model/recap-policy';
import { createCanvasPainter } from '../canvas-draw';
import { ensureRecapFontLoaded, loadRecapAssets } from '../recap-assets';
import {
    drawPortraitClubBox,
    drawPortraitHeaderAndStats,
    drawPortraitHighlights
} from './portrait-header';
import { drawPortraitLowerSections, drawPortraitMappingOnly } from './portrait-mapping';
import { drawPortraitTopAndRankings } from './portrait-rankings';

/** Render a portrait 1200px PNG recap card (standard or mapping-only) onto `canvas`. */
export async function renderPortraitRecap(
    canvas: HTMLCanvasElement,
    review: WrappedReview,
    options: RecapRenderOptions = {}
): Promise<void> {
    if (!options.skipFontLoad) {
        await ensureRecapFontLoaded();
    }
    const assets = options.loadAssets
        ? await options.loadAssets(review)
        : await loadRecapAssets(review);

    canvas.width = 1200;
    canvas.height = computePortraitCanvasHeight(review);

    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');

    const painter = createCanvasPainter(ctx);
    const siteLabel = options.siteLabel ?? DEFAULT_RECAP_SITE_LABEL;

    if (mappingOnly(review)) {
        drawPortraitMappingOnly(painter, review, assets, siteLabel);
        return;
    }

    drawPortraitHeaderAndStats(painter, review, assets, siteLabel);
    drawPortraitHighlights(painter, review, assets);
    drawPortraitClubBox(painter, review);
    drawPortraitTopAndRankings(painter, review, assets);
    drawPortraitLowerSections(painter, review, assets);
}
