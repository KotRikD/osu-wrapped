'use client';

import { type ReleaseStatus, mergeSiteSettingsIntoRelease } from '@/entities/site-settings';
import { BeatmapViewerDialog } from '@/features/beatmap-viewer';
import { ClubLegendModal, MappingLegendModal } from '@/features/club-legend';
import { SelectedMapsModal } from '@/features/favorite-score-maps';
import { ModBreakdownModal } from '@/features/mod-breakdown';
import { ReplayViewerDialog } from '@/features/replay-viewer';
import type { RecapLayout } from '@/shared/config';
import { AdminPanel } from '@/widgets/admin-panel';
import { CreditsModal } from '@/widgets/credits-modal';
import { RecapModal } from '@/widgets/recap-modal';
import { WrappedSlideshow } from '@/widgets/wrapped-slideshow';
import type { GlobalStatsResponse, WrappedReview } from '@osu-wrapped/contracts';
import type { ActiveModal } from '../model/modal-state';

export type RecapOverlayMode = 'download' | 'share';

export interface WrappedModalsProps {
    release: ReleaseStatus | null;
    activeReview: WrappedReview | null;
    activeGlobal: GlobalStatsResponse | null;
    mode: WrappedReview['mode'];
    activeModal: ActiveModal | null;
    experienceOpen: boolean;
    recapModalMode: RecapOverlayMode | null;
    recapInitialLayout: RecapLayout;
    onCloseModal: () => void;
    onCloseExperience: () => void;
    onOpenRecapFromExperience: (mode: RecapOverlayMode, layout: RecapLayout) => void;
    onExploreNumbersFromExperience: () => void;
    onCloseRecap: () => void;
    onUpdateRelease: (updater: (prev: ReleaseStatus | null) => ReleaseStatus | null) => void;
}

/** Aggregated modal layer for HomePageView including WrappedSlideshow and RecapModal. */
export function WrappedModals(props: WrappedModalsProps) {
    const { release, activeReview, activeGlobal, mode, activeModal, onCloseModal } = props;

    return (
        <>
            <CreditsModal open={activeModal?.kind === 'credits'} onClose={onCloseModal} />
            <AdminPanel
                open={activeModal?.kind === 'admin'}
                owner={Boolean(release?.owner)}
                scheduledRelease={Boolean(release?.scheduledRelease)}
                onClose={onCloseModal}
                onSiteSettingsUpdated={(settings) =>
                    props.onUpdateRelease((prev) =>
                        mergeSiteSettingsIntoRelease(prev, {
                            ...settings,
                            notice: settings.noticeEnabled ? settings.message : ''
                        })
                    )
                }
                onReleaseUpdated={(next) =>
                    props.onUpdateRelease((prev) =>
                        prev
                            ? {
                                  ...prev,
                                  ...next,
                                  allowed:
                                      prev.maintenance || prev.seasonClosed
                                          ? prev.owner
                                          : next.publicAccess || prev.admin
                              }
                            : null
                    )
                }
            />
            <ClubLegendModal
                open={activeModal?.kind === 'club-legend'}
                onClose={onCloseModal}
                club={activeReview?.club ?? null}
                clubCommunity={activeReview?.clubCommunity}
                demo={Boolean(activeReview?.demo)}
            />
            <MappingLegendModal
                open={activeModal?.kind === 'mapping-legend'}
                onClose={onCloseModal}
                mapping={activeReview?.mapping}
            />
            <ModBreakdownModal
                open={activeModal?.kind === 'mod-breakdown'}
                onClose={onCloseModal}
                modUsage={activeReview?.modUsage ?? []}
            />
            <SelectedMapsModal
                selection={activeModal?.kind === 'selected-maps' ? activeModal.selection : null}
                mode={activeReview?.mode ?? mode}
                demo={Boolean(activeReview?.demo)}
                onClose={onCloseModal}
            />
            <ReplayViewerDialog
                target={activeModal?.kind === 'replay' ? activeModal.target : null}
                onClose={onCloseModal}
            />
            <BeatmapViewerDialog
                target={activeModal?.kind === 'beatmap' ? activeModal.target : null}
                onClose={onCloseModal}
            />

            {activeReview && props.experienceOpen ? (
                <WrappedSlideshow
                    open={props.experienceOpen}
                    review={activeReview}
                    globalStats={activeGlobal}
                    externalOverlayMode={props.recapModalMode}
                    onClose={props.onCloseExperience}
                    onOpenRecap={props.onOpenRecapFromExperience}
                    onExploreNumbers={props.onExploreNumbersFromExperience}
                />
            ) : null}

            {activeReview && props.recapModalMode !== null ? (
                <RecapModal
                    open
                    mode={props.recapModalMode}
                    review={activeReview}
                    initialLayout={props.recapInitialLayout}
                    onClose={props.onCloseRecap}
                />
            ) : null}
        </>
    );
}
