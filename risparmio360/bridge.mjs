import {createHash} from 'node:crypto';
import {discover} from './universal.mjs';
import {readFileSync} from 'node:fs';
const registry=JSON.parse(readFileSync(new URL('./source_registry.json',import.meta.url))).sources;
const norm=x=>typeof x==='string'?x.normalize('NFKC').trim().toLowerCase():'';
const id=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const validTime=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().replace('.000Z','Z')===x;
export const money=x=>Number.isSafeInteger(x)&&x>=0?x:null;
export function sourceGate(sourceId){
 const s=registry.find(r=>r.id===sourceId);
 return {known:!!s,sourceId:s?.id??null,automaticFetch:false,publishAllowed:false,decision:s?'HUMAN_REVIEW_REQUIRED':'HOLD_UNKNOWN_SOURCE'};
}
export function bridge(rows,now){
 if(!Array.isArray(rows)||rows.length>1000||!validTime(now))throw Error('INVALID_BATCH');
 const hold=(index,reason)=>({index,decision:'HOLD',reason,publishAllowed:false});
 const result=rows.map((r,index)=>{
  const d=r?.data, route=r?.route, source=registry.find(s=>s.id===r?.sourceId);
  if(!source||d?.synthetic!==true)return hold(index,'SOURCE_OR_MODE');
  if(route==='affiliate'&&(source.kind!=='affiliate_network'||source.id!==d.provider))return hold(index,'SOURCE_MISMATCH');
  if(route==='cashback'&&!source.categories.includes(d.kind))return hold(index,'SOURCE_CATEGORY');
  if(route==='affiliate'&&![d.startsAt,d.expiresAt,d.observedAt].every(validTime))return hold(index,'INVALID_TIME');
  const checked=discover([{route,data:d}],{now}).items[0];
  if(checked.decision!=='SHADOW_REVIEW')return hold(index,'ENGINE_VALIDATION');
  const key=route==='affiliate'?[route,norm(d.provider),norm(d.merchantId),norm(d.id),d.startsAt]:[route,norm(d.promoter),norm(d.campaignId),norm(d.edition)];
  const opportunityId=id(key);
  return {index,decision:'SHADOW_REVIEW',opportunityId,observationId:id([opportunityId,d.observedAt]),sourceId:source.id,category:checked.category,synthetic:true,upfrontCents:money(checked.benefit?.upfrontTotalCents),conditionalResidualCents:money(checked.benefit?.conditionalResidualCents),priceCents:route==='affiliate'?money(d.priceCents):null,publishAllowed:false};
 });
 const groups=new Map();
 rows.forEach((r,i)=>{const d=r?.data;if(!d)return;const route=r.route;const parts=route==='affiliate'?[d.provider,d.merchantId,d.id,d.startsAt]:route==='cashback'?[d.promoter,d.campaignId,d.edition]:[];if(!parts.length||!parts.every(x=>norm(x)))return;const key=id([route,...parts.map(norm)]);const g=groups.get(key)||[];g.push(i);groups.set(key,g);});
 for(const g of groups.values())if(g.length>1)for(const i of g)result[i]=hold(i,'REPEATED_ID_REVIEW');
 for(let i=0;i<rows.length;i++)for(let j=i+1;j<rows.length;j++){
  if(!result[i].opportunityId||!result[j].opportunityId)continue;
  const a=rows[i].data,b=rows[j].data;
  if(result[i].category!=='coupon'||result[j].category!=='coupon'||!norm(a.code)||norm(a.code)!==norm(b.code))continue;
  if(rows[i].route==='affiliate'&&rows[j].route==='affiliate'&&a.provider===b.provider&&norm(a.merchantId)!==norm(b.merchantId))continue;
  result[i].decision='HOLD';result[j].decision='HOLD';result[i].reason=result[j].reason='COUPON_EQUIVALENCE_UNPROVEN';
 }
 return {mode:'SYNTHETIC_SHADOW_ONLY',automaticFetch:false,automaticPublish:false,items:result};
}
