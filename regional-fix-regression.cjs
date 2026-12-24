const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('fs');
const source=fs.readFileSync(process.argv[2]||require('path').join(__dirname,'算价工具.html'),'utf8');
const regex=id=>new RegExp('<script[^>]*id="'+id+'"[^>]*>([\\s\\S]*?)</script>');
const script=(s,id)=>s.match(regex(id))[1];
const runtime=script(Buffer.from(JSON.parse(script(source,'regional-template')),'base64').toString(),'pricing-code');
const span=(s,a,b)=>s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)));
const region=span(runtime,'// Regional fee tables','    const AMZ_SETTINGS_KEY=');
const scope=span(runtime,'    function clearChangedRegionalQuotes','    function paramInput');
for(const id of ['MX','BR','AE','SA']){
 const nodes={},env={assert,Date,console,fmt:n=>n.toFixed(2),integer:Number,clone:x=>JSON.parse(JSON.stringify(x)),validateParams:()=>{},getUnitHeadCostUSD:()=>0,FEE_PARAMS:['comm','refund','fxloss','inf','shipSub','vat','cit'],storageStart:f=>f.storageStartDate,$:k=>nodes[k],document:{querySelectorAll:()=>[]},updateWfsPreview:()=>{},refreshSinglePricing:()=>{}};
 for(const k of ['manual','directCost','directTax','customsUSD'])nodes['amz-'+k]={value:'77'};
 vm.runInNewContext(region.replace('__MARKET_ID__',id)+scope+`
 updateWfsPreview=()=>{};let amazonOptions={...AMZ_DEFAULT_OPTIONS},sign='single-A',regionalQuoteSignature=sign;const singlePricingSignature=()=>sign;
 for(const k of REGIONAL_PRODUCT_KEYS)amazonOptions[k]='77';
 invalidateResults();for(const k of REGIONAL_PRODUCT_KEYS)assert.equal(amazonOptions[k],'77');
 sign='single-B';invalidateResults();for(const k of REGIONAL_PRODUCT_KEYS){assert.equal(amazonOptions[k],'');assert.equal($('amz-'+k).value,'');}
 for(const k of REGIONAL_PRODUCT_KEYS)amazonOptions[k]='0';regionalQuoteSignature=sign;sign='kit-A';invalidateResults();for(const k of REGIONAL_PRODUCT_KEYS)assert.equal(amazonOptions[k],'');
 for(const k of REGIONAL_PRODUCT_KEYS)amazonOptions[k]='77';
 const persisted=regionalSharedOptions(amazonOptions);for(const k of REGIONAL_PRODUCT_KEYS)assert.ok(!(k in persisted));
 for(const suffix of ['-settings','-batch'])for(const k of REGIONAL_PRODUCT_KEYS)assert.ok(!amazonOptionFields(suffix).includes('id="amz-'+k+suffix+'"'));
 assert.ok(amazonOptionFields('').includes('id="amz-manual"'));
 if(!ME){assert.ok(!amazonOptionFields('').includes('id="amz-feeVAT"'));assert.equal(marketServiceFactor('sff'),1);assert.ok(!amazonOptionFields('').includes('id="amz-recoverLocal"'));}
 if(MARKET_ID==='BR')assert.ok(!amazonOptionFields('').includes('id="amz-salesVAT"'));
 const q={manual:null,type:'normal',cat:'beauty'},d={warehouse:true},m={size:'std',ship:.14,std:true,label:'test'};
 if(MARKET_ID==='MX'){
 amazonOptions.period='2026';assert.equal(amzFbaUnit(100,q,d,m).base,28.05);q.cat='health';assert.equal(amzFbaUnit(100,q,d,m).base,5.10);q.cat='beauty';amazonOptions.mxSpecial='yes';assert.equal(amzFbaUnit(100,q,d,m).base,28.05);
 q.cat='custom';assert.equal(amzFbaUnit(100,q,d,m).base,5.10);
 assert.equal(amzDimensions({weight:140,l:45,w:35,h:20}).ship,.14);
 assert.equal(marketMXFinance(300,1,'sff','2026-12-23'),0);amazonOptions.mxFinance='on';
 assert.ok(Math.abs(marketMXFinance(299,1,'wfsSea','2026-12-23')-8.97)<1e-9);assert.equal(marketMXFinance(299.01,1,'wfsSea','2027-07-14'),0);assert.equal(marketMXFinance(300,1,'wfsSea','2027-07-15'),9);assert.equal(marketMXFinance(300,1,'sff','2026-12-23'),9);
 const p={rate:MARKET.fx,profit:25,comm:15,commissionCategory:'home',refund:5,fxloss:0,inf:0,shipSub:0,vat:0,cit:0,amzAccess:0,amzInsurance:0,orderFee:0,packingCNY:0};
 amazonOptions.manual='';amazonOptions.directCost='';amazonOptions.directTax='';amazonOptions.customsUSD='';
 assert.ok(marketBoundaries({qty:1},p,'wfsSea').includes(29901));
 }
 if(MARKET_ID==='AE'){assert.equal(amzReferral(1,'industrial',d),.11);assert.equal(amzReferral(100,'perfume',d),15);assert.equal(amzReferral(100,'perfume',{warehouse:false}),15);}
 if(ME){for(const price of [10,30,60])for(const [w,inc] of [[30,0],[30.01,1],[31,1],[31.1,2]]){const fee=x=>amzFbaUnit(price,{...q,cat:'home'},d,{size:'over',ship:x,label:'oversize'}).base;assert.equal(fee(w),fee(30)+inc);}}
 `,env);
 console.log(id,'scope/settings/rates/financing/oversize PASS');
}
const hash=s=>require('node:crypto').createHash('sha256').update(s.replace(/\r\n/g,'\n')).digest('hex');assert.equal(hash(script(source,'amazon-template')),'bfd19bdae5276d6d00c59231b19901a5badb9ef2a2f8f36b6d0f1de9ed040a1e');assert.equal(hash(script(source,'wayfair-defaults')),'44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a');console.log('US Amazon template + Wayfair defaults byte-equivalent');

// Replay the deployed batch ERP response, the product-edit listener and automatic reprice.
// This uses test doubles for the DOM, not the live Lingxing extension.
for(const market of ['MX','BR','AE','SA']){
 const nodes=new Map(),get=id=>nodes.get(id),quotes=['directCost','directTax','customsUSD','manualFba'],captured=[];
 const row={id:'batch-row-1',dataset:{erpSku:'TEST-A'},querySelectorAll:()=>[]};nodes.set(row.id,row);
 let listener;
 for(const [k,v] of Object.entries({sku:'TEST-A',cost:'27.00',wt:'140',wtlb:'0.308647',l:'30',w:'20',h:'10',qty:'1',wfsType:'0',fulfill:'sff',sffService:'manual',directCost:'25',directTax:'0',customsUSD:'50',manualFba:'9'})){
  const expr=['cost','wt','wtlb','l','w','h'].includes(k);
  nodes.set('b1-'+k,{id:'b1-'+k,value:v,dataset:expr?{num:String(+v),erpFilled:'1'}:{},hasAttribute:a=>a==='data-expr-input'&&expr,closest:()=>row,dispatchEvent(){listener({target:this});}});
 }
 const assign=(input,value)=>{input.value=value===''?'':String(value);if(value==='')delete input.dataset.num;else input.dataset.num=String(value);};
 const env={assert,console,$:get,document:{getElementById:get},window:{},Event:class{},_bFill:{active:{1:{requestId:'req',fillMode:'cost'}}},fillSkuInput:()=>get('b1-sku'),storeERPInCache:()=>{},fillSettle:()=>{},_fillSetBg:()=>{},applyExprValue:assign,_evalExpr:s=>Number(s),shownNumber:String,weightText:String,readWeightKg:()=>Number(get('b1-wt').dataset.num)/1000,batchCalcRow:()=>{captured.push(quotes.map(k=>get('b1-'+k).value));return true;},F:{sff:{}},SFF_TARIFFS:{}};
 vm.createContext(env);
 const productScope=span(runtime,'    function batchFieldNum','    function addBatchRow');
 const handler=span(runtime,'    function setErpVolumeBasis','    // 绑定全局接收中心');
 const listenerCode=span(runtime,'      const clearBatchActualForProductEdit','      $(\'btbl-body\').addEventListener(\'input\',clearBatchActualForProductEdit);');
 vm.runInContext(productScope+handler+listenerCode+'\n globalThis.runProductEdit=clearBatchActualForProductEdit;',env);
 listener=env.runProductEdit;
 const original=['25','0','50','9'],reset=()=>quotes.forEach((k,i)=>get('b1-'+k).value=original[i]);
 const refill=(mode,data={})=>{
   env._bFill.active[1].fillMode=mode;
   env.window.erpFetchHandler({detail:{success:true,reqData:{source:'lingxing',requestId:'req',type:'batch',rowId:1,sku:'TEST-A'},data:{__source:'lingxing',costPrice:27,weight:140,length:30,width:20,height:10,ownDimsUsed:true,...data}}});
   return captured.at(-1);
 };
 assert.deepEqual(refill('cost'),original,market+' same cost preserves quotes, including zero');
 assert.deepEqual(refill('all'),original,market+' identical full refill preserves quotes');
 assert.deepEqual(refill('cost',{costPrice:28}),['','','',''],market+' changed cost clears quotes before reprice');
 reset();assert.deepEqual(refill('all',{costPrice:28,weight:500}),['','','',''],market+' changed package weight clears quotes');
 reset();assert.deepEqual(refill('all',{costPrice:28,weight:500,length:31}),['','','',''],market+' changed package dimensions clears quotes');
 reset();get('b1-qty').value='2';listener({target:get('b1-qty')});assert.deepEqual(quotes.map(k=>get('b1-'+k).value),['','','','']);
 reset();get('b1-sku').value='TEST-B';listener({target:get('b1-sku')});assert.deepEqual(quotes.map(k=>get('b1-'+k).value),['','','','']);
 assert.ok(!row._regionalQuoteRefilling);
 console.log(market,'batch ERP same cost/full refill preserves, genuine changes clear before automatic reprice PASS');
}
