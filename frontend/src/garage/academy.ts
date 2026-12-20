import {curriculum} from './academyCurriculum';

export const ASSEMBLY_STEPS = [
 {id:'plates',label:'Central plates',why:'Establish the reference surfaces before adding radial arms.'},
 {id:'arms',label:'Six hollow arms',why:'The arms transmit rotor loads into the central structure.'},
 {id:'mounts',label:'Motor mounting plates',why:'Interchangeable plates must match verified motor interfaces.'},
 {id:'pads',label:'Isolation pads',why:'Review vibration paths and actual mounting requirements.'},
 {id:'landing',label:'Landing supports',why:'Review landing stability and clearance.'},
 {id:'tray',label:'Battery tray and ABS housings',why:'Locate equipment and reserve cable access; candidate pack footprint screened; installation provisional.'},
] as const;
export function assemblyGroup(id:string){
 if(id.startsWith('plate-'))return 'plates';
 if(id.startsWith('arm-')||id.startsWith('fastener-'))return 'arms';
 if(id.startsWith('mount-'))return 'mounts';
 if(id.startsWith('pad-'))return 'pads';
 if(id.startsWith('skid-')||id.startsWith('leg-'))return 'landing';
 return 'tray';
}
export const WIRING = [
 ['Battery','Rated power bus'],['Rated power bus','Six ESC power inputs'],['Six ESC phase outputs','Six matching motors'],
 ['Regulated power module','Flight controller supply'],['Receiver','Flight controller input'],['Flight controller motor outputs','Six ESC signal inputs'],
 ['GNSS module','Compatible navigation port']
] as const;
export const COMPONENTS = [
 {label:'Airframe',part:'plates',purpose:'Central plates and arms carry structural loads. 6061-T6 aluminium is provisional until engineering review.',symbol:'frame'},
 {label:'Motor',part:'mounts',purpose:'Brushless motors turn electrical energy into rotation. MN605-S KV170 is the catalogue candidate; mounting and installation remain unqualified.',symbol:'motor'},
 {label:'Propeller',part:'mounts',purpose:'Converts shaft power into thrust. Diameter, pitch and rotation must match the propulsion system; P22×6.6 is the nominal reference; the swept visual blade is not a released manufacturing profile.',symbol:'propeller'},
 {label:'ESC',part:'tray',purpose:'Switches battery DC to controlled motor phases. Match voltage, current and signal protocol.',symbol:'esc'},
 {label:'Battery',part:'tray',purpose:'Stores electrical energy. A 12S 10 Ah pack is the candidate; connector and installed power path remain unresolved.',symbol:'battery'},
 {label:'Flight controller',part:'tray',purpose:'Processes sensor signals and commands ESCs. Verify orientation, firmware and pinout.',symbol:'controller'},
 {label:'GNSS / receiver',part:'tray',purpose:'GNSS estimates position, while the radio receiver accepts pilot commands. Neither guarantees safe navigation.',symbol:'radio'},
 {label:'Landing gear',part:'landing',purpose:'Supports the frame on the ground. Inspect alignment, clearances and joints.',symbol:'landing'}
] as const;
export const LABS:Record<number,string>={1:'hover',2:'components',3:'electric',4:'assembly',5:'energy',6:'wiring',8:'flight',9:'ground safety',10:'supervised-flight rehearsal'};
export type Entry={read:boolean;score:number;passed:boolean;lab:boolean;exercise:boolean;notes:string;complete:boolean};
export type Progress=Record<string,Entry>;
export const emptyEntry=():Entry=>({read:false,score:0,passed:false,lab:false,exercise:false,notes:'',complete:false});
export function grade(id:number,answers:number[]){
 const m=curriculum.find(m=>m.id===id);
 return m?m.quiz.filter((q,i)=>q.correct===answers[i]).length:0;
}
export function canComplete(id:number,e:Entry,p:Progress){
 const module=curriculum.find(m=>m.id===id);
 return !!module&&curriculum.filter(m=>m.id<id).every(m=>p[m.id]?.complete===true)&&e.read&&e.passed&&e.score===module.quiz.length&&e.exercise&&(!LABS[id]||e.lab);
}
export function restoreProgress(raw:string|null):Progress{
 try{
  const value:unknown=JSON.parse(raw??'{}');
  if(!value||typeof value!=='object'||Array.isArray(value)) return {};
  const data=value as Record<string,unknown>,out:Progress={};
  for(const m of curriculum){
   const e=data[String(m.id)];if(!e||typeof e!=='object'||Array.isArray(e))continue;
   const a=e as Partial<Entry>,score=typeof a.score==='number'&&Number.isInteger(a.score)?Math.min(m.quiz.length,Math.max(0,a.score)):0;
   const next:Entry={read:a.read===true,score,passed:a.passed===true&&score===m.quiz.length,lab:a.lab===true,exercise:a.exercise===true,notes:typeof a.notes==='string'?a.notes.slice(0,1500):'',complete:false};
   next.complete=a.complete===true&&canComplete(m.id,next,out);out[m.id]=next;
  }
  return out;
 }catch{return {}}
}
export function updateProgress(p:Progress,id:number,change:Partial<Entry>):Progress{
 if(!curriculum.some(m=>m.id===id))return p;
 const out={...p,[id]:{...(p[id]??emptyEntry()),...change}};
 // Revalidate in order: withdrawing a prerequisite cannot leave later modules completed.
 return restoreProgress(JSON.stringify(out));
}
export type Controls={throttle:number;yaw:number;pitch:number;roll:number};
export const neutral:Controls={throttle:0,yaw:0,pitch:0,roll:0};
export type Flight={x:number;y:number;alt:number;heading:number;vx:number;vy:number;vz:number;time:number;battery:number;hold:number;hovered:boolean;passed:boolean;failed:boolean};
export const initialFlight=():Flight=>({x:0,y:0,alt:0,heading:0,vx:0,vy:0,vz:0,time:0,battery:100,hold:0,hovered:false,passed:false,failed:false});
const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));
export function flightStep(s:Flight,c:Controls,dt:number):Flight{
 // Simplified assisted training dynamics, independent of real motor, battery and controller.
 if(s.passed||s.failed||!Number.isFinite(dt)||dt<=0||!Object.values(c).every(Number.isFinite))return s;
 dt=Math.min(dt,.1);const t=clamp(c.throttle,0,1),yaw=clamp(c.yaw,-1,1),pitch=clamp(c.pitch,-1,1),roll=clamp(c.roll,-1,1);
 const heading=(s.heading+yaw*70*dt+360)%360,a=heading*Math.PI/180;
 const targetX=2*(pitch*Math.sin(a)+roll*Math.cos(a)),targetY=2*(pitch*Math.cos(a)-roll*Math.sin(a));
 const blend=1-Math.exp(-4*dt),vx=s.vx+(targetX-s.vx)*blend,vy=s.vy+(targetY-s.vy)*blend;
 let vz=s.vz+((t-.5)*3-s.vz)*blend,alt=Math.max(0,s.alt+vz*dt);
 if(alt===0)vz=0;
 const x=s.x+(alt>0?vx*dt:0),y=s.y+(alt>0?vy*dt:0),battery=Math.max(0,s.battery-(.12+.25*t)*dt);
 const stable=alt>=1&&alt<=3&&Math.hypot(x,y)<=2&&Math.hypot(vx,vy,vz)<.35;
 const hold=stable?s.hold+dt:0,hovered=s.hovered||hold>=5;
 const failed=Math.hypot(x,y)>9||alt>6||battery<15;
 const passed=!failed&&hovered&&alt===0&&Math.hypot(x,y)<=2&&t<.1;
 return {x,y,alt,heading,vx,vy,vz,time:s.time+dt,battery,hold,hovered,passed,failed};
}
export const MATH=[
 {id:'electric',title:'Ohm’s law',formula:'I = V / R',prompt:'A 3 V teaching source is connected to a 100 Ω resistor. Calculate current in amperes.',answer:.03,unit:'A',working:'I = 3 / 100 = 0.03 A = 30 mA. P = VI = 0.09 W.',tolerance:.0001},
 {id:'energy',title:'Ideal battery energy',formula:'E = V × Q',prompt:'A hypothetical 12 V, 2 Ah source stores how many watt-hours?',answer:24,unit:'Wh',working:'E = 12 × 2 = 24 Wh. At a constant 60 W, ideal time is 24/60 = 0.4 h, before reserve/losses.',tolerance:.01},
 {id:'hover',title:'Ideal hover thrust',formula:'T per rotor = mg / 6',prompt:'A hypothetical 1.8 kg aircraft is hanging in steady level hover. With g = 9.81 m/s², calculate thrust per rotor in N.',answer:2.943,unit:'N',working:'W = 1.8 × 9.81 = 17.658 N. T = W / 6 = 2.943 N. Not a motor rating.',tolerance:.01},
 {id:'cg',title:'Centre of gravity',formula:'xCG = Σ(mx) / Σm',prompt:'Two mock masses: 0.4 kg at −0.10 m and 0.6 kg at +0.05 m. Find xCG in m.',answer:-.01,unit:'m',working:'(−0.04 + 0.03) / 1.0 = −0.01 m. 10 mm left of origin.',tolerance:.0001}
] as const;
