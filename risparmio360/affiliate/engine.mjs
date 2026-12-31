import { createHash } from 'node:crypto';
const providers = new Set(['awin','tradedoubler','tradetracker']);
const types = new Set(['coupon','promotion','product','free_shipping','gift_with_purchase']);
const stamp = x => typeof x === 'string' && /(?:Z|[+-]\d\d:\d\d)$/.test(x) && Number.isFinite(Date.parse(x)) ? Date.parse(x) : NaN;
const safeUrl = x => {try {const u=new URL(x); return u.protocol==='https:' && !u.username && !u.password && ![...u.searchParams.keys()].some(k=>/token|secret|password|api.?key|authorization/i.test(k));} catch{return false;}};
const clean = x=>typeof x==='string' && x.trim().length>0 && x.length<=200;
export function reviewBatch(rows, {now, maxAgeHours=24}={}) {
  const t=stamp(now); if(!Number.isFinite(t)||!Number.isFinite(maxAgeHours)||maxAgeHours<=0||!Array.isArray(rows)||rows.length>1000) throw new Error('invalid_batch');
  const seen=new Set();
  return rows.map((r,index)=>{
    const issues=[];
    if(!r||typeof r!=='object'||Array.isArray(r)) return {index,decision:'HOLD',issues:['invalid_record'],publishAllowed:false};
    if(!providers.has(r.provider)) issues.push('provider');
    if(!clean(r.id)||!clean(r.merchantId)||!clean(r.title)) issues.push('identity');
    if(r.market!=='IT'||r.currency!=='EUR') issues.push('market');
    if(!types.has(r.type)) issues.push('type');
    if(r.type==='coupon'&&!clean(r.code)) issues.push('coupon_code');
    if(r.joined!==true) issues.push('merchant_not_approved');
    if(r.rightsReviewed!==true||!clean(r.rightsEvidence)) issues.push('rights_review');
    if(!safeUrl(r.termsUrl)||!safeUrl(r.affiliateUrl)) issues.push('url');
    const observed=stamp(r.observedAt), expires=stamp(r.expiresAt), starts=stamp(r.startsAt);
    if(!Number.isFinite(observed)||observed>t||t-observed>maxAgeHours*3600000) issues.push('observation');
    if(!Number.isFinite(expires)||expires<=t||!Number.isFinite(starts)||starts>t||starts>=expires) issues.push('validity');
    if(r.priceCents!==undefined&&(!Number.isSafeInteger(r.priceCents)||r.priceCents<0)) issues.push('price');
    if(r.type==='product'&&r.priceCents===undefined) issues.push('price_missing');
    if(r.synthetic!==true) issues.push('real_data_not_enabled');
    const key=JSON.stringify([r.provider,r.merchantId,r.id]);
    if(!issues.length&&seen.has(key)) issues.push('duplicate');
    if(!issues.length) seen.add(key);
    return {index,reference:createHash('sha256').update(key).digest('hex').slice(0,16),decision:issues.length?'HOLD':'SHADOW_REVIEW',issues,publishAllowed:false};
  });
}
