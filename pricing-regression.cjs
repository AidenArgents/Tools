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
console.log('PASS: '+checks+' pricing / data-path checks. Browser smoke tests and live ERP verification are separate.');
