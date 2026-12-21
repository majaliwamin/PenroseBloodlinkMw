/** Device-pixel-aware render resolution. Adaptive scale reduces GPU load without rendering below native CSS resolution on normal displays. */
export function pixelRatioFor(width:number,height:number,scale:number,lowPower:boolean,fullResolution=false,devicePixelRatio=1){
  const nativeRatio=Math.min(Math.max(1,devicePixelRatio||1),2);
  if(fullResolution)return nativeRatio;
  // Budget physical pixels, not CSS pixels. This preserves sharp text and edges on
  // high-density laptop/mobile screens while retaining a bounded low-power mode.
  const budget=lowPower?1_600_000:2_600_000;
  const adaptiveRatio=nativeRatio*Math.max(.7,Math.min(1,scale));
  const budgetRatio=Math.sqrt(budget/Math.max(1,width*height));
  return Math.min(nativeRatio,Math.max(1,Math.min(adaptiveRatio,budgetRatio)));
}
export class AdaptiveResolution {
  scale:number;
  private samples=0;
  private slow=0;
  private fast=0;
  private goodWindows=0;
  constructor(lowPower:boolean){this.scale=lowPower?.9:1;}
  /** Observe only consecutive active frames. Hysteresis avoids quality oscillation. */
  observe(cpuMs:number,intervalMs:number){
    this.samples++;
    if(cpuMs>26||intervalMs>45)this.slow++;
    if(cpuMs<15&&intervalMs<38)this.fast++;
    if(this.samples<24)return false;
    const before=this.scale;
    if(this.slow>=8){this.scale=Math.max(.7,Math.round((this.scale-.05)*100)/100);this.goodWindows=0;}
    else if(this.fast>=22){if(++this.goodWindows>=3){this.scale=Math.min(1,Math.round((this.scale+.025)*1000)/1000);this.goodWindows=0;}}
    else this.goodWindows=0;
    this.samples=this.slow=this.fast=0;
    return before!==this.scale;
  }
  reset(){this.samples=this.slow=this.fast=this.goodWindows=0;}
}
