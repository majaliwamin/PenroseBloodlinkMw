import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {describe,expect,it} from 'vitest';
import {Garage3D,type Garage3DProps} from './Garage3D';
import {HOME_CAMERA} from './DroneViewport';

const base:Garage3DProps={camera:HOME_CAMERA,setCamera:()=>{},selected:null,onSelect:()=>{},explode:0,cutaway:false,isolate:null,hidden:[],wireframe:false};
describe('shared flight controller placement',()=>{
 it('places the controller after the canvas wrapper, inside the fullscreen shell',()=>{
   const html=renderToStaticMarkup(createElement(Garage3D,{...base,flightControls:createElement('button',null,'Test flight control')}));
   expect(html).toContain('class="garage3d-shell garage3d-with-controls"');
   expect(html).toMatch(/<div class="garage-canvas-wrap garage3d-wrap">[\s\S]*?<canvas[\s\S]*?<\/canvas>[\s\S]*?<\/div><section class="garage-flight-dock" aria-label="Flight controller"><button>Test flight control<\/button>[\s\S]*?<\/section><\/div>$/);
   expect(html).not.toContain('garage-flight-overlay');
   const canvasEnd=html.indexOf('<section class="garage-flight-dock"');
   expect(html.indexOf('garage-lighting-panel')).toBeGreaterThan(canvasEnd);
   expect(html.indexOf('garage-performance')).toBeGreaterThan(canvasEnd);
   expect(html).toContain('Reset view');
   expect(html).not.toMatch(/<details[^>]+open=/);
 });
 it('keeps non-flight engineering views free of the controller',()=>{
   const html=renderToStaticMarkup(createElement(Garage3D,base));
   expect(html).toContain('class="garage3d-shell"');
   expect(html).not.toContain('garage-flight-dock');
 });
});

