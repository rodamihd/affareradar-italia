import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const registry=JSON.parse(readFileSync(new URL('../source_registry.json',import.meta.url))).sources;
const time=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().replace('.000Z','Z')===x;
const ident=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(x);
const fields=new Set(['sourceId','campaignId','edition','category','observedAt','expiresAt','sourceUrl','market','evidenceRef','rightsRef','reviewerRef','reviewedAt','rightsExpiresAt','manualReviewAllowed','commercialReuseAllowed','priceCents','currency']);
const categories=new Set(['cashback','freebie','coupon','contest','tester','promotion','product','flyer','points','voucher']);
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
function sourceUrl(x,source){try{const u=new URL(x),s=new URL(source.url);return typeof x==='string'&&x.length<=500&&u.protocol==='https:'&&u.origin===s.origin&&!u.username&&!u.password&&!u.search&&!u.hash}catch{return false}}
export function reviewIntake(rows,now){
 if(!Array.isArray(rows)||rows.length>100||!time(now))throw Error('INVALID_BATCH');
 const counts=new Map();const key=r=>r&&[r.sourceId,r.campaignId,r.edition].every(ident)?hash([r.sourceId,r.campaignId.toLowerCase(),r.edition.toLowerCase()]):null;
 for(const r of rows){const k=key(r);if(k)counts.set(k,(counts.get(k)||0)+1)}
 const items=rows.map((r,index)=>{
  const base={index,decision:'HOLD',publishAllowed:false,automaticFetch:false};const hold=reason=>({...base,reason});
  if(!r||typeof r!=='object'||Array.isArray(r)||Object.keys(r).some(k=>!fields.has(k)))return hold('SCHEMA');
  const k=key(r),s=registry.find(x=>x.id===r.sourceId);if(!k||!s||r.market!=='IT'||!categories.has(r.category)||!s.categories.includes(r.category))return hold('SOURCE_OR_CATEGORY');
  if(counts.get(k)>1)return hold('DUPLICATE');
  if(!sourceUrl(r.sourceUrl,s))return hold('SOURCE_URL');
  if(![r.observedAt,r.expiresAt].every(time)||r.observedAt>now||Date.parse(now)-Date.parse(r.observedAt)>86400000||r.expiresAt<=now)return hold('FRESHNESS');
  if(![r.evidenceRef,r.rightsRef,r.reviewerRef].every(ident)||r.manualReviewAllowed!==true||r.commercialReuseAllowed!==true||![r.reviewedAt,r.rightsExpiresAt].every(time)||r.reviewedAt>now||r.rightsExpiresAt<=now||r.reviewedAt<r.observedAt)return hold('RIGHTS_EVIDENCE_REQUIRED');
  if(r.priceCents!==null&&(!Number.isSafeInteger(r.priceCents)||r.priceCents<0||r.priceCents>100000000||r.currency!=='EUR'))return hold('PRICE');
  if(r.priceCents===null&&r.currency!==null)return hold('PRICE');
  return {...base,decision:'HUMAN_REVIEW_REQUIRED',opportunityId:k,sourceId:r.sourceId,category:r.category,observedAt:r.observedAt,expiresAt:r.expiresAt,priceCents:r.priceCents,currency:r.currency,rightsIndependentlyVerified:false,reason:'DECLARATIONS_NOT_PROOF'};
 });
 return {mode:'LOCAL_MANUAL_REVIEW',automaticFetch:false,automaticPublish:false,summary:{received:items.length,review:items.filter(x=>x.decision==='HUMAN_REVIEW_REQUIRED').length,hold:items.filter(x=>x.decision==='HOLD').length},items};
}
