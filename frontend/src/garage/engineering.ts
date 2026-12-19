import {loft} from './blade';
import {buildModel,transformModel,type Assembly,type Vec,type PartId} from './model';

export const defaults={mm:100,speed:12,wind:3,density:1.225,cd:1,area:.12,span:250,width:25,height:19,force:20,modulus:69,yieldMPa:180};
export type Study=typeof defaults;
export function evaluate(s:Study,v=s.speed){
  const air=v+s.wind, pressure=.5*s.density*air**2;
  const drag=pressure*s.cd*s.area;
  const inertia=s.width*s.height**3/12;
  const stress=s.force*s.span*s.height/(2*inertia);
  return {pressure,drag,power:drag*air,stress,
    deflection:s.force*s.span**3/(3*s.modulus*1000*inertia),
    ratio:s.yieldMPa/stress};
}
export type Solid={group:PartId;ring:Vec[];depth:number;sections?:Vec[][]};
// The model builder emits each vertical prism as a top, bottom and N side faces.
export function solids(parts:Assembly,mm:number):Solid[]{
  const faces=transformModel(buildModel({envelopes:true,explode:0,cutaway:false,isolate:null,hidden:[]}),parts);
  const out:Solid[]=[];
  for(let i=0;i<faces.length;){
    const top=faces[i],bottom=faces[i+1];
    const ring=top.points.map(([x,y,z]):Vec=>[x*mm,-z*mm,y*mm]);
    out.push({group:top.part,ring,depth:(top.points[0][1]-bottom.points[0][1])*mm});
    if(top.part==='propellers'&&ring.length===4){
      const a=ring[0],b=ring[3],dx=(b[0]-a[0])/.92,dy=(b[1]-a[1])/.92;
      const blade=out[out.length-1],sign=Math.floor(out.filter(v=>v.sections).length/2)%2?-1:1;
      blade.sections=loft(sign).map(row=>row.map(([r,y,z]):Vec=>[
        a[0]+(r-.08)*dx-(y-.13)*dy,a[1]+(r-.08)*dy+(y-.13)*dx,
        a[2]-blade.depth/2+z*Math.hypot(dx,dy)]));
    }
    i+=ring.length+2;
  }
  return out;
}
export function overlap(a:Solid,b:Solid){
  const za=a.ring[0][2],zb=b.ring[0][2];
  if(Math.min(za,zb)-Math.max(za-a.depth,zb-b.depth)<=1e-6)return false;
  // Separating axis test for extruded convex footprints.
  for(const ring of [a.ring,b.ring]){
    for(let i=0;i<ring.length;i++){
      const p=ring[i],q=ring[(i+1)%ring.length];
      const dx=p[1]-q[1],dy=q[0]-p[0];
      const project=([x,y]:Vec)=>x*dx+y*dy;
      const u=a.ring.map(project),v=b.ring.map(project);
      if(Math.min(Math.max(...u),Math.max(...v))-Math.max(Math.min(...u),Math.min(...v))<=1e-6*Math.hypot(dx,dy))return false;
    }
  }
  return true;
}
export function collisions(items:Solid[]){
  const hits=new Map<string,number>();
  items.forEach((a,i)=>{
    for(const b of items.slice(i+1)){
      if(a.group===b.group||!overlap(a,b))continue;
      const key=[a.group,b.group].sort().join(' / ');
      hits.set(key,(hits.get(key)??0)+1);
    }
  });
  return [...hits.entries()];
}
export function macro(items:Solid[]){
  return `# Garage concept in millimetres. Review before fabrication.
import FreeCAD as App, Part, os, tempfile
doc = App.newDocument("Garage")
bodies = []
for item in ${JSON.stringify(items)}:
    pts = [App.Vector(*p) for p in item["ring"]]
    if "sections" in item:
        wires = []
        for row in item["sections"]:
            points = [App.Vector(*p) for p in row]
            wires.append(Part.makePolygon(points + [points[0]]))
        shape = Part.makeLoft(wires, True, True)
    else:
        shape = Part.Face(Part.makePolygon(pts + [pts[0]])).extrude(App.Vector(0,0,-item["depth"]))
    if not shape.isValid() or not shape.isClosed() or shape.Volume <= 0:
        raise ValueError(item["group"])
    obj = doc.addObject("Part::Feature",item["group"])
    obj.Shape = shape
    bodies.append(obj)
doc.recompute()
folder = tempfile.mkdtemp(prefix="Garage-",dir=os.path.expanduser("~"))
doc.saveAs(os.path.join(folder,"Assembly.FCStd"))
Part.export(bodies,os.path.join(folder,"Assembly.step"))
App.Console.PrintMessage(folder + chr(10))
`;
}
