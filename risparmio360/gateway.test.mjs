import {test} from 'node:test';
import assert from 'node:assert/strict';
import {assess,demoInput,providers} from './gateway.mjs';
const now='2026-12-31T22:00:00Z';
for(const p of providers)test(p+' complete synthetic plan requires human review',()=>{let r=assess(demoInput(p),now);assert.equal(r.status,'HUMAN_REVIEW_REQUIRED');assert.equal(r.externalExecution,false);assert.equal(r.publish,false);assert.match(r.planId,/^[a-f0-9]{64}$/)});
for(const [name,mutate] of Object.entries({unknown:p=>p.provider='__proto__',real:p=>p.synthetic=false,publish:p=>p.operation='publish',deploy:p=>p.operation='deploy',positive:p=>p.budgetCents=1,missingBudget:p=>delete p.budgetCents,missingEvidence:p=>delete p.evidence,missingScope:p=>delete p.evidence.api_scope,expired:p=>p.evidence.api_scope.expiresAt=now,unreviewed:p=>p.evidence.api_scope.reviewed=false,invalidRef:p=>p.evidence.api_scope.ref='arbitrary text'}))test(name+' blocks',()=>{let p=demoInput('awin');mutate(p);let r=assess(p,now);assert.equal(r.status,'BLOCKED');assert.equal(r.externalExecution,false);assert.equal(r.planId,null)});
test('invalid clock blocks',()=>assert.equal(assess(demoInput('awin'),'2026-02-31T00:00:00Z').status,'BLOCKED'));
test('deterministic digest',()=>assert.equal(assess(demoInput('awin'),now).planId,assess(demoInput('awin'),now).planId));
test('does not echo unexpected sensitive fields',()=>{let p=demoInput('awin');p.secret='SYNTHETIC-SECRET';assert.ok(!JSON.stringify(assess(p,now)).includes(p.secret))});
