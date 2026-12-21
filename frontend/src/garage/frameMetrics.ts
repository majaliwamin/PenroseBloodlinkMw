/** Render submission intervals, not GPU/display timing. Idle frames are not counted. */
export type FrameMetrics={firstFrameMs:number|null;fps:number|null;p95Ms:number|null};
export class FrameMeter{
  private first:number|null=null;
  private previous:number|null=null;
  private intervals:number[]=[];
  private sum=0;
  constructor(private startedAt:number){}
  draw(now:number):FrameMetrics|undefined{
    if(this.first===null){this.first=Math.round(now-this.startedAt);this.previous=now;return this.snapshot();}
    if(this.previous===null){this.previous=now;return;}
    const interval=now-this.previous;this.previous=now;
    if(interval<=0)return;
    this.intervals.push(interval);this.sum+=interval;
    if(this.sum<1000)return;
    const sorted=[...this.intervals].sort((a,b)=>a-b);
    const result={firstFrameMs:this.first,fps:Math.round(1000*this.intervals.length/this.sum),p95Ms:Math.round(sorted[Math.ceil(sorted.length*.95)-1])};
    this.intervals=[];this.sum=0;return result;
  }
  idle():FrameMetrics{this.previous=null;this.intervals=[];this.sum=0;return this.snapshot();}
  private snapshot():FrameMetrics{return {firstFrameMs:this.first,fps:null,p95Ms:null};}
}
