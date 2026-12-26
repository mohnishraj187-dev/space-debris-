// All position errors are in metres. Store only public element sets across visits.
const Uncertainty = (() => {
  const day=86400000, minimum=6;
  const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
  const cross=([a,b,c],[d,e,f])=>[b*f-c*e,c*d-a*f,a*e-b*d];
  function unit(a) {
    const n=Math.hypot(...a);
    if (!Number.isFinite(n)||n===0) throw Error('Invalid orbital basis');
    return a.map(x=>x/n);
  }
  function axes(r,v) {
    const R=unit(r), N=unit(cross(r,v));
    return [R,cross(N,R),N];
  }
  function rotate(C,basis) {
    const rows=basis.map((_,i)=>basis.map(v=>v[i]));
    const out=rows.map(()=>[]);
    for(let i=0;i<3;i++) for(let j=0;j<=i;j++)
      out[i][j]=out[j][i]=dot(rows[i],C.map(row=>dot(row,rows[j])));
    return out;
  }
  const vec=p=>[p.x,p.y,p.z];
  const epoch=rec=>Math.round((rec.jdsatepoch-2440587.5)*day);
  function remember(tle,rec) {
    const current={time:epoch(rec),a:tle.tle1,b:tle.tle2};
    const key='orbit-history-v1:'+tle.norad_id;
    try {
      const records=JSON.parse(localStorage.getItem(key)||'[]');
      const list=records.filter(x=>Number.isFinite(x.time)&&x.time>=Date.now()-45*day&&x.time!==current.time);
      list.push(current);
      list.sort((a,b)=>a.time-b.time);
      const recent=list.slice(-64);
      localStorage.setItem(key,JSON.stringify(recent));
      return recent;
    } catch {return [current];}
  }
  function importHistory(text,catalog,lib) {
    const items=new Map(catalog.map(item=>[item.norad_id,item]));
    const lines=text.split(/\r?\n/), additions=new Map();
    const valid=line=>line.length>=69 && /^\d$/.test(line[68]) &&
      [...line.slice(0,68)].reduce((n,c)=>n+(c==='-'?1:Number(c)||0),0)%10===Number(line[68]);
    for(let i=0;i+1<lines.length;i++) {
      const a=lines[i],b=lines[i+1];
      if(!a.startsWith('1 ')||!b.startsWith('2 ')||!valid(a)||!valid(b)) continue;
      const id=String(Number(a.slice(2,7))),item=items.get(id);
      if(!item||a.slice(2,7)!==b.slice(2,7)) continue;
      try {
        const time=epoch(lib.twoline2satrec(a,b));
        if(!Number.isFinite(time)||time<Date.now()-45*day||time>Date.now()||
           time>=epoch(item.liveOrbit.satrec)) continue;
        if(!additions.has(id)) additions.set(id,new Map(item.history.map(x=>[x.time,x])));
        if(!additions.get(id).has(time)) additions.get(id).set(time,{time,a,b});
      } catch { /* Skip malformed pairs. */ }
    }
    for(const [id,sets] of additions) {
      // User imports live in this tab only.
      items.get(id).history=[...sets.values()].sort((a,b)=>a.time-b.time).slice(-64);
    }
    return additions.size;
  }
  function sampleCovariance(samples) {
    if(samples.length<minimum) return null;
    const mean=[0,1,2].map(i=>samples.reduce((s,r)=>s+r[i],0)/samples.length);
    const c=mean.map((a,i)=>mean.map((b,j)=>
      samples.reduce((s,r)=>s+(r[i]-a)*(r[j]-b),0)/(samples.length-1)));
    return positive(c)?c:null;
  }
  function positive(c) {
    const [a,b,d]=c;
    const det=dot(a,cross(b,d));
    return c.flat().every(Number.isFinite)&&a[0]>0&&a[0]*b[1]>a[1]**2&&det>0;
  }
  function estimate(item,tca,lib) {
    const rec=item.liveOrbit.satrec, lead=tca-epoch(rec);
    const records=item.history.filter(x=>x.time<=epoch(rec)&&x.time<=Date.now());
    const samples=[];
    if (lead>0) for(let j=1;j<records.length;j++) {
      const newer=records[j];
      let chosen=null, gap=Infinity;
      for(const older of records.slice(0,j)) {
        const delta=Math.abs(newer.time-older.time-lead);
        if(delta<=lead*.35 && delta<gap) { chosen=older;gap=delta; }
      }
      if(!chosen) continue;
      try {
        const at=x=>{
          const s=lib.twoline2satrec(x.a,x.b);
          if(String(Number(s.satnum))!==item.norad_id||epoch(s)!==x.time) throw Error('History mismatch');
          return lib.propagate(s,new Date(newer.time));
        };
        const a=at(chosen),b=at(newer);
        const r=vec(b.position);
        const diff=vec(a.position).map((x,i)=>(x-r[i])*1000);
        const residual=axes(r,vec(b.velocity)).map(axis=>dot(diff,axis));
        if(residual.every(Number.isFinite)) samples.push(residual);
      } catch { /* Ignore unusable historical predictions. */ }
    }
    const C=sampleCovariance(samples);
    if(!C) return {count:samples.length};
    const atTca=lib.propagate(rec,new Date(tca));
    return {count:samples.length,matrix:rotate(C,axes(vec(atTca.position),vec(atTca.velocity)))};
  }

  // Restricted CCSDS KVN profile. Never combine CDM covariances with TLE geometry.
  function readCDM(text) {
    const header={}, parts=[];
    let block=header;
    for(const line of text.split(/\r?\n/)) {
      const m=line.trim().match(/^(COMMENT HBR|[A-Z_0-9]+)\s*=\s*(.+)$/);
      if(!m) continue;
      const [,k,v]=m;
      if(k==='OBJECT') {block={};parts.push(block);}
      if(k in block && /^(TCA|OBJECT_DESIGNATOR|REF_FRAME|X|Y|Z|[XYZ]_DOT|C[RTN]_[RTN]|COMMENT HBR)$/.test(k))
        throw Error('Ambiguous CDM fields');
      block[k]=v.trim();
    }
    const time=Date.parse((header.TCA||'').replace(/Z$/,'')+'Z');
    if(!header.CCSDS_CDM_VERS||!Number.isFinite(time)||parts.length!==2)
      throw Error('Expected one KVN CDM with UTC TCA and two objects');
    if(!['EME2000','GCRF','TEME'].includes(parts[0].REF_FRAME)||parts[0].REF_FRAME!==parts[1].REF_FRAME)
      throw Error('Both states need the same EME2000, GCRF or TEME frame');
    function number(str,units) {
      const match=(str||'').match(/^([+\-0-9.Ee]+)(?:\s*\[([^\]]+)\])?$/);
      if(!match||!Number.isFinite(Number(match[1]))||(match[2]&&!units.includes(match[2])))
        throw Error('Missing CDM value or unsupported units');
      return Number(match[1]);
    }
    const states=parts.map(o=>{
      if(!/^\d+$/.test(o.OBJECT_DESIGNATOR)||!Number(o.OBJECT_DESIGNATOR)) throw Error('Expected NORAD IDs');
      const r=['X','Y','Z'].map(k=>number(o[k],['km'])*1000);
      const v=['X','Y','Z'].map(k=>number(o[k+'_DOT'],['km/s'])*1000);
      const [rr,tr,tt,nr,nt,nn]=['CR_R','CT_R','CT_T','CN_R','CN_T','CN_N'].map(k=>number(o[k],['m**2','m^2']));
      const C=[[rr,tr,nr],[tr,tt,nt],[nr,nt,nn]];
      if(!positive(C)) throw Error('Invalid CDM covariance');
      return {id:String(Number(o.OBJECT_DESIGNATOR)),r,v,C:rotate(C,axes(r,v))};
    });
    if(states[0].id===states[1].id) throw Error('Duplicate CDM object');
    const radius=header['COMMENT HBR']||header.HBR;
    const hbr=radius?number(radius,['m']):null;
    if(radius&&!(hbr>0)) throw Error('Invalid radius');
    const diff=k=>states[0][k].map((x,i)=>x-states[1][k][i]);
    return {time,ids:states.map(s=>s.id),hbr,matrices:states.map(s=>s.C),
      state:{relative_position_m:diff('r'),relative_velocity_mps:diff('v')}};
  }
  function matches(report,ids,tca) {
    return !!report&&Math.abs(report.time-tca)<=60000&&ids.length===2&&
      report.ids.every(id=>ids.includes(id));
  }
  function choose(pair,tca,state,report,lib) {
    if(matches(report,pair.map(o=>o.norad_id),tca)) {
      const reversed=report.ids[0]!==pair[0].norad_id;
      const stateInOrder=reversed ? Object.fromEntries(Object.entries(report.state).map(([k,v])=>[k,v.map(x=>-x)])) : report.state;
      return {kind:'Imported CDM',state:stateInOrder,matrices:reversed?[...report.matrices].reverse():report.matrices,radius:report.hbr||10,
        detail:'CDM geometry and covariance · '+new Date(report.time).toISOString()+
          ' · miss '+Math.hypot(...report.state.relative_position_m).toFixed(1)+' m · '+
          (report.hbr?'reported radius '+report.hbr+' m':'assumed combined radius 10 m')+
          '. AI rank uses the separate SGP4 prediction.'};
    }
    const estimates=pair.map(item=>estimate(item,tca,lib));
    const counts=estimates.map(e=>e.count).join(' / ');
    if(estimates.every(e=>e.matrix)) return {kind:'TLE estimate',state,matrices:estimates.map(e=>e.matrix),radius:10,
      detail:'TLE comparisons '+counts+' · assumed combined radius 10 m. Prediction scatter only, without independent tracking validation.'};
    const demo=[[10000,0,0],[0,10000,0],[0,0,10000]];
    return {kind:'Demo assumptions',state,matrices:[demo,demo],radius:10,
      detail:'Illustration only · assumed 1σ of 100 m per axis for each object and 10 m combined radius. Usable TLE comparisons '+counts+' (need 6+ per object and full rank).'};
  }
  return {readCDM,importHistory,remember,estimate,matches,choose,sampleCovariance};
})();
if(typeof module!=='undefined') module.exports=Uncertainty;
