import data from './mustCampusLanduse.json';
const polygons=data.map(p=>({...p,minX:Math.min(...p.points.map(v=>v[0])),maxX:Math.max(...p.points.map(v=>v[0])),minZ:Math.min(...p.points.map(v=>v[1])),maxZ:Math.max(...p.points.map(v=>v[1]))}));
export function campusLanduse(x:number,z:number):string|undefined{
 for(const p of polygons){
  if(x<p.minX||x>p.maxX||z<p.minZ||z>p.maxZ)continue;
  let inside=false;
  for(let i=0,j=p.points.length-1;i<p.points.length;j=i++){
   const a=p.points[i],b=p.points[j];
   if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])inside=!inside;
  }
  if(inside)return p.kind;
 }
}
