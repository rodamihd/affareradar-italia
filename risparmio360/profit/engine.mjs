// Offline synthetic aggregate economics. No network or publishing.
const amount = n => Number.isSafeInteger(n) && n >= 0 && n <= 1e12;
const count = n => Number.isSafeInteger(n) && n >= 0 && n <= 1e9;
const categories = new Set(['cashback','freebie','coupon','promotion','product','free_shipping','gift_with_purchase']);
const channels = new Set(['telegram','website','newsletter']);
const ratio = (a,b) => a != null && b != null && b > 0 ? a/b : null;
const sum = (a,b) => a == null || b == null ? null : a+b;
export function analyze(rows) {
  if (!Array.isArray(rows) || rows.length > 1000) throw Error('invalid_batch');
  const ids = new Map();
  const key = r => JSON.stringify([r?.period,r?.channel,r?.category]);
  for (const r of rows) ids.set(key(r),(ids.get(key(r))||0)+1);
  return rows.map((r,index)=>{
    const issues=[];
    if(!r || r.synthetic!==true) return {index,decision:'HOLD',issues:['REAL_DATA_DISABLED'],publishAllowed:false};
    if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(r.period)||!channels.has(r.channel)||!categories.has(r.category)||r.currency!=='EUR') issues.push('scope');
    if(ids.get(key(r))>1) issues.push('duplicate_cohort');
    for(const f of ['impressions','clicks','confirmedOrders','posts','minutes']) if(r[f]!==null&&!count(r[f])) issues.push(f);
    for(const f of ['approvedGrossCents','reversedCents','paidCents','variableCostCents','hourlyLaborCents']) if(r[f]!==null&&!amount(r[f])) issues.push(f);
    if(r.clicks!=null&&r.impressions!=null&&r.clicks>r.impressions) issues.push('clicks_gt_impressions');
    // Cohorts require one attributed conversion per click at most by design.
    if(r.confirmedOrders!=null&&r.clicks!=null&&r.confirmedOrders>r.clicks) issues.push('orders_gt_clicks');
    if(r.reversedCents!=null&&r.approvedGrossCents!=null&&r.reversedCents>r.approvedGrossCents) issues.push('reversals_gt_gross');
    if(issues.length) return {index,decision:'HOLD',issues,publishAllowed:false};
    const net=r.approvedGrossCents==null||r.reversedCents==null?null:r.approvedGrossCents-r.reversedCents;
    const labor=r.minutes==null||r.hourlyLaborCents==null?null:Math.round(r.minutes/60*r.hourlyLaborCents);
    if(labor!=null&&!Number.isSafeInteger(labor)) return {index,decision:'HOLD',issues:['labor_overflow'],publishAllowed:false};
    const costs=sum(r.variableCostCents,labor);
    const contribution=net==null||costs==null?null:net-costs;
    return {index,period:r.period,channel:r.channel,category:r.category,decision:contribution==null?'INSUFFICIENT_DATA':'SHADOW_REVIEW',synthetic:true,ctr:ratio(r.clicks,r.impressions),conversionRate:ratio(r.confirmedOrders,r.clicks),approvedNetCents:net,paidCents:r.paidCents,laborCents:labor,contributionCents:contribution,contributionPerPostCents:ratio(contribution,r.posts),publishAllowed:false};
  });
}
// Do not compare cohorts across period/channel or rank incomplete or tiny samples.
export function rank(rows,{period,channel,minPosts=10}={}) {
  if(!Number.isSafeInteger(minPosts)||minPosts<1) throw Error('invalid_min_posts');
  return analyze(rows).filter(x=>x.decision==='SHADOW_REVIEW'&&x.period===period&&x.channel===channel&&rows[x.index].posts>=minPosts&&x.contributionPerPostCents!==null).sort((a,b)=>b.contributionPerPostCents-a.contributionPerPostCents||a.index-b.index);
}
