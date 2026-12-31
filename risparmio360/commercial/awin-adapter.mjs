// Awin documented offer fields; our own offline envelope, not a native response parser.
const id = x => Number.isSafeInteger(x) && x > 0;
const text = (x,n=500) => typeof x==='string' && x.trim().length>0 && x.length<=n && !/[\x00-\x1f\x7f]/.test(x);
const time = x => {
  if(typeof x!=='string') return null;
  // Awin documentation explicitly defines offset-less timestamps as UTC.
  const s=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.000$/.test(x)?x+'Z':x;
  if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.000)?Z$/.test(s)) return null;
  const t=Date.parse(s); if(!Number.isFinite(t))return null;
  const utc=new Date(t).toISOString(); return utc===s.replace(/(?<!\.000)Z$/,'.000Z')?utc.replace('.000Z','Z'):null;
};
const demoUrl=x=>{try{const u=new URL(x);return typeof x==='string'&&u.origin==='https://example.invalid'&&!u.username&&!u.password&&!u.search&&!u.hash}catch{return false}};
export function requestPlan(page=1,pageSize=20){
 if(!Number.isInteger(page)||page<1||page>5||!Number.isInteger(pageSize)||pageSize<10||pageSize>100)throw Error('LIMIT');
 return {method:'POST',path:'/publisher/{publisherId}/promotions',body:{filters:{membership:'joined',regionCodes:['IT'],status:'active',type:'all'},pagination:{page,pageSize}},executionAllowed:false,networkCalls:0};
}
export function inspectFixture(input,now){
 const hold=reason=>({mode:'SYNTHETIC_ONLY',decision:'HOLD',reason,publishAllowed:false});
 const at=time(now); if(!at||!input||input.synthetic!==true||input.status!==200||input.complete!==true||!Array.isArray(input.offers)||input.offers.length>100)return hold('ENVELOPE');
 const observed=time(input.observedAt);if(!observed||Date.parse(observed)>Date.parse(at)||Date.parse(at)-Date.parse(observed)>86400000)return hold('FRESHNESS');
 const keys=new Map();for(const o of input.offers){const k=JSON.stringify([o?.advertiser?.id,o?.promotionId]);keys.set(k,(keys.get(k)||0)+1)}
 const items=input.offers.map((o,index)=>{
 const fail=reason=>({index,decision:'HOLD',reason,publishAllowed:false});
 if(!o||!id(o.promotionId)||!id(o.advertiser?.id)||!text(o.title,200)||!text(o.terms,10000))return fail('SCHEMA');
 if(keys.get(JSON.stringify([o.advertiser.id,o.promotionId]))>1)return fail('DUPLICATE');
 if(o.advertiser.joined!==true)return fail('MEMBERSHIP');
 if(!(o.regions?.all===true||o.regions?.all===false&&Array.isArray(o.regions.list)&&o.regions.list.some(r=>r?.countryCode==='IT')))return fail('REGION');
 const start=time(o.startDate),end=time(o.endDate);if(!start||!end||Date.parse(start)>Date.parse(at)||Date.parse(end)<=Date.parse(at)||start>=end)return fail('VALIDITY');
 if(!demoUrl(o.url)||!demoUrl(o.urlTracking))return fail('DEMO_LINK_ONLY');
 if(!['promotion','voucher'].includes(o.type)||o.type==='voucher'&&!text(o.voucher?.code,200))return fail('TYPE_OR_CODE');
 return {index,decision:'SHADOW_REVIEW',provider:'awin',merchantId:String(o.advertiser.id),offerId:String(o.promotionId),type:o.type==='voucher'?'coupon':'promotion',start,end,observedAt:observed,priceCents:null,currency:null,termsPresent:true,publishAllowed:false};
 });
 return {mode:'SYNTHETIC_ONLY',decision:'REVIEW_ONLY',items,publishAllowed:false,networkCalls:0};
}
