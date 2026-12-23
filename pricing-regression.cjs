/* Pricing regression matrix: run node pricing-regression.cjs [path-to-html].
   Extracts shipped JS (including the base64 Amazon iframe), exercises model functions
   without external network/account access. Browser smoke checks remain necessary. */
const fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path');
const file=process.argv[2]||path.join(__dirname,'算价工具.html');
const main=fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n');
const child=Buffer.from(JSON.parse(main.match(/<script[^>]+id="amazon-template"[^>]*>(.*?)<\/script>/s)[1]),'base64').toString();
function span(s,a,b){let i=s.indexOf(a),j=s.indexOf(b,i+a.length);assert(i>=0&&j>i,a);return s.slice(i,j)}
const run=(code,context={})=>vm.runInNewContext(code,{console,assert,...context});
let checks=0;const check=(o,msg)=>{assert(o,msg);checks++};
for(let [name,s] of [['Walmart',main],['Amazon',child]]){
  for(let id of ['single-storage-slot','batch-storage-slot','shared-storage-card'])check((s.match(new RegExp('id="'+id+'"','g'))||[]).length===1,name+' shared storage '+id);
  check(s.includes("$(mode==='batch'?'batch-storage-slot':'single-storage-slot').append($('shared-storage-card'))"),name+' move one shared storage control');
  const kit=span(s,'    function effectiveKitVolume(','    function readProduct()');
  run(kit+`
    const tot={volume:2000,volumeMissing:0,numL:30,numW:20,numH:10};
    assert.equal(effectiveKitVolume(tot,30,20,10),2000);
    assert.equal(effectiveKitVolume(tot,35,20,10),7000);
    assert.equal(effectiveKitVolume({...tot,volumeMissing:1},30,20,10),0);
    kitManualDims=true;assert.equal(effectiveKitVolume(tot,30,20,10),6000);
  `,{productFillMode:'kit',kitManualDims:false});checks+=4;
  const volume=span(s,'    function setErpVolumeBasis(','    '+(name==='Walmart'?'function erpResolvedDimensions':'window.erpFetchHandler'));
  run(volume+`const r={};setErpVolumeBasis(r,2000,[30,20,10]);assert.equal(matchingErpVolume(r,30,20,10),2000);assert.equal(matchingErpVolume(r,35,20,10),0);setErpVolumeBasis(r,0,[30,20,10]);assert.equal(matchingErpVolume(r,30,20,10),0);`);checks+=3;
  const batch=span(s,'    function batchCalcRow(','    function runBatch()');
  const els={};for(let [k,v] of Object.entries({cost:'27',fulfill:'wfsSea',l:'30',w:'20',h:'10',qty:'1',wfsType:'0',rate:'',pr:'',disc:'',commCategory:'',commPct:'',sffService:''}))els['b1-'+k]={value:v};
  els['b1-US']={};els['batch-row-1']={};
  let seen;
  run(batch+'assert(batchCalcRow("1"));',{...{C:{US:{currency:'USD'}},F:{wfsSea:{isManualHead:true,manualHeadFeeCNY:99}},CHANNELS:{wfsSea:{kind:'warehouse'}},SFF_TARIFFS:{},REFERRAL_RULES:[]},captureFulfillment(){},clone:x=>({...x}),$:id=>els[id],batchFieldNum:(i,k)=>Number(els['b1-'+k].value),readWeightKg:()=>.3,integer:Number,matchingErpVolume:()=>0,getParams:()=>({disc:60}),sellableOrderQuote:(product,fees)=>{seen=fees;return {unitPrice:10,total:10,theoretical:10}},originalPrice:p=>p,fmt:x=>String(x),seaWestQuote:()=>({service:{name:'test'},bandLabel:'test',rate:16}),referralRule:()=>null,commissionAmount:()=>0});
  check(seen&&!seen.isManualHead&&seen.manualHeadFeeCNY===null,name+' batch rejects stale single manual freight');
  check(s.includes('fixed = String(data.commPct ??'),name+' zero commission preserved');
  check(s.includes('const requestedFillMode='),name+' ERP request mode capture');
  check(s.includes('kitVolume=matchingErpVolume'),name+' batch preserves inferred ERP volume');
  check(s.includes('persist=true'),name+' saved config excludes transient override');
}
const fees=span(child,'    const AMZ_FBA =','    const REFERRAL_RULES')+span(child,'    function resolveAmzPeriod','    function amazonDeliveryParams')+span(child,'    function storageToday()','    function updateStorageControls()')+span(child,'    function amzProfit(ctx,price){','    function referralRule(p)');
run(fees+`
let amazonOptions={period:'2027'};
const p={l:12,w:9,h:1,weight:100,type:'normal',qty:1,cat:'custom',manual:null},d={period:'2027',low:'auto',surcharge:3.5,commission:15,returns:11,payout:0,ads:0};
const m=amzDimensions(p,'2027');
assert.equal(amzFbaUnit(9.99,p,d,m).fee,2.82);assert.equal(amzFbaUnit(9.99,{...p,cat:'garden'},d,m).fee,2.82);assert.equal(amzFbaUnit(9.99,{...p,cat:'auto'},d,m).fee,3.91);
assert.equal(amzReferral(8,'custom',{commission:0}),0);assert.equal(amzReferral(8,'custom',{commission:.01}),.30);assert.equal(amzReferral(2,'grocery',d),.16);
assert.equal(amzQuote({p,d,m,route:'sea',totalFixed:1.50},20,false),8);
const heavy=amzDimensions({...p,l:250,w:80,h:55,weight:30000},'2027feb');
assert.equal(heavy.size,'osheavy');assert(Math.abs(heavy.ship-30000/453.59237)<1e-8);
assert.equal(resolveAmzPeriod('auto',new Date(2027,1,16)),'2027');assert.equal(resolveAmzPeriod('auto',new Date(2027,1,17)),'2027feb');assert.equal(resolveAmzPeriod('auto',new Date(2027,9,15)),'unknown');
const storage={storageMode:'auto',storageDays:182,storageStartDate:'2027-02-01'};
assert(storageForecast(storage,{std:true,type:'normal',cube:1}).segments.some(x=>x.label.includes('181–270')&&Math.abs(x.rate-2.78)<1e-7));
assert(storageForecast(storage,{std:true,type:'normal',cube:1,ageExempt:true}).segments.some(x=>x.label.includes('181–270')&&Math.abs(x.rate-1.78)<1e-7));
const old=storageForecast({...storage,storageDays:220,storageStartDate:'2026-06-01'},{std:true,type:'normal',cube:1});assert(old.segments.some(x=>x.snapshot&&x.rate===.5));
`);checks+=15;
// Actual integrated Wayfair ERP branch: cost-only, full with manual data, replacement of old ERP data
const code=span(main,'    function wfERPResult(e){','      if(!wfERP||wfERP.requestId')+'\n}';
run(code+`
function simulated(costOnly,old=false){
const fields={sku:'B',cost:old?'10':'',weight:old?'100':'400',l:old?'20':'',w:old?'5':'5',h:old?'10':''};
const els=Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,{value:v,dataset:old&&k!=='w'?{erpFilled:'1'}:{}}]));
const tr={isConnected:true,dataset:{wfLookupSku:'B'},querySelector(sel){return els[sel.match(/=(.*?)\\]/)[1]]}};
wfBatchLookup={id:'Q',tr,sku:'B',timer:1,costOnly};wfERPResult({detail:{reqData:{source:'lingxing',requestId:'Q'},success:true,fromCache:true,data:{__source:'lingxing',costPrice:19,weight:315}}});return Object.fromEntries(Object.entries(els).map(([k,v])=>[k,v.value]));
}
let r=simulated(true);assert.equal(r.cost,'19');assert.equal(r.weight,'400');assert.equal(r.l,'');assert.equal(r.h,'');assert.equal(r.w,'5');
r=simulated(false);assert.equal(r.cost,'19');assert.equal(r.weight,'400');assert.equal(r.l,'30');assert.equal(r.h,'10');assert.equal(r.w,'5');
r=simulated(false,true);assert.equal(r.cost,'19');assert.equal(r.weight,'315');assert.equal(r.l,'30');assert.equal(r.w,'5');
`,{wfBatchLookup:null,clearTimeout(){},setTimeout(){},wfNextBatchLookup(){},FILL_GAP:250,F:{sff:{serviceId:'test'}},applyExprValue:(e,v)=>e.value=String(v),storeERPInCache(){},erpResolvedDimensions:()=>({usedLen:30,usedWid:20,usedHei:10,componentVolume:2000}),erpLookupTrace:()=>({message:'ok',warnings:[]}),_evalExpr:x=>Number(x),wfFieldRaw:e=>e.value,wfInvalidate(){},wfBatchState:(tr,state)=>tr.state=state,setErpVolumeBasis(){},wayfairRead(){},wfCalcBatchRow(){}});
checks+=14;
check(main.includes('wfQuoteFigures(x,d)'), 'Wayfair quote figures used for both modes');
check(main.includes('wfRefreshSettingsStorage()'),'Wayfair settings uses shared storage forecast');
// 2026-12-23 fixes: legacy Wayfair dead code removed from Amazon template
for(let token of ['wayfair-wrap','wf-target','href="#wayfair"','renderWayfair','initializeWayfair'])check(!child.includes(token),'Amazon template has no legacy Wayfair '+token);
check(child.includes('wholesale-wrap')&&child.includes('initializeWholesale'),'Amazon template keeps wholesale page');
// Batch export filenames distinguish platform
check(main.includes("'Walmart_批量模板.xlsx'")&&main.includes("'Walmart_批量结果.xlsx'"),'Walmart batch export filenames');
check(child.includes("'Amazon_批量模板.xlsx'")&&child.includes("'Amazon_批量结果.xlsx'"),'Amazon batch export filenames');
check(!main.includes('美国算价_批量')&&!child.includes('美国算价_批量'),'no colliding batch export filenames');
// SKU change clears stale ERP values (helpers in all three platforms)
for(let [name,s] of [['Walmart',main],['Amazon',child]]){
  check(s.includes('function clearStaleErpBatchRow(')&&s.includes('function clearStaleErpSingle('),name+' stale ERP clearing helpers');
  check(s.includes("erpRow.dataset.erpSku = req.sku")&&s.includes("erpSkuInput.dataset.erpSku = req.sku"),name+' records ERP SKU ownership');
}
check(main.includes('function wfClearStaleErpBatch(')&&main.includes('function wfClearStaleErpSingle('),'Wayfair stale ERP clearing helpers');
// Behavioral: clearing drops ERP-filled cost/dims, preserves manual weight, clears results
const clearCode=span(main,'    function clearErpFilledFields(','\n    // 4. 批量查询触发');
const mk=(value,erp)=>({value,dataset:erp?{erpFilled:'1'}:{},hasAttribute:()=>true});
const clearEls={'b1-sku':mk('NEW'),'b1-cost':mk('35',1),'b1-wt':mk('400'),'b1-wtlb':mk('0.88'),'b1-l':mk('33',1),'b1-w':mk('25',1),'b1-h':mk('33',1)};
const clearCell={textContent:'USD 18.72',title:'x'};
const clearRow={dataset:{erpSku:'OLD'},_erpVolumeBasis:{volume:1},querySelectorAll:()=>[clearCell]};
clearEls['batch-row-1']=clearRow;
run(clearCode+`
clearStaleErpBatchRow('1');
assert.equal(els['b1-cost'].value,'');assert.equal(els['b1-l'].value,'');
assert.equal(els['b1-wt'].value,'400');
assert.equal(cell.textContent,'—');assert.equal(row.dataset.erpSku,undefined);assert.equal(row._erpVolumeBasis,null);
`,{applyExprValue:(e,v)=>{e.value=String(v)},$:id=>clearEls[id],els:clearEls,cell:clearCell,row:clearRow});checks+=6;
// Behavioral: failed batch row does not price (Walmart/Amazon shared code path, Wayfair)
const failBatch=span(main,'    function batchCalcRow(','    function runBatch()');
const failEls={'b1-cost':{value:'35'},'b1-US':{textContent:'USD 25.74',title:''}};
run(failBatch+`assert.equal(batchCalcRow('1'),false);assert.equal(els['b1-US'].textContent,'待核对');`,
  {C:{US:{currency:'USD'}},_bFill:{stat:{1:'fail'},msg:{1:'查询失败'}},$:id=>failEls[id],els:failEls});checks+=2;
const wfFail=span(main,'    function wfCalcBatchRow(','    function wfRunBatch()');
run(wfFail+`
const cells=[{textContent:'$18.72/件',title:''},{textContent:'x',title:''}];
const tr={dataset:{wfLookupState:'fail'},title:'查询失败',querySelectorAll:()=>cells};
assert.equal(wfCalcBatchRow(tr,{}),false);assert.equal(cells[0].textContent,'待核对');
assert(tr._wfResult.slice(0,10).every(v=>v===''));assert(tr._wfResult[10].includes('查询失败'));
`);checks+=4;

// Behavioral: ERP source marks travel with single/kit drafts (Dot 2026-12-23 cross-mode leak)
for(let [name,src] of [['Walmart',main],['Amazon',child]]){
  const draftCode=span(src,'    function saveProductDraft()','    function setProductFillMode')
    +span(src,'    function clearErpFilledFields(','\n    // 4. 批量查询触发');
  const mkEl=(value,erp)=>({value,dataset:erp?{erpFilled:'1'}:{},hasAttribute:()=>true,title:''});
  const els={cost:mkEl('27',1),weight:mkEl('300',1),'weight-lb':mkEl('0.66',1),qty:mkEl('1'),diml:mkEl('30',1),dimw:mkEl('20',1),dimh:mkEl('10',1),'wfs-type':mkEl('0')};
  const sku={value:'A',dataset:{erpSku:'A'}};
  const page={_erpVolumeBasis:{volume:2000}};
  els['walmart-page']=page;
  run(draftCode+`
    saveProductDraft(); productFillMode='kit'; restoreProductDraft('kit');
    assert.equal(els.cost.value,''); assert.equal(els.cost.dataset.erpFilled,undefined);
    assert.equal(sku.dataset.erpSku,undefined);
    els.cost.value='100'; els.weight.value='900';
    sku.value='B'; clearStaleErpSingle();
    assert.equal(els.cost.value,'100');
    saveProductDraft(); productFillMode='single'; restoreProductDraft('single');
    assert.equal(els.cost.value,''); assert.equal(els.weight.value,'');
    assert.equal(sku.dataset.erpSku,undefined); assert.equal(page._erpVolumeBasis,null);
    saveProductDraft(); productFillMode='kit'; restoreProductDraft('kit');
    assert.equal(els.cost.value,'100');
  `,{PRODUCT_FORM_IDS:['cost','weight','weight-lb','qty','diml','dimw','dimh','wfs-type'],
     productDrafts:{single:null,kit:null},productFillMode:'single',_exprMap:new Map(),
     clearExprState(){},applyExprValue:(e,v)=>{e.value=String(v)},
     $:id=>els[id],document:{getElementById:id=>id==='skuQueryInput'?sku:els[id]},els,sku,page});
  checks+=10;
}
check(main.includes('prevDraft._erpSku')&&main.includes('wfClearStaleErpSingle();'),'Wayfair drafts carry ERP ownership');
console.log('PASS: '+checks+' pricing / data-path checks. Browser smoke tests and live ERP verification are separate.');
