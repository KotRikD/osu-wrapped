import {
    CLUBS,
    CLUB_COLORS,
    CLUB_LEGEND_ORDER,
    CLUB_ORDER,
    CLUB_RULES_VERSION,
    CLUB_SIGNALS,
    type ClubDefinition,
    type ClubId,
    MAPPING_CLUBS,
    MAPPING_CLUB_RULES_VERSION,
    type MappingClubDefinition,
    type ReadyMappingStats,
    assignMappingClub,
    mappingClubArtwork,
    mappingClubMatches
} from '@osu-wrapped/domain';

export {
    CLUBS,
    CLUB_COLORS,
    CLUB_LEGEND_ORDER,
    CLUB_ORDER,
    CLUB_RULES_VERSION,
    CLUB_SIGNALS,
    MAPPING_CLUBS,
    MAPPING_CLUB_RULES_VERSION,
    assignMappingClub,
    mappingClubArtwork,
    mappingClubMatches,
    type ClubDefinition,
    type ClubId,
    type MappingClubDefinition,
    type ReadyMappingStats
};

/** Look up a playstyle club definition safely by ID. */
export function getClubDefinition(id: string | null | undefined): ClubDefinition | null {
    if (!id || !Object.hasOwn(CLUBS, id)) {
        return null;
    }
    return CLUBS[id as ClubId];
}

/** Build the CSS color token class for a playstyle club ID. */
export function clubClassName(id: string | null | undefined): string {
    return id && Object.hasOwn(CLUBS, id) ? `club-${id}` : '';
}
