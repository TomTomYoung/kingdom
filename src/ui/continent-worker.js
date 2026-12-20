import { continentRound } from '../core/continent-round.js';

self.onmessage=({data})=>{
  try {
    const round=continentRound(data);
    for (;;) {
      const step=round.next();
      if (step.done) {
        self.postMessage({state:step.value});
        return;
      }
      if (step.value) self.postMessage({owner:step.value});
    }
  } catch (error) {
    self.postMessage({error:error.message});
  }
};
