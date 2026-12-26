const HealthUI=(()=>{
  const L=Lifecycle, get=id=>document.getElementById(id);
  const source=get('health-source'), search=get('health-search'), form=get('life-form');
  const mode=get('life-mode'),control=get('life-control');
  let records=[],selected=null;
  let lastCheck=0, fetching=false, missions={}, offline=false;
  const utc=t=>new Date(t).toISOString().slice(0,19).replace('T',' ');
  function selectedTelemetry() {
    const out=get('spacecraft-status');
    if (!selected || selected.demo) {out.textContent='';return;}
    const mission=missions[selected.id];
    if (!mission?.readings.length) {
      out.textContent=fetching?'Checking telemetry…':offline?'Telemetry service unavailable.':'No public telemetry connected for this object.';
      return;
    }
    out.textContent='Last snapshot · '+TelemetryView.explain(selected.id,mission.readings).title+
      (offline?' · cached':'')+' · See reception times above. Operational health unknown.';
  }
  function drawTelemetry() {
    const grid=get('telemetry-grid');
    grid.replaceChildren();
    const available=Object.values(missions).filter(m=>m.readings.length).length;
    get('telemetry-status').textContent=offline?'Feed unavailable · check timestamps':available+' spacecraft · latest available readings';
    if(!available) grid.textContent='No recent telemetry available. Automatic retry scheduled.';
    for(const [id,mission] of Object.entries(missions)) {
      if(!mission.readings.length) continue;
      const card=document.createElement('article');
      card.className='table-section';
      const title=document.createElement('div');
      title.className='telemetry-head';
      const name=document.createElement('strong');
      name.textContent=mission.name+' · '+id;
      const link=document.createElement('a');
      link.textContent='SatNOGS ↗';
      link.href=mission.source;
      link.target='_blank';
      link.rel='noopener';
      title.append(name,link);
      const values=document.createElement('div');
      values.className='health-values';
      for(const r of mission.readings) {
        const field=document.createElement('div');
        const label=document.createElement('small'), value=document.createElement('b'), at=document.createElement('small');
        label.textContent=r.label;
        value.textContent=r.value+' '+r.unit;
        at.textContent=utc(r.received);
        if(Date.now()-r.received>86400000) {
          at.style.color='var(--accent-amber)';
          at.textContent+=' · over 24h old';
        }
        field.append(label,value,at);
        values.appendChild(field);
      }
      const focus=document.createElement('button');
      focus.className='btn-action';
      focus.disabled=!records.some(o=>o.id===id);
      focus.textContent=focus.disabled?'Orbit unavailable':'View orbital trend';
      focus.onclick=()=>{
        source.value='catalog';
        search.value=id;
        render();
        get('health-detail').scrollIntoView({block:'center'});
      };
      const more=document.createElement('details');
      const toggle=document.createElement('summary');
      toggle.textContent='All sensor readings & UTC times';
      more.append(toggle,values);
      card.append(title,TelemetryView.summary(id,mission),more,focus);
      grid.appendChild(card);
    }
    TelemetryView.updateAges();
    selectedTelemetry();
  }
  async function loadTelemetry() {
    if(fetching || Date.now()-lastCheck<900000) return;
    fetching=true;
    try {
      const res=await fetch('/api/telemetry',{signal:AbortSignal.timeout(18000)});
      if(!res.ok) throw Error('No telemetry');
      const data=await res.json();
      offline=data.offline;
      if(!offline || !Object.keys(missions).length) missions=data.missions;
    } catch {offline=true}
    finally {fetching=false;lastCheck=Date.now();drawTelemetry()}
  }
  function checkTelemetry() {
    TelemetryView.updateAges();
    if(!document.hidden && get('tab-health').classList.contains('active')) loadTelemetry();
  }
  setInterval(checkTelemetry,30000);
  document.addEventListener('visibilitychange',checkTelemetry);
  const examples=()=>[
    ['A','Drifting LEO',410,-.55],['B','Gradual decline',625,-.18],
    ['C','Stable GEO',35793,.001],['D','Orbit raise',720,.02]
  ].map(([id,name,h,slope])=>{
    const now=Date.now();
    const rows=Array.from({length:12},(_,i)=>({time:now+(i-11)*L.day,
      a:L.earth+h+i*slope+.01*Math.sin(i)+(id==='D'&&i===11?3:0)}));
    return {id,name,a:rows[11].a,e:.0003,inc:id==='C'?.1:51.6,demo:true,...L.assess(rows,now)};
  });
  const fields=rows=>rows.map(([k,v])=>`<div><small>${k}</small><b>${v}</b></div>`).join('');
  const fmt=(value,digits=2)=>value.toLocaleString('en-US',{maximumFractionDigits:digits,minimumFractionDigits:digits});
  function render() {
    const query=search.value.trim().toLowerCase();
    const list=(source.value==='example'?examples():records).filter(o=>
      (o.name+' '+o.id+' '+o.status).toLowerCase().includes(query))
      .sort((a,b)=>(a.score??101)-(b.score??101)||a.name.localeCompare(b.name));
    get('health-count').textContent=`${list.length} ${source.value==='example'?'examples':'satellites'} · ${list.filter(o=>o.score!==null).length} scored`;
    const rows=get('health-rows');
    rows.replaceChildren();
    for(const item of list) {
      const tr=document.createElement('tr');
      tr.className='table-row';
      const badge=item.score===null?'sat':item.score<50?'high':item.score<80?'medium':'low';
      tr.innerHTML=`<td><button type="button" class="btn-action"></button><small></small></td>
        <td><span class="badge badge-${badge}">${item.score??'Unknown'}</span></td>
        <td>${item.slope===null?'—':fmt(item.slope,3)}</td>
        <td>${item.points.length}<small>${fmt(item.span,1)} d</small></td>
        <td>${item.status}</td>`;
      tr.querySelector('button').textContent=item.name;
      tr.querySelector('small').textContent=(item.demo?'Synthetic ':'NORAD ')+item.id;
      tr.onclick=()=>choose(item,tr);
      rows.appendChild(tr);
    }
    if(!list.length) {
      rows.innerHTML='<tr><td colspan="5">No matching satellites.</td></tr>';
      get('health-detail').style.display='none';
      selected=null;
      return;
    }
    let index=list.findIndex(item=>item.id===selected?.id);
    if(index<0) index=0;
    choose(list[index],rows.children[index]);
  }
  function choose(item,tr) {
    if(selected?.id!==item.id) form.reset();
    selected=item;
    selectedTelemetry();
    get('health-detail').style.display='flex';
    for(const row of get('health-rows').children) row.classList.toggle('selected',row===tr);
    get('health-title').replaceChildren();
    const title=document.createElement('h3');
    title.textContent=item.name+' · '+(item.demo?'Synthetic example':'NORAD '+item.id);
    get('health-title').appendChild(title);
    const {a,e,inc,points,span,slope,scatter}=item;
    const region=L.regime(a,e);
    get('health-metrics').innerHTML=fields([
      ['Orbit class',region],['Inclination',fmt(inc)+'°'],
      ['Mean perigee',fmt(a*(1-e)-L.earth,1)+' km'],['Mean apogee',fmt(a*(1+e)-L.earth,1)+' km'],
      ['Axis trend',slope===null?'Unknown':fmt(slope,3)+' km/day'],
      ['Trend scatter',scatter===null?'Unknown':fmt(scatter*1000,1)+' m']
    ]);
    const plot=get('health-plot');
    if(points.length>=2 && span>0) {
      const values=points.map(p=>p.a-L.earth),lo=Math.min(...values),hi=Math.max(...values);
      const xy=points.map((p,i)=>[4+392*(p.time-points[0].time)/(span*L.day),
        64-58*(values[i]-lo)/Math.max(hi-lo,.001)]);
      plot.innerHTML=`<small>Mean axis height · ${fmt(lo,3)}–${fmt(hi,3)} km · ${fmt(span,1)} days</small>
        <svg viewBox="0 0 400 70" preserveAspectRatio="none" role="img" aria-label="Mean axis height over time">
          <polyline fill="none" stroke="#00e5ff" stroke-width="2" points="${xy.map(p=>p.join(',')).join(' ')}"/>
          ${xy.map(([x,y])=>`<circle cx="${x}" cy="${y}" r="2.5" fill="#00e5ff"/>`).join('')}
        </svg>`;
    } else plot.textContent='Waiting for a second element epoch to draw the trend.';
    mode.querySelector('[value=lower]').disabled=region!=='LEO';
    mode.querySelector('[value=retire]').disabled=region!=='Near GEO';
    if(mode.selectedOptions[0].disabled) mode.value='monitor';
    calculate();
  }
  function calculate() {
    if(!selected) return;
    const o=selected, region=L.regime(o.a,o.e);
    const advice=[];
    if(o.score===null) advice.push(o.status==='Stale history'?'Refresh orbital history before evaluating drift.':
      'Unscored · needs six distinct epochs spanning 72 hours. Collection is automatic.');
    else if(o.unusual) advice.push('Latest epoch deviates from the trend. Check for a planned maneuver or tracking change.');
    else if(o.score<80) advice.push('Review the trend against mission plans before inferring decay or failure.');
    else advice.push('Small historical changes. Continue monitoring.');
    if(control.value==='no') advice.push('No onboard maneuver assumed. Review passive evolution and external servicing.');
    else if(control.value==='unknown') advice.push('Confirm control, propulsion and fuel with the operator before considering disposal.');
    else advice.push(region==='LEO'?'If retiring, compare natural decay with lowering perigee. Assess re-entry risk separately.':
      region==='Near GEO'?'If retiring, compare a higher disposal orbit and passivation.':'Request a mission-specific disposal assessment.');
    get('health-advice').textContent=advice.join(' ');
    const passive=['monitor','external'].includes(mode.value);
    get('life-assumptions').hidden=passive;
    get('life-raise').hidden=mode.value!=='raise';
    const output=get('life-results');
    if(passive) {
      output.textContent=mode.value==='external'?
        'External removal requires a separate servicing mission. Its cost and timing depend on the servicing orbit, target attitude and capture method.':
        'No planned burn. A reliable orbital lifetime requires drag, area-to-mass ratio, attitude and atmospheric forecasts. A short trend cannot give a re-entry date.';
      return;
    }
    try {
      const input=Object.fromEntries([...new FormData(form)].map(([k,v])=>[k,v===''?NaN:Number(v)]));
      const plan=L.simulate({...input,a:o.a,e:o.e,mode:mode.value});
      const {speed,coast,target,dv,dv1,dv2,seconds,fuel,impulse,budget}=plan;
      const desc=mode.value==='lower'?'120 km perigee is a geometric target. The time below excludes atmospheric drag and does not predict landing.':
        mode.value==='retire'?'Illustrative target 350 km above nominal GEO. Actual disposal altitude depends on spacecraft properties and long-term perturbations.':
        mode.value==='escape'?'The parabolic escape threshold has zero excess speed at infinity. No finite arrival time. Included for comparison only.':
        'Two burns raise and circularize the reference orbit.';
      const reason=control.value==='no'?'Unavailable without onboard control.':control.value==='unknown'?'Control and fuel unverified.':'Control assumed.';
      output.innerHTML=`<div class="health-callout">${reason} ${dv>budget?'Exceeds the assumed propellant budget.':'Within the assumed ideal Δv budget.'} ${seconds>plan.period*.05?'Long burn relative to orbit. Impulsive results may be unreliable.':''}</div>
        <small style="margin:10px 0">${desc}</small>
        <div class="health-values">${fields([
          ['Required Δv',fmt(dv)+' m/s'],['Available Δv',fmt(budget)+' m/s'],
          ['Reference altitude',fmt(o.a-L.earth,1)+' km'],['Target altitude',target?fmt(target-L.earth,1)+' km':'Escape limit'],
          ['Initial speed',fmt(speed,3)+' km/s'],['After first burn',fmt(speed+dv1/1000,3)+' km/s'],
          ['First Δv',fmt(dv1)+' m/s'],['Second Δv',dv2?fmt(dv2)+' m/s':'None'],
          ['Coast to apsis',coast?fmt(coast/60,1)+' min':'No arrival'],
          ['Total firing time',fmt(seconds,1)+' s'],['Total impulse',fmt(impulse,0)+' N·s'],
          ['Propellant needed',fmt(fuel,2)+' kg'],['Inclination change','0° · coplanar'],
          ['Energy · km²/s²',fmt(plan.initialEnergy)+' → '+fmt(plan.energy)]
        ])}</div>`;
    } catch(e) {output.textContent=e.message}
  }
  source.onchange=()=>{search.value='';render()};
  search.oninput=render;
  form.oninput=calculate;
  form.onchange=calculate;
  form.onsubmit=e=>e.preventDefault();
  return {loadTelemetry,refresh(catalog) {
    const now=Date.now();
    records=catalog.filter(o=>o.type==='SATELLITE').map(o=>L.fromCatalog(o,now));
    render();
    if(lastCheck) drawTelemetry();
  }};
})();
