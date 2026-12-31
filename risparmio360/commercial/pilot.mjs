// Awin fixture-only pilot. No currency assumption, no transport, no publication.
import {createHash} from 'node:crypto';
import {assess} from '../gateway.mjs';
import {sourceGate} from '../bridge.mjs';
import {inspectFixture} from './awin-adapter.mjs';
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const hold=reason=>({mode:'SYNTHETIC_COMMERCIAL_PILOT',decision:'HOLD',reason,networkCalls:0,publishAllowed:false,items:[]});
export function pilot({readiness,fixture,now}={}){
 if(readiness?.provider!=='awin'||assess(readiness,now).status!=='HUMAN_REVIEW_REQUIRED'||!sourceGate('awin').known)return hold('READINESS');
 const result=inspectFixture(fixture,now);
 if(result.decision!=='REVIEW_ONLY')return hold(result.reason);
 const items=result.items.map(r=>{
  if(r.decision!=='SHADOW_REVIEW')return r;
  const opportunityId=digest(['awin',r.merchantId,r.offerId,r.start]);
  return {...r,opportunityId,observationId:digest([opportunityId,r.observedAt]),preview:'[DEMO SINTETICA - NON PUBBLICARE]\nAwin: '+r.type+' '+r.offerId+'\nScadenza UTC: '+r.end+'\nPrezzo e valuta: N/D\nCondizioni e diritti da verificare.',publishAllowed:false};
 });
 return {mode:'SYNTHETIC_COMMERCIAL_PILOT',decision:'REVIEW_ONLY',networkCalls:0,publishAllowed:false,items};
}
