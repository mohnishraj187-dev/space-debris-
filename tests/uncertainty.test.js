const U=require('../uncertainty.js');
function check(ok,label) { if(!ok) throw Error(label); }
const day=86400000, now=Date.now()-3600000;
const rec=(i,id)=>({satnum:id,jdsatepoch:(now+i*day)/day+2440587.5,i});
const residuals=[[1,0,0],[-1,0,0],[0,2,0],[0,-2,0],[0,0,3],[0,0,-3]];
const lib={
  twoline2satrec:(a,b)=>rec(+a,b),
  propagate:(s,t)=>{
    const [x,y,z]=+t>now+s.i*day+1000?residuals[(s.i+6)%6]:[0,0,0];
    return {position:{x:7000+x/1000,y:y/1000,z:z/1000},velocity:{x:0,y:7,z:0}};
  }
};
function object(id) {
  return {norad_id:id, liveOrbit:{satrec:rec(0,id)},
    history:Array.from({length:7},(_,k)=>({time:now+(k-6)*day,a:String(k-6),b:id}))};
}
const first=object('10'),second=object('11'),tca=now+day;
const estimate=U.choose([first,second],tca,{},null,lib);
check(estimate.kind==='TLE estimate','both histories available');
check(Math.abs(estimate.matrices[0][2][2]-3.6)<1e-8,'sample variance');
second.history.shift();
check(U.choose([first,second],tca,{},null,lib).kind==='Demo assumptions','insufficient data');
check(!U.sampleCovariance(Array(6).fill([1,1,1])),'degenerate');
const block=(id,x)=>`OBJECT = OBJECT${id}
OBJECT_DESIGNATOR = 000${id}
REF_FRAME = EME2000
X = ${x} [km]
Y = 0 [km]
Z = 0 [km]
X_DOT = 0 [km/s]
Y_DOT = 7 [km/s]
Z_DOT = 0 [km/s]
CR_R = 4 [m**2]
CT_R = 0
CT_T = 9
CN_R = 0
CN_T = 0
CN_N = 16`;
const file=`CCSDS_CDM_VERS = 1.0
TCA = ${new Date(tca).toISOString()}
COMMENT HBR = 7 [m]
${block(10,7000)}
${block(11,7001)}`;
const report=U.readCDM(file);
const imported=U.choose([second,first],tca,{},report,lib);
check(imported.kind==='Imported CDM' && imported.radius===7 && imported.state.relative_position_m[0]===1000,'reverse order');
check(!U.matches(report,['10','12'],tca) && !U.matches(report,['10','11'],tca+61000),'mismatch');
for(const bad of ['','bad',file.replace('EME2000','ITRF'),file.replace('4 [m**2]','-4 [m**2]')]) {
  let rejected=false;
  try {U.readCDM(bad);} catch {rejected=true;}
  check(rejected,'bad CDM');
}
