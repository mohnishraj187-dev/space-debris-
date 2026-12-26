// Run with node tests/encounter.test.js
const {closestApproach, screenCatalog} = require('../encounter.js');
function check(ok, name) {
  if (!ok) throw new Error(name);
}
const line = (x, y, vx) => t => ({
  position: {x: x + vx * t / 1000, y, z: 0},
  velocity: {x: vx, y: 0, z: 0}
});
const origin = line(0,0,0);
const pass = line(-24.69, 0.25, 2);
const solve = other => closestApproach(origin, other, 0, 45000);
const result = solve(pass);
check(result.utcMs === 12345 && !result.boundary, 'between samples');
check(result.distanceKm === 0.25 && result.speedKmS === 2, 'units');
check(solve(line(1,0,1)).utcMs === 0, 'receding');
check(solve(line(-50,0,1)).utcMs === 45000, 'partial final step');
check(solve(line(1,0,0)).boundary, 'co-moving');
check(solve(line(-30,0,1)).distanceKm === 0, 'exact crossing');
const object = (norad_id, satrec) => ({norad_id, liveOrbit: {satrec}});
const target = object(1, origin);
const catalog = [target, object('1', origin), {}, object(2, pass),
                 object(3, line(5,0,0)), object(4, () => null)];
const screened = screenCatalog(target, catalog, 0, {propagate: (fn, date) => fn(+date)});
check(screened.screened === 2 && screened.failed === 1, 'coverage');
check(screened.nearest.id === '2', 'nearest valid unique object');
const wave = t => ({position:{x:Math.cos(t/10000),y:1,z:0},
                    velocity:{x:-Math.sin(t/10000)/10,y:0,z:0}});
const multi = closestApproach(origin,wave,0,100000);
check(multi.passes.length===3,'three interior minima');
check(Math.abs(multi.passes[1].utcMs-47124)<=1,'second pass time');
