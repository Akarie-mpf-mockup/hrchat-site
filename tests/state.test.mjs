import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {syncState} from '../scripts/state.mjs';
function fixture(t) {
 const directory = fs.mkdtempSync(path.join(os.tmpdir(),'hrchat-state-'));
 t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
 return {directory,uri:'gs://private/state/hrchat.json',token:'fake-test-token'};
}
test('missing state fails closed; initialization is explicit and create-only',async t=>{
 const options=fixture(t);
 const missing=async()=>new Response('',{status:404});
 await assert.rejects(syncState({...options,mode:'load',request:missing}),/State load failed: 404/);
 assert.ok(!fs.existsSync(path.join(options.directory,'state.json')));
 await syncState({...options,mode:'load',initialize:true,request:missing});
 assert.deepEqual(JSON.parse(fs.readFileSync(path.join(options.directory,'state.json'))),{version:1,articles:[]});
 await syncState({...options,mode:'save',request:async(url,init)=>{
  assert.match(url,/ifGenerationMatch=0$/);assert.equal(init.method,'POST');
  return new Response('{}');
 }});
});
test('generation-pinned read, existing-state preservation and concurrent update rejection',async t=>{
 const options=fixture(t), saved=JSON.stringify({version:1,articles:[],marker:'preserved'});
 let reads=0;
 await syncState({...options,mode:'load',initialize:true,request:async url=>{
  reads++;
  if(reads===1)return Response.json({generation:'12345'});
  assert.match(url,/alt=media&generation=12345$/);
  return new Response(saved);
 }});
 assert.equal(fs.readFileSync(path.join(options.directory,'state.json'),'utf8'),saved);
 await assert.rejects(syncState({...options,mode:'save',request:async(url,init)=>{
  assert.match(url,/ifGenerationMatch=12345$/);
  assert.equal(init.body.toString(),saved);
  return new Response('',{status:412});
 }}),/State save failed: 412/);
});
test('permission errors never initialize or overwrite state',async t=>{
 const options=fixture(t);
 await assert.rejects(syncState({...options,mode:'load',initialize:true,request:async()=>new Response('',{status:403})}),/403/);
 assert.deepEqual(fs.readdirSync(options.directory),[]);
});
