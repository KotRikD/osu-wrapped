export function createReleaseAccess(){
 const state={owner:false,authenticated:false,scheduledRelease:false,maintenance:false,seasonClosed:false,generationPaused:false,notice:''};
 function updateSite(status){
  state.maintenance=status.maintenance===true;
  state.seasonClosed=status.seasonClosed===true;
  state.generationPaused=status.generationPaused===true;
  state.notice=typeof status.notice==='string'?status.notice:'';
 }
 return {state,update(status){
  state.owner=status.owner===true;
  state.authenticated=status.authenticated===true;
  state.scheduledRelease=status.scheduledRelease===true;
  updateSite(status);
 },updateSite};
}
const access=createReleaseAccess();
export const releaseAccess=access.state;
export const updateReleaseAccess=status=>access.update(status);
export const updateSiteAccess=status=>access.updateSite(status);
