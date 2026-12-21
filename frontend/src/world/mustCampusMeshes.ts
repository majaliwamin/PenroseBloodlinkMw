import * as THREE from 'three';
import { CAMPUS_BUILDINGS, CAMPUS_ROADS, MUST_CLINIC, MUST_ARRIVAL, MUST_PAD_RADIUS,MUST_PAD_LIFT_M,MUST_PAD_RING_LIFT_M,MUST_PAD_MARK_LIFT_M, campusClearOfStructures, segmentDistance } from './mustCampus';
import { CHUNK_SIZE_M, terrainHeightAt, type RegionProfile } from './terrain';

type P = [number,number,number];
/** A single batched vertex-coloured mesh for all map objects owned by a terrain chunk. */
export function campusChunkMesh(profile:RegionProfile,startX:number,startZ:number):{mesh:THREE.Mesh|null;buildings:number}{
  const size=CHUNK_SIZE_M,endX=startX+size,endZ=startZ+size;
  const owns=(x:number,z:number)=>x>=startX&&x<endX&&z>=startZ&&z<endZ;
  const ground=(x:number,z:number)=>terrainHeightAt(profile,x,z);
  const vertices:number[]=[],colors:number[]=[];
  const color=new THREE.Color();
  const tri=(a:P,b:P,c:P,shade:string)=>{color.set(shade);for(const p of [a,b,c]){vertices.push(p[0]-startX,p[1],p[2]-startZ);colors.push(color.r,color.g,color.b);}};
  const quad=(a:P,b:P,c:P,d:P,shade:string)=>{tri(a,b,c,shade);tri(a,c,d,shade);};
  // Split each mapped road segment into short ribbons conforming to the terrain.
  // Width and paving are estimates when source tags do not specify them.
  for(const road of CAMPUS_ROADS){
    if(road.maxX<startX-10||road.minX>endX+10||road.maxZ<startZ-10||road.minZ>endZ+10)continue;
    const shade=/path|footway|track|steps/.test(road.kind)||/dirt|earth|gravel|unpaved/.test(road.surface)?'#af9473':'#676b69';
    for(let i=1;i<road.points.length;i++){
      const a=road.points[i-1],b=road.points[i],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
      if(len<.01)continue;
      const nx=-dz/len*road.width/2,nz=dx/len*road.width/2,segments=Math.ceil(len/2.5);
      for(let j=0;j<segments;j++){
        const t=j/segments,u=(j+1)/segments,x=a[0]+dx*t,z=a[1]+dz*t,xx=a[0]+dx*u,zz=a[1]+dz*u;
        if(!owns((x+xx)/2,(z+zz)/2))continue;
        const drape=(x:number,z:number):P=>[x,ground(x,z)+.2,z];
        quad(drape(x+nx,z+nz),drape(xx+nx,zz+nz),drape(xx-nx,zz-nz),drape(x-nx,z-nz),shade);
      }
    }
  }
  let buildings=0;
  for(const b of CAMPUS_BUILDINGS){
    const cx=(b.minX+b.maxX)/2,cz=(b.minZ+b.maxZ)/2;
    if(!owns(cx,cz))continue;
    const points=b.points;
    if(points.length<3)continue;
    const clinic=b.id===MUST_CLINIC.id;

    const winding=points.reduce((sum,p,i)=>{const q=points[(i+1)%points.length];return sum+p[0]*q[1]-q[0]*p[1];},0)>=0?-1:1;
    const base=Math.max(...points.map(p=>ground(p[0],p[1]))),roof=base+b.height;
    const wall=clinic?'#bd8c83':b.name?'#d5b5aa':'#aa8767';
    for(let i=0;i<points.length;i++){
      const a=points[i],c=points[(i+1)%points.length],dx=c[0]-a[0],dz=c[1]-a[1],length=Math.hypot(dx,dz);
      if(length<.05)continue;
      const along=(t:number,y:number,offset=0):P=>[a[0]+dx*t-dz/length*offset*winding,y,a[1]+dz*t+dx/length*offset*winding];
      quad(along(0,ground(a[0],a[1])-.25),along(1,ground(c[0],c[1])-.25),along(1,roof),along(0,roof),wall);
      if(clinic){
        // A code-campus-informed facade: light horizontal floor bands, red-brick panels,
        // repeated glazed windows. No fabricated survey or image texture.
        for(const floor of [0,1,2]){
          const h=base+floor*b.height/3;
          quad(along(0,h-.05,.025),along(1,h-.05,.025),along(1,h+.38,.025),along(0,h+.38,.025),'#fff0dd');
          const count=Math.max(1,Math.floor(length/3.8));
          // Recessed-looking brick courses, batched with the facade.
          for(let course=1;course<11;course++){
            const y=h+.42+course*.25;
            quad(along(0,y,.031),along(1,y,.031),along(1,y+.012,.031),along(0,y+.012,.031),'#b47760');
          }
          for(let w=0;w<count;w++){
            const mid=(w+.5)/count,half=Math.min(.24/count,.65/length);
            const windowShape=(halfWidth:number,bottom:number,top:number,offset:number,shade:string)=>{
              const left=mid-halfWidth,right=mid+halfWidth,shoulder=floor===0?top-.36:top;
              quad(along(left,bottom,offset),along(right,bottom,offset),along(right,shoulder,offset),along(left,shoulder,offset),shade);
              if(floor===0)for(let j=0;j<12;j++){
                const a=j*Math.PI/12,b=(j+1)*Math.PI/12;
                tri(along(mid,shoulder,offset),along(mid+halfWidth*Math.cos(a),shoulder+.36*Math.sin(a),offset),along(mid+halfWidth*Math.cos(b),shoulder+.36*Math.sin(b),offset),shade);
              }
            };
            windowShape(half,h+.65,h+2.65,.045,'#f3eada');
            windowShape(half*.78,h+.78,h+2.51,.06,'#263d48');
            quad(along(mid-.025/length,h+.8,.075),along(mid+.025/length,h+.8,.075),along(mid+.025/length,h+2.2,.075),along(mid-.025/length,h+2.2,.075),'#71818a');
            const pillar=(w/count);
            quad(along(Math.max(0,pillar-.12/length),h,.085),along(Math.min(1,pillar+.12/length),h,.085),along(Math.min(1,pillar+.12/length),h+b.height/3,.085),along(Math.max(0,pillar-.12/length),h+b.height/3,.085),'#f6eee5');
          }
        }
        // Photo-reference upper-level white balustrade on long facade sections.
        if(length>18){
          const y=base+2*b.height/3;
          for(const h of [y+.12,y+.95])quad(along(.08,h,.34),along(.92,h,.34),along(.92,h+.12,.34),along(.08,h+.12,.34),'#f8f4ec');
          const rails=Math.ceil(length*.84/.45);
          for(let j=0;j<=rails;j++){const t=.08+.84*j/rails;quad(along(t-.035/length,y+.2,.34),along(t+.035/length,y+.2,.34),along(t+.035/length,y+.95,.34),along(t-.035/length,y+.95,.34),'#f8f4ec');}
        }
        // Vertical cream pilasters and glazed window mullions.
        for(const t of [0,1]){
          const half=Math.min(.5/length,.12);
          quad(along(Math.max(0,t-half),base,.075),along(Math.min(1,t+half),base,.075),along(Math.min(1,t+half),roof,.075),along(Math.max(0,t-half),roof,.075),'#f1e8db');
        }
        quad(along(0,roof-.38,.04),along(1,roof-.38,.04),along(1,roof,.04),along(0,roof,.04),'#fff3e7');
      }
    }
    const outline=points.map(p=>new THREE.Vector2(p[0],p[1]));
    const faces=THREE.ShapeUtils.triangulateShape(outline,[]);
    for(const [a,c,d] of faces)tri([points[a][0],roof,points[a][1]],[points[c][0],roof,points[c][1]],[points[d][0],roof,points[d][1]],clinic?'#9b918a':b.name&&b.height>=8?'#436ea2':'#756c63');
    // The supplied campus drawing depicts white bands, blue roofs and pink blocks.
    // For mapped rectangular blocks add shallow hip roofs; footprints remain unchanged.
    if(!clinic&&b.name&&b.height>=8&&points.length===4){
      const center=[cx,roof+Math.min(2.8,b.height*.22),cz] as P;
      for(let i=0;i<4;i++){
        const a=points[i],d=points[(i+1)%4];
        tri([a[0],roof+.015,a[1]],[d[0],roof+.015,d[1]],center,i%2?'#537eaf':'#37669c');
      }
    }
    buildings++;
  }
  // Reference-inspired broadleaf landscaping, not surveyed tree locations.
  // All geometry is batched into the chunk: no per-leaf draw calls.
  for(let z=Math.max(-110,Math.ceil(startZ/15)*15);z<Math.min(endZ,125);z+=15){
    for(let x=Math.max(-75,Math.ceil(startX/15)*15);x<Math.min(endX,180);x+=15){
      if(!owns(x,z)||!campusClearOfStructures(x,z,4)||segmentDistance(x,z,[0,0],[MUST_ARRIVAL.x,MUST_ARRIVAL.z])<10)continue;
      const seed=Math.abs(Math.sin(x*17.13+z*3.57)*43758.54)%1;
      if(seed>.42)continue;
      let state=(Math.floor(seed*2147483647)+1)>>>0;
      const rand=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
      const y=ground(x,z),h=4.2+rand()*3.8,r=1.35+rand()*1.05;
      const bark=['#594632','#72563d','#80664a','#493c30'];
      const greens=['#294c25','#365d2c','#47743a','#567f3c','#658d43','#3d6731'];
      const tube=(a:P,b:P,ra:number,rb:number,n=8)=>{
        const axis=new THREE.Vector3(b[0]-a[0],b[1]-a[1],b[2]-a[2]).normalize();
        const u=new THREE.Vector3().crossVectors(axis,Math.abs(axis.y)>.9?new THREE.Vector3(1,0,0):new THREE.Vector3(0,1,0)).normalize();
        const v=new THREE.Vector3().crossVectors(axis,u);
        const at=(p:P,rad:number,t:number):P=>[p[0]+rad*(u.x*Math.cos(t)+v.x*Math.sin(t)),p[1]+rad*(u.y*Math.cos(t)+v.y*Math.sin(t)),p[2]+rad*(u.z*Math.cos(t)+v.z*Math.sin(t))];
        for(let i=0;i<n;i++){const t=i*2*Math.PI/n,q=(i+1)*2*Math.PI/n;quad(at(a,ra,t),at(a,ra,q),at(b,rb,q),at(b,rb,t),bark[i%bark.length]);}
      };
      const trunk:P=[x,y+h*.55,z];
      tube([x,y-.08,z],[x+.09,y+h*.24,z-.06],.19,.13,10);
      tube([x+.09,y+h*.24,z-.06],trunk,.13,.075,10);
      const crown=(c:P,rx:number,ry:number,rz:number)=>{
        const rings:P[][]=[];
        for(let j=0;j<=6;j++){
          const phi=Math.PI*j/6,row:P[]=[];
          for(let i=0;i<10;i++){const t=i*Math.PI/5,k=.82+rand()*.36;row.push([c[0]+Math.sin(phi)*Math.cos(t)*rx*k,c[1]+Math.cos(phi)*ry*k,c[2]+Math.sin(phi)*Math.sin(t)*rz*k]);}
          rings.push(row);
        }
        for(let j=0;j<6;j++)for(let i=0;i<10;i++){const q=(i+1)%10;quad(rings[j][i],rings[j+1][i],rings[j+1][q],rings[j][q],greens[Math.min(5,Math.floor(rand()*4)+(j<3?2:0))]);}
      };
      const phase=rand()*Math.PI*2;
      for(let b=0;b<7;b++){
        const t=phase+b*2*Math.PI/7+(rand()-.5)*.45,reach=r*(.52+rand()*.38);
        const fork:P=[x+Math.cos(t)*reach*.48,y+h*(.57+rand()*.12),z+Math.sin(t)*reach*.48];
        const tip:P=[x+Math.cos(t)*reach,y+h*(.69+rand()*.12),z+Math.sin(t)*reach];
        tube(trunk,fork,.075,.04,6);tube(fork,tip,.04,.015,5);
        crown(tip,r*.48,h*.19,r*.48);
        for(let k=0;k<3;k++){
          const a=t+(k-1)*.85,leaf:P=[tip[0]+Math.cos(a)*r*.34,tip[1]+(rand()-.35)*h*.17,tip[2]+Math.sin(a)*r*.34];
          tube(tip,leaf,.018,.006,4);crown(leaf,r*(.24+rand()*.12),h*.105,r*.31);
        }
      }
      crown([x,y+h*.86,z],r*.63,h*.18,r*.59);
    }
  }
  // Simulated training pads, distinct from the real map: rings and cross markings.
  for(const pad of [{x:0,z:0},MUST_ARRIVAL]){
    if(!owns(pad.x,pad.z))continue;
    const center:P=[pad.x,ground(pad.x,pad.z)+MUST_PAD_LIFT_M,pad.z];
    const radial=(r:number,a:number,lift=MUST_PAD_LIFT_M):P=>{const x=pad.x+r*Math.cos(a),z=pad.z+r*Math.sin(a);return [x,ground(x,z)+lift,z];};
    for(let i=0;i<48;i++){const a=i*Math.PI/24,b=(i+1)*Math.PI/24;
      tri(center,radial(MUST_PAD_RADIUS,a),radial(MUST_PAD_RADIUS,b),'#364b50');
      quad(radial(4.8,a,MUST_PAD_RING_LIFT_M),radial(5.25,a,MUST_PAD_RING_LIFT_M),radial(5.25,b,MUST_PAD_RING_LIFT_M),radial(4.8,b,MUST_PAD_RING_LIFT_M),'#f2e6b8');
    }
    const mark=(x:number,z:number):P=>[pad.x+x,ground(pad.x+x,pad.z+z)+MUST_PAD_MARK_LIFT_M,pad.z+z];
    for(const [x1,z1,x2,z2] of [[-1.7,-2,-1.1,2],[1.1,-2,1.7,2],[-1.1,-.3,1.1,.3]])quad(mark(x1,z1),mark(x2,z1),mark(x2,z2),mark(x1,z2),'#fff9e9');
  }
  if(!vertices.length)return {mesh:null,buildings};
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geometry.computeVertexNormals();geometry.computeBoundingSphere();
  const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.92,side:THREE.DoubleSide});
  const mesh=new THREE.Mesh(geometry,material);mesh.name='Mapped MUST campus and virtual pads';
  return {mesh,buildings};
}
