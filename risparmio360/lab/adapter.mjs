// Synthetic fixture transport only. No provider API contract is asserted.
import {discover} from '../universal.mjs';
import {createHash} from 'node:crypto';
const networks=new Set(['awin','tradedoubler','tradetracker']);
const fields=new Set(['id','merchantId','title','type','code','priceCents','startsAt','expiresAt','observedAt','market','currency']);
const envelopeFields=new Set(['schema','synthetic','provider','status','complete','records']);
const plain=x=>x!==null&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype;
const only=(x,keys)=>plain(x)&&Object.keys(x).every(k=>keys.has(k));
const stamp=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().replace('.000Z','Z')===x;
const str=x=>typeof x==='string'&&x.length>0&&x.length<=200&&!/[\x00-\x1f\x7f]/.test(x);
const blocked=reason=>({mode:'SYNTHETIC_LAB',status:'HOLD',reason,networkCalls:0,publishAllowed:false,events:[]});
export function runLab(envelope,now){
 if(!stamp(now))return blocked('CLOCK');
 if(!only(envelope,envelopeFields)||envelope.schema!=='lab-fixture-v1'||envelope.synthetic!==true||!networks.has(envelope.provider))return blocked('ENVELOPE');
 if(envelope.status!==200)return blocked('TRANSPORT_STATUS');
 if(envelope.complete!==true||!Array.isArray(envelope.records)||envelope.records.length>100)return blocked('INCOMPLETE_OR_LIMIT');
 if(envelope.records.some(r=>!only(r,fields)||!['id','merchantId','title','type','market','currency'].every(k=>str(r[k]))||!['startsAt','expiresAt','observedAt'].every(k=>stamp(r[k]))||(Object.hasOwn(r,'code')&&!str(r.code))||(Object.hasOwn(r,'priceCents')&&!Number.isSafeInteger(r.priceCents))))return blocked('RECORD_SCHEMA');
 const rows=envelope.records.map(r=>({route:'affiliate',data:{...r,provider:envelope.provider,joined:true,rightsReviewed:true,rightsEvidence:'DEMO-SYNTHETIC',termsUrl:'https://example.invalid/rules',affiliateUrl:'https://example.invalid/fixture',synthetic:true}}));
 const result=discover(rows,{now});
 const events=result.items.filter(r=>r.decision==='SHADOW_REVIEW').map(r=>({event:'lab_review_candidate',namespace:'affareradar:lab:v1',synthetic:true,category:r.category,id:createHash('sha256').update(JSON.stringify([envelope.provider,r.reference,now])).digest('hex'),publishAllowed:false}));
 return {mode:'SYNTHETIC_LAB',status:'REVIEW_ONLY',networkCalls:0,publishAllowed:false,summary:result.summary,items:result.items,events};
}
