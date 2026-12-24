const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync(process.argv[2]||require('path').join(__dirname,'算价工具.html'),'utf8').replace(/\r\n/g,'\n');
const script=(s,id)=>s.match(new RegExp('<script[^>]*id="'+id+'"[^>]*>([\\s\\S]*?)</script>'))[1];
const region=Buffer.from(JSON.parse(script(html,'regional-template')),'base64').toString(),us=Buffer.from(JSON.parse(script(html,'amazon-template')),'base64').toString();
const runtime=script(region,'pricing-code'),usRuntime=script(us,'pricing-code'),cfg=JSON.parse(script(html,'regional-config'));
const span=(s,a,b)=>s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)));
const regionModule=span(runtime,'// Regional fee tables','    const AMZ_SETTINGS_KEY=');
const common=(s)=>span(s,'    const FOUR_PX_SERVICE_IDS','    let SFF_TARIFFS =')+span(s,'    function findSffTariff','    function formatSffTariffBand');
const usCommon=common(usRuntime),rgCommon=common(runtime);
const env={assert,console,clone:x=>JSON.parse(JSON.stringify(x)),cleanFloatNoise:n=>Math.round(n*1e10)/1e10,integer:Number,fmt:n=>n.toFixed(2),formatWeight:n=>n.toFixed(3)};
const product={qty:1,weightKg:.1,l:10,w:5,h:2,cost:5,wfsType:0};
const channels=['sfGeneral','sfSensitive','battery','clothing','fourPxBattery','fourPxGeneral'];
const usVm=vm.createContext({...env,product,channels});
const usQuotes=vm.runInContext(usCommon+';const SFF_TARIFFS=clone(SFF_TARIFF_DEFAULTS);channels.map(id=>findSffTariff(product,id));',usVm);
for(const id of Object.keys(cfg)){
 assert.equal(cfg[id].config.fulfillment.sff.serviceId,'sfGeneral');
 assert.equal(cfg[id].config.fulfillment.sff.domesticCNY,1.85);
 assert.deepEqual(cfg[id].config.platforms['US-Amazon'].p.find(r=>r[1]==='vat'),['VAT(%)','vat',0]);
 assert.equal(cfg[id].config.platforms['US-Amazon'].p.find(r=>r[1]==='amzAccess')[2],39.99);
 const cx=vm.createContext({...env,product,channels,usQuotes,validateParams:()=>{},getUnitHeadCostUSD:()=>0,storageStart:f=>f.storageStartDate,FEE_PARAMS:['comm','refund','fxloss','inf','shipSub','vat','cit']});
 vm.runInContext(regionModule.replace('__MARKET_ID__',id)+rgCommon+`
 let SFF_TARIFFS=clone(SFF_TARIFF_DEFAULTS),amazonOptions={...AMZ_DEFAULT_OPTIONS};
 const p={rate:MARKET.fx,profit:25,comm:15,commissionCategory:'home',refund:5,fxloss:1,inf:0,shipSub:0,vat:0,cit:0,amzAccess:0,amzInsurance:0,orderFee:0,packingCNY:0};
 const eq=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+' vs '+b);
 for(const [i,serviceId] of channels.entries()){
   const fees={serviceId,domesticCNY:1.85};
   const q=marketDirectQuote(product,fees),us=usQuotes[i];
   assert.equal(q.actual,false);eq(q.freight,us.weightKg*us.rate+us.registration);eq(q.declaration,1.85);
   const rows=marketFixedRows(product,fees,p,'sff');eq(rows.find(x=>x.key==='international').amount,q.freight/p.rate);eq(rows.find(x=>x.key==='domestic').amount,1.85/p.rate);
   // FBA regional model unchanged; actual override does not double count US domestic fee.
   amazonOptions.directCost='25';
   const a=marketDirectQuote(product,fees);assert.equal(a.actual,true);eq(a.freight,25);eq(a.declaration,0);
   const actual=marketFixedRows(product,fees,p,'sff');eq(actual.find(x=>x.key==='international').amount,25/p.rate);assert.ok(!actual.some(x=>x.key==='domestic'));
   amazonOptions.directCost='';
 }
 const direct={serviceId:'sfGeneral',domesticCNY:1.85};
 const prior=marketDirectQuote(product,direct).freight;SFF_TARIFFS.sfGeneral.tiers[1][2]+=20;eq(marketDirectQuote(product,direct).freight-prior,2);
 assert.throws(()=>marketDirectQuote(product,{serviceId:'manual',domesticCNY:1.85}));
 amazonOptions.directCost='0';eq(marketDirectQuote(product,{serviceId:'manual'}).freight,0);
 amazonOptions.directCost='25';amazonOptions.directMode='separate';if(MARKET_ID==='BR'){amazonOptions.customsUSD='10';}else{amazonOptions.directTax='2';}
 const rows=marketFixedRows(product,{serviceId:'manual'},p,'sff');assert.ok(rows.some(x=>x.key==='vat'));assert.ok(!rows.some(x=>x.key==='domestic'));
 const ui=amazonOptionFields('');assert.ok(ui.includes('<details'));assert.equal((ui.split('<details')[0].match(/id="amz-/g)||[]).length,4);
 `,cx);
 console.log(id,'six matched US freight quotes, edit, manual actual override, separate tax, compact FBA PASS');
}
assert.ok(region.includes('id="sf-sff-tariff-details"'));
console.log('All regional direct placeholder cases PASS');
// Old manual-only settings migration; channel preference and edited tariffs survive export independently.
const {TextDecoder}=require('node:util');
const parent=script(html,'pricing-code');
const state=JSON.parse(script(html,'regional-config')),nodes=new Map(),store=new Map(),handlers={};
const $=id=>{if(!nodes.has(id))nodes.set(id,{contentWindow:{},removeAttribute(k){delete this[k]}});return nodes.get(id)};
for(const id of ['regional-template','regional-config'])$(id).textContent=script(html,id);
const ctx=vm.createContext({assert,console,TextDecoder,Uint8Array,atob,$,clone:x=>JSON.parse(JSON.stringify(x)),localStorage:{getItem:k=>store.get(k)||null},SEA_WEST_TARIFFS:{},AIR_TARIFFS:{},window:{addEventListener:(k,f)=>handlers[k]=f},_erpOn:()=>{},_erpEmit:()=>{},setTimeout:()=>0,exportPricingCopy:()=>{}});
vm.runInContext(span(parent,'    function mergeRoutePrefs(','    function mergeAmazonRoutePrefs(')+span(parent,'    const REGIONAL_META=','    initializePricing();\n    walmartSavedExportConfig=currentConfig();'),ctx);
for(const [i,id] of Object.keys(state).entries()){
 const k='pricing_amz_'+id.toLowerCase()+'_',current=state[id].config;
 const old=JSON.parse(JSON.stringify(current));
 old.sffTariffs={manual:current.sffTariffs.manual};old.fulfillment.sff={serviceId:'manual',domesticCNY:0};
 store.set(k+'settings_v3',JSON.stringify(old));store.set(k+'sff_last_choice_v1','manual');
 const migrated=vm.runInContext('readRegionalState("'+id+'")',ctx);
 assert.equal(migrated.config.fulfillment.sff.serviceId,'sfGeneral');assert.equal(migrated.config.fulfillment.sff.domesticCNY,1.85);
 assert.equal(Object.keys(migrated.config.sffTariffs).length,7);
 store.set(k+'sff_last_choice_v2','fourPxGeneral');
 assert.equal(vm.runInContext('readRegionalState("'+id+'")',ctx).config.fulfillment.sff.serviceId,'fourPxGeneral');
 current.fulfillment.sff.serviceId='fourPxGeneral';current.sffTariffs.fourPxGeneral.tiers[0][2]=170+i;
 store.set(k+'settings_v3',JSON.stringify(current));
}
const copyNodes=new Map();ctx.copy={querySelector:id=>{if(!copyNodes.has(id))copyNodes.set(id,{removeAttribute(k){delete this[k]}});return copyNodes.get(id)}};
vm.runInContext('exportRegionalCopy(copy)',ctx);
const copied=JSON.parse(copyNodes.get('#regional-config').textContent);
for(const [i,id] of Object.keys(state).entries()){
 assert.equal(copied[id].config.fulfillment.sff.serviceId,'fourPxGeneral');
 assert.equal(copied[id].config.sffTariffs.fourPxGeneral.tiers[0][2],170+i);
}
console.log('Old manual-only migration and 4 independent edited route exports PASS');
