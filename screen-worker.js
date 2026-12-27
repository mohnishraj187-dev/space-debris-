// One worker per selection. Terminating it cancels the previous search.
importScripts('https://cdn.jsdelivr.net/npm/satellite.js@5.0.0/dist/satellite.min.js', '/encounter.js');
self.onmessage = ({data}) => {
  if (data.mode === "pairs") {
    const result=screenPairs(data.catalog,data.start,data.hours,satellite,
      (done,total)=>self.postMessage({done,total}));
    self.postMessage({result});
    return;
  }
  if (data.mode === 'covariance') {
    try {
      importScripts('/covariance.js');
      const matrices = data.records.map((record,i) => {
        const position = t => {
          const date = new Date(data.start+Math.round(t*1000));
          const r = satellite.propagate(record,date).position;
          return r && [r.x,r.y,r.z];
        };
        const P = propagateUncertainty(position,(data.end-data.start)/1000,data.sigmas[i]);
        return P.slice(0,3).map(row => row.slice(0,3));
      });
      self.postMessage({matrices});
    } catch (e) { self.postMessage({error:e.message}); }
    return;
  }
  const {targetId,catalog,start} = data;
  const target = catalog.find(o => o.norad_id === targetId);
  const cache = new Map();
  const state = (rec, date) => {
    if (rec !== target.liveOrbit.satrec) return satellite.propagate(rec,date);
    const t = +date;
    // Reuse only the target's common 30-second samples across pairs.
    if ((t-start)%30000) return satellite.propagate(rec,date);
    if (!cache.has(t)) cache.set(t,satellite.propagate(rec,date));
    return cache.get(t);
  };
  const result = screenCatalog(target, catalog, start, {propagate:state}, done => {
    if (done%10 === 0) self.postMessage({done});
  });
  self.postMessage({result});
};
