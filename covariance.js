// First-order point-mass gravity gradient along a supplied nominal path.
// Position samples in km. State errors in metres and metres/second.
// Integrate B = Phi diag(sigma) so P = B B^T stays positive semidefinite.
function propagateUncertainty(positionAt, seconds, sigma, maxStep = 10) {
  if (!Number.isFinite(seconds) || seconds < 0 || seconds > 86400 ||
      !Number.isFinite(maxStep) || maxStep < 1 || maxStep > 30)
    throw new RangeError('Invalid propagation interval or step');
  if (!Array.isArray(sigma) || sigma.length !== 6 ||
      !sigma.every(x => Number.isFinite(x) && x > 0))
    throw new RangeError('Enter six positive standard deviations per object');

  const B = new Float64Array(36);
  for (let i=0; i<6; i++) B[7*i] = sigma[i];
  const count = Math.ceil(seconds/maxStep);
  const dt = count ? seconds/count : 0;
  const stages = Array.from({length:4}, () => new Float64Array(36));
  const tmp = new Float64Array(36);

  function gradient(t) {
    const r = positionAt(t);
    if (!r || r.length !== 3 || !r.every(Number.isFinite))
      throw new Error('Missing trajectory sample');
    const radius = Math.hypot(...r);
    if (radius < 6356) throw new Error('Invalid orbital radius');
    const k = 398600.4418 / radius**3;
    return r.map((x,i) => r.map((y,j) => k*(3*x*y/(radius*radius) - Number(i===j))));
  }

  // dB/dt = [0 I; gravityGradient 0] B
  function stage(G, offset, prev, out) {
    for (let i=0; i<36; i++) tmp[i] = B[i] + offset*prev[i];
    for (let i=0; i<3; i++) {
      for (let j=0; j<6; j++) {
        const n = i*6+j;
        out[n] = tmp[n+18];
        out[n+18] = G[i][0]*tmp[j]+G[i][1]*tmp[j+6]+G[i][2]*tmp[j+12];
      }
    }
  }

  const [a,b,c,d] = stages;
  let left = count && gradient(0);
  for (let i=0; i<count; i++) {
    const mid = gradient((i+0.5)*dt), right = gradient((i+1)*dt);
    stage(left,0,B,a);
    stage(mid,dt/2,a,b);
    stage(mid,dt/2,b,c);
    stage(right,dt,c,d);
    for (let j=0; j<36; j++) B[j] += dt*(a[j]+2*b[j]+2*c[j]+d[j])/6;
    left = right;
  }
  const P = Array.from({length:6}, () => Array(6));
  for (let i=0; i<6; i++) {
    for (let j=0; j<=i; j++) {
      let sum = 0;
      for (let k=0; k<6; k++) sum += B[6*i+k]*B[6*j+k];
      if (!Number.isFinite(sum)) throw new Error('Covariance overflow');
      P[i][j] = P[j][i] = sum;
    }
  }
  return P;
}
if (typeof module !== 'undefined') module.exports = {propagateUncertainty};
