import type { BeatmapAverages, GameMode } from '@osu-wrapped/contracts';
import { type BeatmapMetricNumbers, METRIC_FIELDS } from './beatmap-averages.js';
import { isFiniteNumber } from './runtime-helpers.js';

export interface BeatmapAverageRowDisplay {
    label: string;
    adjusted: string;
    base: string;
    count: number;
}

function formatMetricValue(
    value: number | null | undefined,
    field: keyof BeatmapMetricNumbers
): string {
    if (!isFiniteNumber(value)) {
        return '-';
    }
    if (field === 'length') {
        const rounded = Math.round(value);
        return `${Math.floor(rounded / 60)}:${String(rounded % 60).padStart(2, '0')}`;
    }
    const digits = field === 'bpm' ? 1 : 2;
    return value.toLocaleString('en-US', {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits
    });
}

/** Format display rows for beatmap averages in stats panels and recaps. */
export function beatmapAverageRows(
    data:
        | {
              mode?: GameMode;
              essentialsOnly?: boolean;
              beatmapAverages?: BeatmapAverages | null;
          }
        | null
        | undefined
): BeatmapAverageRowDisplay[] {
    const stats = data?.beatmapAverages;
    if (!stats?.total) {
        return [];
    }
    const mode = data?.mode ?? stats.mode;
    const labels: Record<keyof BeatmapMetricNumbers, string> = {
        stars: 'Star rating',
        length: 'Map length',
        bpm: 'BPM',
        ar: 'Approach rate',
        od: 'Overall difficulty',
        cs: mode === 'mania' ? 'Key count' : 'Circle size',
        hp: 'HP drain'
    };
    return METRIC_FIELDS.filter(
        (field) =>
            !(field === 'ar' && mode !== 'osu' && mode !== 'fruits') &&
            !(field === 'cs' && mode === 'taiko') &&
            !(field === 'od' && mode === 'fruits')
    ).map((field) => {
        const metric = stats.metrics[field];
        const count = (data?.essentialsOnly ? metric.base : (metric.adjusted ?? metric.base)).count;
        return {
            label: labels[field],
            adjusted: formatMetricValue(metric.adjusted?.value, field),
            base: formatMetricValue(metric.base.value, field),
            count
        };
    });
}
