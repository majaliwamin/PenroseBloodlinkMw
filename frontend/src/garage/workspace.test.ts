import {describe,it,expect} from 'vitest';
import {studioFromParams,studioParams,studios} from './workspace';
describe('Garage workspace routing',()=>{
 it('defaults to the model, not a stacked list',()=>{expect(studioFromParams(new URLSearchParams())).toBe('assembly');expect(studioFromParams(new URLSearchParams('studio=missing'))).toBe('assembly')});
 it('preserves academy deep links and unrelated parameters',()=>{const p=new URLSearchParams('academy=1&utm_source=chatgpt.com');expect(studioFromParams(p)).toBe('academy');expect(studioParams(p,'cad').toString()).toBe('utm_source=chatgpt.com&studio=cad');expect(studioParams(p,'assembly').toString()).toBe('utm_source=chatgpt.com')});
 it('round-trips each unique dedicated studio',()=>{expect(studios).toHaveLength(12);expect(new Set(studios.map(x=>x.id)).size).toBe(12);for(const s of studios)expect(studioFromParams(studioParams(new URLSearchParams(),s.id))).toBe(s.id)});
});
