// Offline readiness gate; never performs or authorizes external operations.
import {createHash} from 'node:crypto';
const matrix=Object.freeze({
  awin:['account','program','api_scope','data_rights','channel_rights','cost_review'],
  tradedoubler:['account','program','api_scope','data_rights','channel_rights','cost_review'],
  tradetracker:['account','program','api_scope','data_rights','channel_rights','cost_review'],
  scontomaggio:['acquisition_rights','data_rights','terms_review'],
  github:['repo_identity','base_revision','branch_scope','review_plan'],
  vercel:['project_identity','preview_isolation','cost_review','rollback_plan'],
  telegram:['channel_identity','channel_rights','content_review','test_destination']
});
const validTime=s=>typeof s==='string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().replace('.000Z','Z')===s;
const digest=s=>createHash('sha256').update(s).digest('hex');
export function assess(input,now){
 const out={mode:'SHADOW',provider:null,status:'BLOCKED',externalExecution:false,publish:false,blockers:[],planId:null};
 if(!input || typeof input!=='object' || !Object.hasOwn(matrix,input.provider)){out.blockers.push('UNKNOWN_PROVIDER');return out;}
 out.provider=input.provider;
 if(input.synthetic!==true)out.blockers.push('REAL_INPUT_NOT_SUPPORTED');
 if(input.operation!=='readiness_plan')out.blockers.push('OPERATION_DENIED');
 if(!validTime(now))out.blockers.push('INVALID_CLOCK');
 if(!Number.isSafeInteger(input.budgetCents)||input.budgetCents!==0)out.blockers.push('ZERO_BUDGET_REQUIRED');
 const evidence=input.evidence;
 if(!evidence||typeof evidence!=='object'||Array.isArray(evidence))out.blockers.push('INVALID_EVIDENCE');
 else for(const key of matrix[input.provider]){
  const e=Object.hasOwn(evidence,key)?evidence[key]:null;
  if(!e||e.reviewed!==true||typeof e.ref!=='string'||!/^DEMO-[A-Z0-9-]{1,60}$/.test(e.ref)||!validTime(e.expiresAt)||!validTime(now)||Date.parse(e.expiresAt)<=Date.parse(now))out.blockers.push('MISSING_OR_EXPIRED:'+key);
 }
 if(!out.blockers.length){out.status='HUMAN_REVIEW_REQUIRED';out.planId=digest(JSON.stringify([input.provider,now,matrix[input.provider].map(k=>[k,evidence[k].ref,evidence[k].expiresAt])]))}
 return out;
}
export function demoInput(provider){return {provider,synthetic:true,operation:'readiness_plan',budgetCents:0,evidence:Object.fromEntries((matrix[provider]||[]).map(k=>[k,{reviewed:true,ref:'DEMO-'+k.toUpperCase().replaceAll('_','-'),expiresAt:'2027-01-02T00:00:00Z'}]))};}
export const providers=Object.keys(matrix);
