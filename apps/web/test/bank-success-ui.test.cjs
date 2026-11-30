const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const root=path.join(__dirname,"../src");
const read=relative=>fs.readFileSync(path.join(root,relative),"utf8");
const page=read("app/reports/bank-success/page.tsx");
const reports=read("app/reports/page.tsx");
const cash=read("components/cash-counter-workspace.tsx");

test("bank success history has a report page, mobile filter, provider and export",()=>{
 assert.match(page,/Bank Success Report/);
 assert.match(page,/\/reports\/bank-success/);
 assert.match(page,/Enter all 10 digits to automatically load/);
 assert.match(page,/Previously used provider/);
 assert.match(page,/row\.lastFour/);
 assert.match(page,/Export CSV/);
 assert.match(page,/formatTransactionDateIst\(row\.lastSuccess\)/);
 assert.match(page,/report\.note/);
 assert.match(reports,/href="\/reports\/bank-success"/);
});
test("Daily Cash shows previous completed bank sources after customer or mobile lookup",()=>{
 assert.match(cash,/quickBankHistory/);
 assert.match(cash,/quickBankHistoryLoading/);
 assert.match(cash,/quickBeneficiaryMode!=="BANK"/);
 assert.match(cash,/quickCustomerId\?"customerId="/);
 assert.match(cash,/setQuickMobile\(event.target.value.replace\(\/\\D\/g,""\).slice\(0,10\)\)/);
 assert.match(cash,/enteredMobile\?"mobile="/);
 assert.match(cash,/\/reports\/bank-success\?"/);
 assert.match(cash,/Past completion is not proof that the beneficiary is still registered/);
 assert.match(cash,/No money moves from this lookup/);
 assert.match(cash,/encodeURIComponent\(quickMobile\)/);
 assert.match(cash,/controller\.abort\(\)/);
});
test("Bank Success report never makes financial writes",()=>{
 assert.doesNotMatch(page,/method:\s*"(?:POST|PATCH|PUT|DELETE)"/);
 assert.doesNotMatch(page,/\/transactions\/quick-cash/);
});

test("Bank report automatically searches after exact mobile without exposing all rows mid-entry",()=>{
 assert.match(page,/if\(number\&\&!\/\^\[6-9\]\\d\{9\}\$\/\.test\(number\)\)/);
 assert.match(page,/setReport\(null\);setLoadedQuery\(""\);setLoading\(false\);return;/);
 assert.match(page,/loading\|\|loadedQuery!==queryKey/);
 assert.match(page,/\},number\?300:0\);/);
 assert.match(page,/controller\.abort\(\)/);
 assert.doesNotMatch(page,/Find history/);
 assert.doesNotMatch(page,/selectedMobile/);
});


test('Credit Card → Bank appears distinctly from Cash In, including inline lookup',()=>{
 assert.match(page,/Credit Card → Bank/);
 assert.match(page,/flowName\(row.flow\)/);
 assert.match(page,/cardToBankCompleted/);
 assert.match(page,/cashInCompleted/);
 assert.match(page,/row.flow===flow/);
 assert.match(cash,/row.flow==="CARD_TO_BANK"/);
 assert.match(cash,/enteredMobile\?"mobile="/);
 assert.doesNotMatch(cash,/\^\[6-9\]\\\\d\{9\}/);
});
