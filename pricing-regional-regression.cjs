// Regional pricing, batch schema and configuration regression checks. Run node pricing-regional-regression.cjs [path-to-html].
const fs=require('fs'),path=require('path');
const html=fs.readFileSync(process.argv[2]||path.join(__dirname,'算价工具.html'),'utf8').replace(/\r\n/g,'\n');
const script=(s,id)=>s.match(new RegExp('<script[^>]*id="'+id+'"[^>]*>([\\s\\S]*?)</script>'))[1];
const parentJs=script(html,'pricing-code');
const regionalJs=script(Buffer.from(JSON.parse(script(html,'regional-template')),'base64').toString('utf8').replace(/\r\n/g,'\n'),'pricing-code');
const regionModule=regionalJs.slice(regionalJs.indexOf('// Regional fee tables'),regionalJs.indexOf('    const AMZ_SETTINGS_KEY='));

{
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const src=regionModule;
let n=0;
for(const id of ['MX','BR','AE','SA']){
 const env={assert,console,Date,Number,Math,Error,fmt:n=>n.toFixed(2),validateParams:()=>{},integer:n=>+n,FEE_PARAMS:['comm','refund','fxloss','inf','shipSub','vat','cit'],getUnitHeadCostUSD:()=>3,storageStart:f=>f.storageStartDate};
 vm.createContext(env);
 vm.runInContext(src.replace('__MARKET_ID__',id)+`
 let amazonOptions={...AMZ_DEFAULT_OPTIONS};
 const equal=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,MARKET_ID+' '+a+' != '+b);
 const p={rate:MARKET.fx,profit:25,comm:15,commissionCategory:'home',refund:5,fxloss:1,inf:0,shipSub:0,vat:0,cit:0,amzAccess:0,amzInsurance:0,orderFee:0,packingCNY:0};
 const product={qty:1,weightKg:.08,l:12,w:10,h:4,cost:5,wfsType:0},fees={storageDays:30,storageStartDate:'2026-04-01',storageMode:'auto'};
 const fee=(price,ship,size)=>amzFbaUnit(price,{manual:null,type:'normal',cat:'home'},{},{size,ship,label:'x'}).fee;
 if(MARKET_ID==='AE'){equal(fee(25,.1,'small'),5.5);equal(fee(25.01,.1,'small'),7.5);equal(fee(50.01,.1,'small'),8.5);equal(commissionAmount(100,product,p,0,'sff'),15.75);equal(marketSalesTax(100,'wfsSea'),100*5/105);}
 if(MARKET_ID==='SA'){equal(commissionAmount(100,product,p,0,'sff'),16.1);equal(marketSalesTax(100,'wfsSea'),100*15/115);equal(fee(24.99,.1,'small'),5.5);equal(fee(25,.1,'small'),7.5);}
 if(MARKET_ID==='MX'){amazonOptions.period='2026';equal(fee(150,.1,'std'),33);equal(fee(299,.1,'std'),50);amazonOptions.period='2027';equal(fee(150,.1,'std'),28.5);equal(fee(299,.1,'std'),43.5);equal(commissionAmount(100,product,p,0,'sff'),15);}
 if(MARKET_ID==='BR'){equal(amzDimensions({...amazonProduct(product,p),l:5,w:5,h:4}).ship,.1);equal(fee(79,.1,'std'),10.05);amazonOptions.usdCNY='5.1';p.rate=1;amazonOptions.customsUSD='10';equal(marketImportTax(p),51*.17/.83);amazonOptions.customsUSD='100';equal(marketImportTax(p),153+663*.17/.83);equal(marketDirectTax(p),0);amazonOptions.localTax='0';}
 amazonOptions.directCost='12';
 p.amzAccess=39.99;p.amzVolume=100;equal(marketFixedRows(product,fees,p,'sff').find(x=>x.label==='访问费分摊').amount,39.99*Number(amazonOptions.usdCNY)/p.rate/100*marketServiceFactor('sff'));p.amzAccess=0;
 for(const channel of ['sff','wfsSea','wfsAir']){
   const quote=sellableOrderQuote(product,fees,p,channel);
   const revenue=quote.total,breakdown=orderBreakdown(revenue,product,fees,p,channel,20,false);
   assert.ok(breakdown.profit/revenue>=p.profit/100-1e-9);
   equal(breakdown.afterAd,breakdown.profit-revenue*.20);
   for(let cents=1;cents<Math.round(revenue*100);cents++){const r=cents/100,b=orderBreakdown(r,product,fees,p,channel,0,false);assert.ok(b.profit+1e-9<r*p.profit/100,'Cheaper price feasible: '+MARKET_ID+' '+channel+' '+r+' '+revenue);}
   console.log(MARKET_ID,channel,quote.total,'exact cheapest verified');
 }
 p.commissionCategory=null;p.comm=15;equal(amzReferral(1,'custom',{commission:15}),MARKET.min);equal(amzReferral(1,'custom',{commission:0}),0);
 console.log(MARKET_ID,'rate tests PASS');
 `,env);
 n++;
}
console.log(n+' market suites PASS');

}
{
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{TextDecoder,TextEncoder}=require('node:util');
const candidate=html,runtime=parentJs;
const extract=(s,id)=>s.match(new RegExp('<script[^>]*id="'+id+'"[^>]*>([\\s\\S]*?)</script>'))[1];
if(process.env.BASELINE_HTML)assert.equal(extract(candidate,'amazon-template'),extract(fs.readFileSync(process.env.BASELINE_HTML,'utf8'),'amazon-template'));
const region=JSON.parse(extract(candidate,'regional-config')),ids=Object.keys(region);assert.deepEqual(ids,['MX','BR','AE','SA']);
for(const id of ids)assert.deepEqual(region[id].config.platforms['US-Amazon'].p.find(r=>r[1]==='amzAccess'),['访问费(USD/月)','amzAccess',39.99]);
const nodes=new Map(),getNode=id=>{if(!nodes.has(id))nodes.set(id,{contentWindow:{},removeAttribute(k){delete this[k]},hidden:false});return nodes.get(id)};
for(const id of ['regional-template','regional-config'])getNode(id).textContent=extract(candidate,id);
const store=new Map(),messages=[],exportCalls=[],handlers={};
const env={assert,console,TextDecoder,TextEncoder,Uint8Array,atob:atob,$:getNode,clone:x=>JSON.parse(JSON.stringify(x)),localStorage:{getItem:k=>store.get(k)||null},SEA_WEST_TARIFFS:{hde:{},matson:{}},AIR_TARIFFS:{ups:{}},window:{addEventListener:(k,v)=>handlers[k]=v},_erpOn:(k,v)=>handlers[k]=v,_erpEmit:(k,d)=>messages.push([k,d]),setTimeout:()=>0,exportPricingCopy:(...a)=>exportCalls.push(a)};
vm.createContext(env);
const route=runtime.slice(runtime.indexOf('    function mergeRoutePrefs('),runtime.indexOf('    function mergeAmazonRoutePrefs('));
const bridge=runtime.slice(runtime.indexOf('    const REGIONAL_META='),runtime.indexOf('    initializePricing();\n    walmartSavedExportConfig=currentConfig();'));
vm.runInContext(route+bridge,env);
for(const [i,id] of ids.entries()){
 const state=region[id];state.options.directCost=String(10+i);state.options.inbound=String(20+i);
 state.config.platforms['US-Amazon'].p.find(row=>row[1]==='profit')[2]=20+i;
 handlers.message({source:getNode('regional-frame-'+id).contentWindow,data:{pricingAmazonSaved:true,config:state.config,options:state.options}});
 // browser storage can also supply independent settings
 const prefix='pricing_amz_'+id.toLowerCase()+'_';
 store.set(prefix+'settings_v3',JSON.stringify(state.config));store.set(prefix+'platform_fees_v1',JSON.stringify(state.options));
 vm.runInContext('loadRegionalWorkspace("'+id+'")',env);
 const src=getNode('regional-frame-'+id).srcdoc;
 assert.ok(!src.includes('__MARKET_'));assert.equal(JSON.parse(extract(src,'amz-embedded-options')).directCost,undefined);assert.equal(JSON.parse(extract(src,'amz-embedded-options')).inbound,String(20+i));
 assert.doesNotThrow(()=>new vm.Script(extract(src,'pricing-code')));
}
const copyNodes=new Map();env.copy={querySelector:id=>{if(!copyNodes.has(id))copyNodes.set(id,{srcdoc:'loaded',removeAttribute(k){delete this[k]}});return copyNodes.get(id)}};
vm.runInContext('exportRegionalCopy(copy)',env);
const exported=JSON.parse(copyNodes.get('#regional-config').textContent);
for(const [i,id] of ids.entries()){assert.equal(exported[id].options.directCost,undefined);assert.equal(exported[id].options.inbound,String(20+i));assert.equal(exported[id].config.platforms['US-Amazon'].p.find(row=>row[1]==='profit')[2],20+i);assert.ok(copyNodes.get('#regional-shell-'+id).hidden);assert.ok(!('srcdoc' in copyNodes.get('#regional-frame-'+id)));}
handlers.message({source:getNode('regional-frame-SA').contentWindow,data:{pricingAmazonExport:true,config:region.SA.config,options:region.SA.options}});assert.deepEqual(exportCalls[0],[null,true]);
const exportBody=runtime.slice(runtime.indexOf('    function exportPricingCopy('),runtime.indexOf('    function exportPricingCopy(')+900);
assert.ok(exportBody.includes('exportRegionalCopy(copy)'));assert.ok(runtime.includes("'regional-template','regional-config'"));
console.log('4 independent regional configs + live frame source + syntax + export saved snapshots + export dispatch PASS');

}
{
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=regionalJs;
const extract=(src,a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)));
for(const [id,currency,name] of [['MX','MXN','墨西哥'],['BR','BRL','巴西'],['AE','AED','阿联酋'],['SA','SAR','沙特阿拉伯']]){
 const s=source.replaceAll('__MARKET_ID__',id).replaceAll('__MARKET_CUR__',currency).replaceAll('__MARKET_NAME__',name);
 const fields=extract(s,'    const BATCH_FIELDS =','    function renderBatchHead('),parse=extract(s,'    function parseBatchData(','    function handleBatchUpload('),calc=extract(s,'    function batchCalcRow(','    function runBatch(');
 const nodes=new Map(),getNode=id=>nodes.get(id),env={assert,console,$:getNode,clone:x=>JSON.parse(JSON.stringify(x)),CHANNELS:{sff:{kind:'direct'},wfsSea:{kind:'warehouse'},wfsAir:{kind:'warehouse'}},SFF_TARIFFS:{manual:{name:'actual quote'}},REFERRAL_RULES:[],ERP_VOLUME_FIELD:'推算配件体积(cm³)',normalizeWeightPair:(g,lb)=>g?+g/1000:0,kgToLb:kg=>kg*2.2,integer:v=>+v,captureFulfillment:()=>{},F:{sff:{serviceId:'manual'}},C:{a:{currency}},readWeightKg:()=>.1,matchingErpVolume:()=>null,batchFieldNum:(i,k)=>Number(getNode('b'+i+'-'+k)?.value),getParams:()=>({rate:1,profit:20,disc:0}),fmt:n=>String(n),originalPrice:n=>n,referralRule:()=>null,marketCashInfo:()=>'',marketN:(k)=>0};
 vm.createContext(env);
 const input={country:id,sku:'one',cost:10,wt:100,wtlb:.22,l:10,w:2,h:2,qty:1,fulfill:'sff',wfsType:0,directCost:33,directTax:12,customsUSD:50,manualFba:9};
 env.input=input;
 vm.runInContext(fields+parse+calc+`
 let amazonOptions={directCost:'12',directTax:'0',customsUSD:'',manual:''};
 const headers=BATCH_EXCEL_FIELDS.map(([label])=>label);
 const data=BATCH_EXCEL_FIELDS.map(([,key])=>input[key]??'');
 const parsed=parseBatchData([headers,data]);
 assert.equal(parsed.errors.length,0);
 for(const key of ['directCost','directTax','customsUSD','manualFba'])assert.equal(parsed.accepted[0][key],input[key]);
 let called=0;
 function sellableOrderQuote(){called++;if(called===1){assert.equal(amazonOptions.directCost,'33');assert.equal(amazonOptions.directTax,'12');assert.equal(amazonOptions.customsUSD,'50');assert.equal(amazonOptions.manual,'9');}else for(const key of ['directCost','directTax','customsUSD','manual'])assert.equal(amazonOptions[key],'');return {total:44,unitPrice:44,theoretical:44};}
 `,env);
 for(const [k,v] of Object.entries(input))nodes.set('b1-'+k,{value:String(v)});
 nodes.set('b1-a',{value:'',innerHTML:'',title:''}); nodes.set('batch-row-1',{});
 for(const [k,v] of Object.entries(input))nodes.set('b2-'+k,{value:['directCost','directTax','customsUSD','manualFba'].includes(k)?'':String(v)});
 nodes.set('b2-a',{value:'',innerHTML:'',title:''}); nodes.set('batch-row-2',{});
 vm.runInContext(`assert.equal(batchCalcRow(1),true);assert.equal(called,1);assert.equal(amazonOptions.directCost,'12');assert.equal(amazonOptions.manual,'');assert.equal(batchCalcRow(2),true);assert.equal(called,2);assert.equal(amazonOptions.directCost,'12');`,env);
 assert.ok(nodes.get('b1-a').innerHTML.includes('44'));
 console.log(id,'batch XLSX schema parse+per-row quote+restore PASS');
}

}
