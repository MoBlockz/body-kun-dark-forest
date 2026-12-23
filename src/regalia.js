import { MeshBuilder, loftShell, addCleanSphere, addCapsule } from './sculpt.js';
import { TAU, lerp } from './math.js';

const frame = () => ({right:[1,0,0], up:[0,1,0], fwd:[0,0,1]});
function band(mesh,y,h,x,z,mat,slope=0) {
  loftShell(mesh,{rings:6,segs:40,frame,matId:mat,
    center:v=>[0,y+h*v,0],
    radius:(a,v)=>[x+.002*Math.sin(Math.PI*v),z+.002*Math.sin(Math.PI*v)],
    sculpt:([x,y,z],a)=>[x,y+slope*Math.cos(a),z],
    bottomRim:{bevel:.001,depth:.002,inset:.004,capMat:mat},
    topRim:{bevel:.001,depth:.002,inset:.004,capMat:mat}});
}

function hair(witch) {
  const m=new MeshBuilder(witch?'frost_locks':'raven_locks');
  const mat=witch?6:4;
  if(!witch) addCleanSphere(m,[0,.133,-.01],.098,32,18,4,.9,[1.03,.91,1.12]);
  for(let i=0;i<34;i++){
    const a=i*TAU/34, front=Math.cos(a), side=Math.sin(a);
    const end=front>.62 ? (witch ? .117:.063)+.018*Math.sin(i*13.1)
      : (witch?-.103:.005)+.03*Math.sin(i*4.6);
    const width=.017+.005*Math.cos(i*5);
    loftShell(m,{rings:13,segs:8,matId:mat,frame,
      center:v=>{
        const t=1-v, angle=a+.23*t+.085*Math.sin(i+5*t);
        const r=.049+.058*Math.sin(t*1.95)+.007*Math.sin(i*3);
        return [r*Math.sin(angle)+side*.011*t*t,lerp(end,witch ? .154:.208,v),r*Math.cos(angle)-.006];
      },
      radius:(a,v)=>[.0006+width*Math.pow(v,.62),.001+width*.76*Math.pow(v,.55)],
      aoFunc:(_,n,a,v)=>.55+.4*Math.sin(v*3),topPole:true,bottomPole:true});
  }
  if(!witch) for(const s of [-1,1]){
    addCapsule(m,[s*.076,.132,.071],[s*.103,.15,.041],.004,.004,8,3,5);
    addCleanSphere(m,[s*.09,.047,0],.006,10,7,5);
  }
  return m;
}

function collar() {
  const m=new MeshBuilder('silver_chain');
  for(let i=0;i<5;i++) band(m,.211+.013*i,.016,.093-i*.004,.087-i*.004,7,.006*Math.sin(i));
  for(let i=0;i<36;i++){
    const a=TAU*i/36, c=Math.cos(a),s=Math.sin(a);
    const point=t=>{
      const u=.023*Math.cos(t), v=.014*Math.sin(t), r=i%2?v*.91:0;
      return [(.171+r)*s+u*c,.216-.093*Math.max(0,c)**2+v*(i%2 ? .41:1),(.164+r)*c-u*s+.009];
    };
    for(let j=0;j<12;j++) {
      const p=point(TAU*j/12), q=point(TAU*(j+1)/12);
      addCapsule(m,p,q,.0045,.0045,6,1,3,.86);
    }
  }
  return m;
}

function mantle() {
  const m=new MeshBuilder('pleated_mantle');
  loftShell(m,{rings:28,segs:72,frame,matId:7,
    center:v=>[0,lerp(-.41,.265,v),-.065*(1-v)],
    radius:(a,v)=>{
      const fold=.014*Math.sin(14*a+2*v)*(1-v);
      const w=.22+.112*(1-v)**3+.029*Math.exp(-((v-.86)**2)/.005)-.125*v**18+fold;
      return [w,w*.68];
    },
    sculpt:([x,y,z],a,v)=>[x,y+(.09*Math.max(0,Math.sin(a))+.018*Math.sin(a*9))*(1-v)**4,z],
    bottomRim:{bevel:.002,depth:.006,inset:.004,capMat:4}});
  for(const s of [-1,1]) for(const side of [-1,1]) {
    const p=[s*.077,.17,.165*side],q=[s*.077,.012,.151*side];
    for(const x of [0,s*.154]){
      const mid=[x,.091,(x ? .118:.164)*side];
      addCapsule(m,p,mid,.0028,.0028,6,2,4);
      addCapsule(m,mid,q,.0028,.0028,6,2,4);
    }
  }
  return m;
}

export function dressDuelist(add,witch) {
  const mount=(parent,mesh)=>add(mesh.name,parent,[0,0,0],[0,0,0],mesh);
  mount('head',hair(witch));
  mount('chest',witch?mantle():collar());
  const sash=new MeshBuilder('sash');
  for(let i=0;i<4;i++) band(sash,.012+i*.018,.021,.141,.118,i===2?4:7,.014*(i%2?1:-1));
  mount('pelvis',sash);
  for(const s of ['L','R']){
    const wrap=new MeshBuilder('bracer_'+s);
    for(let i=0;i<8;i++) {
      const r=.028+.016*Math.sin(i*.22);
      band(wrap,-.197+i*.019,.021,r,r+.002,i===1||i===7?5:7,.006);
    }
    mount('forearm_'+s,wrap);
  }
}
