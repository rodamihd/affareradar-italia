// Offline multibrand review queue. Never sends requests or authorizes publishing.
import {pilot} from './pilot.mjs';
import {pilotTD} from './tradedoubler.mjs';
const engines=new Map([['awin',pilot],['tradedoubler',pilotTD]]);
const norm=x=>typeof x==='string'?x.normalize('NFKC').trim().toLowerCase():'';
const clock=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().replace('.000Z','Z')===x;
export function discoverCommercial({now,feeds=[]}={}){
 if(!clock(now)||!Array.isArray(feeds)||feeds.length>5)throw Error('INVALID_BATCH');
 const inputs=[],items=[],codes=new Map(),counts=new Map();
 for(const f of feeds)counts.set(f?.provider,(counts.get(f?.provider)||0)+1);
 feeds.forEach((f,feedIndex)=>{
  const provider=engines.has(f?.provider)?f.provider:f?.provider==='tradetracker'?'tradetracker':null;
  const reject=reason=>inputs.push({feedIndex,provider,decision:'HOLD',reason});
  if(!engines.has(provider))return reject(provider==='tradetracker'?'CONTRACT_NOT_VERIFIED':'UNKNOWN_PROVIDER');
  if(counts.get(provider)>1)return reject('MULTIPLE_ENVELOPES_REVIEW');
  const r=engines.get(provider)({now,readiness:f.readiness,fixture:f.fixture});
  if(r.decision!=='REVIEW_ONLY')return reject(r.reason);
  inputs.push({feedIndex,provider,decision:'REVIEW_ONLY'});
  for(const x of r.items){
   const base={feedIndex,index:x.index,provider,publishAllowed:false};
   if(x.decision!=='SHADOW_REVIEW'){items.push({...base,decision:'HOLD',reason:x.reason,preview:null});continue;}
   const category=x.type??x.category;
   const expiry=new Date(x.end??x.expiresAt).toISOString();
   const item={...base,decision:'SHADOW_REVIEW',category,opportunityId:x.opportunityId,observationId:x.observationId,expiresAt:expiry,priceCents:null,currency:null,discount:x.discount??null,preview:x.preview};
   items.push(item);
   if(category==='coupon'){
    const code=norm(provider==='awin'?f.fixture.offers[x.index]?.voucher?.code:f.fixture.vouchers[x.index]?.code);
    if(code){const g=codes.get(code)||[];g.push(item);codes.set(code,g);}
   }
  }
 });
 // A shared code is not proof of equivalence; never merge or add benefits.
 for(const group of codes.values())if(new Set(group.map(x=>x.provider)).size>1)for(const item of group){item.decision='HOLD';item.reason='CROSS_NETWORK_EQUIVALENCE_UNPROVEN';item.preview=null;}
 return {mode:'SYNTHETIC_COMMERCIAL_DISCOVERY',asOf:now,automaticFetch:false,automaticPublish:false,summary:{feeds:inputs.length,blockedFeeds:inputs.filter(x=>x.decision==='HOLD').length,items:items.length,review:items.filter(x=>x.decision==='SHADOW_REVIEW').length,hold:items.filter(x=>x.decision==='HOLD').length},inputs,items};
}
