// Educational orbit stability and transfer comparisons. No telemetry or commands.
const Lifecycle = (() => {
  const mu=398600.4418, earth=6371, day=86400000;
  function median(xs) {
    const sorted=[...xs].sort((a,b)=>a-b), m=sorted.length>>1;
    return sorted.length%2?sorted[m]:(sorted[m-1]+sorted[m])/2;
  }
  function assess(records, now) {
    const distinct=new Map();
    for(const row of records) {
      if(Number.isFinite(row.a) && row.a>earth && row.time<=now && row.time>=now-45*day)
        distinct.set(row.time,row);
    }
    const points=[...distinct.values()].sort((a,b)=>a.time-b.time);
    const n=points.length;
    const span=n?(points[n-1].time-points[0].time)/day:0;
    const base={points,span,score:null,slope:null,scatter:null};
    if(n<6 || span<3) return {...base,status:'Collecting history'};
    if(now-points[n-1].time>3*day) return {...base,status:'Stale history'};
    // Robust slope from all epoch pairs, then median absolute residual.
    const t=points.map(p=>(p.time-points[0].time)/day);
    const slopes=[];
    for(let i=0;i<n;i++) for(let j=0;j<i;j++)
      slopes.push((points[i].a-points[j].a)/(t[i]-t[j]));
    const slope=median(slopes);
    const offsets=points.map((p,i)=>p.a-slope*t[i]);
    const intercept=median(offsets);
    const scatter=median(offsets.map(x=>Math.abs(x-intercept)));
    const departure=Math.abs(offsets[n-1]-intercept);
    const unusual=departure>Math.max(0.5,6*scatter);
    const score=Math.round(100-65*Math.min(1,Math.abs(slope)/0.5)-35*Math.min(1,scatter));
    return {...base,score,slope,scatter,unusual,departure,
      status:unusual?'Check latest epoch':score<50?'Large change':score<80?'Watch trend':'Small change'};
  }

  function fromCatalog(item,now) {
    const rec=item.liveOrbit.satrec;
    const axis=r=>Math.cbrt(mu/(r.no/60)**2);
    const a=axis(rec), e=rec.ecco;
    const records=[];
    for(const row of item.history) {
      try {
        const s=satellite.twoline2satrec(row.a,row.b);
        if(String(+s.satnum)!==item.norad_id) continue;
        records.push({time:Math.round((s.jdsatepoch-2440587.5)*day),a:axis(s)});
      } catch { /* Discard malformed history. */ }
    }
    return {id:item.norad_id,name:item.name,a,e,inc:rec.inclo*180/Math.PI,
      ...assess(records,now)};
  }

  function regime(a,e) {
    if(a*(1+e)-earth<=2000) return 'LEO';
    if(Math.abs(a-42164)<250 && e<0.01) return 'Near GEO';
    return 'Other orbit';
  }

  // Circular reference at the mean semi-major axis. Coplanar, impulsive,
  // inverse-square gravity. Coast is to the opposite apsis, never to impact.
  function simulate({a,e,mode,mass,propellant,isp,thrust,raise}) {
    if(![a,e,mass,propellant,isp,thrust].every(Number.isFinite) ||
       a<=earth || e<0 || e>=1 || mass<=0 || propellant<0 || propellant>=mass ||
       isp<=0 || thrust<=0) throw Error('Check the inputs. Available propellant must be less than wet mass.');
    if(e>0.02) throw Error('This orbit exceeds the circular approximation limit (e > 0.02). Use a dedicated eccentric-orbit model.');
    const speed=Math.sqrt(mu/a);
    let target=null, coast=null, dv1, dv2=0, energy;
    if(mode==='escape') {
      dv1=(Math.SQRT2-1)*speed;
      energy=0;
    } else {
      if(!['raise','retire','lower'].includes(mode)) throw Error('Select a transfer.');
      if(mode==='retire' && regime(a,e)!=='Near GEO') throw Error('The GEO retirement example requires a near-geosynchronous orbit.');
      if(mode==='lower' && regime(a,e)!=='LEO') throw Error('The atmospheric transfer example is limited to low Earth orbit.');
      if(mode==='raise' && !(Number.isFinite(raise)&&raise>0&&raise<=5000)) throw Error('Choose a raise above 0 and up to 5,000 km.');
      target=mode==='lower'?earth+120:mode==='retire'?42164+350:a+raise;
      if(mode==='lower'&&target>=a) throw Error('The reference orbit is already below this target.');
      const transfer=(a+target)/2;
      dv1=Math.sqrt(mu*(2/a-1/transfer))-speed;
      if(mode!=='lower') dv2=Math.sqrt(mu/target)-Math.sqrt(mu*(2/target-1/transfer));
      coast=Math.PI*Math.sqrt(transfer**3/mu);
      energy=-mu/(2*(mode==='lower'?transfer:target));
    }
    const dv=(Math.abs(dv1)+Math.abs(dv2))*1000;
    const ve=isp*9.80665;
    const fuel=-mass*Math.expm1(-dv/ve);
    const impulse=fuel*ve;
    const budget=ve*Math.log(mass/(mass-propellant));
    return {speed,dv1:dv1*1000,dv2:dv2*1000,dv,fuel,impulse,seconds:impulse/thrust,
      budget,coast,target,energy,initialEnergy:-mu/(2*a),period:2*Math.PI*Math.sqrt(a**3/mu)};
  }
  return {assess,fromCatalog,regime,simulate,earth,day};
})();
if(typeof module!=='undefined') module.exports=Lifecycle;
