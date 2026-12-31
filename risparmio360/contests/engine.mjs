// Fixture-only research, not a legal determination or an enrollment/publishing engine.
import {createHash} from 'node:crypto';
import {sourceGate} from '../bridge.mjs';
const kinds=new Map([['draw','uncertain_prize'],['instant_win','uncertain_prize'],['skill','uncertain_prize'],['points','conditional_reward'],['guaranteed','conditional_reward'],['voucher','conditional_reward'],['freebie','in_kind'],['tester','selection_required']]);
const prizes=new Set(['goods','voucher','points','service','sample']);
const validTime=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().replace('.000Z','Z')===x;
const text=x=>typeof x==='string'&&x.trim().length>0&&x.length<=200&&!/[\x00-\x1f\x7f]/.test(x);
const cents=x=>Number.isSafeInteger(x)&&x>=0&&x<=100000000;
const norm=x=>x.normalize('NFKC').trim().toLowerCase();
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const demoUrl=x=>{try{const u=new URL(x);return typeof x==='string'&&u.origin==='https://example.invalid'&&!u.username&&!u.password&&!u.search&&!u.hash}catch{return false}};
export function reviewContests(rows,now){
 if(!Array.isArray(rows)||rows.length>250||!validTime(now))throw Error('INVALID_BATCH');
 const t=Date.parse(now), groups=new Map();
 const identity=r=>r&&[r.promoter,r.campaignId,r.edition].every(text)?hash([r.promoter,r.campaignId,r.edition].map(norm)):null;
 for(const r of rows){const key=identity(r);if(key)groups.set(key,(groups.get(key)||0)+1)}
 const items=rows.map((r,index)=>{
  const base={index,decision:'HOLD',publishAllowed:false,participationAllowed:false,winningProbability:null,expectedCashCents:null,recognizedRevenueCents:null};
  const hold=reason=>({...base,reason});
  if(!r||r.synthetic!==true)return hold('REAL_INPUT_DISABLED');
  const key=identity(r);if(!key||!text(r.title)||!kinds.has(r.kind))return hold('IDENTITY_OR_KIND');
  if(groups.get(key)>1)return hold('DUPLICATE_REVIEW');
  if(!sourceGate(r.sourceId).known||r.market!=='IT')return hold('SOURCE_OR_MARKET');
  if(!demoUrl(r.rulesUrl)||!demoUrl(r.sourceUrl))return hold('DEMO_LINK_ONLY');
  if(!Array.isArray(r.safetySignals)||r.safetySignals.length!==0)return hold('SAFETY_REVIEW');
  if(r.prizeKind==='cash')return hold('CASH_PRIZE_LEGAL_REVIEW');
  if(!prizes.has(r.prizeKind))return hold('PRIZE_UNKNOWN');
  if(r.rulesComplete!==true||r.rightsReviewed!==true||r.editionConsistent!==true||r.privacyReviewed!==true)return hold('DOCUMENTARY_REVIEW');
  if(![r.observedAt,r.opensAt,r.entryClosesAt].every(validTime)||r.opensAt>=r.entryClosesAt)return hold('INVALID_DATES');
  const observed=Date.parse(r.observedAt);if(observed>t||t-observed>86400000)return hold('STALE_OR_FUTURE');
  if(Date.parse(r.opensAt)>t)return hold('NOT_OPEN');
  if(!['free','purchase_linked'].includes(r.entryMode)||r.entryFeeCents!==0)return hold('ENTRY_TERMS');
  if(!cents(r.shippingCents)||!cents(r.purchaseCostCents))return hold('UNKNOWN_COST');
  if(r.entryMode==='free'&&r.purchaseCostCents!==0)return hold('COST_CONFLICT');
  if(r.kind==='freebie'&&r.entryMode!=='free')return hold('FREEBIE_PURCHASE_REQUIRED');
  if(r.entryMode==='purchase_linked'&&r.purchaseCostCents===0)return hold('COST_CONFLICT');
  if(r.registrationRequired!==true&&r.registrationRequired!==false)return hold('REGISTRATION_UNKNOWN');
  const deadlines=[r.entryClosesAt];
  if(r.registrationRequired){if(!validTime(r.registrationClosesAt))return hold('REGISTRATION_DEADLINE');deadlines.push(r.registrationClosesAt)}
  if(r.entryMode==='purchase_linked'){if(!validTime(r.purchaseClosesAt))return hold('PURCHASE_DEADLINE');deadlines.push(r.purchaseClosesAt)}
  if(r.phaseClosesAt!==null){if(!validTime(r.phaseClosesAt))return hold('PHASE_DEADLINE');deadlines.push(r.phaseClosesAt)}
  const closesAt=deadlines.sort()[0];if(Date.parse(closesAt)<=t)return hold('ENTRY_CLOSED');
  return {...base,decision:'RESEARCH_ONLY',opportunityId:key,category:r.kind,benefitType:kinds.get(r.kind),entryMode:r.entryMode,upfrontCents:r.purchaseCostCents+r.shippingCents,closesAt,eligibility:'NOT_VERIFIED',legalFilingVerified:false,preview:'[DEMO SINTETICA - NON PUBBLICARE] '+r.kind+' | Scadenza UTC '+closesAt+' | Requisiti e regolamento da verificare.'};
 });
 return {mode:'SYNTHETIC_CONTEST_RESEARCH',automaticFetch:false,automaticPublish:false,automaticEntry:false,summary:{received:items.length,research:items.filter(x=>x.decision==='RESEARCH_ONLY').length,hold:items.filter(x=>x.decision==='HOLD').length},items};
}
