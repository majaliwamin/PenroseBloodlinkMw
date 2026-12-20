import {items,physicalIssues,type Physical,type Item} from './physical';
import {shop,mountIssues,cuttingPlan,localMesh,type Vec3,type Face} from './manufacturing';
export type CadPlan={mountGap:number;boltDiameter:number;boltLength:number;fitTolerance:number;offsetX:number;offsetY:number;steps:Record<string,boolean>};
export const cadDefaults=():CadPlan=>({mountGap:0,boltDiameter:3,boltLength:10,fitTolerance:0.1,offsetX:0,offsetY:0,steps:{}});
export const cadSettings=(p:Physical)=>p.cad??cadDefaults();
export const assemblySteps=[
 ['stock','Verify stock alloy, temper, wall thickness and dimensions; record evidence.'],
 ['cut','Cut and deburr tubes and sheet blanks; verify lengths and squareness.'],
 ['frame','Dry-fit central plates and six radial arms in a jig; resolve root engagement and clamp design.'],
 ['mount','Trial-fit motor plates; confirm actual motor pattern and root attachment before drilling.'],
 ['gear','Trial-fit landing tubes; establish joint design and ground clearance.'],
 ['tray','Fit battery tray, rubber isolation and enclosures; confirm battery dimensions later.'],
 ['inspect','Measure interfaces, check interference and record as-built deviations.'],
 ['release','Obtain qualified structural and electrical review before powered testing.']
] as const;
type Tri=[number,number,number];
export type Solid={id:string;name:string;vertices:Vec3[];triangles:Tri[];row:Item};
const sub=(a:Vec3,b:Vec3):Vec3=>a.map((x,i)=>x-b[i]) as Vec3;
const dot=(a:Vec3,b:Vec3)=>a.reduce((s,x,i)=>s+x*b[i],0);
const cross=(a:Vec3,b:Vec3):Vec3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm=(a:Vec3)=>Math.hypot(...a);
const unit=(a:Vec3):Vec3=>a.map(x=>x/norm(a)) as Vec3;
const volume=(v:Vec3[],t:Tri[])=>t.reduce((s,[a,b,c])=>s+dot(v[a],cross(v[b],v[c]))/6,0);
const edgeKey=(a:number,b:number)=>a<b?a+':'+b:b+':'+a;
function edges(t:Tri[]){const e=new Map<string,{face:number;dir:number}[]>();t.forEach((f,face)=>f.forEach((a,i)=>{const b=f[(i+1)%3],k=edgeKey(a,b);const list=e.get(k)??[];list.push({face,dir:a<b?1:-1});e.set(k,list)}));return e;}
export function solid(row:Item,faces:Face[]):Solid{
 const vertices:Vec3[]=[],triangles:Tri[]=[],ids=new Map<string,number>();
 const index=(v:Vec3)=>{const k=v.map(x=>Math.round(x*1e7)).join(',');let i=ids.get(k);if(i===undefined){i=vertices.length;vertices.push(v);ids.set(k,i)}return i;};
 for(const f of faces){const a=f.map(index);for(let i=1;i<a.length-1;i++)triangles.push([a[0],a[i],a[i+1]]);}
 // Orient adjacent triangles consistently, then choose outward normal by signed volume.
 const e=edges(triangles),adj=triangles.map(()=>[] as [number,boolean][]);
 for(const v of e.values())if(v.length===2){const [a,b]=v;adj[a.face].push([b.face,a.dir===b.dir]);adj[b.face].push([a.face,a.dir===b.dir]);}
 const flip=new Map<number,boolean>();
 for(let start=0;start<triangles.length;start++){if(flip.has(start))continue;flip.set(start,false);const q=[start];for(let i=0;i<q.length;i++)for(const [n,toggle] of adj[q[i]])if(!flip.has(n)){flip.set(n,flip.get(q[i])!==toggle);q.push(n);}}
 triangles.forEach((t,i)=>{if(flip.get(i))[t[1],t[2]]=[t[2],t[1]];});
 if(volume(vertices,triangles)<0)triangles.forEach(t=>{[t[1],t[2]]=[t[2],t[1]];});
 return {id:row.id,name:row.name,vertices,triangles,row};
}
const ring=(x0:number,x1:number,y0:number,y1:number,z:number):Face=>[[x0,y0,z],[x1,y0,z],[x1,y1,z],[x0,y1,z]];
const bridge=(a:Face,b:Face):Face[]=>a.map((v,i)=>[v,a[(i+1)%a.length],b[(i+1)%a.length],b[i]]);
function box(w:number,h:number,t:number):Face[]{const a=ring(-w/2,w/2,-h/2,h/2,-t/2),b=ring(-w/2,w/2,-h/2,h/2,t/2);return [a,b,...bridge(a,b)];}
function bored(w:number,t:number,m:ReturnType<typeof shop>['mount']):Face[]{
 const f:Face[]=[];
 for(const sx of [-1,1])for(const sy of [-1,1]){
  const x=m.offsetX+sx*m.pitchX/2,y=m.offsetY+sy*m.pitchY/2;
  const x0=sx<0?-w/2:m.offsetX,x1=sx<0?m.offsetX:w/2,y0=sy<0?-w/2:m.offsetY,y1=sy<0?m.offsetY:w/2;
  const perimeter=ring(x0,x1,y0,y1,0).flatMap((a,i,all)=>Array.from({length:8},(_,j)=>a.map((v,k)=>v+(all[(i+1)%4][k]-v)*j/8) as Vec3));
  const outer=(z:number)=>perimeter.map(([a,b]):Vec3=>[a,b,z]);
  const inner=(z:number)=>perimeter.map(([a,b]):Vec3=>{const q=Math.atan2(b-y,a-x);return [x+m.diameter/2*Math.cos(q),y+m.diameter/2*Math.sin(q),z]});
  const a=outer(-t/2),b=outer(t/2),c=inner(-t/2),d=inner(t/2);
  f.push(...bridge(a,c),...bridge(b,d),...bridge(c,d));
  for(let i=0;i<a.length;i++){const j=(i+1)%a.length;if([0,1].some(k=>Math.abs(a[i][k])===w/2&&a[i][k]===a[j][k]))f.push([a[i],a[j],b[j],b[i]]);}
 }
 return f;
}
export function cadSolids(p:Physical):Solid[]{
 if(physicalIssues(p.dimensions).length||mountIssues(p.dimensions,shop(p).mount).length)return [];
 const m=shop(p).mount,c=cadSettings(p),d=p.dimensions;
 return items(d).flatMap(r=>{
  if(!r.bounds.every(Boolean))return [];
  const row={...r,center:[...r.center] as Vec3};
  if(r.id.startsWith('mount-')||r.id.startsWith('pad-'))row.center[2]+=c.mountGap;
  const [x,y,z]=r.bounds;
  if(r.id==='housing'||r.id==='payload'){
   const t=r.id==='housing'?d.housingWall:d.payloadWall;
   return [-1,1].flatMap((s,i)=>{
    const panel=(tag:string,bounds:Vec3,delta:Vec3)=>solid({...row,id:r.id+'-'+tag+'-'+i,name:r.name+' '+tag+' '+(i+1),bounds,center:row.center.map((v,k)=>v+delta[k]) as Vec3},box(...bounds));
    return [panel('face',[x,y,t],[0,0,s*(z-t)/2]),panel('side',[t,y,z-2*t],[s*(x-t)/2,0,0]),panel('end',[x-2*t,t,z-2*t],[0,s*(y-t)/2,0])];
   });
  }
  return [solid(row,r.id.startsWith('mount-')&&m.enabled?bored(x,z,m):localMesh(row,d,m))];
 });
}
export function validateSolid(s:Solid){
 const {vertices:v,triangles:t}=s,e=edges(t),badEdges=[...e.values()].filter(a=>a.length!==2||a[0].dir===a[1].dir).length;
 const degenerate=t.filter(([a,b,c])=>norm(cross(sub(v[b],v[a]),sub(v[c],v[a])))<1e-10).length;
 const neighbors=t.map(()=>[] as number[]);
 for(const a of e.values())if(a.length===2){neighbors[a[0].face].push(a[1].face);neighbors[a[1].face].push(a[0].face);}
 const seen=new Set<number>(),q=t.length?[0]:[];if(q.length)seen.add(0);
 for(let i=0;i<q.length;i++)for(const n of neighbors[q[i]])if(!seen.has(n)){seen.add(n);q.push(n);}
 const vertexFaces=v.map(()=>[] as Tri[]);t.forEach(f=>f.forEach(i=>vertexFaces[i].push(f)));
 const badVertices=vertexFaces.filter((faces,i)=>{const link=new Map<number,number[]>();for(const f of faces){const [a,b]=f.filter(j=>j!==i);(link.get(a)??(link.set(a,[]),link.get(a)!)).push(b);(link.get(b)??(link.set(b,[]),link.get(b)!)).push(a);}if(!link.size||[...link.values()].some(a=>a.length!==2))return true;const start=link.keys().next().value!,visit=new Set([start]),queue=[start];for(let j=0;j<queue.length;j++)for(const n of link.get(queue[j])!)if(!visit.has(n)){visit.add(n);queue.push(n);}return visit.size!==link.size;}).length;
 const mm3=volume(v,t);
 return {valid:!!t.length&&!badEdges&&!degenerate&&!badVertices&&seen.size===t.length&&mm3>0,badEdges,badVertices,degenerate,mm3,triangles:t.length};
}
export function world(s:Solid,v:Vec3):Vec3{const a=s.row.angle,c=Math.cos(a),q=Math.sin(a);return [v[0]*c-v[1]*q+s.row.center[0],v[0]*q+v[1]*c+s.row.center[1],v[2]+s.row.center[2]];}
export function interference(solids:Solid[]){
 const out:{a:string;b:string;depth:number;kind:'envelope overlap'|'contact'}[]=[];
 for(let i=0;i<solids.length;i++)for(let j=i+1;j<solids.length;j++){
  const a=solids[i].row,b=solids[j].row,delta=sub(b.center,a.center);
  const axis=(r:Item,k:number):Vec3=>[Math.cos(r.angle+k*Math.PI/2),Math.sin(r.angle+k*Math.PI/2),0];
  const r=(p:Item,u:Vec3)=>Math.abs(dot(axis(p,0),u))*p.bounds[0]/2+Math.abs(dot(axis(p,1),u))*p.bounds[1]/2;
  const depth=Math.min((a.bounds[2]+b.bounds[2])/2-Math.abs(delta[2]),...[axis(a,0),axis(a,1),axis(b,0),axis(b,1)].map(u=>r(a,u)+r(b,u)-Math.abs(dot(delta,u))));
  if(depth>=-1e-7)out.push({a:a.id,b:b.id,depth:Math.max(0,depth),kind:depth>1e-7?'envelope overlap':'contact'});
 }
 return out;
}
export function joints(p:Physical){
 const d=p.dimensions,m=shop(p).mount,c=cadSettings(p),t=c.fitTolerance,offset=Math.hypot(c.offsetX,c.offsetY);
 const hole=m.diameter-c.boltDiameter-2*offset,clearance=hole-4*t;
 const grip=d.mountThickness+2*t,remaining=c.boltLength-t-grip;
 return {mountGap:c.mountGap,pattern:m.enabled,nominalClearance:hole,worstClearance:clearance,maxGrip:grip,minRemaining:remaining,fit:m.enabled&&clearance>0&&remaining>0,offset};
}
export const improvedCutting=cuttingPlan;
function safe(solids:Solid[]){if(!solids.length||solids.some(s=>!validateSolid(s).valid))throw new Error('Invalid solid: export blocked');}
const n=(v:number)=>{const s=Number(v.toFixed(8)).toString();return s.includes('.')?s:s+'.';};
const coords=(p:Vec3)=>'('+p.map(n).join(',')+')';
export function stl(s:Solid){safe([s]);return 'solid '+s.id+'\n'+s.triangles.map(([a,b,c])=>{const v=[s.vertices[a],s.vertices[b],s.vertices[c]],normal=unit(cross(sub(v[1],v[0]),sub(v[2],v[0])));return ' facet normal '+normal.join(' ')+'\n  outer loop\n'+v.map(p=>'   vertex '+p.join(' ')).join('\n')+'\n  endloop\n endfacet';}).join('\n')+'\nendsolid '+s.id+'\n';}
export function step(solids:Solid[],assembly=false){
 safe(solids);const data:string[]=[];const add=(v:string)=>{data.push(v);return '#'+data.length;};
 const point=(v:Vec3)=>add("CARTESIAN_POINT('',"+coords(v)+')');
 const direction=(v:Vec3)=>add("DIRECTION('',"+coords(v)+')');
 const app=add("APPLICATION_CONTEXT('configuration controlled 3d designs of mechanical parts and assemblies')");
 const pc=add("PRODUCT_CONTEXT('',"+app+",'mechanical')");
 const product=add("PRODUCT('draft','Garage CAD draft','',("+pc+'))');
 const formation=add("PRODUCT_DEFINITION_FORMATION_WITH_SPECIFIED_SOURCE('','',"+product+",.NOT_KNOWN.)");
 const dc=add("PRODUCT_DEFINITION_CONTEXT('part definition',"+app+",'design')");
 const pd=add("PRODUCT_DEFINITION('design','',"+formation+','+dc+')');
 const shape=add("PRODUCT_DEFINITION_SHAPE('','',"+pd+')');
 const mm=add('(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.))');
 const rad=add('(NAMED_UNIT(*) PLANE_ANGLE_UNIT() SI_UNIT($,.RADIAN.))'),ster=add('(NAMED_UNIT(*) SI_UNIT($,.STERADIAN.) SOLID_ANGLE_UNIT())');
 const uncertainty=add("UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(0.000001),"+mm+",'distance_accuracy_value','')");
 const ctx=add("(GEOMETRIC_REPRESENTATION_CONTEXT(3) GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT(("+uncertainty+")) GLOBAL_UNIT_ASSIGNED_CONTEXT(("+mm+','+rad+','+ster+")) REPRESENTATION_CONTEXT('',''))");
 const bodies=solids.map(s=>{
  const v=s.vertices.map(p=>assembly?world(s,p):p),points=v.map(point),vp=points.map(p=>add("VERTEX_POINT('',"+p+')'));
  const ec=new Map<string,string>();
  const edge=(a:number,b:number)=>{const k=edgeKey(a,b);if(!ec.has(k)){const i=Math.min(a,b),j=Math.max(a,b),delta=sub(v[j],v[i]);const vec=add("VECTOR('',"+direction(unit(delta))+','+n(norm(delta))+')');const line=add("LINE('',"+points[i]+','+vec+')');ec.set(k,add("EDGE_CURVE('',"+vp[i]+','+vp[j]+','+line+',.T.)'));}return add("ORIENTED_EDGE('',*,*,"+ec.get(k)+','+(a<b?'.T.':'.F.')+')');};
  const faces=s.triangles.map(([a,b,c])=>{const loop=add("EDGE_LOOP('',("+[edge(a,b),edge(b,c),edge(c,a)].join(',')+'))'),bound=add("FACE_OUTER_BOUND('',"+loop+',.T.)');const u=unit(sub(v[b],v[a])),normal=unit(cross(sub(v[b],v[a]),sub(v[c],v[a])));const placement=add("AXIS2_PLACEMENT_3D('',"+points[a]+','+direction(normal)+','+direction(u)+')'),plane=add("PLANE('',"+placement+')');return add("ADVANCED_FACE('',("+bound+'),'+plane+',.T.)');});
  return add("MANIFOLD_SOLID_BREP('"+s.id+"',"+add("CLOSED_SHELL('',("+faces.join(',')+'))')+')');
 });
 const representation=add("ADVANCED_BREP_SHAPE_REPRESENTATION('',("+bodies.join(',')+'),'+ctx+')');add('SHAPE_DEFINITION_REPRESENTATION('+shape+','+representation+')');
 return "ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('Draft faceted BREP; millimetres'),'2;1');\nFILE_NAME('garage.step','2026-12-20T00:00:00',('Garage'),('Garage'),'Garage CAD','Garage CAD','');\nFILE_SCHEMA(('CONFIG_CONTROL_DESIGN'));\nENDSEC;\nDATA;\n"+data.map((v,i)=>'#'+(i+1)+'='+v+';').join('\n')+'\nENDSEC;\nEND-ISO-10303-21;\n';
}
// Orthographic feature edges, without triangulation diagonals; no hidden-line removal.
export function drawingEdges(s:Solid){const e=edges(s.triangles);return [...e].flatMap(([k,faces])=>{if(faces.length!==2)return [];const normal=(i:number)=>{const [a,b,c]=s.triangles[i];return unit(cross(sub(s.vertices[b],s.vertices[a]),sub(s.vertices[c],s.vertices[a])));};if(dot(normal(faces[0].face),normal(faces[1].face))>1-1e-8)return [];const [a,b]=k.split(':').map(Number);return [[s.vertices[a],s.vertices[b]] as [Vec3,Vec3]];});}
export function dxf(s:Solid){safe([s]);let out='0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1015\n9\n$INSUNITS\n70\n4\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n'; const gap=Math.max(...s.row.bounds)*1.5;
 for(const [a,b,shift,layer] of [[0,1,0,'PLAN'],[0,2,gap,'FRONT'],[1,2,2*gap,'SIDE']] as const)for(const [p,q] of drawingEdges(s)){if(Math.hypot(p[a]-q[a],p[b]-q[b])<1e-7)continue;out+='0\nLINE\n8\n'+layer+'\n10\n'+(p[a]+shift)+'\n20\n'+p[b]+'\n30\n0\n11\n'+(q[a]+shift)+'\n21\n'+q[b]+'\n31\n0\n';}
 return out+'0\nENDSEC\n0\nEOF\n';}
