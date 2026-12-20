import {describe,it,expect,vi} from 'vitest';
import {enterViewportFullscreen} from './viewportFullscreen';

describe('3D viewport fullscreen',()=>{
  it('uses native fullscreen when the requested viewport becomes the fullscreen element',async()=>{
    const doc={fullscreenEnabled:true,fullscreenElement:null as Element|null};
    const el={requestFullscreen:vi.fn(async()=>{doc.fullscreenElement=el as unknown as Element})};
    expect(await enterViewportFullscreen(el,doc)).toBe('native');
    expect(el.requestFullscreen).toHaveBeenCalledOnce();
  });
  it('uses the expanded-page fallback on denied native requests',async()=>{
    const doc={fullscreenEnabled:true,fullscreenElement:null};
    const el={requestFullscreen:vi.fn(async()=>{throw new Error('denied')})};
    expect(await enterViewportFullscreen(el,doc)).toBe('fallback');
  });
  it('does not call the API when native fullscreen is unavailable',async()=>{
    const doc={fullscreenEnabled:false,fullscreenElement:null};
    const el={requestFullscreen:vi.fn(async()=>{})};
    expect(await enterViewportFullscreen(el,doc)).toBe('fallback');
    expect(el.requestFullscreen).not.toHaveBeenCalled();
    expect(await enterViewportFullscreen({} as HTMLElement,{...doc,fullscreenEnabled:true})).toBe('fallback');
  });
  it('uses fallback if a request resolves without actually entering fullscreen',async()=>{
    const el={requestFullscreen:vi.fn(async()=>{})};
    expect(await enterViewportFullscreen(el,{fullscreenEnabled:true,fullscreenElement:null})).toBe('fallback');
  });
});
