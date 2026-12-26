const L=require('../lifecycle.js');
function check(condition,label) {if(!condition) throw Error(label)}
const d=L.day;
const rows=Array.from({length:8},(_,i)=>({time:i*d,a:7000-i*.25}));
const result=L.assess(rows,7*d);
check(result.slope===-.25&&result.score===68,'decline');
check(L.assess(rows.slice(0,5),7*d).score===null,'too few');
check(L.assess(rows,11*d).score===null,'stale');
check(L.assess([...rows,rows[0]],7*d).points.length===8,'duplicate epoch');
check(L.assess([...rows,{time:8*d,a:7005}],8*d).unusual,'jump');
const cfg={a:7000,e:0,mode:'raise',raise:1000,mass:1000,propellant:200,isp:300,thrust:500};
const up=L.simulate(cfg);
check(Math.abs(up.dv-486.8245)<.01 && up.dv1>0 && up.dv2>0,'Hohmann');
check(Math.abs(up.impulse-up.seconds*500)<1e-6,'impulse');
check(Math.abs(300*9.80665*Math.log(1000/(1000-up.fuel))-up.dv)<1e-7,'rocket equation');
const down=L.simulate({...cfg,mode:'lower'});
check(down.dv1<0&&down.dv2===0&&down.target===6491,'lower');
const esc=L.simulate({...cfg,mode:'escape'});
check(esc.energy===0&&esc.coast===null&&esc.dv>esc.budget,'escape');
check(L.simulate({...cfg,a:42164,mode:'retire'}).target===42514,'retirement');
for(const change of [{mode:'retire'},{e:.3},{mass:200},{isp:0},{raise:0}]) {
  let rejected=false;
  try {L.simulate({...cfg,...change})}catch {rejected=true}
  check(rejected,'invalid inputs');
}
