const {propagateUncertainty} = require('../covariance.js');
const R = 7000, n = Math.sqrt(398600.4418/R**3), period = 2*Math.PI/n;
const path = t => [R*Math.cos(n*t),R*Math.sin(n*t),0];
const sigma = [10,20,30,0.01,0.02,0.03];
function near(a,b,tol=1e-6) {
  if (!(Math.abs(a-b) <= tol*Math.max(1,Math.abs(b)))) throw Error(a+' vs '+b);
}
const start = propagateUncertainty(path,0,sigma);
start.forEach((row,i) => row.forEach((x,j) => near(x,i===j?sigma[i]**2:0)));
const quarter = propagateUncertainty(path,period/4,sigma);
// Cross-track motion is a harmonic oscillator in the circular case.
near(quarter[2][2],(sigma[5]/n)**2);
near(quarter[5][5],(n*sigma[2])**2);
const full = propagateUncertainty(path,period,sigma);
// One revolution: inertial y error = dy - 6 pi dx - 6 pi dvy/n.
near(full[1][1],sigma[1]**2+(6*Math.PI*sigma[0])**2+(6*Math.PI*sigma[4]/n)**2);
near(full[0][1],-6*Math.PI*sigma[0]**2);
const day = propagateUncertainty(path,86400,sigma);
const fine = propagateUncertainty(path,86400,sigma,5);
day.forEach((row,i) => {
  near(row[i],fine[i][i],1e-4);
  row.forEach((x,j) => near(x,day[j][i],0));
});
for (const args of [[path,-1,sigma],[path,1,[1,2]],[path,10,sigma.map(()=>0)],[()=>null,10,sigma]]) {
  let rejected=false;
  try { propagateUncertainty(...args); } catch { rejected=true; }
  if (!rejected) throw Error('Expected invalid input rejection');
}
