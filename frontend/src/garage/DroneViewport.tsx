import {useEffect,useMemo,useRef,useState} from 'react';
import type {KeyboardEvent,PointerEvent} from 'react';
import {transformModel,type Assembly,buildModel,clamp,cross,dot,norm,rotate,sub,type Face,type ModelOptions,type PartId,type Vec} from './model';

export interface Camera {yaw:number;pitch:number;zoom:number}
// Start closer so the full aircraft reads clearly without requiring an initial manual zoom.
export const HOME_CAMERA:Camera={yaw:-.55,pitch:.53,zoom:1.18};
export const VIEWS = {Iso:HOME_CAMERA,Top:{yaw:0,pitch:Math.PI/2,zoom:1},Front:{yaw:0,pitch:0,zoom:1},Side:{yaw:Math.PI/2,pitch:0,zoom:1}} satisfies Record<string,Camera>;
type Point = [number,number,number];
type Drawn = {points:Point[];face:Face;depth:number};
function shade(color:string,light:number){
  const n=parseInt(color.slice(1),16);
  return 'rgb('+[n>>16&255,n>>8&255,n&255].map(c=>Math.round(clamp(c*light,0,255))).join(',')+')';
}
function contains(x:number,y:number,pts:Point[]){
  let inside=false;
  for(let i=0,j=pts.length-1;i<pts.length;j=i++){
    const [xi,yi]=pts[i],[xj,yj]=pts[j];
    if((yi>y)!==(yj>y)&&x<(xj-xi)*(y-yi)/(yj-yi)+xi)inside=!inside;
  }
  return inside;
}
export interface FlightPose {x:number;y:number;altitude:number;heading:number;pitch:number;roll:number;rotorRpm?:number[];rotorAngles?:number[]}
interface Props extends ModelOptions {parts?:Assembly;camera:Camera;setCamera:(c:Camera|((c:Camera)=>Camera))=>void;selected:PartId|null;onSelect:(id:PartId)=>void;wireframe:boolean;flightPose?:FlightPose}
function applyFlightPose(v:Vec,pose:FlightPose):Vec{
  const roll=pose.roll*Math.PI/180,pitch=pose.pitch*Math.PI/180,yaw=pose.heading*Math.PI/180;
  const rx=v[0]*Math.cos(roll)-v[1]*Math.sin(roll);
  const ry=v[0]*Math.sin(roll)+v[1]*Math.cos(roll);
  const py=ry*Math.cos(pitch)-v[2]*Math.sin(pitch);
  const pz=ry*Math.sin(pitch)+v[2]*Math.cos(pitch);
  const hx=rx*Math.cos(yaw)-pz*Math.sin(yaw);
  const hz=rx*Math.sin(yaw)+pz*Math.cos(yaw);
  return [hx+pose.x*.12,py+pose.altitude*.035,hz+pose.y*.12];
}
export function DroneViewport({parts,camera,setCamera,selected,onSelect,wireframe,explode,cutaway,isolate,hidden,flightPose}:Props){
  const ref=useRef<HTMLCanvasElement>(null);
  const drawn=useRef<Drawn[]>([]);
  const drag=useRef<{id:number;x:number;y:number;sx:number;sy:number}|null>(null);
  const [size,setSize]=useState({w:640,h:480});
  const [available,setAvailable]=useState(true);
  const model=useMemo(()=>{
    const faces=transformModel(buildModel({explode,cutaway,isolate,hidden}),parts);
    // A closed shell should not reveal concealed electronics through depth-sorting
    // artifacts. Opening the shell, hiding it, or exploding the assembly reveals them.
    if(parts&&Object.values(parts).some(p=>!p.installed||p.scale!==1||p.x||p.y||p.z||p.angle)||cutaway||explode>0||isolate)return faces;
    return faces.filter(({part})=>{
      if(!hidden.includes('frame')&&(part==='controller'||part==='battery'))return false;
      if(!hidden.includes('carrier')&&(['rbc','platelets','sensors','agitation'] as PartId[]).includes(part))return false;
      return true;
    });
  },[parts,explode,cutaway,isolate,hidden]);
  useEffect(()=>{
    const el=ref.current!;const observer=new ResizeObserver(()=>{const r=el.getBoundingClientRect();if(r.width&&r.height)setSize({w:r.width,h:r.height})});
    observer.observe(el);return ()=>observer.disconnect();
  },[]);
  useEffect(()=>{
    const el=ref.current!;const onWheel=(event:WheelEvent)=>{
      if(document.activeElement!==el)return;
      event.preventDefault();setCamera(c=>({...c,zoom:clamp(c.zoom*Math.exp(-event.deltaY*.001),.55,2.2)}));
    };
    el.addEventListener('wheel',onWheel,{passive:false});return ()=>el.removeEventListener('wheel',onWheel);
  },[setCamera]);
  useEffect(()=>{
    const el=ref.current!;const ctx=el.getContext('2d');
    if(!ctx){setAvailable(false);return}
    const {w,h}=size,dpr=Math.min(window.devicePixelRatio||1,2);
    el.width=Math.round(w*dpr);el.height=Math.round(h*dpr);ctx.scale(dpr,dpr);
    const scale=Math.min(w/(9.2+explode*1.6),h/(6.5+explode*1.35))*camera.zoom;
    const project=(v:Vec):Point=>{
      const [x,y,z]=rotate(v,camera.yaw,camera.pitch);
      return [w*.5+x*scale,h*.49-y*scale,z];
    };
    const g=ctx.createRadialGradient(w*.5,h*.42,10,w*.5,h*.48,Math.max(w,h)*.72);
    g.addColorStop(0,'#26374c');g.addColorStop(1,'#111c2f');
    ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
    // Ground reference plane (unitless), rendered independently of the model.
    const ground=-1.6-explode*.73;
    function line(a:Vec,b:Vec,color:string,width=1){
      const p=project(a),q=project(b);ctx!.strokeStyle=color;ctx!.lineWidth=width;ctx!.beginPath();ctx!.moveTo(p[0],p[1]);ctx!.lineTo(q[0],q[1]);ctx!.stroke();
    }
    for(let i=-6;i<=6;i++){
      line([i,ground,-6],[i,ground,6],i===0?'#57657a':'#334459');
      line([-6,ground,i],[6,ground,i],i===0?'#57657a':'#334459');
    }
    ctx.lineJoin='round';
    const sorted=model.map(face=>{
      const points=face.points.map(v=>{
        let local=v;
        if(flightPose&&face.part==='propellers'&&flightPose.rotorAngles){
          const center=face.points.reduce((acc,p)=>[acc[0]+p[0]/face.points.length,acc[1]+p[1]/face.points.length,acc[2]+p[2]/face.points.length],[0,0,0] as Vec);
          let nearest=0,best=Infinity;
          for(let i=0;i<6;i++){const a=i*Math.PI/3+Math.PI/6,cx=2.72*Math.cos(a),cz=2.72*Math.sin(a),dist=(center[0]-cx)**2+(center[2]-cz)**2;if(dist<best){best=dist;nearest=i;}}
          const a=flightPose.rotorAngles[nearest]||0,cx=2.72*Math.cos(nearest*Math.PI/3+Math.PI/6),cz=2.72*Math.sin(nearest*Math.PI/3+Math.PI/6),dx=v[0]-cx,dz=v[2]-cz;
          local=[cx+dx*Math.cos(a)+dz*Math.sin(a),v[1],cz-dx*Math.sin(a)+dz*Math.cos(a)];
        }
        return project(flightPose?applyFlightPose(local,flightPose):local);
      });return {face,points,depth:points.reduce((s,p)=>s+p[2],0)/points.length};
    }).sort((a,b)=>a.depth-b.depth);
    drawn.current=sorted;
    const light=norm([-.4,.8,.6]);
    for(const {face,points} of sorted){
      const normal=norm(cross(sub(face.points[1],face.points[0]),sub(face.points[2],face.points[0])));
      const intensity=.63+.41*Math.max(0,dot(normal,light))+.06*Math.abs(dot(normal,light));
      const active=face.part===selected;
      ctx.beginPath();ctx.moveTo(points[0][0],points[0][1]);for(const p of points.slice(1))ctx.lineTo(p[0],p[1]);ctx.closePath();
      if(!wireframe){ctx.fillStyle=shade(face.color,intensity);ctx.fill();}
      ctx.strokeStyle=active?'#bca7ff':wireframe?'#a1b7ceaa':'#16263866';
      ctx.lineWidth=active?1.3:wireframe?.8:.55;ctx.stroke();
    }
    // Camera orientation triad.
    const origin=[34,h-35];
    for(const [axis,color,name] of [[[1,0,0],'#fa8892','X'],[[0,1,0],'#76e4b5','Y'],[[0,0,1],'#8bc8ff','Z']] as [Vec,string,string][]){
      const [x,y]=rotate(axis,camera.yaw,camera.pitch);
      ctx.strokeStyle=color;ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(...origin as [number,number]);ctx.lineTo(origin[0]+x*23,origin[1]-y*23);ctx.stroke();ctx.fillStyle=color;ctx.font='11px system-ui';ctx.fillText(name,origin[0]+x*29-3,origin[1]-y*29+3);
    }
  },[model,camera,size,selected,wireframe,explode,flightPose]);
  function pointerDown(e:PointerEvent<HTMLCanvasElement>){
    if(e.button!==0||drag.current)return;
    e.currentTarget.focus({preventScroll:true});e.currentTarget.setPointerCapture(e.pointerId);
    drag.current={id:e.pointerId,x:e.clientX,y:e.clientY,sx:e.clientX,sy:e.clientY};
  }
  function pointerMove(e:PointerEvent<HTMLCanvasElement>){
    const d=drag.current;if(!d||d.id!==e.pointerId)return;
    const dx=e.clientX-d.x,dy=e.clientY-d.y;
    if(Math.hypot(e.clientX-d.sx,e.clientY-d.sy)>4){
      setCamera(c=>({...c,yaw:c.yaw+dx*.012,pitch:clamp(c.pitch+dy*.012,-1.48,1.57)}));
      d.x=e.clientX;d.y=e.clientY;
    }
  }
  function pointerUp(e:PointerEvent<HTMLCanvasElement>){
    const d=drag.current;if(!d||d.id!==e.pointerId)return;drag.current=null;
    if(Math.hypot(e.clientX-d.sx,e.clientY-d.sy)>5)return;
    const r=e.currentTarget.getBoundingClientRect();const x=e.clientX-r.left,y=e.clientY-r.top;
    const hit=[...drawn.current].reverse().find(p=>contains(x,y,p.points));if(hit)onSelect(hit.face.part);
  }
  function keyDown(e:KeyboardEvent<HTMLCanvasElement>){
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','+','=','-','0'].includes(e.key))return;
    e.preventDefault();setCamera(c=>{
      if(e.key==='0')return HOME_CAMERA;
      return {...c,yaw:c.yaw+(e.key==='ArrowLeft'?.16:e.key==='ArrowRight'?-.16:0),pitch:clamp(c.pitch+(e.key==='ArrowUp'?.16:e.key==='ArrowDown'?-.16:0),-1.48,1.57),zoom:clamp(c.zoom+(e.key==='+'||e.key==='='?.12:e.key==='-'?-.12:0),.55,2.2)};
    });
  }
  return <div className="garage-canvas-wrap"><canvas ref={ref} tabIndex={0} aria-label="Interactive 3D conceptual drone. Drag or use arrow keys to rotate, plus and minus to zoom, zero to reset. Select components in the parts list or model."
    onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={()=>{drag.current=null}} onLostPointerCapture={()=>{drag.current=null}} onKeyDown={keyDown} />
    {!available&&<div className="garage-canvas-fallback">3D canvas unavailable. The component list and engineering review remain available.</div>}
    <div className="garage-scene-label"><span>Penrose BloodlinkMw</span><small>CONCEPT MODEL · NOT TO SCALE</small></div>
    <div className="garage-scene-hint">Drag to rotate · Select a part</div>
  </div>;
}

