// Instantaneous TEME state in km and km/s. Two-body osculating quantities.
function elements(position,velocity) {
  const mu=398600.4418;
  const r=[position.x,position.y,position.z], v=[velocity.x,velocity.y,velocity.z];
  const norm=a=>Math.hypot(...a);
  const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
  const cross=([a,b,c],[x,y,z])=>[b*z-c*y,c*x-a*z,a*y-b*x];
  const h=cross(r,v), node=[-h[1],h[0],0], R=norm(r), H=norm(h);
  const energy=dot(v,v)/2-mu/R;
  if (!(energy<0 && H>0 && R>0)) throw Error('Expected a bound orbit');
  const a=-mu/(2*energy);
  const eccentric=cross(v,h).map((x,i)=>x/mu-r[i]/R);
  const e=norm(eccentric);
  const degrees=x=>(x*180/Math.PI+360)%360;
  const angle=(x,y)=>degrees(Math.atan2(dot(cross(x,y),h)/H,dot(x,y)));
  const tilted=norm(node)/H>1e-8;
  return {a,e,energy,period:2*Math.PI*Math.sqrt(a**3/mu),
    perigee:a*(1-e)-6371, apogee:a*(1+e)-6371,
    inclination:degrees(Math.atan2(norm(node),h[2])),
    raan:tilted?degrees(Math.atan2(node[1],node[0])):null,
    argument:tilted&&e>1e-8?angle(node,eccentric):null,
    anomaly:e>1e-8?angle(eccentric,r):null};
}

// Independent 3D sampling check of the short encounter model.
// A hit occurs when the perpendicular distance to the velocity line <= HBR.
function monteCarlo(data,random=Math.random) {
  const C=data.primary_m2.map((row,i)=>row.map((x,j)=>x+data.secondary_m2[i][j]));
  const L=Array.from({length:3},()=>[0,0,0]);
  for(let i=0;i<3;i++) for(let j=0;j<=i;j++) {
    let x=C[i][j];
    for(let k=0;k<j;k++) x-=L[i][k]*L[j][k];
    L[i][j]=i===j?Math.sqrt(x):x/L[j][j];
    if(!Number.isFinite(L[i][j]) || (i===j && !L[i][j])) throw Error('Invalid covariance');
  }
  const [x,y,z]=data.relative_position_m;
  const [u,v,w]=data.relative_velocity_mps;
  const limit=data.combined_radius_m**2*(u*u+v*v+w*w);
  const n=100000;
  let hits=0;
  for(let i=0;i<n;i++) {
    const mag=Math.sqrt(-2*Math.log(1-random())), theta=2*Math.PI*random();
    const a=mag*Math.cos(theta), b=mag*Math.sin(theta);
    const c=Math.sqrt(-2*Math.log(1-random()))*Math.cos(2*Math.PI*random());
    const X=x+L[0][0]*a, Y=y+L[1][0]*a+L[1][1]*b;
    const Z=z+L[2][0]*a+L[2][1]*b+L[2][2]*c;
    if((Y*w-Z*v)**2+(Z*u-X*w)**2+(X*v-Y*u)**2<=limit) hits++;
  }
  const p=hits/n,q=1.96,den=1+q*q/n;
  const center=(p+q*q/(2*n))/den,half=q*Math.sqrt(p*(1-p)/n+q*q/(4*n*n))/den;
  return {hits,n,p,low:hits?center-half:0,high:hits===n?1:center+half};
}

// Vallado SGP4 verification case 00005, six hours past epoch.
function verifySGP4(lib) {
  const rec=lib.twoline2satrec(
    '1 00005U 58002B   00179.78495062  .00000023  00000-0  28098-4 0  4753',
    '2 00005  34.2682 348.7242 1859667 331.7664  19.3264 10.8241915741366513');
  const {position:r,velocity:v}=lib.sgp4(rec,360);
  return Math.hypot(r.x+7154.03120202,r.y+3783.17682504,r.z+3536.19412294)<1e-5 &&
    Math.hypot(v.x-4.741887409,v.y+4.151817765,v.z+2.093935425)<1e-7;
}


// Experimental ranking of reported encounters, never a probability of impact.
function reviewPriority(pass,start,model) {
  if (pass.boundary) return {reason:'Minimum at the search boundary. Extend coverage before interpreting this pass.'};
  const features=[Math.log1p(pass.distanceKm*1000),pass.speedKmS,(pass.utcMs-start)/3600000];
  const names=['Miss distance','Relative speed','Lead time'];
  const outside=features.findIndex((x,i)=>!Number.isFinite(x)||x<model.bounds[i][0]||x>model.bounds[i][1]);
  if (outside>=0) return {reason:names[outside]+' outside training range. Verify the geometry independently.'};
  const raw=features.reduce((sum,x,i)=>sum+x*model.beta[i],0);
  const score=model.cuts.filter(c=>raw>=c).length;
  return {score,band:score>=95?'High':score>=75?'Elevated':'Routine'};
}

function pcLabel(result) {
  if (result.below_floor) return '< 0.0000001%';
  const percent=result.pc*100;
  return (percent<100 && Number(percent.toPrecision(5))===100?'> 99.999%':Number(percent.toPrecision(5))+'%');
}

if(typeof module!=='undefined') module.exports={elements,monteCarlo,verifySGP4,reviewPriority,pcLabel};
