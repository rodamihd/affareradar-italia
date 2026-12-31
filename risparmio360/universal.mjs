import {evaluate} from './cashback/engine.mjs';
import {reviewBatch} from './affiliate/engine.mjs';
const routes = new Set(['cashback','affiliate']);
const categories = new Set(['cashback','freebie','coupon','promotion','product','free_shipping','gift_with_purchase']);
const blocked = (index,route,issue) => ({index,route,decision:'HOLD',issues:[issue],publishAllowed:false});
const norm = v => typeof v==='string' ? v.normalize('NFKC').trim().toLowerCase() : '';
export function discover(rows,{now}={}) {
  if(typeof now!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(now)||!Number.isFinite(Date.parse(now))||new Date(now).toISOString().replace('.000Z','Z')!==now||!Array.isArray(rows)||rows.length>1000) throw Error('invalid_batch');
  const output = new Array(rows.length), queues={cashback:[],affiliate:[]};
  rows.forEach((r,i)=>{
    const route=routes.has(r?.route)?r.route:null;
    if(!route) {output[i]=blocked(i,null,'UNSUPPORTED_ROUTE');return;}
    if(r?.data?.synthetic!==true) {output[i]=blocked(i,route,'REAL_DATA_DISABLED');return;}
    queues[route].push({i,data:r.data});
  });
  for(const route of routes){
    const q=queues[route];
    const results=route==='cashback'?evaluate(q.map(x=>x.data),now):reviewBatch(q.map(x=>x.data),{now});
    const groups=new Map();
    if(route==='affiliate') q.forEach(({data},j)=>{const key=JSON.stringify([norm(data.provider),norm(data.merchantId),norm(data.id)]); const g=groups.get(key)||[];g.push(j);groups.set(key,g);});
    // Fail closed on all repeated affiliate identities: no trusted canonicalization yet.
    const repeated=new Set([...groups.values()].filter(g=>g.length>1).flat());
    results.forEach((r,j)=>{
      const {i,data}=q[j]; const category=route==='cashback'?data.kind:data.type;
      if(repeated.has(j)){output[i]=blocked(i,route,'REPEATED_AFFILIATE_ID_REVIEW');return;}
      if(r.decision!=='SHADOW_REVIEW'){output[i]={...blocked(i,route,'VALIDATION_FAILED'),issues:r.issues};return;}
      output[i]={index:i,route,category:categories.has(category)?category:null,decision:'SHADOW_REVIEW',issues:[],publishAllowed:false,reference:r.id??r.reference,benefit:route==='cashback'?{upfrontTotalCents:r.upfrontTotalCents,conditionalResidualCents:r.conditionalResidualCents}:null};
    });
  }
  // Cross-route and cross-network coupon codes may refer to different merchants.
  // Flag for review rather than merging or adding monetary benefits.
  const coupons=new Map();rows.forEach((r,i)=>{if(output[i].decision!=='SHADOW_REVIEW'||output[i].category!=='coupon')return;const code=norm(r.data.code);if(!code)return;const g=coupons.get(code)||[];g.push(i);coupons.set(code,g);});
  for(const g of coupons.values())if(g.length>1)for(const i of g)output[i]=blocked(i,output[i].route,'POSSIBLE_CROSS_SOURCE_DUPLICATE');
  return {version:'1.0',mode:'SYNTHETIC_SHADOW_ONLY',asOf:now,automaticFetch:false,automaticPublish:false,summary:{received:rows.length,review:output.filter(r=>r.decision==='SHADOW_REVIEW').length,hold:output.filter(r=>r.decision==='HOLD').length},items:output};
}
