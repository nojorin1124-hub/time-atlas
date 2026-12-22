/** Reject stale asynchronous reads and older committed document versions. */
export function createSyncGate(){
  let epoch=0,sequence=0,revision=-1;
  return {
    beginRead(){return {epoch,sequence:++sequence}},
    mayApplyRead(token:{epoch:number;sequence:number}){return token.epoch===epoch&&token.sequence===sequence},
    accept(version:number,source:'read'|'snapshot'|'commit'){
      if(version<revision)return false;
      // An equal-revision commit may finish after a newer snapshot; keep the snapshot.
      if(source==='commit'&&version===revision)return false;
      revision=version;epoch++;return true;
    }
  };
}
export const syncVersion=(raw:any):number=>Number.isSafeInteger(raw?._syncRevision)&&raw._syncRevision>=0?raw._syncRevision:0;
