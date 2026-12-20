import { continentRound } from '../core/continent-round.js';

// The UI retains a consistent, savable boundary until all opponents finish.
// A reset/load cancels the draft, including queued messages from a prior game.
export class ContinentRunner {
  cancel() {
    this.worker?.terminate();
    this.worker=null;
    clearTimeout(this.timer);
    this.pending=null;
  }
  run(initial,progress,done,fail) {
    const token=this.pending={};
    const active=()=>this.pending===token;
    // No continental AI/rule reads historical events. Send the complete
    // command stream for IDs, purchase limits and turn resumption.
    const draft={...initial,eventLog:[]};
    const settle=({state,owner,error})=>{
      if (!active()) return;
      if (owner) {progress(owner);return;}
      this.pending=null;
      if (error) { fail(error);return; }
      const events=state.eventLog;
      state.eventLog=initial.eventLog.concat(events);
      done({state,events,ok:true,command:state.commandLog.at(-1)});
    };
    const local=()=>{
      if (!active()) return;
      this.worker?.terminate();
      this.worker=null;
      this.noWorker=true;
      const round=continentRound(draft);
      const slice=()=>{
        if (!active()) return;
        const until=performance.now()+9;
        try {
          do {
            const step=round.next();
            if (step.done) {settle({state:step.value});return;}
            if (step.value) progress(step.value);
          } while (performance.now()<until);
          this.timer=setTimeout(slice,0);
        } catch (error) { settle({error:error.message}); }
      };
      this.timer=setTimeout(slice,0);
    };
    if (this.noWorker || typeof Worker==='undefined') {local();return;}
    try {
      this.worker??=new Worker(new URL('./continent-worker.js',import.meta.url),{type:'module'});
      this.worker.onmessage=({data})=>settle(data);
      this.worker.onerror=e=>{e.preventDefault();local();};
      this.worker.onmessageerror=local;
      this.worker.postMessage(draft);
    } catch { local(); }
  }
}
