import { z } from 'zod';

export const GAME_MODES = ['osu', 'taiko', 'fruits', 'mania'] as const;
export const GameModeSchema = z.enum(GAME_MODES);
export type GameMode = z.infer<typeof GameModeSchema>;

export const GAME_MODE_IDS: Record<GameMode, number> = {
    osu: 0,
    taiko: 1,
    fruits: 2,
    mania: 3
};

export const DETAIL_LEVELS = ['full', 'essential'] as const;
export const DetailLevelSchema = z.enum(DETAIL_LEVELS);
export type DetailLevel = z.infer<typeof DetailLevelSchema>;
