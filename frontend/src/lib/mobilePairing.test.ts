import {beforeEach,afterEach,describe,expect,it,vi} from 'vitest';
import {openPhone,forgetPhone,pairingGone,rememberDesktop,restoreDesktop} from './mobilePairing';
beforeEach(()=>{const values=new Map<string,string>();vi.stubGlobal('sessionStorage',{getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>values.set(k,v),removeItem:(k:string)=>values.delete(k)});});
afterEach(()=>vi.unstubAllGlobals());
describe('pairing recovery',()=>{
 it('classifies only definitive credential failures as expired',()=>{
  for(const status of [0,403,409,422,429,500,502,503,504])expect(pairingGone(status)).toBe(false);
  for(const status of [401,404,410])expect(pairingGone(status)).toBe(true);
 });
 it('restores desktop pair ID without persisting QR secrets',()=>{
  rememberDesktop('flight',{pair_id:'session',expires_in_seconds:180,qr_svg_data:'secret',connect_url:'secret'});
  expect(restoreDesktop('flight')).toEqual({pair_id:'session',expires_in_seconds:0,qr_svg_data:'',connect_url:''});
  expect(restoreDesktop('field')).toBeNull();
  rememberDesktop('flight',null);expect(restoreDesktop('flight')).toBeNull();
 });
 it('resumes paired phone without submitting another QR code',async()=>{
  const fetchMock=vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({pair_id:'id',purpose:'flight',device_token:'test-token',server_time_ms:10}))).mockResolvedValueOnce(new Response(JSON.stringify({pair_id:'id',purpose:'flight',sequence:1024,command_id:1024,telemetry_sequence:0,server_time_ms:20})));
  vi.stubGlobal('fetch',fetchMock);
  await openPhone('flight','new-test-code','test');
  const resumed=await openPhone('flight',null,'test');
  expect(resumed.command_id).toBe(1024);
  expect(fetchMock.mock.calls[1][0]).toBe('/api/mobile-pairing/resume');
  expect(fetchMock.mock.calls[1][1].headers.Authorization).toBe('Bearer test-token');
  forgetPhone('flight');
  await expect(openPhone('flight',null,'test')).rejects.toMatchObject({status:410});
 });
});
