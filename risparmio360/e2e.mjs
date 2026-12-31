// Offline fixture pipeline only. No transport, secrets or publication.
import {bridge} from './bridge.mjs';
import {assess} from './gateway.mjs';
import {runLab} from './lab/adapter.mjs';
import {evaluate} from './cashback/engine.mjs';
import {analyze} from './profit/engine.mjs';
const demoUrl=x=>{try{return new URL(x).origin==='https://example.invalid' && !new URL(x).username && !new URL(x).password;}catch{return false;}};
const euro=x=>x===null?'N/D':(x/100).toFixed(2).replace('.',',')+' EUR';
export function runE2E({now,cashback=[],feeds=[],economics=[]}={}){
 if(!Array.isArray(cashback)||!Array.isArray(feeds)||cashback.length>500||feeds.length>5)throw Error('INVALID_BATCH');
 const rows=[],rejected=[];
 for(const c of cashback){
  if(c?.data?.synthetic!==true||!demoUrl(c.data.sourceUrl)||!demoUrl(c.data.rulesUrl)){rejected.push({reason:'DEMO_ONLY'});continue;}
  rows.push({sourceId:c.sourceId,route:'cashback',data:c.data});
 }
 for(const f of feeds){
  const e=f?.envelope;
  if(!e||f?.readiness?.provider!==e.provider||assess(f.readiness,now).status!=='HUMAN_REVIEW_REQUIRED'){rejected.push({reason:'READINESS_HOLD'});continue;}
  const lab=runLab(e,now);
  if(lab.status!=='REVIEW_ONLY'){rejected.push({reason:lab.reason});continue;}
  // Use Lab only as fixture-envelope gate; Bridge is authoritative for batch deduplication.
  for(const r of e.records)rows.push({sourceId:e.provider,route:'affiliate',data:{...r,provider:e.provider,joined:true,rightsReviewed:true,rightsEvidence:'DEMO-SYNTHETIC',termsUrl:'https://example.invalid/rules',affiliateUrl:'https://example.invalid/fixture',synthetic:true}});
 }
 const result=bridge(rows,now);
 const items=result.items.map((item,i)=>{
  const r=rows[i],d=r.data;
  let preview=null;
  if(item.decision==='SHADOW_REVIEW'){
   if(r.route==='cashback')preview=evaluate([d],now)[0].preview;
   else preview=['[DEMO SINTETICA - NON PUBBLICARE]',d.title,'Tipo: '+d.type,'Prezzo dichiarato: '+euro(item.priceCents),d.type==='coupon'?'Coupon demo: '+d.code:'','Scadenza (UTC): '+d.expiresAt,'Condizioni e disponibilita reali non verificate.'].filter(Boolean).join('\n');
  }
  return {...item,preview};
 });
 return {mode:'SYNTHETIC_E2E',asOf:now,automaticFetch:false,automaticPublish:false,summary:{received:rows.length,review:items.filter(x=>x.decision==='SHADOW_REVIEW').length,hold:items.filter(x=>x.decision==='HOLD').length,rejectedInputs:rejected.length},items,rejected,economics:analyze(economics)};
}
