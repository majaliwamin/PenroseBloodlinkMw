/** Resolution only: no geometry, physics, camera or input changes. */
export function pixelRatioFor(width:number,height:number,scale:number,lowPower:boolean,fullResolution=false){
  if(fullResolution)return 1;
  const budget=lowPower?480_000:900_000;
  return Math.min(scale,Math.sqrt(budget/Math.max(1,width*height)));
}
export class AdaptiveResolution {
  scale:number;
  private samples=0;
  private slow=0;
  private fast=0;
  private goodWindows=0;
  constructor(lowPower:boolean){this.scale=lowPower?.8:1;}
  /** Observe only consecutive active frames. Hysteresis avoids quality oscillation. */
  observe(cpuMs:number,intervalMs:number){
    this.samples++;
    if(cpuMs>26||intervalMs>45)this.slow++;
    if(cpuMs<15&&intervalMs<38)this.fast++;
    if(this.samples<24)return false;
    const before=this.scale;
    if(this.slow>=8){this.scale=Math.max(.55,Math.round((this.scale-.1)*100)/100);this.goodWindows=0;}
    else if(this.fast>=22){if(++this.goodWindows>=3){this.scale=Math.min(1,Math.round((this.scale+.05)*100)/100);this.goodWindows=0;}}
    else this.goodWindows=0;
    this.samples=this.slow=this.fast=0;
    return before!==this.scale;
  }
  reset(){this.samples=this.slow=this.fast=this.goodWindows=0;}
}
