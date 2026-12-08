import {
    resolveCoverSrc,
    resolvePreviewAudioSrc,
    resolveUserAvatarSrc
} from '@/entities/wrapped-review';
import type { GlobalTopScore, PopularBeatmapset, TopScoreEntry } from '@osu-wrapped/contracts';
import type {
    SlideResolvedGlobalScore,
    SlideResolvedPopularMap,
    SlideResolvedScore
} from '../model/slide-types';

/** Resolve a preview MP3 URL (or demo `/sounds/demo/*.ogg` path) for a slide track target. */
export function resolveSlidePreviewUrl(
    target: { previewUrl?: string | null; cover?: string | null } | null | undefined,
    isDemo: boolean
): string | null {
    if (!target) return null;
    const direct = resolvePreviewAudioSrc(target.previewUrl, isDemo);
    if (direct) return direct;
    if (isDemo || !target.cover) return null;
    try {
        const url = new URL(target.cover);
        if (url.origin !== 'https://assets.ppy.sh' || url.username || url.password) return null;
        const match = /^\/beatmaps\/([1-9]\d*)\//.exec(url.pathname);
        return match?.[1] ? `https://b.ppy.sh/preview/${match[1]}.mp3` : null;
    } catch {
        return null;
    }
}

export function toResolvedScore(
    score: TopScoreEntry,
    isDemo: boolean,
    thumbnail: boolean
): SlideResolvedScore {
    return {
        id: score.id,
        beatmapId: score.beatmapId,
        title: score.title,
        artist: score.artist,
        version: score.version,
        creator: score.creator,
        pp: score.pp,
        accuracy: score.accuracy,
        combo: score.combo,
        fullCombo: score.fullCombo,
        rank: score.rank,
        mods: score.mods,
        bpm: score.bpm,
        date: score.date,
        replayAvailable: score.replayAvailable,
        coverSrc: resolveCoverSrc(score.cover, { demo: isDemo, thumbnail })
    };
}

export function toResolvedGlobalScore(
    row: GlobalTopScore,
    isDemo: boolean,
    thumbnail: boolean
): SlideResolvedGlobalScore {
    return {
        id: row.scoreId,
        scoreId: row.scoreId,
        beatmapId: row.beatmapId,
        userId: row.userId,
        username: row.username,
        title: row.title,
        artist: row.artist,
        version: row.version,
        creator: row.creator,
        pp: row.pp,
        accuracy: row.accuracy,
        combo: row.combo,
        fullCombo: row.fullCombo,
        rank: row.rank,
        mods: row.mods,
        bpm: row.bpm,
        date: row.date,
        replayAvailable: row.replayAvailable,
        coverSrc: resolveCoverSrc(row.cover, { demo: isDemo, thumbnail }),
        userAvatarSrc: resolveUserAvatarSrc(row.userId, isDemo)
    };
}

export function toResolvedPopularMap(
    map: PopularBeatmapset,
    isDemo: boolean,
    thumbnail: boolean
): SlideResolvedPopularMap {
    return {
        id: map.id,
        beatmapId: map.beatmapId,
        title: map.title,
        artist: map.artist,
        creator: map.creator,
        creatorId: map.creatorId,
        plays: map.plays,
        rankedDate: map.rankedDate,
        coverSrc: resolveCoverSrc(map.cover, { demo: isDemo, thumbnail })
    };
}
