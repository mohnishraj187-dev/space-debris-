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
  const passes = [];
  function examine(left,right) {
    const span = right.t-left.t;
    // Subdivide near passes and intervals with significant relative curvature.
    const change = Math.hypot(...right.v.map((x,i)=>x-left.v[i]));
    const travel = Math.max(left.speed,right.speed)*span/1000;
    if (span>2000 && (Math.min(left.distance,right.distance)<travel ||
        change>0.15*Math.max(left.speed,right.speed,0.001))) {
      const mid = sample(left.t+Math.floor(span/2));
      consider(mid);
      examine(left,mid);
      examine(mid,right);
      return;
    }
    if (left.slope >= 0 || right.slope < 0) return;
    let lo=left.t,hi=right.t;
    while(hi-lo>3) {
      const third=Math.floor((hi-lo)/3);
      const a=sample(lo+third),b=sample(hi-third);
      if(a.distance<=b.distance) hi=b.t;
      else lo=a.t;
    }
    let point=sample(lo);
    for(let t=lo+1;t<=hi;t++) {
      const trial=sample(t);
      if(trial.distance<point.distance) point=trial;
    }
    consider(point);
    if(point.t>start && point.t<end) passes.push(point);
  }
  while (left.t < end) {
    const right = sample(Math.min(end, left.t + step));
    consider(right);
    examine(left,right);
    left=right;
  }
  const describe = point => ({
    utcMs:point.t,distanceKm:point.distance,speedKmS:point.speed,
    relative_position_m:point.r.map(x=>x*1000),
    relative_velocity_mps:point.v.map(x=>x*1000),
    boundary:point.t===start || point.t===end
  });
  return {...describe(best),passes:passes.map(describe)};
}

function screenCatalog(target, catalog, start, sgp4, progress = () => {}) {
  const state = object => t => sgp4.propagate(object.liveOrbit.satrec, new Date(t));
  const seen = new Set([String(target.norad_id)]);
  const encounters = [];
  let nearest = null, screened = 0, failed = 0;
  if (target.norad_id && target.liveOrbit) {
    for (const other of catalog) {
      const id = String(other.norad_id);
      if (!other.liveOrbit || !other.norad_id || seen.has(id)) continue;
      seen.add(id);
      try {
        const {passes,...result} = closestApproach(state(target), state(other), start);
        for(const pass of passes) encounters.push({...pass,id});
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
  encounters.sort((a,b)=>a.distanceKm-b.distanceKm);
  return {nearest, screened, failed, encounters};
}

if (typeof module !== 'undefined') module.exports = {closestApproach, screenCatalog};

// Shared time grid across pairs. Keep refinement samples local to each pass.
function screenPairs(catalog,start,hours,sgp4,progress=()=>{}) {
  if (![6,12,24,48].includes(hours)) throw new RangeError('Invalid hours');
  const duration=hours*3600000;
  const objects=new Map();
  for(const {norad_id,liveOrbit} of catalog) {
    const id=String(norad_id);
    if (!norad_id || !liveOrbit?.satrec || objects.has(id)) continue;
    const grid=[];
    const propagate=t=>sgp4.propagate(liveOrbit.satrec,new Date(t));
    objects.set(id,t=>{
      const index=(t-start)/30000;
      if (!Number.isInteger(index)) return propagate(t);
      return grid[index] ??= propagate(t);
    });
  }
  const ids=[...objects.keys()], total=ids.length*(ids.length-1)/2;
  const rows=[];
  let failed=0,done=0;
  for(let i=0;i<ids.length;i++) {
    for(let j=i+1;j<ids.length;j++) {
      const a=ids[i],b=ids[j];
      try {
        const {utcMs,distanceKm,speedKmS,boundary}=closestApproach(objects.get(a),objects.get(b),start,duration);
        rows.push({a,b,utcMs,distanceKm,speedKmS,boundary});
      } catch { failed++; }
      if (++done%50===0 || done===total) progress(done,total);
    }
  }
  rows.sort((a,b)=>a.distanceKm-b.distanceKm);
  return {rows,failed,total};
}
if (typeof module !== 'undefined') module.exports.screenPairs=screenPairs;
