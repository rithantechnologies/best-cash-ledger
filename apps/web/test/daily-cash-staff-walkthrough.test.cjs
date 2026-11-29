const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../src');
const read=(file)=>fs.readFileSync(path.join(root,file),'utf8');
const desk=read('components/cash-counter-workspace.tsx');
const guide=read('app/cash-counter/guide/page.tsx');
const css=read('app/globals.css');

test('Daily Cash uses explicit IST displays and a compact AM/PM in narrow columns',()=>{
 assert.match(desk,/formatTransactionTimeIstShort\(activity.transactionAt\)/);
 assert.match(desk,/formatTransactionTimeIst\(today.openedAt\)/);
 assert.match(desk,/all times IST/);
 assert.doesNotMatch(desk,/toLocaleTimeString\("en-IN"/);
 assert.match(desk,/transactionInputIstToIso\(quickTransactionAt\)/);
 assert.match(desk,/Optional · 24-hour IST clock/);
});
test('Staff walkthrough covers actual existing cash and secondary workflows without financial writes',()=>{
 for (const term of ['Choose the correct drawer','Count the opening cash','Cash In','Cash Out','Service sales',
 'Busy-period bulk entry','Complete every pending transfer','Count, reconcile and hand over',
 'Saved customers, cards and follow-ups','Expenses, account ledgers and reports']) {
  assert.ok(guide.includes(term),'Missing staff guide step: '+term);
 }
 assert.match(desk,/href="\/cash-counter\/guide"/);
 assert.match(guide,/The boxes below are a temporary on-screen training aid/);
 assert.match(guide,/Do not create fake swipes or cash receipts on production/);
 assert.doesNotMatch(guide,/apiFetch|fetch\(|method:\s*"POST"|method:\s*"PATCH"/);
});
test('Maroon Daily Cash hero is consistent with theme but does not recolor income/expense semantics',()=>{
 assert.match(css,/html\[data-theme="maroon"\] \.cash-desk-page \.cash-desk-hero/);
 assert.match(css,/linear-gradient\(145deg, #301322 0%, #471b30 58%, #692642 100%\)/);
 assert.match(guide,/var\(--accent\)/);
});
test('Cash save shows notice and retains existing quick entry / pending lifecycle',()=>{
 assert.match(desk,/Cash entry saved\. Review Pending/);
 assert.match(desk,/role="status"/);
 assert.match(desk,/\/transactions\/quick-cash\/pending\?/);
 assert.match(desk,/\/transactions\/quick-cash\/.*\/complete/);
});


test('Quick Cash retries reuse one idempotency key and never misreport a refresh failure as a failed write',()=>{
 assert.match(desk,/quickCashRequestKeyRef=useRef<string\|null>\(null\)/);
 assert.match(desk,/headers:requestKey\?\{"idempotency-key":requestKey\}:undefined/);
 assert.match(desk,/Duplicate request detected: /);
 assert.match(desk,/No second cash entry was posted/);
 assert.match(desk,/Cash entry SAVED, but ledger refresh failed/);
 assert.match(desk,/Pending completion SAVED, but the ledger refresh failed/);
 assert.match(desk,/if\(!quickDirection\|\|!today\|\|isClosed\|\|quickSaving\)return/);
});
