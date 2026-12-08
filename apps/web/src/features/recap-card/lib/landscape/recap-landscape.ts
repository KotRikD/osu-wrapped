import type { WrappedReview } from '@osu-wrapped/contracts';
import { mappingOnly } from '@osu-wrapped/domain';
import {
    DEFAULT_RECAP_SITE_LABEL,
    type RecapRenderOptions,
    computeLandscapeCanvasHeight
} from '../../model/recap-policy';
import { createCanvasPainter } from '../canvas-draw';
import { ensureRecapFontLoaded, loadRecapAssets } from '../recap-assets';
import { drawLandscapeFooterBands } from './landscape-bands';
import { drawLandscapeHeader } from './landscape-header';
import { drawLandscapeLeftColumn } from './landscape-left';
import { drawLandscapeRightColumns } from './landscape-right';

/** Render a landscape 2400px PNG recap card (standard or mapping-only) onto `canvas`. */
export async function renderLandscapeRecap(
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

    const onlyMapping = mappingOnly(review);
    canvas.width = 2400;
    canvas.height = computeLandscapeCanvasHeight(review);

    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');

    const painter = createCanvasPainter(ctx);
    const siteLabel = options.siteLabel ?? DEFAULT_RECAP_SITE_LABEL;

    drawLandscapeHeader(painter, review, assets, siteLabel);
    if (!onlyMapping) {
        drawLandscapeLeftColumn(painter, review, assets);
        drawLandscapeRightColumns(painter, review, assets);
    }
    drawLandscapeFooterBands(painter, review, assets, onlyMapping);
}
