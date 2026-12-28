import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {prepare,build,validate} from '../scripts/articles.mjs';
const empty = () => ({version:1,articles:[]});
function fixture(t) {
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'hrchat-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const source=path.join(root,'drafts'); fs.mkdirSync(source);
 const article=(slug,complete=true)=>{const dir=path.join(source,slug);fs.mkdirSync(dir);fs.writeFileSync(path.join(dir,'article.md'),`# Test ${slug}\n<script>alert(1)</script>`);if(complete)fs.writeFileSync(path.join(dir,'metadata.md'),`- SEOタイトル：Test ${slug}\n- メタディスクリプション：Description ${slug}`);};
 return {root,source,article};
}
test('complete pairs only; persistent slots cross year; no future output; fresh rebuild retains released snapshots',t=>{
 const {root,source,article}=fixture(t);
 for(const slug of ['one','two','three','four','five'])article(slug);
 article('incomplete',false);
 let state=prepare({source,state:empty(),now:new Date('2026-12-31T08:59:59+09:00')});
 assert.equal(state.articles.length,5);
 assert.deepEqual(state.articles.map(a=>a.publishAt),['2026-12-31T09:00:00+09:00','2026-12-31T09:00:00+09:00','2027-01-01T09:00:00+09:00','2027-01-01T09:00:00+09:00','2027-01-02T09:00:00+09:00']);
 const before=path.join(root,'before');build({state,output:before,now:new Date('2026-12-31T08:59:59+09:00')});
 assert.deepEqual(fs.readdirSync(path.join(before,'articles')),['index.html']);
 assert.doesNotMatch(fs.readFileSync(path.join(before,'sitemap.xml'),'utf8'),/\/articles\/one\//);
 const saved=JSON.stringify(state);
 state=prepare({source,state:JSON.parse(saved),now:new Date('2026-12-31T09:00:00+09:00'),release:true});
 assert.equal(state.articles.filter(a=>a.releasedAt).length,2);
 assert.deepEqual(state.articles.map(a=>a.publishAt),JSON.parse(saved).articles.map(a=>a.publishAt));
 state=prepare({source,state,now:new Date('2026-12-31T12:00:00+09:00'),release:true});
 assert.equal(state.articles.filter(a=>a.releasedAt).length,2);
 // Delete original drafts: frozen private state still reconstructs public pages.
 fs.rmSync(source,{recursive:true});fs.mkdirSync(source);
 state=prepare({source,state:JSON.parse(JSON.stringify(state)),now:new Date('2027-01-03T10:00:00+09:00')});
 const out=path.join(root,'rebuilt');build({state,output:out,now:new Date('2027-01-03T10:00:00+09:00')});
 const published=state.articles.filter(a=>a.releasedAt),future=state.articles.filter(a=>!a.releasedAt);
 for(const a of published){assert.ok(fs.existsSync(path.join(out,'articles',a.slug,'index.html')));assert.match(fs.readFileSync(path.join(out,'articles',a.slug,'index.html'),'utf8'),/&lt;script&gt;/);assert.match(fs.readFileSync(path.join(out,'articles',a.slug,'index.html'),'utf8'),/gtag\('config','G-SH5W9MBJK0'\)/);}
 for(const a of future){assert.ok(!fs.existsSync(path.join(out,'articles',a.slug)));for(const f of ['articles/index.html','sitemap.xml'])assert.ok(!fs.readFileSync(path.join(out,f),'utf8').includes(`/articles/${a.slug}/`));}
 assert.ok(!fs.existsSync(path.join(out,'state.json')));
 state=prepare({source,state,now:new Date('2027-01-03T10:00:00+09:00'),release:true});assert.equal(state.articles.filter(a=>a.releasedAt).length,4);
});
test('before nine never releases; ordinary late uploads start next day; invalid metadata fails closed',t=>{
 const {source,article}=fixture(t);article('test');
 let state=prepare({source,state:empty(),now:new Date('2027-01-01T10:00:00+09:00')});assert.equal(state.articles[0].publishAt,'2027-01-02T09:00:00+09:00');
 state=prepare({source,state,now:new Date('2027-01-02T08:59:59+09:00'),release:true});assert.ok(!state.articles[0].releasedAt);
 fs.writeFileSync(path.join(source,'test/metadata.md'),'bad');assert.throws(()=>prepare({source,state:empty()}));
 assert.throws(()=>validate({version:2,articles:[]}));
});
test('daily runs release two per day, retain slots on new uploads and never leak future text',t=>{
 const {root,source,article}=fixture(t);
 for(const slug of ['seo-001','seo-002','seo-003','seo-004']) article(slug);
 let state=prepare({source,state:empty(),now:new Date('2027-01-01T09:05:00+09:00'),release:true});
 assert.equal(state.articles.filter(a=>a.releasedAt).length,2);
 const slots=state.articles.map(a=>a.publishAt);
 article('seo-005');
 state=prepare({source,state,now:new Date('2027-01-01T12:00:00+09:00'),release:true});
 assert.deepEqual(state.articles.slice(0,4).map(a=>a.publishAt),slots);
 assert.equal(state.articles.filter(a=>a.releasedAt).length,2);
 state=prepare({source,state:JSON.parse(JSON.stringify(state)),now:new Date('2027-01-02T09:00:00+09:00'),release:true});
 assert.equal(state.articles.filter(a=>a.releasedAt).length,4);
 const output=path.join(root,'day-two');build({state,output,now:new Date('2027-01-02T09:00:00+09:00')});
 function inspect(dir){for(const e of fs.readdirSync(dir,{withFileTypes:true})){const f=path.join(dir,e.name);if(e.isDirectory())inspect(f);else if(/\.(html|xml|json)$/.test(e.name))assert.ok(!fs.readFileSync(f,'utf8').includes('seo-005'));}}
 inspect(output);
});
