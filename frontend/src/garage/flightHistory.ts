import type {FlightSnapshot} from './flight';
export function historyPoints(history:FlightSnapshot['history'],key:'altitude'|'speed'|'battery'){
  let max=1;
  for(const item of history)max=Math.max(max,item[key]);
  const scale=300/Math.max(1,history.length-1);
  return history.map((item,i)=>[i*scale,58-56*item[key]/max].join(',')).join(' ');
}
