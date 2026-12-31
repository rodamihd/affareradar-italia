// Fixture-only adapter; program permissions are synthetic assertions, not verified rights.
import {createHash} from 'node:crypto';
import {assess} from '../gateway.mjs';
import {sourceGate} from '../bridge.mjs';
const types=new Map([[1,'coupon'],[2,'promotion'],[3,'gift_with_purchase'],[4,'free_shipping'],[6,'promotion']]);
const id=x=>Number.isSafeInteger(x)&&x>0;
const text=(x,n)=>typeof x==='string'&&x.trim().length>0&&x.length<=n&&!/[\x00-\x1f\x7f]/.test(x);
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const stamp=x=>{if(typeof x==='string'&&/^\d{13}$/.test(x))x=Number(x);if(Number.isSafeInteger(x)&&x>=0&&x<=8640000000000000)return x;if(typeof x!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(x))return NaN;const n=Date.parse(x);return Number.isFinite(n)&&new Date(n).toISOString().replace('.000Z','Z')===x?n:NaN;};
const demoUrl=x=>{try{const u=new URL(x);return typeof x==='string'&&u.origin==='https://example.invalid'&&!u.username&&!u.password&&!u.search&&!u.hash}catch{return false}};
export function plan(page=1,pageSize=20){if(!Number.isInteger(page)||page<1||page>5||!Number.isInteger(pageSize)||pageSize<1||pageSize>100)throw Error('LIMIT');return {method:'GET',origin:'https://api.tradedoubler.com',path:'/1.0/vouchers.json;pageSize='+pageSize+';page='+page+';languageId=it',credential:'VOUCHERS_TOKEN_SERVER_ONLY',executionAllowed:false,networkCalls:0};}
export function pilotTD({now,readiness,fixture}={}){
 const hold=reason=>({mode:'SYNTHETIC_TD',decision:'HOLD',reason,networkCalls:0,publishAllowed:false,items:[]});
 const t=stamp(now);if(!Number.isFinite(t)||readiness?.provider!=='tradedoubler'||assess(readiness,now).status!=='HUMAN_REVIEW_REQUIRED'||!sourceGate('tradedoubler').known)return hold('READINESS');
 if(!fixture||fixture.synthetic!==true||fixture.status!==200||fixture.complete!==true||!Array.isArray(fixture.vouchers)||fixture.vouchers.length>100||!Array.isArray(fixture.programs)||fixture.programs.length>100)return hold('ENVELOPE');
 const observed=stamp(fixture.observedAt);if(!Number.isFinite(observed)||observed>t||t-observed>86400000)return hold('FRESHNESS');
 const groups=new Map();for(const v of fixture.vouchers){const key=JSON.stringify([v?.programId,v?.id]);groups.set(key,(groups.get(key)||0)+1)}
 const items=fixture.vouchers.map((v,index)=>{
  const fail=reason=>({index,decision:'HOLD',reason,publishAllowed:false});
  if(!v||!id(v.id)||!id(v.programId)||!text(v.title,70)||!text(v.description,65535))return fail('SCHEMA');
  if(groups.get(JSON.stringify([v.programId,v.id]))>1)return fail('DUPLICATE');
  const matches=fixture.programs.filter(p=>p?.id===v.programId);if(matches.length!==1||matches[0].joined!==true||matches[0].market!=='IT'||matches[0].channelRights!==true)return fail('PROGRAM_RIGHTS');
  if(v.siteSpecific===true||v.exclusive===true)return fail('RESTRICTED_SITE');
  if(v.voucherTypeId===5)return fail('CONTEST_SEPARATE_REVIEW');
  const category=types.get(v.voucherTypeId);if(!category||v.voucherTypeId===1&&!text(v.code,256))return fail('TYPE_OR_CODE');
  const start=stamp(v.startDate),end=stamp(v.endDate),update=stamp(v.updateDate);if(![start,end,update].every(Number.isFinite)||start>t||end<=t||start>=end||update>observed)return fail('VALIDITY');
  for(const [key,check] of [['publishStartDate',n=>n<=t],['publishEndDate',n=>n>t]])if(Object.hasOwn(v,key)&&(!Number.isFinite(stamp(v[key]))||!check(stamp(v[key]))))return fail('PUBLISH_WINDOW');
  if(!demoUrl(v.defaultTrackUri)||!demoUrl(v.landingUrl))return fail('DEMO_LINK_ONLY');
  let discount=null;
  if(v.voucherTypeId===2){if(typeof v.discountAmount!=='number'||!Number.isFinite(v.discountAmount)||v.discountAmount<=0||typeof v.isPercentage!=='boolean'||(v.isPercentage&&v.discountAmount>100)||(!v.isPercentage&&v.currencyId!=='EUR'))return fail('DISCOUNT');discount={amount:v.discountAmount,unit:v.isPercentage?'percent':'EUR'};}
  const opportunityId=hash(['tradedoubler',v.programId,v.id,start]);
  return {index,provider:'tradedoubler',category,decision:'SHADOW_REVIEW',opportunityId,observationId:hash([opportunityId,observed]),priceCents:null,currency:null,discount,expiresAt:new Date(end).toISOString(),preview:'[DEMO SINTETICA - NON PUBBLICARE]\nTradedoubler: '+category+' '+v.id+'\nCondizioni e diritti reali da verificare.',publishAllowed:false};
 });
 return {mode:'SYNTHETIC_TD',decision:'REVIEW_ONLY',items,networkCalls:0,publishAllowed:false};
}
