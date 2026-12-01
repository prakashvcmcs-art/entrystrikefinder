import test from 'node:test';
import assert from 'node:assert/strict';
import { pivotLevels, finderOptionLevels, openingOptionLevels, signalAlignment } from './app.js';
import { fetchOpeningSession, fetchPreviousSession, marketSessions, openingCandle, previousSession } from './scripts/yahoo-finance.mjs';
import { createUnderlyingHandler } from './scripts/netlify-handler.mjs';
import { handler as previousSessionHandler } from './netlify/functions/underlying-ohlc.mjs';
import { handler as openingSessionHandler } from './netlify/functions/underlying-opening.mjs';

test('classic pivot levels and bias',()=>{
  assert.deepEqual(pivotLevels({open:100,high:120,low:90,close:110}),{p:106.66666666666667,r1:123.33333333333334,s1:93.33333333333334,bias:'CALL'});
  assert.equal(pivotLevels({open:1,high:2,low:3,close:1}),null);
  assert.equal(pivotLevels({open:'',high:'',low:'',close:''}),null);
});
test('Entry Finder option levels use percent targets and fixed stop',()=>{
  const x=finderOptionLevels(100,.5); assert.ok(Math.abs(x.entry-100.5)<1e-9); assert.ok(Math.abs(x.t1-110.55)<1e-9); assert.ok(Math.abs(x.stop-80.5)<1e-9);
  assert.equal(finderOptionLevels(''),null);
});
test('Opening option levels use effective range but actual range for stop',()=>{
  const x=openingOptionLevels({high:110,low:100,close:105},.5); assert.equal(x.entry,105.52); assert.equal(x.t1,121.52); assert.equal(x.stop,97);
});
test('Current and LAST NIFTY share signal alignment calculations',()=>{
  const spot={open:100,high:120,low:90,close:110};
  const aligned=signalAlignment(spot,{open:100,high:120,low:90,close:110},{open:100,high:120,low:90,close:105});
  assert.deepEqual({pivot:aligned.pivot,swing:aligned.swing,analyser:aligned.analyser,result:aligned.result},{pivot:'CALL',swing:'CALL',analyser:'CALL',result:'ALIGNED'});
  assert.ok(Math.abs(aligned.strength-200/3)<1e-10);
  const conflict=signalAlignment(spot,{open:100,high:110,low:80,close:90},{open:100,high:110,low:80,close:80});
  assert.equal(conflict.result,'CONFLICT');
  assert.equal(signalAlignment(spot,{open:'',high:'',low:'',close:''},{open:'',high:'',low:'',close:''}).result,'UNRESOLVED');
});
test('Yahoo OHLC selects the latest completed underlying session in IST',()=>{
  const timestamp=date=>Date.parse(`${date}T03:45:00Z`)/1000;
  const payload={chart:{result:[{timestamp:[timestamp('2026-11-27'),timestamp('2026-11-30'),timestamp('2026-12-01')],indicators:{quote:[{open:[100,110,120],high:[105,115,125],low:[95,105,115],close:[102,112,122]}]}}]}};
  assert.deepEqual(previousSession(payload,'BANKNIFTY',new Date('2026-12-01T10:00:00Z')),{underlying:'BANKNIFTY',date:'2026-11-30',open:110,high:115,low:105,close:112});
});
test('Yahoo daily session parser returns the latest and previous market candles',()=>{
  const timestamp=date=>Date.parse(`${date}T03:45:00Z`)/1000;
  const payload={chart:{result:[{timestamp:[timestamp('2026-11-27'),timestamp('2026-11-30'),timestamp('2026-12-01')],indicators:{quote:[{open:[100,110,120],high:[105,115,125],low:[95,105,115],close:[102,112,122]}]}}]}};
  const result=marketSessions(payload,'SENSEX',new Date('2026-12-01T10:00:00Z'));
  assert.deepEqual(result.current,{underlying:'SENSEX',date:'2026-12-01',open:120,high:125,low:115,close:122});
  assert.deepEqual(result.previous,{underlying:'SENSEX',date:'2026-11-30',open:110,high:115,low:105,close:112});
  assert.deepEqual(result.lastCompleted,result.previous);
});
test('Current NIFTY request fetches only the selected 09:15 OHLC',async()=>{
  const timestamp=(date,time)=>Date.parse(`${date}T${time}Z`)/1000;
  const intraday={chart:{result:[{timestamp:[timestamp('2026-12-01','03:40'),timestamp('2026-12-01','03:45'),timestamp('2026-12-01','03:50')],indicators:{quote:[{open:[115,120,125],high:[119,124,129],low:[114,119,124],close:[118,123,128]}]}}]}};
  const requests=[];
  const result=await fetchOpeningSession('BANKNIFTY',async url=>{
    requests.push(url);
    return {ok:true,json:async()=>intraday};
  },new Date('2026-12-01T10:00:00Z'));
  assert.deepEqual(result,{underlying:'BANKNIFTY',date:'2026-12-01',open:120,high:124,low:119,close:123});
  assert.equal(requests.length,1);
  assert.ok(requests[0].includes('range=5d&interval=5m'));
  assert.ok(!requests[0].includes('interval=1d'));
});
test('Current NIFTY request errors without fetching daily OHLC when the 09:15 bar is unavailable',async()=>{
  const timestamp=(date,time)=>Date.parse(`${date}T${time}Z`)/1000;
  const intraday={chart:{result:[{timestamp:[timestamp('2026-12-01','03:40')],indicators:{quote:[{open:[115],high:[119],low:[114],close:[118]}]}}]}};
  const requests=[];
  await assert.rejects(fetchOpeningSession('NIFTY 50',async url=>{
    requests.push(url);
    return {ok:true,json:async()=>intraday};
  },new Date('2026-12-01T10:00:00Z')),/no 09:15/);
  assert.equal(requests.length,1);
  assert.ok(!requests[0].includes('interval=1d'));
});
test('Yahoo opening candle requires the selected day 09:15 IST five-minute bar',()=>{
  const timestamp=time=>Date.parse(`2026-12-01T${time}Z`)/1000;
  const payload={chart:{result:[{timestamp:[timestamp('03:40'),timestamp('03:45'),timestamp('03:50')],indicators:{quote:[{open:[115,120,125],high:[119,124,129],low:[114,119,124],close:[118,123,128]}]}}]}};
  assert.deepEqual(openingCandle(payload,'NIFTY 50',new Date('2026-12-01T10:00:00Z')),{underlying:'NIFTY 50',date:'2026-12-01',open:120,high:124,low:119,close:123});
  assert.throws(()=>openingCandle({...payload,chart:{result:[{...payload.chart.result[0],timestamp:[timestamp('03:40'),timestamp('03:50')],indicators:{quote:[{open:[115,125],high:[119,129],low:[114,124],close:[118,128]}]}}]}},'SENSEX',new Date('2026-12-01T10:00:00Z')),/no 09:15/);
});
test('Yahoo daily parser returns the last available sessions on a non-trading day',()=>{
  const timestamp=date=>Date.parse(`${date}T03:45:00Z`)/1000;
  const payload={chart:{result:[{timestamp:[timestamp('2026-11-27'),timestamp('2026-11-30')],indicators:{quote:[{open:[100,110],high:[105,115],low:[95,105],close:[102,112]}]}}]}};
  const result=marketSessions(payload,'NIFTY 50',new Date('2026-12-01T10:00:00Z'));
  assert.equal(result.current.date,'2026-11-30');
  assert.equal(result.previous.date,'2026-11-27');
  assert.equal(result.lastCompleted.date,'2026-11-30');
});
test('Yahoo Finance uses the selected underlying ticker and returns its OHLC',async()=>{
  const timestamp=Date.parse('2026-11-30T03:45:00Z')/1000;
  const payload={chart:{result:[{timestamp:[timestamp],indicators:{quote:[{open:[110],high:[115],low:[105],close:[112]}]}}]}};
  const expectedTickers={'NIFTY 50':'%5ENSEI',BANKNIFTY:'%5ENSEBANK',SENSEX:'%5EBSESN'};
  for(const [underlying,ticker] of Object.entries(expectedTickers)){
    let requestedUrl='';
    const result=await fetchPreviousSession(underlying,async url=>{requestedUrl=url;return {ok:true,json:async()=>payload};},new Date('2026-12-01T10:00:00Z'));
    assert.ok(requestedUrl.includes(ticker));
    assert.deepEqual(result,{underlying,date:'2026-11-30',open:110,high:115,low:105,close:112});
  }
});
test('Yahoo OHLC errors when no completed session is available',()=>{
  const timestamp=Date.parse('2026-12-01T03:45:00Z')/1000;
  const payload={chart:{result:[{timestamp:[timestamp],indicators:{quote:[{open:[110],high:[115],low:[105],close:[112]}]}}]}};
  assert.throws(()=>previousSession(payload,'NIFTY 50',new Date('2026-12-01T10:00:00Z')),/no completed NIFTY 50 session/);
});
test('Netlify OHLC handler forwards the selected underlying and returns JSON',async()=>{
  const handler=createUnderlyingHandler(async underlying=>({underlying,date:'2026-11-30',open:110,high:115,low:105,close:112}));
  const result=await handler({httpMethod:'GET',queryStringParameters:{underlying:'SENSEX'}});
  assert.equal(result.statusCode,200);
  assert.equal(result.headers['content-type'],'application/json; charset=utf-8');
  assert.deepEqual(JSON.parse(result.body),{underlying:'SENSEX',date:'2026-11-30',open:110,high:115,low:105,close:112});
});
test('Netlify OHLC handler defaults the underlying and preserves API error statuses',async()=>{
  const handler=createUnderlyingHandler(async underlying=>{
    assert.equal(underlying,'NIFTY 50');
    const error=new Error('Unsupported underlying.');
    error.code='UNSUPPORTED_UNDERLYING';
    throw error;
  });
  const result=await handler({httpMethod:'GET',queryStringParameters:{}});
  assert.equal(result.statusCode,400);
  assert.deepEqual(JSON.parse(result.body),{message:'Unsupported underlying.'});
  assert.equal((await handler({httpMethod:'POST'})).statusCode,405);
});
test('Netlify function entry points reject unsupported underlyings without a Yahoo request',async()=>{
  for(const handler of [previousSessionHandler,openingSessionHandler]){
    const result=await handler({httpMethod:'GET',queryStringParameters:{underlying:'INVALID'}});
    assert.equal(result.statusCode,400);
    assert.deepEqual(JSON.parse(result.body),{message:'Unsupported underlying: INVALID.'});
  }
});
