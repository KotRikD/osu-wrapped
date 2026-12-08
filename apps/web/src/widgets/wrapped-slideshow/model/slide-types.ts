import type {
    GlobalPlayerLeader,
    PopularGenreRankingRow,
    PopularMapperLeader
} from '@/entities/global-stats';
import type { AudioSlideMeta } from '@/shared/audio';
import type {
    ArtistSummary,
    FavoriteMod,
    GameMode,
    GlobalStatsResponse,
    GlobalTopScore,
    MapperCreditSummary,
    ModRankingRow,
    PopularBeatmapset,
    SkillsetSummary,
    TopScoreEntry,
    WrappedReview
} from '@osu-wrapped/contracts';
import type { BeatmapAverageRowDisplay } from '@osu-wrapped/domain';

export type SlideTheme = 'pink' | 'lime' | 'lavender' | 'night' | 'global';

export interface QuizChoiceItem {
    name: string;
    count: number;
}

export interface QuizSlideData {
    kind: 'mapper' | 'artist';
    options: QuizChoiceItem[];
    topCount: number;
    tied: boolean;
}

export interface SlideResolvedScore extends Omit<TopScoreEntry, 'cover' | 'previewUrl'> {
    coverSrc: string;
}

export interface SlideResolvedComboScore {
    id: string | number;
    title: string;
    artist: string;
    version: string;
    creator: string;
    coverSrc: string;
}

export interface SlideResolvedMapper extends MapperCreditSummary {
    avatarSrc: string;
}

export interface SlideResolvedArtist extends Pick<ArtistSummary, 'name' | 'count'> {
    primarySrc: string;
    fallbackSrc: string;
}

export interface SlideResolvedGlobalScore extends Omit<GlobalTopScore, 'cover' | 'previewUrl'> {
    id: number;
    coverSrc: string;
    userAvatarSrc: string;
}

export interface SlideResolvedPopularMap extends Omit<
    PopularBeatmapset,
    'cover' | 'previewUrl' | 'genreId'
> {
    coverSrc: string;
}

export interface SlideResolvedMapping {
    created: number;
    ranked: number;
    totalPlays: number | null;
    genreCount: number;
    showcase: {
        id: number;
        title: string;
        artist: string;
        creator: string;
        plays: number;
        coverSrc: string;
    } | null;
}

interface SlideBase extends AudioSlideMeta {
    id: string;
    theme: SlideTheme;
    layout: string;
    eyebrow: string;
    title: string;
    note: string;
    duration: number;
    preview: string | null;
    artwork: string;
    syncToPreview?: boolean;
    beatBpm?: number;
    tallySound?: boolean;
    countImpact?: boolean;
    hasQuiz?: boolean;
}

export type SlideDefinition =
    | (SlideBase & { kind: 'opening'; username: string; userAvatarSrc: string })
    | (SlideBase & {
          kind: 'playcount';
          playcount: number | null;
          peakMonth: number | null;
          peakCount: number | null;
      })
    | (SlideBase & {
          kind: 'flow';
          accuracy: number | null;
          combo: number | null;
          favoriteMod: FavoriteMod | null;
          comboScore: SlideResolvedComboScore | null;
          demo: boolean;
      })
    | (SlideBase & {
          kind: 'beatmap-averages';
          totalScores: number;
          essentialsOnly: boolean;
          rows: BeatmapAverageRowDisplay[];
      })
    | (SlideBase & { kind: 'skillsets'; skillsetData: SkillsetSummary; mode: GameMode })
    | (SlideBase & { kind: 'personal-mods'; rows: ModRankingRow[] })
    | (SlideBase & {
          kind: 'recognition';
          medals: number | null;
          replayViews: number | null;
          rarestMedal: WrappedReview['rarestMedal'];
          rarestMedalStatus: WrappedReview['rarestMedalStatus'];
          medalImgSrc: string;
          demo: boolean;
      })
    | (SlideBase & { kind: 'top-play'; score: SlideResolvedScore | null })
    | (SlideBase & { kind: 'plays'; scores: SlideResolvedScore[]; demo: boolean })
    | (SlideBase & { kind: 'quiz'; quiz: QuizSlideData })
    | (SlideBase & { kind: 'mappers'; rows: SlideResolvedMapper[] })
    | (SlideBase & { kind: 'artists'; rows: SlideResolvedArtist[] })
    | (SlideBase & {
          kind: 'club';
          club: WrappedReview['club'];
          clubCommunity: WrappedReview['clubCommunity'];
          demo: boolean;
      })
    | (SlideBase & { kind: 'mapping'; mapping: SlideResolvedMapping; demo: boolean })
    | (SlideBase & { kind: 'global-intro' })
    | (SlideBase & {
          kind: 'global-community';
          variant: 'accounts' | 'plays' | 'ranked-sets';
          rankedSets: number | null;
      })
    | (SlideBase & { kind: 'global-peak' })
    | (SlideBase & { kind: 'global-score'; score: SlideResolvedGlobalScore | null })
    | (SlideBase & {
          kind: 'global-plays';
          scores: SlideResolvedGlobalScore[];
          available: boolean;
      })
    | (SlideBase & {
          kind: 'global-mods';
          mods: Array<{
              mod: string;
              count: number;
              total: number;
              percentage: number;
              rank: number;
          }>;
      })
    | (SlideBase & {
          kind: 'global-players';
          leaders: Array<GlobalPlayerLeader & { avatarSrc: string }>;
          available: boolean;
      })
    | (SlideBase & {
          kind: 'global-highlight';
          map: SlideResolvedPopularMap | null;
          mode: GameMode;
      })
    | (SlideBase & {
          kind: 'global-popular';
          maps: SlideResolvedPopularMap[];
          mode: GameMode;
          available: boolean;
      })
    | (SlideBase & {
          kind: 'global-popular-mappers';
          leaders: Array<PopularMapperLeader & { avatarSrc: string }>;
      })
    | (SlideBase & {
          kind: 'global-genres';
          genres: PopularGenreRankingRow[];
          mode: GameMode;
          available: boolean;
      })
    | (SlideBase & {
          kind: 'global-mappers';
          ranking: GlobalStatsResponse['rankedMappers'] | null;
          avatars: Record<number, string>;
      })
    | (SlideBase & { kind: 'final'; mappingOnly: boolean });

const SINGLE_IMAGE_PICKERS: Partial<Record<SlideDefinition['kind'], (slide: never) => string[]>> = {
    opening: (s: Extract<SlideDefinition, { kind: 'opening' }>) =>
        s.userAvatarSrc ? [s.userAvatarSrc] : [],
    flow: (s: Extract<SlideDefinition, { kind: 'flow' }>) =>
        s.comboScore?.coverSrc ? [s.comboScore.coverSrc] : [],
    recognition: (s: Extract<SlideDefinition, { kind: 'recognition' }>) =>
        s.medalImgSrc ? [s.medalImgSrc] : [],
    mapping: (s: Extract<SlideDefinition, { kind: 'mapping' }>) =>
        s.mapping.showcase?.coverSrc ? [s.mapping.showcase.coverSrc] : [],
    'global-peak': () => ['/images/ohnepixel-peak-thumbnail.jpg'],
    'global-highlight': (s: Extract<SlideDefinition, { kind: 'global-highlight' }>) =>
        s.map?.coverSrc ? [s.map.coverSrc] : [],
    'global-score': (s: Extract<SlideDefinition, { kind: 'global-score' }>) => {
        const urls: string[] = [];
        if (s.score?.coverSrc) urls.push(s.score.coverSrc);
        if (s.score?.userAvatarSrc) urls.push(s.score.userAvatarSrc);
        return urls;
    }
};

function collectSingleImageUrls(slide: SlideDefinition): string[] {
    const picker = SINGLE_IMAGE_PICKERS[slide.kind];
    return picker ? picker(slide as never) : [];
}

function collectListImageUrls(slide: SlideDefinition): string[] {
    if (slide.kind === 'plays' || slide.kind === 'global-plays') {
        return slide.scores.map((s) => s.coverSrc).filter(Boolean);
    }
    if (slide.kind === 'mappers') return slide.rows.map((r) => r.avatarSrc).filter(Boolean);
    if (slide.kind === 'artists') return slide.rows.map((r) => r.primarySrc).filter(Boolean);
    if (slide.kind === 'global-players' || slide.kind === 'global-popular-mappers') {
        return slide.leaders.map((l) => l.avatarSrc).filter(Boolean);
    }
    if (slide.kind === 'global-popular') return slide.maps.map((m) => m.coverSrc).filter(Boolean);
    if (slide.kind === 'global-mappers') return Object.values(slide.avatars).filter(Boolean);
    return [];
}

/** Collect unique pre-loadable image URLs belonging to a slide for `createSlideImagePool`. */
export function slideImageUrls(slide: SlideDefinition): string[] {
    const urls = [slide.artwork, ...collectSingleImageUrls(slide), ...collectListImageUrls(slide)];
    return [...new Set(urls.filter(Boolean))];
}
