// Both state functions must return TEME position (km) and velocity (km/s)
// at the same UTC millisecond. Never use scaled Three.js coordinates.
function closestApproach(first, second, start, duration = 86400000, step = 30000) {
  if (![start, duration, step].every(Number.isSafeInteger) || duration <= 0 || step <= 0)
    throw new RangeError('Invalid screening window');

  function sample(t) {
    const a = first(t), b = second(t);
    const difference = key => ['x','y','z'].map(axis => {
      const x = a?.[key]?.[axis], y = b?.[key]?.[axis];
      if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('Invalid state');
      return x - y;
    });
    const r = difference('position'), v = difference('velocity');
    return {t, r, v, distance: Math.hypot(...r), speed: Math.hypot(...v),
            slope: r.reduce((sum, x, i) => sum + x * v[i], 0)};
  }

  // d(|r|²)/dt = 2 r·v. Bracket closing-to-opening transitions,
  // then minimize actual propagated distance, including window boundaries.
  const end = start + duration;
  let left = sample(start), best = left;
  function consider(point) {
    if (point.distance < best.distance) best = point;
  }
  while (left.t < end) {
    const right = sample(Math.min(end, left.t + step));
    consider(right);
    if (left.slope < 0 && right.slope >= 0) {
      let lo = left.t, hi = right.t;
      while (hi - lo > 3) {
        const third = Math.floor((hi - lo) / 3);
        const a = sample(lo + third), b = sample(hi - third);
        if (a.distance <= b.distance) hi = b.t;
        else lo = a.t;
      }
      for (let t = lo; t <= hi; t++) consider(sample(t));
    }
    left = right;
  }
  return {utcMs: best.t, distanceKm: best.distance, speedKmS: best.speed,
          relative_position_m: best.r.map(x => x * 1000),
          relative_velocity_mps: best.v.map(x => x * 1000),
          boundary: best.t === start || best.t === end};
}

function screenCatalog(target, catalog, start, sgp4, progress = () => {}) {
  const state = object => t => sgp4.propagate(object.liveOrbit.satrec, new Date(t));
  const seen = new Set([String(target.norad_id)]);
  let nearest = null, screened = 0, failed = 0;
  if (target.norad_id && target.liveOrbit) {
    for (const other of catalog) {
      const id = String(other.norad_id);
      if (!other.liveOrbit || !other.norad_id || seen.has(id)) continue;
      seen.add(id);
      try {
        const result = closestApproach(state(target), state(other), start);
        screened++;
        if (!nearest || result.distanceKm < nearest.distanceKm)
          nearest = {...result, id};
      } catch (error) {
        failed++;
        console.warn('Skipped orbit pair', id, error);
      }
      progress(screened + failed);
    }
  }
  return {nearest, screened, failed};
}

if (typeof module !== 'undefined') module.exports = {closestApproach, screenCatalog};
