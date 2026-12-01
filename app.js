export const STORE_KEY='next-day-strike-entry-v1', OPEN_KEY='entry-finder-opening-workflow-v1';
const STRIKE_STEP=100;
export function pivotLevels({open,high,low,close}) { const raw=[open,high,low,close];if(raw.some(value=>value===''||value===null||value===undefined))return null;const [o,h,l,c]=raw.map(Number); if (![o,h,l,c].every(Number.isFinite)||h<l) return null; const p=(h+l+c)/3; return {p,r1:2*p-l,s1:2*p-h,bias:c>p?'CALL':c<p?'PUT':'NEUTRAL'}; }
export function finderOptionLevels(c,g=0.5) { if(c===''||c===null||c===undefined||g===''||g===null||g===undefined)return null;const close=Number(c),gap=Number(g); if(!Number.isFinite(close)||!Number.isFinite(gap))return null; const entry=close*(1+gap/100);return {entry,t1:entry*1.1,t2:entry*1.2,t3:entry*1.3,stop:entry-20}; }
export function openingOptionLevels({high,low,close},g=0.5) {const h=+high,l=+low,c=+close,gap=+g,r=h-l;if(![h,l,c,gap].every(Number.isFinite)||l<=0||h<l||c<l||c>h)return null;const entry=Math.floor(c*(1+gap/100)*100)/100,eff=Math.max(r,20);return {entry,t1:entry+.8*eff,t2:entry+1.6*eff,t3:entry+2.8*eff,stop:l-.3*r};}
const $=s=>document.querySelector(s), fmt=x=>Number.isFinite(+x)?(+x).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2}):'—', fmtStrike=x=>Number.isFinite(x)?x.toLocaleString('en-IN'):'—', read=(id)=>{const e=$(`#${id}`);return e?e.value:''}, save=(key,obj)=>{try{localStorage.setItem(key,JSON.stringify(obj));}catch{}};
function makeFields(container,prefix,labels=['Open','High','Low','Close'],readonly=false){$(container).innerHTML=labels.map(k=>`<label>${k}<input ${readonly?'readonly':''} inputmode="decimal" type="number" step="any" id="${prefix}${k.toLowerCase()}" placeholder="—"></label>`).join('');}
if(typeof document!=='undefined'){makeFields('#spotInputs','spot');makeFields('#ceInputs','ce');makeFields('#peInputs','pe');makeFields('#openingInputs','op');makeFields('#openingCeInputs','oce');makeFields('#openingPeInputs','ope');}
const keys={finder:['underlying','finderGap','spotopen','spothigh','spotlow','spotclose','ceopen','cehigh','celow','ceclose','peopen','pehigh','pelow','peclose'],opening:['openingUnderlying','openingGap','opopen','ophigh','oplow','opclose','oceopen','ocehigh','ocelow','oceclose','opeopen','opehigh','opelow','opeclose']};
function restore(k,ids){try{const s=JSON.parse(localStorage.getItem(k)||'{}');if(k===OPEN_KEY)currentOhlcEdited=s.currentOhlcEdited===true;for(const id of ids){if(s[id]!==undefined&&$(`#${id}`))$(`#${id}`).value=s[id];}}catch{}}
function snapshot(ids){return Object.fromEntries(ids.map(id=>[id,read(id)]));}
let ohlcRequestId=0, currentOhlcRequestId=0;
let currentOhlcEdited=false;
async function loadYahooOhlc(underlying){
  const query=new URLSearchParams({underlying});
  const response=await fetch(`/api/underlying-ohlc?${query}`,{cache:'no-store'});
  const contentType=response.headers.get('content-type')||'';
  if(!contentType.includes('application/json')){
    const body=await response.text();
    if(response.status===404)throw new Error('The OHLC API route is unavailable. Check the server or Netlify Function configuration.');
    throw new Error(`The OHLC service returned HTTP ${response.status}${body?`: ${body}`:''}`);
  }
  let payload;
  try{
    payload=await response.json();
  }catch{
    throw new Error('The OHLC service returned invalid JSON.');
  }
  if(!response.ok)throw new Error(payload.message||`Yahoo Finance request failed (HTTP ${response.status}).`);
  if(payload.underlying!==underlying||!payload.date||![payload.open,payload.high,payload.low,payload.close].every(Number.isFinite))throw new Error(`Yahoo Finance returned invalid ${underlying} OHLC values.`);
  return payload;
}
async function loadYahooOpeningCandle(underlying){
  const query=new URLSearchParams({underlying});
  const response=await fetch(`/api/underlying-opening?${query}`,{cache:'no-store'});
  const contentType=response.headers.get('content-type')||'';
  if(!contentType.includes('application/json')){
    const body=await response.text();
    if(response.status===404)throw new Error('The OHLC API route is unavailable. Check the server or Netlify Function configuration.');
    throw new Error(`The OHLC service returned HTTP ${response.status}${body?`: ${body}`:''}`);
  }
  let payload;
  try{
    payload=await response.json();
  }catch{
    throw new Error('The OHLC service returned invalid JSON.');
  }
  if(!response.ok)throw new Error(payload.message||`Yahoo Finance request failed (HTTP ${response.status}).`);
  if(payload.underlying!==underlying||!payload.date||!['open','high','low','close'].every(key=>Number.isFinite(payload[key])))throw new Error(`Yahoo Finance returned invalid ${underlying} OHLC values.`);
  return payload;
}
async function refreshUnderlyingOhlc(){
  const underlying=read('underlying'),requestId=++ohlcRequestId;
  setRow('spot',{open:'',high:'',low:'',close:''});
  $('#historyStatus').textContent=`Loading ${underlying} OHLC…`;
  finderRender();
  let candle;
  try{
    candle=await loadYahooOhlc(underlying);
  }catch(error){
    if(requestId!==ohlcRequestId)return;
    $('#historyStatus').textContent=`Data issue · ${error.message}`;
    finderRender();
    save(STORE_KEY,snapshot(keys.finder));
    return;
  }
  if(requestId!==ohlcRequestId)return;
  setYahooOhlc('spot',candle);
  $('#historyStatus').textContent=`${underlying} previous session (${candle.date})`;
  finderRender();
  save(STORE_KEY,snapshot(keys.finder));
}
function saveOpeningState(){save(OPEN_KEY,{...snapshot(keys.opening),currentOhlcEdited});}
async function refreshCurrentOhlc({resetOverrides=true}={}){
  const underlying=read('openingUnderlying'),requestId=++currentOhlcRequestId;
  if(resetOverrides)currentOhlcEdited=false;
  if(!currentOhlcEdited)setRow('op',{});
  if(resetOverrides)saveOpeningState();
  $('#currentSessionStatus').textContent=`Loading ${underlying} 09:15 OHLC…`;
  openingRender();
  let candle;
  try{
    candle=await loadYahooOpeningCandle(underlying);
  }catch(error){
    if(requestId!==currentOhlcRequestId)return;
    $('#currentSessionStatus').textContent=`Data issue · ${error.message}`;
    openingRender();
    saveOpeningState();
    return;
  }
  if(requestId!==currentOhlcRequestId)return;
  if(!currentOhlcEdited)setYahooOhlc('op',candle);
  $('#currentSessionStatus').textContent=`Today 09:15 · ${candle.date}`;
  openingRender();
  saveOpeningState();
}
function setRow(prefix,r){if(!r)return;for(const k of ['open','high','low','close'])$(`#${prefix}${k}`).value=r[k]??'';}
function clearOptionInputs(...prefixes){for(const prefix of prefixes)setRow(prefix,{open:'',high:'',low:'',close:''});}
function setYahooOhlc(prefix,r){for(const k of ['open','high','low','close'])$(`#${prefix}${k}`).value=Number(r[k]).toFixed(2);}
function readOhlc(prefix){return Object.fromEntries(['open','high','low','close'].map(key=>[key,read(prefix+key)]));}
function validOhlc({open,high,low,close}){const values=[open,high,low,close].map(Number);return values.every(Number.isFinite)&&+low>0&&+high>=+low&&+open>=+low&&+open<=+high&&+close>=+low&&+close<=+high;}
function biasLabel(bias){return bias==='CALL'?'CE':bias==='PUT'?'PE':bias==='NEUTRAL'?'NEUTRAL':'WAITING FOR DATA';}
export function signalAlignment(spot,call,put){
  const levels=pivotLevels(spot),pivot=levels?.bias||'—';
  const co=Number(call.open),cc=Number(call.close),po=Number(put.open),pc=Number(put.close);
  const swing=Number.isFinite(co+cc)?cc>co?'CALL':cc<co?'PUT':'—':'—';
  const callReturn=(cc-co)/co,putReturn=(pc-po)/po;
  const analyser=Number.isFinite(callReturn+putReturn)&&Number.isFinite(co)&&co!==0&&Number.isFinite(po)&&po!==0?callReturn>putReturn?'CALL':callReturn<putReturn?'PUT':'—':'—';
  const high=Number(call.high),low=Number(call.low);
  const strength=high>low&&Number.isFinite(cc)?Math.max(0,Math.min(100,(swing==='PUT'?high-cc:cc-low)/(high-low)*100)):null;
  const directions=[pivot,swing,analyser].filter(value=>value==='CALL'||value==='PUT');
  const result=directions.length<3?'UNRESOLVED':new Set(directions).size===1?'ALIGNED':'CONFLICT';
  return {pivot,swing,analyser,strength,result};
}
function finderRender(){
  const l=pivotLevels({open:read('spotopen'),high:read('spothigh'),low:read('spotlow'),close:read('spotclose')});
  const side=l?.bias||'—';
  $('#heroP').textContent=l?fmt(l.p):'—';
  [['heroR1','r1'],['heroS1','s1']].forEach(([id,key])=>{$(`#${id}`).textContent=l?fmt(l[key]):'—';});
  $('#heroBias').textContent=biasLabel(side);
  $('#heroBias').className='badge '+side.toLowerCase();
  const ref=side==='CALL'?l?.s1:side==='PUT'?l?.r1:null;
  const strike=ref?Math.round(ref/STRIKE_STEP)*STRIKE_STEP:null;
  $('#heroStrike').textContent=strike===null?'—':`${strike}`;
  $('#ceAtmStrike').textContent=fmtStrike(strike);
  $('#peAtmStrike').textContent=fmtStrike(strike);
  $('#heroStrike').className=`hero-strike ${side.toLowerCase()}`;
  for(const [pref,box] of [['ce','#ceLevels'],['pe','#peLevels']]){
    const lev=finderOptionLevels(read(pref+'close'),read('finderGap'));
    $(box).innerHTML=lev?levelMarkup(lev):'<span class="muted">Enter a valid option close to calculate levels.</span>';
  }
  const alignment=signalAlignment(readOhlc('spot'),readOhlc('ce'),readOhlc('pe'));
  $('#sigPivot').textContent=alignment.pivot;
  $('#sigSwing').textContent=alignment.swing;
  $('#sigAnalyser').textContent=alignment.analyser;
  $('#sigStrength').textContent=alignment.strength===null?'—':`${fmt(alignment.strength)}%`;
  $('#directionResult').textContent=alignment.result;
  $('#directionResult').className='badge '+alignment.result.toLowerCase();
}
function levelMarkup(v){return `<div class="level-grid">${[['ENTRY',v.entry],['TARGET 1',v.t1],['TARGET 2',v.t2],['TARGET 3',v.t3],['STOP LOSS',v.stop]].map(([n,x])=>`<div><small>${n}</small><strong>${fmt(x)}</strong></div>`).join('')}</div>`;}
function openingRender(){
  const current=readOhlc('op'),levels=validOhlc(current)?pivotLevels(current):null;
  const bias=levels?.bias||'—';
  const strike=validOhlc(current)?Math.floor(+current.open/STRIKE_STEP)*STRIKE_STEP:null;
  $('#atmStrike').textContent=strike===null?'—':strike;
  $('#openingCeAtmStrike').textContent=fmtStrike(strike);
  $('#openingPeAtmStrike').textContent=fmtStrike(strike);
  $('#atmStrike').className=`hero-strike ${bias.toLowerCase()}`;
  $('#openingHeroBias').textContent=biasLabel(bias);
  $('#openingHeroBias').className='badge '+bias.toLowerCase();
  $('#openingHeroP').textContent=levels?fmt(levels.p):'—';
  $('#openingHeroR1').textContent=levels?fmt(levels.r1):'—';
  $('#openingHeroS1').textContent=levels?fmt(levels.s1):'—';
  const alignment=signalAlignment(current,readOhlc('oce'),readOhlc('ope'));
  $('#openingSigPivot').textContent=alignment.pivot;
  $('#openingSigSwing').textContent=alignment.swing;
  $('#openingSigAnalyser').textContent=alignment.analyser;
  $('#openingSigStrength').textContent=alignment.strength===null?'—':`${fmt(alignment.strength)}%`;
  $('#openingDirectionResult').textContent=alignment.result;
  $('#openingDirectionResult').className='badge '+alignment.result.toLowerCase();
  for(const [prefix,id] of [['oce','#openingCeLevels'],['ope','#openingPeLevels']]){
    const values=openingOptionLevels({high:read(prefix+'high'),low:read(prefix+'low'),close:read(prefix+'close')},read('openingGap'));
    $(id).innerHTML=values?levelMarkup(values):'<span class="muted">Valid OHLC needed for levels.</span>';
  }
}
function bind(){
  document.querySelectorAll('input,select').forEach(el=>el.addEventListener('input',()=>{
    if(/^op(open|high|low|close)$/.test(el.id))currentOhlcEdited=true;
    save(STORE_KEY,snapshot(keys.finder));
    saveOpeningState();
    finderRender();
    if(el.id!=='openingUnderlying')openingRender();
  }));
  $('#underlying').addEventListener('change',()=>{
    clearOptionInputs('ce','pe');
    finderRender();
    save(STORE_KEY,snapshot(keys.finder));
    refreshUnderlyingOhlc();
  });
  $('#openingUnderlying').addEventListener('change',()=>{
    clearOptionInputs('oce','ope');
    refreshCurrentOhlc();
  });
  document.querySelectorAll('.tab').forEach(b=>b.addEventListener('click',()=>{
    document.querySelectorAll('.tab').forEach(x=>{
      const active=x===b;
      x.classList.toggle('active',active);
      x.setAttribute('aria-selected',active);
    });
    document.querySelectorAll('.panel').forEach(p=>{
      p.classList.toggle('active',p.id===b.dataset.tab);
      p.hidden=p.id!==b.dataset.tab;
    });
  }));
  $('#resetFinder').addEventListener('click',()=>{
    localStorage.removeItem(STORE_KEY);
    localStorage.removeItem(OPEN_KEY);
    $('#underlying').value='NIFTY 50';
    $('#finderGap').value='0.5';
    $('#openingUnderlying').value='NIFTY 50';
    $('#openingGap').value='0.5';
    clearOptionInputs('ce','pe','oce','ope');
    finderRender();
    openingRender();
    refreshUnderlyingOhlc();
    refreshCurrentOhlc();
  });
}
function init(){
  restore(STORE_KEY,keys.finder);
  restore(OPEN_KEY,keys.opening);
  bind();
  finderRender();
  openingRender();
  refreshUnderlyingOhlc();
  refreshCurrentOhlc({resetOverrides:false});
}
if(typeof document!=='undefined')init();
