import type { BeatmapViewerTarget } from '@/features/beatmap-viewer';
import type { SelectedMapsSelection } from '@/features/favorite-score-maps';
import type { ReplayTarget } from '@/features/replay-viewer';

export type ActiveModal =
    | { kind: 'credits' }
    | { kind: 'admin' }
    | { kind: 'club-legend' }
    | { kind: 'mapping-legend' }
    | { kind: 'mod-breakdown' }
    | { kind: 'selected-maps'; selection: SelectedMapsSelection }
    | { kind: 'replay'; target: ReplayTarget }
    | { kind: 'beatmap'; target: BeatmapViewerTarget };
