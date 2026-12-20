import type {DynamicsPlan} from './dynamics3d';
import type {ContactPlan} from './contact';
import type {PrecisionPlan} from './precision';
import type {CadPlan} from './cad';
import type {Manufacturing} from './manufacturing';
// Physical planning is a separate millimetre-based model; legacy scene units are unchanged.
export const materials = {
  aluminium:{label:'6061-T6 aluminium (provisional)',density:2700, modulus:70000, yield:240},
  steel:{label:'Steel fasteners (grade TBD)',density:7850},
  abs:{label:'ABS (grade TBD)',density:1050},
  rubber:{label:'Rubber (compound TBD)',density:1100},
} as const;
type Material=keyof typeof materials;
export type RecordEntry={status:'Planned'|'In progress'|'Assembled';massG:number|null;lengthMm:number|null;priceMwk:number|null;notes:string};
export const initialEntry:RecordEntry={status:'Planned',massG:null,lengthMm:null,priceMwk:null,notes:''};
export const physicalDefaults={armLength:500,armWidth:30,armWall:2,frameWidth:300,plateThickness:3.5,mountWidth:65,mountThickness:4.5,landingLength:350,landingHeight:180,landingDiameter:22,landingWall:1.5,trayLength:220,trayWidth:160,trayThickness:2,trayOffset:0,payloadLength:240,payloadWidth:180,payloadHeight:100,payloadWall:2,housingLength:120,housingWidth:100,housingHeight:50,housingWall:2,fastenerMass:10,padWidth:25,padThickness:5,tipForce:40,tolerance:0.5,propDiameter:null as number|null};
export type Dimensions=typeof physicalDefaults;
export type Physical={dimensions:Dimensions;records:Record<string,RecordEntry>;manufacturing?:Manufacturing|null;cad?:CadPlan|null;precision?:PrecisionPlan|null;contact?:ContactPlan|null;dynamics3d?:DynamicsPlan|null};
export const newPhysical=():Physical=>({dimensions:{...physicalDefaults},records:{}});
type V=[number,number,number];
export type Item={id:string;name:string;material:Material;size:string;length:number;massG:number;center:V;bounds:V;angle:number};
const sqArea=(b:number,t:number)=>b*b-(b-2*t)**2;
const roundArea=(d:number,t:number)=>Math.PI/4*(d*d-(d-2*t)**2);
const mass=(volume:number,material:Material)=>volume*materials[material].density/1e6;
const str=(...n:number[])=>n.join(' × ')+' mm';
export function physicalIssues(d:Dimensions):string[]{
  const issues:string[]=[];
  for(const [k,v] of Object.entries(d)) if(v===null?k!=='propDiameter':!Number.isFinite(v)||(k==='trayOffset'?Math.abs(v)>5000:v<=0||v>5000))issues.push('Invalid '+k);
  if(2*d.armWall>=d.armWidth)issues.push('Arm wall must leave an open bore.');
  if(2*d.landingWall>=d.landingDiameter)issues.push('Landing tube wall must leave an open bore.');
  if(2*d.housingWall>=Math.min(d.housingLength,d.housingWidth,d.housingHeight))issues.push('Housing wall must leave internal space.');
  if(2*d.payloadWall>=Math.min(d.payloadLength,d.payloadWidth,d.payloadHeight))issues.push('Payload wall must leave internal space.');
  if(d.mountWidth<d.armWidth)issues.push('Mount plate is narrower than arm.');
  return issues;
}
export function items(d:Dimensions):Item[]{
  if(physicalIssues(d).length)return [];
  const rows:Item[]=[];
  const add=(id:string,name:string,material:Material,size:string,length:number,volume:number,center:V,bounds:V,angle=0)=>rows.push({id,name,material,size,length,massG:mass(volume,material),center,bounds,angle});
  const f=d.frameWidth,t=d.plateThickness,b=d.armWidth,L=d.armLength,r=f/2+L;
  for(let i=0;i<2;i++)add('plate-'+i,'Central plate '+(i+1),'aluminium',str(f,f,t),f,f*f*t,[0,0,(i?1:-1)*(b+t)/2],[f,f,t]);
  for(let i=0;i<6;i++){
    const a=i*Math.PI/3, x=Math.cos(a),y=Math.sin(a), point=(radius:number,z:number):V=>[radius*x,radius*y,z];
    add('arm-'+i,'Arm '+(i+1),'aluminium',str(L,b,b)+' · wall '+d.armWall+' mm',L,sqArea(b,d.armWall)*L,point(f/2+L/2,0),[L,b,b],a);
    add('mount-'+i,'Motor plate '+(i+1),'aluminium',str(d.mountWidth,d.mountWidth,d.mountThickness),d.mountWidth,d.mountWidth**2*d.mountThickness,point(r,(b+d.mountThickness)/2),[d.mountWidth,d.mountWidth,d.mountThickness],a);
    add('pad-'+i,'Isolation pad '+(i+1),'rubber',str(d.padWidth,d.padWidth,d.padThickness),d.padWidth,d.padWidth**2*d.padThickness,point(r,b/2+d.mountThickness+d.padThickness/2),[d.padWidth,d.padWidth,d.padThickness],a);
    // One allowance per arm; size, grade and count must be confirmed.
    const fg=d.fastenerMass;
    add('fastener-'+i,'Arm fastener allowance '+(i+1),'steel','Mass allowance (hardware TBD)',0,fg*1e6/materials.steel.density,point(f/2,0),[0,0,0]);
  }
  const a=roundArea(d.landingDiameter,d.landingWall), low=-b/2-t-d.landingHeight;
  for(let i=0;i<2;i++){
    const x=(i?1:-1)*f*.38;
    add('skid-'+i,'Landing skid '+(i+1),'aluminium',str(d.landingLength,d.landingDiameter)+' · wall '+d.landingWall+' mm',d.landingLength,a*d.landingLength,[x,0,low],[d.landingLength,d.landingDiameter,d.landingDiameter],Math.PI/2);
    for(let j=0;j<2;j++)add('leg-'+i+'-'+j,'Landing upright '+(i*2+j+1),'aluminium',str(d.landingHeight,d.landingDiameter)+' · wall '+d.landingWall+' mm',d.landingHeight,a*d.landingHeight,[x,(j?1:-1)*d.landingLength*.35,low+d.landingHeight/2],[d.landingDiameter,d.landingDiameter,d.landingHeight]);
  }
  add('tray','Adjustable battery tray','aluminium',str(d.trayLength,d.trayWidth,d.trayThickness),d.trayLength,d.trayLength*d.trayWidth*d.trayThickness,[d.trayOffset,0,b/2+t+d.trayThickness/2],[d.trayLength,d.trayWidth,d.trayThickness]);
  const hl=d.housingLength,hw=d.housingWidth,hh=d.housingHeight,ht=d.housingWall;
  add('housing','ABS electronics housing','abs',str(hl,hw,hh)+' · wall '+ht+' mm',hl,hl*hw*hh-(hl-2*ht)*(hw-2*ht)*(hh-2*ht),[0,0,b/2+t+d.trayThickness+hh/2],[hl,hw,hh]);
  const pl=d.payloadLength,pw=d.payloadWidth,ph=d.payloadHeight,pt=d.payloadWall;
  add('payload','ABS payload enclosure allowance','abs',str(pl,pw,ph)+' · wall '+pt+' mm',pl,pl*pw*ph-(pl-2*pt)*(pw-2*pt)*(ph-2*pt),[0,0,-b/2-t-ph/2],[pl,pw,ph]);
  return rows;
}
export function physicalSummary(p:Physical){
  const rows=items(p.dimensions);
  const total=rows.reduce((s,r)=>s+r.massG,0);
  const known=rows.filter(r=>p.records[r.id]?.massG!=null);
  const priced=rows.filter(r=>p.records[r.id]?.priceMwk!=null);
  const cg=total?([0,1,2].map(i=>rows.reduce((s,r)=>s+r.massG*r.center[i],0)/total) as V):null;
  const d=p.dimensions,I=(d.armWidth**4-(d.armWidth-2*d.armWall)**4)/12;
  const beam=rows.length?{stress:d.tipForce*d.armLength*d.armWidth/2/I,deflection:d.tipForce*d.armLength**3/(3*materials.aluminium.modulus*I)}:null;
  return {rows,total,cg,known:known.length,measured:known.reduce((s,r)=>s+p.records[r.id].massG!,0),priced:priced.length,cost:priced.reduce((s,r)=>s+p.records[r.id].priceMwk!,0),assembled:rows.filter(r=>p.records[r.id]?.status==='Assembled').length,beam,clearance:d.propDiameter===null?null:d.frameWidth/2+d.armLength-d.propDiameter};
}
