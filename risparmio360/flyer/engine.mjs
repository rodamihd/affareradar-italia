// VolantinoRadar: synthetic local fixtures, never a live price or publication.
const time=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().replace('.000Z','Z')===x;
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(x);
const cents=x=>Number.isSafeInteger(x)&&x>=0&&x<=100000000;
const positive=x=>Number.isSafeInteger(x)&&x>0&&x<=1000000;
const gtin=x=>typeof x==='string'&&/^(\d{8}|\d{12}|\d{13}|\d{14})$/.test(x)&&[...x].reverse().reduce((s,c,i)=>s+Number(c)*(i%2?3:1),0)%10===0;
const link=x=>{try{const u=new URL(x);return typeof x==='string'&&u.origin==='https://example.invalid'&&!u.username&&!u.password&&!u.search&&!u.hash}catch{return false}};
const units=new Set(['g','ml','piece']);
const key=r=>JSON.stringify([r?.storeId,r?.gtin,r?.packQuantity,r?.unit]);
export function reviewFlyers(rows,{now,area}={}){
 if(!Array.isArray(rows)||rows.length>1000||!time(now)||!id(area))throw Error('INVALID_BATCH');
 const counts=new Map(),t=Date.parse(now);for(const r of rows)counts.set(key(r),(counts.get(key(r))||0)+1);
 const items=rows.map((r,index)=>{
  const hold=reason=>({index,decision:'HOLD',reason,publishAllowed:false});
  if(!r||r.synthetic!==true)return hold('REAL_INPUT_DISABLED');
  if(r.market!=='IT'||r.area!==area||!id(r.storeId)||!id(r.flyerId))return hold('STORE_SCOPE');
  if(!gtin(r.gtin)||!positive(r.packQuantity)||!units.has(r.unit))return hold('PRODUCT_IDENTITY');
  if(counts.get(key(r))>1)return hold('DUPLICATE_REVIEW');
  if(!link(r.sourceUrl)||r.rightsReviewed!==true||r.termsReviewed!==true||r.stockReviewed!==true)return hold('EVIDENCE');
  if(![r.observedAt,r.startsAt,r.endsAt].every(time)||r.startsAt>=r.endsAt||r.startsAt>now||r.endsAt<=now)return hold('VALIDITY');
  if(Date.parse(r.observedAt)>t||t-Date.parse(r.observedAt)>86400000)return hold('FRESHNESS');
  if(r.currency!=='EUR'||!cents(r.priceCents)||!cents(r.mandatoryExtraCents))return hold('PRICE');
  if(r.loyaltyRequired!==false||r.minimumPacks!==1)return hold('CONDITIONAL_TERMS');
  if(!positive(r.maxPacks))return hold('QUANTITY_LIMIT');
  const baseCents=r.priceCents+r.mandatoryExtraCents;
  let couponCents=null;
  if(r.coupon!==null){const c=r.coupon;if(!c||!cents(c.discountCents)||c.discountCents>r.priceCents||c.reviewed!==true||c.stackAllowed!==true||c.appliesPerPack!==true||!time(c.endsAt)||c.endsAt<=now)return hold('COUPON_UNVERIFIED');couponCents=c.discountCents;}
  const unitFactor=r.unit==='piece'?1:1000;
  return {index,decision:'SHADOW_REVIEW',storeId:r.storeId,gtin:r.gtin,packQuantity:r.packQuantity,unit:r.unit,maxPacks:r.maxPacks,baseCents,conditionalCouponCents:couponCents,conditionalCostCents:couponCents===null?null:baseCents-couponCents,baseUnitCents:baseCents*unitFactor/r.packQuantity,unitBasis:r.unit==='g'?'kg':r.unit==='ml'?'L':'piece',publishAllowed:false};
 });
 return {mode:'SYNTHETIC_FLYER_REVIEW',area,asOf:now,automaticFetch:false,automaticPublish:false,items};
}
// Identical product/pack basket only; no mixed-store travel or conditional coupon savings.
export function compareBasket(rows,needs,options){
 if(!Array.isArray(needs)||!needs.length||needs.length>100||needs.some(n=>!gtin(n?.gtin)||!positive(n.packQuantity)||!units.has(n.unit)||!positive(n.packs)))throw Error('INVALID_BASKET');
 const keys=needs.map(n=>JSON.stringify([n.gtin,n.packQuantity,n.unit]));if(new Set(keys).size!==keys.length)throw Error('DUPLICATE_NEED');
 const review=reviewFlyers(rows,options),stores=[...new Set(review.items.filter(x=>x.decision==='SHADOW_REVIEW').map(x=>x.storeId))];
 const comparisons=stores.map(storeId=>{let total=0;const missing=[];needs.forEach((n,i)=>{const x=review.items.find(x=>x.decision==='SHADOW_REVIEW'&&x.storeId===storeId&&JSON.stringify([x.gtin,x.packQuantity,x.unit])===keys[i]);if(!x||x.maxPacks<n.packs){missing.push(i);return;}const next=total+x.baseCents*n.packs;if(!Number.isSafeInteger(next)){missing.push(i);return;}total=next;});return {storeId,complete:missing.length===0,totalCents:missing.length?null:total,missing,publishAllowed:false};});
 return {mode:review.mode,comparisons:comparisons.sort((a,b)=>(a.totalCents??Infinity)-(b.totalCents??Infinity)),travelCostsIncluded:false,couponsIncluded:false,automaticPublish:false};
}
