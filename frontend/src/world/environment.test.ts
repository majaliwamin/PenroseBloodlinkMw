import * as THREE from 'three';
import {describe,expect,it,vi} from 'vitest';
import {WorldEnvironment,type EnvironmentSettings,type EnvironmentStats} from './environment';
import {locationById,DEFAULT_LOCATION_ID} from './geo';
import {CHUNK_SIZE_M} from './terrain';

describe('streamed world presentation',()=>{
  it('uses one metre-to-scene scale, unique nearest chunk requests and the final camera pose',()=>{
    vi.stubGlobal('document',{createElement:()=>({width:0,height:0,getContext:()=>null})});
    let clock=1000;
    const now=vi.spyOn(performance,'now').mockImplementation(()=>clock);
    const scene=new THREE.Scene(), renderer={toneMappingExposure:1} as THREE.WebGLRenderer;
    const lights={hemi:new THREE.HemisphereLight(),key:new THREE.DirectionalLight(),fill:new THREE.DirectionalLight(),rim:new THREE.DirectionalLight()};
    const scale=2.72/.62;
    const world=new WorldEnvironment(scene,renderer,scale,lights);
    try{
      const location=locationById(DEFAULT_LOCATION_ID);
      const settings:EnvironmentSettings={enabled:true,locationId:location.id,label:location.name,lat:location.lat,lng:location.lng,kind:location.kind,weatherId:'clear',timeHours:12};
      const samples:EnvironmentStats[]=[];
      world.setStatsCallback(stats=>samples.push(stats));
      clock+=600;world.update(settings,0,0,0);
      const surface=scene.getObjectByName('Continuous terrain') as THREE.Mesh;
      expect(surface).toBeInstanceOf(THREE.Mesh);
      expect(world.group.getObjectByName('Terrain')).toBeUndefined();
      for(let i=1;i<4;i++){clock+=600;world.update(settings,0,0,i/30);}
      expect(scene.getObjectByName('Continuous terrain')).toBe(surface);
      expect(world.group.scale.toArray()).toEqual([scale,scale,scale]);
      expect(samples.map(s=>s.chunksLoaded)).toEqual([1,2,3,4]);
      expect(samples.map(s=>s.chunksPending)).toEqual([samples[0].chunksPending,samples[0].chunksPending-1,samples[0].chunksPending-2,samples[0].chunksPending-3]);
      expect(world.group.children.filter(c=>c.name.startsWith('Chunk '))).toHaveLength(4);
      expect(world.groundHeightM(0,0)).toBeCloseTo(0,10);
      // At an origin rebase, chunk position and terrain vertices convert from metres together.
      clock+=600;
      const xM=1100,zM=900;
      const frame=world.update(settings,xM,zM,1);
      expect(frame.originX).toBe(xM);
      expect(frame.originZ).toBe(zM);
      world.group.updateMatrixWorld(true);
      for(const child of world.group.children){
        const [cx,cz]=child.name.slice(6).split(',').map(Number);
        expect(child.getWorldPosition(new THREE.Vector3()).x).toBeCloseTo((cx*CHUNK_SIZE_M-xM)*scale,5);
        expect(child.getWorldPosition(new THREE.Vector3()).z).toBeCloseTo((cz*CHUNK_SIZE_M-zM)*scale,5);
      }
      const camera=new THREE.PerspectiveCamera();
      camera.position.set(11,22,33);world.syncCamera(camera);
      expect(scene.getObjectByName('Daylight sky dome')?.position.toArray()).toEqual([11,22,33]);
      world.deactivate();expect(world.group.visible).toBe(false);
    }finally{world.dispose();now.mockRestore();vi.unstubAllGlobals();}
  },20000);
});
