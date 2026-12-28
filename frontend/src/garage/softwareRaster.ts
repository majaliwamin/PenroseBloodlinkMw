/** Bounded-memory CPU triangle rasterizer for the existing Three.js aircraft meshes. */
import * as THREE from 'three';
const sun=new THREE.Vector3(.46,.8,.38).normalize();
interface TexturePixels{version:number;width:number;height:number;data:Uint8ClampedArray}
type Mat=THREE.MeshStandardMaterial|THREE.MeshBasicMaterial;
export class SoftwareRaster {
 private projected=new Float32Array(0);
 private depth=new Float32Array(0);
 private readonly textures=new WeakMap<THREE.Texture,TexturePixels>();
 private readonly vp=new THREE.Matrix4();
 private readonly mvp=new THREE.Matrix4();
 private readonly normalMatrix=new THREE.Matrix3();
 private readonly normal=new THREE.Vector3();
 private readonly mid=new THREE.Vector3();
 private readonly base=new THREE.Color();
 private readonly emission=new THREE.Color();
 private readonly world=new THREE.Vector3();
 private texture(map:THREE.Texture|undefined|null){
  if(!map)return;
  const cached=this.textures.get(map);if(cached?.version===map.version)return cached;
  const image=map.image as (HTMLCanvasElement&{data?:Uint8Array})|undefined;
  if(image?.data&&image.width&&image.height){
   const pixels={version:map.version,width:image.width,height:image.height,data:new Uint8ClampedArray(image.data)};
   this.textures.set(map,pixels);return pixels;
  }
  if(!image?.getContext||!image.width||!image.height)return;
  try{const ctx=image.getContext('2d');if(!ctx)return;
   const pixels={version:map.version,width:image.width,height:image.height,data:ctx.getImageData(0,0,image.width,image.height).data};
   this.textures.set(map,pixels);return pixels;
  }catch{return;}
 }
 draw(root:THREE.Object3D,camera:THREE.Camera,frame:ImageData,night:boolean){
  const {width:w,height:h,data}=frame,n=w*h;
  if(this.depth.length!==n)this.depth=new Float32Array(n);this.depth.fill(Infinity);
  this.vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
  const opaque:{mesh:THREE.Mesh;mat:Mat;start:number;count:number}[]=[],transparent:typeof opaque=[];
  root.traverseVisible(obj=>{
   if(!(obj instanceof THREE.Mesh)||!obj.layers.test(camera.layers))return;
   const geometry=obj.geometry,position=geometry.getAttribute('position');if(!position)return;
   const limit=geometry.index?.count??position.count;
   const push=(mat:Mat,start:number,count:number)=>{if(!mat.visible||mat.opacity<.015)return;
    const item={mesh:obj,mat,start,count:Math.min(count,limit-start)};
    (mat.transparent||!mat.depthWrite?transparent:opaque).push(item);};
   if(Array.isArray(obj.material)){for(const g of geometry.groups){const m=obj.material[g.materialIndex??0] as Mat|undefined;if(m)push(m,g.start,g.count);}}
   else push(obj.material as Mat,0,limit);
  });
  transparent.sort((a,b)=>this.world.setFromMatrixPosition(b.mesh.matrixWorld).distanceToSquared(camera.position)-this.world.setFromMatrixPosition(a.mesh.matrixWorld).distanceToSquared(camera.position));
  for(const {mesh,mat,start,count} of [...opaque,...transparent]){
   const g=mesh.geometry,pos=g.getAttribute('position'),norm=g.getAttribute('normal'),uv=g.getAttribute('uv'),colors=mat.vertexColors?g.getAttribute('color'):null,index=g.index;
   if(this.projected.length<pos.count*8)this.projected=new Float32Array(pos.count*8);
   const p=this.projected;
   this.mvp.multiplyMatrices(this.vp,mesh.matrixWorld);const m=this.mvp.elements;
   this.normalMatrix.getNormalMatrix(mesh.matrixWorld);
   for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i),j=i*8,ww=m[3]*x+m[7]*y+m[11]*z+m[15];
    p[j+4]=m[0]*x+m[4]*y+m[8]*z+m[12];p[j+5]=m[1]*x+m[5]*y+m[9]*z+m[13];
    p[j+6]=m[2]*x+m[6]*y+m[10]*z+m[14];p[j+7]=ww;
    const safeW=Math.abs(ww)<1e-8?1e-8:ww;
    p[j]=(1+p[j+4]/safeW)*w*.5;
    p[j+1]=(1-p[j+5]/safeW)*h*.5;
    p[j+2]=p[j+6]/safeW;
    if(norm){this.normal.fromBufferAttribute(norm,i).applyMatrix3(this.normalMatrix).normalize();const direct=this.normal.dot(sun);p[j+3]=Math.max(0,colors&&mat.side===THREE.DoubleSide?Math.abs(direct):direct);}
    else p[j+3]=.5;
   }
   const tex=this.texture(mat.map),basic=mat instanceof THREE.MeshBasicMaterial;
   this.base.copy(mat.color??new THREE.Color(0xc0c8d2)).convertLinearToSRGB();
   this.emission.set(0);if(mat instanceof THREE.MeshStandardMaterial)this.emission.copy(mat.emissive).multiplyScalar(Math.min(1,mat.emissiveIntensity*.4)).convertLinearToSRGB();
   const opacity=mat.opacity,clip=mat.clippingPlanes,wire=mat.wireframe??false,depthWrite=mat.depthWrite;
   const textured=Boolean(tex&&uv),repeat=mat.map?.wrapS===THREE.RepeatWrapping;
   const srgb=(c:number)=>c<=.0031308?12.92*c:1.055*Math.pow(c,1/2.4)-.055;
   const drawFace=(ax:number,ay:number,az:number,bx:number,by:number,bz:number,cx:number,cy:number,cz:number,
    aw:number,bw:number,cw:number,shade:number,rr:number,gg:number,bb:number,u0:number,v0:number,u1:number,v1:number,u2:number,v2:number)=>{
    if(!Number.isFinite(az+bz+cz)||Math.min(az,bz,cz)>1||Math.max(az,bz,cz)<-1)return;
    const area=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax);
    if(Math.abs(area)<.035||(mat.side===THREE.FrontSide&&area>=0)||(mat.side===THREE.BackSide&&area<=0))return;
    const minX=Math.max(0,Math.ceil(Math.min(ax,bx,cx)-.5)),maxX=Math.min(w-1,Math.floor(Math.max(ax,bx,cx)-.5));
    const minY=Math.max(0,Math.ceil(Math.min(ay,by,cy)-.5)),maxY=Math.min(h-1,Math.floor(Math.max(ay,by,cy)-.5));
    if(minX>maxX||minY>maxY)return;
    const inv=1/area;
    for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++){
     const dx=x+.5-ax,dy=y+.5-ay,t=((dx*(cy-ay)-dy*(cx-ax))*inv),u=(((bx-ax)*dy-(by-ay)*dx)*inv),v=1-t-u;
     if(t<0||u<0||v<0||wire&&Math.min(t,u,v)>.065)continue;
     const pixel=y*w+x,z=v*az+t*bz+u*cz-(mat.polygonOffset ? .00004 : 0);
     if(mat.depthTest&&z>this.depth[pixel]+1e-7)continue;
     let r=rr,g=gg,b=bb,alpha=opacity;
     if(textured&&tex){
      const invW=v/aw+t/bw+u/cw;
      let tu=(v*u0/aw+t*u1/bw+u*u2/cw)/invW,tv=(v*v0/aw+t*v1/bw+u*v2/cw)/invW;
      if(repeat){tu-=Math.floor(tu);tv-=Math.floor(tv);}
      const tx=Math.max(0,Math.min(tex.width-1,Math.floor(tu*tex.width))),ty=Math.max(0,Math.min(tex.height-1,Math.floor((1-tv)*tex.height))),j=(ty*tex.width+tx)*4;
      if(colors){r*=tex.data[j]/255;g*=tex.data[j+1]/255;b*=tex.data[j+2]/255;}
      else {r=tex.data[j];g=tex.data[j+1];b=tex.data[j+2];}
      alpha*=tex.data[j+3]/255;if(alpha<Math.max(.015,mat.alphaTest))continue;}
     const j=pixel*4,rest=1-alpha;data[j]=r*alpha+data[j]*rest;data[j+1]=g*alpha+data[j+1]*rest;data[j+2]=b*alpha+data[j+2]*rest;data[j+3]=255;if(depthWrite)this.depth[pixel]=z;
    }
   };
   for(let i=start;i+2<start+count;i+=3){
    const ai=index?index.getX(i):i,bi=index?index.getX(i+1):i+1,ci=index?index.getX(i+2):i+2;
    const a=ai*8,b=bi*8,c=ci*8;
    const da=p[a+6]+p[a+7],db=p[b+6]+p[b+7],dc=p[c+6]+p[c+7];
    if(Math.max(da,db,dc)<0)continue;
    if(clip?.length){this.mid.set((pos.getX(ai)+pos.getX(bi)+pos.getX(ci))/3,(pos.getY(ai)+pos.getY(bi)+pos.getY(ci))/3,(pos.getZ(ai)+pos.getZ(bi)+pos.getZ(ci))/3).applyMatrix4(mesh.matrixWorld);if(clip.some(plane=>plane.distanceToPoint(this.mid)<0))continue;}
    const shade=basic?1:(night?.45:.7)+(p[a+3]+p[b+3]+p[c+3])/3*(night?.3:.45);
    const cr=colors?srgb((colors.getX(ai)+colors.getX(bi)+colors.getX(ci))/3):1,cg=colors?srgb((colors.getY(ai)+colors.getY(bi)+colors.getY(ci))/3):1,cb=colors?srgb((colors.getZ(ai)+colors.getZ(bi)+colors.getZ(ci))/3):1;
    const rr=Math.min(255,255*(this.base.r*cr*shade+this.emission.r)),gg=Math.min(255,255*(this.base.g*cg*shade+this.emission.g)),bb=Math.min(255,255*(this.base.b*cb*shade+this.emission.b));
    const u0=textured?uv.getX(ai):0,v0=textured?uv.getY(ai):0,u1=textured?uv.getX(bi):0,v1=textured?uv.getY(bi):0,u2=textured?uv.getX(ci):0,v2=textured?uv.getY(ci):0;
    if(Math.min(da,db,dc)>=0){
      drawFace(p[a],p[a+1],p[a+2],p[b],p[b+1],p[b+2],p[c],p[c+1],p[c+2],p[a+7],p[b+7],p[c+7],shade,rr,gg,bb,u0,v0,u1,v1,u2,v2);
      continue;
    }
    // Clip triangles against the homogeneous near plane rather than dropping
    // every terrain triangle that crosses the camera (which left holes).
    const input=[[p[a+4],p[a+5],p[a+6],p[a+7],u0,v0],[p[b+4],p[b+5],p[b+6],p[b+7],u1,v1],[p[c+4],p[c+5],p[c+6],p[c+7],u2,v2]];
    const polygon:number[][]=[];
    for(let j=0;j<3;j++){
      const prev=input[(j+2)%3],curr=input[j],dp=prev[2]+prev[3],dn=curr[2]+curr[3];
      if((dp>=0)!==(dn>=0)){const t=dp/(dp-dn);polygon.push(prev.map((v,k)=>v+(curr[k]-v)*t));}
      if(dn>=0)polygon.push(curr);
    }
    const xy=(v:number[])=>[(1+v[0]/v[3])*w*.5,(1-v[1]/v[3])*h*.5,v[2]/v[3]];
    for(let j=1;j+1<polygon.length;j++){
      const a=polygon[0],b=polygon[j],c=polygon[j+1],pa=xy(a),pb=xy(b),pc=xy(c);
      drawFace(pa[0],pa[1],pa[2],pb[0],pb[1],pb[2],pc[0],pc[1],pc[2],a[3],b[3],c[3],shade,rr,gg,bb,a[4],a[5],b[4],b[5],c[4],c[5]);
    }
   }
  }
 }
}
