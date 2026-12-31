import { createHash } from 'node:crypto';
const kinds = new Set(['cashback','freebie','coupon']);
const text = v => typeof v === 'string' && v.trim().length > 0 && v.length <= 500 && !/[\x00-\x1f\x7f]/.test(v);
const cents = v => Number.isSafeInteger(v) && v >= 0 && v <= 100000000;
const ts = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().replace('.000Z','Z') === v ? Date.parse(v) : NaN;
const https = v => {try {const u=new URL(v); return typeof v==='string' && u.protocol==='https:' && !u.username && !u.password && !u.port && !!u.hostname && !u.hash;} catch {return false;}};
const eur = n => new Intl.NumberFormat('it-IT',{style:'currency',currency:'EUR'}).format(n/100);
const hash = v => createHash('sha256').update(JSON.stringify(v)).digest('hex');
const identity = x => [x.promoter,x.campaignId,x.edition].map(v=>v.trim().toLowerCase());
export function evaluate(input, asOf) {
  const now=ts(asOf); if(!Number.isFinite(now)||!Array.isArray(input)||input.length>10000) throw Error('Invalid batch or UTC timestamp');
  const rows=input.map((raw,index)=>{
    const x=raw && typeof raw==='object' && !Array.isArray(raw)?raw:{}; const issues=[];
    for(const k of ['promoter','campaignId','edition','title','conditions','benefitDescription']) if(!text(x[k])) issues.push('INVALID_'+k);
    if(!kinds.has(x.kind)) issues.push('INVALID_KIND');
    if(x.market!=='IT') issues.push('MARKET_NOT_IT');
    if(!https(x.rulesUrl)||!https(x.sourceUrl)) issues.push('MISSING_HTTPS_SOURCE');
    if(x.officialRulesReviewed!==true || x.rightsReviewed!==true || x.availabilityReviewed!==true) issues.push('MISSING_DECLARED_REVIEW');
    const observed=ts(x.observedAt), start=ts(x.startsAt), end=ts(x.endsAt), claim=ts(x.claimEndsAt);
    if(![observed,start,end,claim].every(Number.isFinite)||start>end||claim<end) issues.push('INVALID_DATES');
    if(Number.isFinite(observed)&&(observed>now||now-observed>86400000)) issues.push('STALE_OR_FUTURE_EVIDENCE');
    if(Number.isFinite(start)&&start>now) issues.push('NOT_STARTED');
    if(Number.isFinite(end)&&now>=end) issues.push('EXPIRED');
    if(!cents(x.upfrontCents)||!cents(x.shippingCents)) issues.push('INVALID_COST');
    if(x.kind==='cashback'||x.kind==='coupon') {
      if(!cents(x.benefitMaxCents)||x.benefitMaxCents===0||!cents(x.upfrontCents)||!cents(x.shippingCents)||x.benefitMaxCents>x.upfrontCents+x.shippingCents) issues.push('INVALID_BENEFIT');
      if(x.kind==='cashback'&&!text(x.claimMethod)) issues.push('MISSING_CLAIM_METHOD');
    } else if(x.kind==='freebie' && (x.benefitMaxCents!==null||x.upfrontCents!==0)) issues.push('FREEBIE_COST_OR_VALUE');
    if(x.synthetic!==true) issues.push('REAL_DATA_REQUIRES_SEPARATE_VALIDATION');
    const id=['promoter','campaignId','edition'].every(k=>text(x[k]))?hash(identity(x)):null;
    const cost=cents(x.upfrontCents)&&cents(x.shippingCents)?x.upfrontCents+x.shippingCents:null;
    const residual=cost!==null&&cents(x.benefitMaxCents)&&x.benefitMaxCents<=cost?cost-x.benefitMaxCents:null;
    return {index,id,x,issues,cost,residual};
  });
  const groups=new Map(); for(const r of rows) if(r.id) {const g=groups.get(r.id)||[];g.push(r);groups.set(r.id,g);}
  for(const g of groups.values()) if(g.length>1){
    const comparable=r=>JSON.stringify([r.x.kind,r.x.upfrontCents,r.x.shippingCents,r.x.benefitMaxCents,r.x.startsAt,r.x.endsAt,r.x.claimEndsAt,r.x.rulesUrl,r.x.conditions,r.x.claimMethod,r.x.benefitDescription,r.x.market,r.x.title,r.x.synthetic,r.x.officialRulesReviewed,r.x.rightsReviewed,r.x.availabilityReviewed]);
    if(new Set(g.map(comparable)).size>1||g.some(r=>r.issues.length)) for(const r of g) r.issues.push('DUPLICATE_CONFLICT_OR_INVALID');
    else for(const r of g.slice(1)) r.issues.push('DUPLICATE');
  }
  return rows.map(({index,id,x,issues,cost,residual})=>({index,id,kind:kinds.has(x.kind)?x.kind:null,decision:issues.length?'HOLD':'SHADOW_REVIEW',issues,synthetic:x.synthetic===true,upfrontTotalCents:cost,conditionalResidualCents:x.kind==='cashback'||x.kind==='coupon'?residual:null,publishAllowed:false,preview:issues.length?null:[`[DEMO SINTETICA - NON PUBBLICARE] ${x.title}`,`Tipo: ${x.kind}`,`Esborso prima del beneficio: ${eur(cost)}`,x.kind==='freebie'?'Omaggio in natura; eventuale spedizione inclusa nel costo indicato.':`Beneficio massimo condizionato: ${eur(x.benefitMaxCents)}; costo residuo teorico: ${eur(residual)}`,`Condizioni: ${x.conditions}`,`Beneficio: ${x.benefitDescription}`,`Termine partecipazione (UTC): ${x.endsAt}`,`Termine richiesta (UTC): ${x.claimEndsAt}`,x.kind==='cashback'?`Richiesta: ${x.claimMethod}`:'',`Regolamento demo: ${x.rulesUrl}`].filter(Boolean).join('\n')}));
}
