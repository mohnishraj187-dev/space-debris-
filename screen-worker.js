// One worker per selection. Terminating it cancels the previous search.
importScripts('https://cdn.jsdelivr.net/npm/satellite.js@5.0.0/dist/satellite.min.js', '/encounter.js');
self.onmessage = ({data: {targetId, catalog, start}}) => {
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
