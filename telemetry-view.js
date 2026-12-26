const TelemetryView=(()=>{
  const format=n=>String(+n.toFixed(3));
  const median=xs=>{
    const a=[...xs].sort((x,y)=>x-y), n=a.length;
    return (a[Math.floor(n/2)]+a[Math.floor((n-1)/2)])/2;
  };
  function unusual(r) {
    const prior=(r.history||[]).slice(0,-1).map(p=>p[1]);
    if(prior.length<8) return false;
    const center=median(prior);
    const spread=median(prior.map(x=>Math.abs(x-center)));
    return Math.abs(r.value-center)>Math.max(6*spread,{'°C':3,V:.1,mA:25}[r.unit]);
  }
  const stamp=ms=>new Date(ms).toISOString().slice(0,19).replace('T',' ');
  function age(ms,now) {
    const minutes=Math.floor((now-ms)/60000);
    if(minutes<0) return 'Check clock';
    if(minutes<1) return 'Just received';
    if(minutes<60) return minutes+' min ago';
    if(minutes<1440) return Math.floor(minutes/60)+' h '+minutes%60+' min ago';
    return Math.floor(minutes/1440)+' d ago';
  }
  function explain(id,readings,now=Date.now()) {
    const find=label=>readings.find(x=>x.label===label);
    const voltage=readings.find(r=>r.unit==='V');
    const temp=find('Battery temperature')||find('Radio TMP75')||find('Radio DS600');
    const incoming=find('Charge current')||find('Current in');
    const outgoing=find('Discharge current')||find('Current out');
    const latest=Math.max(...readings.map(x=>x.received));
    let title='Charge direction unknown', detail='A single current reading cannot tell us whether the battery was charging.';
    let time=latest;
    if(incoming && outgoing && incoming.received===outgoing.received) {
      time=incoming.received;
      const delta=incoming.value-outgoing.value;
      if(id==='60237') {
        title=delta>0?'Battery gaining charge':delta<0?'Battery supplying power':'Balanced battery current';
        detail=delta===0?'Charge and discharge currents were equal.':
          `About ${format(Math.abs(delta))} mA net ${delta>0?'into':'out of'} the battery.`;
        if(voltage && voltage.received===time && voltage.value>0)
          detail+=` Estimated net battery power was ${format(Math.abs(delta)*voltage.value/1000)} W.`;
      } else {
        title=delta>0?'More current in than out':delta<0?'More current out than in':'Balanced input and output';
        detail=`The power unit reported ${format(incoming.value)} mA in and ${format(outgoing.value)} mA out. This alone cannot confirm battery charging.`;
      }
    } else if(incoming||outgoing) {
      detail='A matching pair of current readings is missing. Wait for the next transmission.';
    } else if(id==='57175') {
      detail='The radio sensors measure the radio, not the battery. The cell reading alone cannot confirm charging.';
    }
    const flags=readings.filter(unusual).map(x=>x.label);
    const stale=now-time>86400000;
    const advice=stale?'Older than 24 hours. Wait for a newer transmission.':
      flags.length?'Unusual change in '+flags.join(', ')+'. Check the next pass before drawing conclusions.':
      id==='60237'?'Compare several passes. Discharge can be part of normal operation.':
      'Compare readings over several passes before judging a change.';
    return {title,detail,advice,stale,flags,time,latest,voltage,temp};
  }
  function node(tag,cls,text) {
    const el=document.createElement(tag);
    el.className=cls;
    el.textContent=text;
    return el;
  }
  function chart(mission) {
    const block=node('div','sensor-chart','');
    const select=node('select','select-filter','');
    select.setAttribute('aria-label',mission.name+' sensor history');
    mission.readings.forEach((r,i)=>select.add(new Option(r.label,i)));
    const plot=node('div','','');
    const show=()=>{
      const r=mission.readings[select.selectedIndex], data=r.history||[];
      plot.replaceChildren();
      if(data.length<2) {plot.textContent='Waiting for more readings.';return}
      const first=data[0][0], last=data.at(-1)[0];
      const values=data.map(x=>x[1]), lo=Math.min(...values),hi=Math.max(...values);
      const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
      svg.setAttribute('viewBox','0 0 320 64');
      svg.setAttribute('role','img');
      svg.setAttribute('aria-label',r.label+' from '+stamp(first)+' to '+stamp(last)+' UTC');
      const points=data.map(([t,v])=>[5+310*(t-first)/(last-first||1),hi===lo?32:57-50*(v-lo)/(hi-lo)]);
      points.forEach(([x,y],i)=>{
        if(i && data[i][0]-data[i-1][0]<=3600000) {
          const line=document.createElementNS(svg.namespaceURI,'line');
          const [a,b]=points[i-1];
          for(const [k,v] of Object.entries({x1:a,y1:b,x2:x,y2:y,stroke:'#00aec5','stroke-width':1.5})) line.setAttribute(k,v);
          svg.append(line);
        }
        const dot=document.createElementNS(svg.namespaceURI,'circle');
        dot.setAttribute('cx',x); dot.setAttribute('cy',y);
        dot.setAttribute('r',i===data.length-1?3.5:2.1);
        dot.setAttribute('fill',i===data.length-1?'#fff':'#00e5ff');
        const tip=document.createElementNS(svg.namespaceURI,'title');
        tip.textContent=stamp(data[i][0])+' UTC · '+data[i][1]+' '+r.unit;
        dot.append(tip);
        svg.append(dot);
      });
      const range=lo===hi?lo:lo+' – '+hi;
      plot.append(svg,node('small','',data.length+' readings · '+range+' '+r.unit),
        node('small','',stamp(first).slice(5,16)+' → '+stamp(last).slice(5,16)+' UTC'));
    };
    select.onchange=show;
    block.append(select,plot);
    show();
    return block;
  }
  function summary(id,mission) {
    const info=explain(id,mission.readings);
    const block=node('div','sensor-summary','');
    const time=node('small','sensor-age','');
    time.dataset.time=info.time;
    time.title=stamp(info.time)+' UTC';
    const title=node('strong','sensor-title',info.title);
    const numbers=node('div','health-values','');
    for(const r of [info.voltage,info.temp].filter(Boolean)) {
      const field=node('div','','');
      const name=r.unit==='°C' && r.label.startsWith('Radio')?'Radio temperature':r.label;
      field.append(node('small','',name),node('b','',format(r.value)+' '+r.unit));
      if(r.received!==info.time) field.append(node('small','',stamp(r.received).slice(5,16)+' UTC'));
      numbers.append(field);
    }
    const latest=node('small','sensor-latest','');
    latest.dataset.time=info.latest;
    block.append(time,title,node('p','',info.detail),numbers,
      node('p','sensor-note'+(info.stale||info.flags.length?' caution':''),info.advice),
      chart(mission),latest);
    return block;
  }
  function updateAges() {
    document.querySelectorAll('#telemetry-grid [data-time]').forEach(el=>{
      const now=Date.now(),t=Number(el.dataset.time);
      el.textContent=(el.classList.contains('sensor-age')?'Snapshot · ':'Latest reading · ')+age(t,now);
      el.style.color=now-t>86400000?'var(--accent-amber)':'';
    });
  }
  return {summary,updateAges,explain,unusual};
})();
if(typeof module!=='undefined') module.exports=TelemetryView;
