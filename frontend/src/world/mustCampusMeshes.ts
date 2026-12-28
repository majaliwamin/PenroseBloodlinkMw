import * as THREE from 'three';
import { CAMPUS_BUILDINGS, CAMPUS_ROADS, MUST_CLINIC, MUST_ARRIVAL, MUST_PAD_HALF_X, MUST_PAD_HALF_Z, MUST_PAD_BORDER_M, MUST_PAD_LIFT_M,MUST_PAD_RING_LIFT_M,MUST_PAD_MARK_LIFT_M, campusClearOfStructures, segmentDistance } from './mustCampus';
import { CHUNK_SIZE_M, createVisualHeightSampler, type RegionProfile } from './terrain';

import {pavingTexture,UNTEXTURED_UV} from './pavingTexture';
type P = [number,number,number];
/** A single batched vertex-coloured mesh for all map objects owned by a terrain chunk. */
export function campusChunkMesh(profile:RegionProfile,startX:number,startZ:number,size=CHUNK_SIZE_M,onReady?:()=>void):{mesh:THREE.Mesh|null;buildings:number}{
  const endX=startX+size,endZ=startZ+size;
  const owns=(x:number,z:number)=>x>=startX&&x<endX&&z>=startZ&&z<endZ;
  const ground=createVisualHeightSampler(profile);
  const vertices:number[]=[],colors:number[]=[],uvs:number[]=[];
  let pavedSurface=true;
  const color=new THREE.Color();
  const tri=(a:P,b:P,c:P,shade:string)=>{color.set(shade);for(const p of [a,b,c]){vertices.push(p[0]-startX,p[1],p[2]-startZ);colors.push(color.r,color.g,color.b);uvs.push(...(pavedSurface?[p[0]/2,p[2]/2]:UNTEXTURED_UV));}};
  const quad=(a:P,b:P,c:P,d:P,shade:string)=>{tri(a,b,c,shade);tri(a,c,d,shade);};
  // Split each mapped road segment into short ribbons conforming to the terrain.
  // Width and paving are estimates when source tags do not specify them.
  for(const road of CAMPUS_ROADS){
    if(road.maxX<startX-10||road.minX>endX+10||road.maxZ<startZ-10||road.minZ>endZ+10)continue;
    const unpaved=/path|footway|track|steps/.test(road.kind)||/dirt|earth|gravel|unpaved/.test(road.surface);
    const shade=unpaved?'#af9473':'#676b69';
    const shoulder=unpaved?'#9b8469':'#87877d';
    const paved=!unpaved&&road.width>=3.6;
    for(let i=1;i<road.points.length;i++){
      const a=road.points[i-1],b=road.points[i],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
      if(len<.01)continue;
      const nx=-dz/len*road.width/2,nz=dx/len*road.width/2,segments=Math.ceil(len/2.5);
      for(let j=0;j<segments;j++){
        const t=j/segments,u=(j+1)/segments,x=a[0]+dx*t,z=a[1]+dz*t,xx=a[0]+dx*u,zz=a[1]+dz*u;
        if(!owns((x+xx)/2,(z+zz)/2))continue;
        const drape=(x:number,z:number,lift=.2):P=>[x,ground(x,z)+lift,z];
        // Visual-only shoulder wear and paving detail; alignment and elevation stay fixed.
        quad(drape(x+nx*1.08,z+nz*1.08,.19),drape(xx+nx*1.08,zz+nz*1.08,.19),drape(xx+nx,zz+nz,.195),drape(x+nx,z+nz,.195),shoulder);
        quad(drape(x-nx,z-nz,.195),drape(xx-nx,zz-nz,.195),drape(xx-nx*1.08,zz-nz*1.08,.19),drape(x-nx*1.08,z-nz*1.08,.19),shoulder);
        quad(drape(x+nx,z+nz),drape(xx+nx,zz+nz),drape(xx-nx,zz-nz),drape(x-nx,z-nz),shade);
        if(paved){
          const edge=Math.min(.2,.24/road.width);
          quad(drape(x+nx*.92,z+nz*.92,.213),drape(xx+nx*.92,zz+nz*.92,.213),drape(xx+nx*(.92-edge),zz+nz*(.92-edge),.213),drape(x+nx*(.92-edge),z+nz*(.92-edge),.213),'#c8c6b8');
          quad(drape(x-nx*(.92-edge),z-nz*(.92-edge),.213),drape(xx-nx*(.92-edge),zz-nz*(.92-edge),.213),drape(xx-nx*.92,zz-nz*.92,.213),drape(x-nx*.92,z-nz*.92,.213),'#c8c6b8');
          // Dashed centreline on wider campus roads.
          if(road.width>=5.2&&j%3!==2){
            const w=.09;
            quad(drape(x+nx*w/road.width,z+nz*w/road.width,.214),drape(xx+nx*w/road.width,zz+nz*w/road.width,.214),drape(xx-nx*w/road.width,zz-nz*w/road.width,.214),drape(x-nx*w/road.width,z-nz*w/road.width,.214),'#dfdac6');
          }
        }
      }
    }
  }
  pavedSurface=false;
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
  // Broadleaf landscaping is generated separately by vegetation.ts so tree
  // density and crown detail follow the environment quality profile.
  // MUST landing zone: campus plaza pad from the supplied campus design, batched into
  // this existing chunk mesh. Center and deck elevations stay compatible with flight/landing.
  for(const pad of [{x:0,z:0},MUST_ARRIVAL]){
    if(!owns(pad.x,pad.z))continue;
    const hx=MUST_PAD_HALF_X,hz=MUST_PAD_HALF_Z,b=MUST_PAD_BORDER_M,kerb=.7;
    const p=(x:number,z:number,lift=MUST_PAD_LIFT_M):P=>[pad.x+x,ground(pad.x+x,pad.z+z)+lift,pad.z+z];
    const fill=(x1:number,z1:number,x2:number,z2:number,lift:number,shade:string)=>quad(p(x1,z1,lift),p(x2,z1,lift),p(x2,z2,lift),p(x1,z2,lift),shade);
    // A continuous weathered concrete slab, with photographic pore/grit detail.
    // Very subtle slab colour variation replaces the high-contrast checkerboard.
    const tile=['#bdbbb7','#bebcb8','#bcbab6','#bdbbb7'];
    pavedSurface=true;
    const tx=8,tz=6,ix0=-hx+b,ix1=hx-b,iz0=-hz+b,iz1=hz-b;
    for(let ix=0;ix<tx;ix++)for(let iz=0;iz<tz;iz++){
      const x0=ix0+ix*(ix1-ix0)/tx,x1=ix0+(ix+1)*(ix1-ix0)/tx;
      const z0=iz0+iz*(iz1-iz0)/tz,z1=iz0+(iz+1)*(iz1-iz0)/tz;
      fill(x0,z0,x1,z1,MUST_PAD_LIFT_M,tile[(ix*3+iz*5)%4]);
    }
    pavedSurface=false;
    // Brick panel borders and grey kerb cap around the plaza.
    const brick=['#8f5a52','#a4594f','#96514a','#ad6a5e'];
    const brickStrip=(x1:number,z1:number,x2:number,z2:number,segments:number,offset:number)=>{
      for(let i=0;i<segments;i++){
        const t0=i/segments,t1=(i+1)/segments;
        fill(x1+(x2-x1)*t0,z1+(z2-z1)*t0,x1+(x2-x1)*t1,z1+(z2-z1)*t1,MUST_PAD_RING_LIFT_M,brick[(i+offset)%4]);
      }
    };
    fill(-hx,-hz,hx,-hz+kerb,MUST_PAD_RING_LIFT_M,'#8e8a84');
    fill(-hx,hz-kerb,hx,hz,MUST_PAD_RING_LIFT_M,'#8e8a84');
    fill(-hx,-hz,-hx+kerb,hz,MUST_PAD_RING_LIFT_M,'#8e8a84');
    fill(hx-kerb,-hz,hx,hz,MUST_PAD_RING_LIFT_M,'#8e8a84');
    brickStrip(ix0,-hz+kerb,ix1,-hz+b,8,0);
    brickStrip(ix0,hz-b,ix1,hz-kerb,8,2);
    brickStrip(-hx+kerb,iz0,-hx+b,iz1,6,1);
    brickStrip(hx-b,iz0,hx-kerb,iz1,6,3);
    // Corner paver panels.
    for(const [cx,cz] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
      const x0=cx<0?-hx:hx-b,z0=cz<0?-hz:hz-b;
      fill(x0,z0,x0+b,z0+b,MUST_PAD_RING_LIFT_M,'#706e6c');
      fill(x0+.2,z0+.2,x0+b-.2,z0+b-.2,MUST_PAD_RING_LIFT_M,'#d9d5ce');
    }
    // Low white kerb walls around the plaza.
    const kerbH=.25;
    const wall=(x1:number,z1:number,x2:number,z2:number,shade='#eee9e2')=>{
      quad([pad.x+x1,ground(pad.x+x1,pad.z+z1)+MUST_PAD_LIFT_M,pad.z+z1],[pad.x+x2,ground(pad.x+x2,pad.z+z2)+MUST_PAD_LIFT_M,pad.z+z2],[pad.x+x2,ground(pad.x+x2,pad.z+z2)+MUST_PAD_LIFT_M+kerbH,pad.z+z2],[pad.x+x1,ground(pad.x+x1,pad.z+z1)+MUST_PAD_LIFT_M+kerbH,pad.z+z1],shade);
      quad([pad.x+x1,ground(pad.x+x1,pad.z+z1)+MUST_PAD_LIFT_M+kerbH,pad.z+z1],[pad.x+x2,ground(pad.x+x2,pad.z+z2)+MUST_PAD_LIFT_M+kerbH,pad.z+z2],[pad.x+x2,ground(pad.x+x2,pad.z+z2)+MUST_PAD_RING_LIFT_M,pad.z+z2],[pad.x+x1,ground(pad.x+x1,pad.z+z1)+MUST_PAD_RING_LIFT_M,pad.z+z1],'#f4efe8');
    };
    wall(-hx,-hz,hx,-hz); wall(hx,-hz,hx,hz); wall(hx,hz,-hx,hz); wall(-hx,hz,-hx,-hz);
    // Central H landing mark and approach edge lines.
    const mark=(x:number,z:number):P=>[pad.x+x,ground(pad.x+x,pad.z+z)+MUST_PAD_MARK_LIFT_M,pad.z+z];
    for(const [x1,z1,x2,z2] of [[-1.7,-2.2,-1.1,2.2],[1.1,-2.2,1.7,2.2],[-1.1,-.35,1.1,.35]]) quad(mark(x1,z1),mark(x2,z1),mark(x2,z2),mark(x1,z2),'#f5f1e6');
    for(const s of [-1,1]) quad(mark(-2.8,s*2.8),mark(2.8,s*2.8),mark(2.8,s*2.95),mark(-2.8,s*2.95),'#d9d2bf');
  }
  if(!vertices.length)return {mesh:null,buildings};
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));geometry.computeVertexNormals();geometry.computeBoundingSphere();
  const map=pavingTexture(onReady);
  const material=new THREE.MeshStandardMaterial({vertexColors:true,map,roughness:.92,side:THREE.DoubleSide});
  material.addEventListener('dispose',()=>map.dispose());
  const mesh=new THREE.Mesh(geometry,material);mesh.name='Mapped MUST campus and virtual pads';
  return {mesh,buildings};
}

/** One mapped campus, all roads, buildings and training pads, committed before first display. */
export function completeCampusMesh(profile:RegionProfile,onReady?:()=>void){
  const minX=Math.floor(Math.min(0,...CAMPUS_BUILDINGS.map(b=>b.minX),...CAMPUS_ROADS.map(r=>r.minX))/CHUNK_SIZE_M)*CHUNK_SIZE_M;
  const minZ=Math.floor(Math.min(0,...CAMPUS_BUILDINGS.map(b=>b.minZ),...CAMPUS_ROADS.map(r=>r.minZ))/CHUNK_SIZE_M)*CHUNK_SIZE_M;
  const size=Math.ceil(Math.max(...CAMPUS_BUILDINGS.map(b=>b.maxX-minX),...CAMPUS_BUILDINGS.map(b=>b.maxZ-minZ),...CAMPUS_ROADS.map(r=>r.maxX-minX),...CAMPUS_ROADS.map(r=>r.maxZ-minZ),MUST_ARRIVAL.x-minX+20,MUST_ARRIVAL.z-minZ+20)/CHUNK_SIZE_M)*CHUNK_SIZE_M;
  const result=campusChunkMesh(profile,minX,minZ,size,onReady);if(result.mesh)result.mesh.position.set(minX,0,minZ);return result;
}
