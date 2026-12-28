import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const day = date => new Date(+date + 9 * 3600000).toISOString().slice(0, 10);
const slot = date => `${date}T09:00:00+09:00`;
const next = date => new Date(Date.parse(slot(date)) + 86400000).toISOString().slice(0, 10);
const escape = text => String(text).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function validate(state) {
  if (state.version !== 1 || !Array.isArray(state.articles)) throw Error('Invalid state');
  const seen = new Set(), counts = new Map(), released = new Map();
  for (const a of state.articles) {
    if (!slugPattern.test(a.slug) || seen.has(a.slug) || !/^\d{4}-\d{2}-\d{2}T09:00:00\+09:00$/.test(a.publishAt) || !Number.isFinite(Date.parse(a.publishAt)) || !a.title || !a.description || !a.body) throw Error('Invalid article state');
    seen.add(a.slug);
    const d = a.publishAt.slice(0, 10);
    counts.set(d, (counts.get(d) || 0) + 1);
    if (a.releasedAt) {
      if (!Number.isFinite(Date.parse(a.releasedAt)) || Date.parse(a.releasedAt) < Date.parse(a.publishAt)) throw Error('Invalid release');
      const r = day(new Date(a.releasedAt));
      released.set(r, (released.get(r) || 0) + 1);
    }
  }
  if ([...counts.values(), ...released.values()].some(n => n > 2)) throw Error('Daily limit exceeded');
}

export function prepare({ source, state, now = new Date(), release = false }) {
  if (!Number.isFinite(+now)) throw Error('Invalid clock');
  state = structuredClone(state);
  validate(state);
  const today = day(now), nine = Date.parse(slot(today));
  const counts = new Map();
  for (const a of state.articles) counts.set(a.publishAt.slice(0,10), (counts.get(a.publishAt.slice(0,10)) || 0) + 1);
  for (const dir of fs.readdirSync(source, {withFileTypes:true}).sort((a,b) => a.name.localeCompare(b.name, 'en'))) {
    if (!dir.isDirectory() || !slugPattern.test(dir.name) || state.articles.some(a => a.slug === dir.name)) continue;
    const files = ['article.md','metadata.md'].map(f => path.join(source,dir.name,f));
    if (!files.every(f => fs.existsSync(f) && fs.lstatSync(f).isFile())) continue;
    const body = fs.readFileSync(files[0], 'utf8');
    const raw = fs.readFileSync(files[1], 'utf8');
    const field = keys => raw.split(/\r?\n/).map(l => l.match(/^\s*(?:-\s*)?([^:：]+)[:：]\s*(.+)$/)).find(m => m && keys.includes(m[1].trim()))?.[2]?.trim();
    const title = field(['title','SEOタイトル','SEOタイトル・H1']);
    const description = field(['description','メタディスクリプション']);
    if (!title || !description || !body.trim()) throw Error(`Invalid metadata/body: ${dir.name}`);
    let d = +now < nine || (release && +now >= nine) ? today : next(today);
    while ((counts.get(d) || 0) >= 2) d = next(d);
    counts.set(d, (counts.get(d) || 0) + 1);
    state.articles.push({slug:dir.name, publishAt:slot(d), title, description, body});
  }
  if (release && +now >= nine) {
    let available = 2 - state.articles.filter(a => a.releasedAt && day(new Date(a.releasedAt)) === today).length;
    for (const a of state.articles.filter(a => !a.releasedAt && Date.parse(a.publishAt) <= +now).sort((a,b) => a.publishAt.localeCompare(b.publishAt) || a.slug.localeCompare(b.slug))) {
      if (available-- <= 0) break;
      a.releasedAt = now.toISOString();
    }
  }
  validate(state);
  return state;
}

// Deliberately restricted Markdown: headings, paragraphs and unordered lists.
// Raw HTML and embedded links/images are text, never executable markup.
export function markdown(body) {
  return body.split(/\r?\n/).map(line => {
    const h = line.match(/^(#{1,6})\s+(.+)$/);
    if (h) return `<h${h[1].length}>${escape(h[2])}</h${h[1].length}>`;
    if (/^- /.test(line)) return `<ul><li>${escape(line.slice(2))}</li></ul>`;
    return line.trim() ? `<p>${escape(line)}</p>` : '';
  }).join('\n');
}

const articleCtas = [
  ['HRチャットの仕組みを見る', '/#how'],
  ['導入前のよくある質問を見る', '/#faq'],
  ['デモ・導入相談の案内を見る', '/#contact'],
];

function articleBody(body) {
  const blocks = markdown(body).split('\n').filter(Boolean);
  const firstParagraph = blocks.findIndex(block => block.startsWith('<p>'));
  const intro = firstParagraph + 1;
  const halfway = blocks.length / 2;
  const headings = blocks.flatMap((block, index) =>
    index > intro && index < blocks.length - 1 && block.startsWith('<h2>') ? [index] : []);
  const middle = headings.reduce((nearest, index) =>
    Math.abs(index - halfway) < Math.abs(nearest - halfway) ? index : nearest,
  headings[0] ?? Math.max(intro, Math.floor(halfway)));
  return [blocks.slice(0, intro), blocks.slice(intro, middle), blocks.slice(middle)]
    .map((section, index) => {
      const [label, href] = articleCtas[index];
      return section.join('\n') + `<aside class="article-cta"><a href="${href}">${label}</a></aside>`;
    }).join('\n');
}

// Articles have their own HTML, so they need the same GA4 tag as public/index.html.
const analytics = `<script>if(location.hostname==='hrchat.robottte.com'){const tag=document.createElement('script');tag.async=true;tag.src='https://www.googletagmanager.com/gtag/js?id=G-SH5W9MBJK0';document.head.append(tag);window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','G-SH5W9MBJK0');document.addEventListener('click',event=>{const link=event.target.closest?.('.article-cta a');if(link)gtag('event','cta_click',{cta_location:'article',link_target:link.hash.slice(1)})})}</script>`;

export function build({state, output, publicDir = 'public', now = new Date()}) {
  validate(state);
  fs.mkdirSync(output, {recursive:true});
  if (fs.readdirSync(output).length) throw Error('Output must be empty');
  fs.cpSync(publicDir, output, {recursive:true});
  const base = 'https://hrchat.robottte.com';
  const articles = state.articles.filter(a => a.releasedAt && Date.parse(a.releasedAt) <= +now && Date.parse(a.publishAt) <= +now).sort((a,b) => b.releasedAt.localeCompare(a.releasedAt));
  const page = (title, description, url, body) => `<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(title)}｜HRチャット</title><meta name="description" content="${escape(description)}"><link rel="canonical" href="${base}${url}"><link rel="stylesheet" href="/articles.css">${analytics}<body><header><a href="/">HRチャット</a> / <a href="/articles/">記事一覧</a></header><main>${body}</main></body></html>`;
  fs.mkdirSync(path.join(output,'articles'), {recursive:true});
  fs.writeFileSync(path.join(output,'articles/index.html'), page('記事一覧','採用チャットボットに関する記事','/articles/',`<h1>記事一覧</h1>${articles.length ? articles.map(a => `<article><h2><a href="/articles/${a.slug}/">${escape(a.title)}</a></h2><time>${day(new Date(a.releasedAt))}</time><p>${escape(a.description)}</p></article>`).join('') : '<p>記事は準備中です。</p>'}`));
  for (const a of articles) {
    const dir = path.join(output,'articles',a.slug);
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir,'index.html'), page(a.title,a.description,`/articles/${a.slug}/`,`<article><h1>${escape(a.title)}</h1><time>${day(new Date(a.releasedAt))}</time>${articleBody(a.body)}</article>`));
  }
  fs.writeFileSync(path.join(output,'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${['/','/articles/',...articles.map(a => `/articles/${a.slug}/`)].map(url => `<url><loc>${base}${url}</loc></url>`).join('')}</urlset>`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const stateFile = process.env.ARTICLE_STATE || '.private/state.json';
  const state = prepare({source:process.env.ARTICLE_SOURCE || '.private/drafts', state:JSON.parse(fs.readFileSync(stateFile,'utf8')), release:process.env.RELEASE_ARTICLES === 'true'});
  build({state, output:'dist'});
  fs.writeFileSync(stateFile, JSON.stringify(state,null,2)+'\n');
}
