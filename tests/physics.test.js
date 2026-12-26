const {elements,monteCarlo}=require('../physics.js');
const assert = (ok,msg)=>{if(!ok) throw Error(msg)};
const mu=398600.4418;
const circ=elements({x:7000,y:0,z:0},{x:0,y:Math.sqrt(mu/7000),z:0});
assert(Math.abs(circ.a-7000)<1e-7 && circ.argument===null && circ.raan===null,'circular');
const polar=elements({x:0,y:7000,z:0},{x:0,y:0,z:Math.sqrt(1.2*mu/7000)});
assert(Math.abs(polar.e-.2)<1e-9 && polar.raan===90 && polar.inclination===90,'polar');
let seed=123;
const rand=()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296);
const mat=[[50,0,0],[0,50,0],[0,0,50]];
const input={primary_m2:mat,secondary_m2:mat,relative_position_m:[0,0,0],
             relative_velocity_mps:[0,0,8000],combined_radius_m:10};
const m=monteCarlo(input,rand);
assert(Math.abs(m.p-(1-Math.exp(-.5)))<.005,'centered disk');
const rare=monteCarlo({...input,relative_position_m:[1e6,0,0]},rand);
assert(!rare.hits && rare.high>0 && rare.low===0,'zero hits interval');
