document.documentElement.classList.add('js');
const REDUCE = matchMedia('(prefers-reduced-motion: reduce)').matches;
const HAS = typeof gsap !== 'undefined' && typeof ScrollTrigger !== 'undefined';
const ANIM = HAS && !REDUCE;
if (HAS) gsap.registerPlugin(ScrollTrigger);
let lenis = null;
if (!REDUCE && typeof Lenis !== 'undefined') {
  lenis = new Lenis({ duration: 1.25, easing: t => 1 - Math.pow(1 - t, 4) });
  if (HAS) { lenis.on('scroll', ScrollTrigger.update); gsap.ticker.add(t => lenis.raf(t * 1000)); gsap.ticker.lagSmoothing(0); }
  else { const raf = t => { lenis.raf(t); requestAnimationFrame(raf); }; requestAnimationFrame(raf); }
}
document.querySelectorAll('a[href^="#"]').forEach(a => a.addEventListener('click', e => {
  const id = a.getAttribute('href'); if (id.length < 2) return; e.preventDefault();
  if (lenis) lenis.scrollTo(id,{offset:-66}); else document.querySelector(id).scrollIntoView({ behavior: REDUCE?'instant':'smooth' });
}));
/* split chars */
function splitChars(root) {
  (function walk(node) {
    [...node.childNodes].forEach(n => {
      if (n.nodeType === 3) { const f = document.createDocumentFragment(); [...n.textContent].forEach(ch => { const s = document.createElement('span'); s.className = 'ch'; s.textContent = ch; f.appendChild(s); }); n.replaceWith(f); }
      else if (n.nodeType === 1 && n.tagName !== 'BR') walk(n);
    });
  })(root);
  return root.querySelectorAll('.ch');
}
function revealChars(root, delay = .3) {
  root.setAttribute('aria-label',root.textContent);
  const chs = splitChars(root);
  chs.forEach(c=>c.setAttribute('aria-hidden','true'));
  if (ANIM) gsap.to(chs, { opacity: 1, y: 0, filter: 'blur(0px)', duration: 1.4, ease: 'expo.out', stagger: .035, delay });
  else chs.forEach(c => { c.style.opacity = 1; c.style.transform = 'none'; c.style.filter = 'none'; });
}
function countUp(el) {
  const to = +el.dataset.count, dec = (el.dataset.count.split('.')[1] || '').length;
  const fmt = v => dec ? v.toFixed(dec) : Math.round(v).toLocaleString('en-US');
  if (!ANIM) { el.textContent = fmt(to); return; }
  const o = { v: 0 }; gsap.to(o, { v: to, duration: 2.2, ease: 'expo.out', onUpdate: () => el.textContent = fmt(o.v), scrollTrigger: { trigger: el, start: 'top 85%' } });
}
window.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('.chars').forEach(el => revealChars(el, +(el.dataset.delay || .3)));
  document.querySelectorAll('[data-count]').forEach(countUp);
  if (!ANIM) { document.querySelectorAll('[data-reveal]').forEach(el => { el.style.opacity = 1; el.style.transform = 'none'; }); return; }
  gsap.utils.toArray('[data-reveal]').forEach(el => gsap.to(el, { opacity: 1, y: 0, duration: 1.4, ease: 'expo.out', scrollTrigger: { trigger: el, start: 'top 90%' } }));
  gsap.from('.ft-mark', { yPercent: 40, ease: 'none', scrollTrigger: { trigger: 'footer', start: 'top bottom', end: 'bottom bottom', scrub: true } });
});
function initSwitch(sec) {
  if (!sec) return;
  const sw = sec.querySelector('.switch'), view = sec.querySelector('.view'); if (!sw) return;
  const pill = sw.querySelector('.pill'), btns = [...sw.querySelectorAll('button')], cells = [...view.querySelectorAll('.cell')];
  function set(v) {
    const b = btns.find(x => x.dataset.v === v);
    btns.forEach(x=>{x.classList.toggle('on',x===b);x.setAttribute('aria-pressed', x===b)});
    pill.style.width = b.offsetWidth + 'px'; pill.style.transform = `translateX(${b.offsetLeft - 4}px)`;
    sw.classList.toggle('chat', v === 'chat'); view.classList.toggle('chat', v === 'chat');
    cells.forEach((c,i)=>{
      const a=c.querySelector('.a');a.textContent=a.dataset[v];
      if(ANIM) a.animate([{opacity:0,transform:'translateY(5px)'},{opacity:1,transform:'none'}],{duration:400,delay:i*45,fill:'backwards'});
    });
  }
  let manual=false;
  btns.forEach(b=>b.addEventListener('click',()=>{manual=true;set(b.dataset.v)}));
  set(REDUCE ? 'chat' : 'board');
  new ResizeObserver(()=>{const b=sw.querySelector('.on');pill.style.width=b.offsetWidth+'px';pill.style.transform='translateX('+(b.offsetLeft-4)+'px)'}).observe(sw);
  if(ANIM) ScrollTrigger.create({trigger:view,start:'top 60%',once:true,onEnter:()=>setTimeout(()=>{if(!manual)set('chat')},900)});
}
function rewriteRender(sec, p) {
  const steps = sec.querySelectorAll('.rw-step'), add = sec.querySelector('.add'), tag = sec.querySelector('.tag'), caret = sec.querySelector('.caret');
  const st = p < .33 ? 0 : p < .62 ? 1 : 2;
  steps.forEach((s,i)=>{s.classList.toggle('on',i===st);s.setAttribute('aria-hidden',i!==st)});
  const txt = add.dataset.type, tp = Math.max(0, Math.min(1, (p - .66) / .24));
  add.textContent = txt.slice(0, Math.round(txt.length * tp));
  tag.classList.toggle('on', tp >= 1); caret.style.display = tp >= 1 ? 'none' : '';
}
function initRewritePinned(sec) {
  if (!sec) return;
  if (!ANIM) { rewriteRender(sec, 1); return; }
  ScrollTrigger.matchMedia({
    '(min-width: 901px)': () => { ScrollTrigger.create({ trigger: sec.querySelector('.rw-stage'), start: 'center center', end: '+=1600', pin: true, scrub: true, onUpdate: s => rewriteRender(sec, s.progress) }); },
    '(max-width: 900px)': () => { ScrollTrigger.create({ trigger: sec.querySelector('.rw-stage'), start: 'top 70%', end: 'bottom 30%', scrub: true, onUpdate: s => rewriteRender(sec, s.progress) }); } });
  rewriteRender(sec, 0);
}
window.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('section').forEach(s => { if (s.querySelector('.switch')) initSwitch(s); });
  document.querySelectorAll('[data-rw]').forEach(initRewritePinned);
});
window.addEventListener('load', () => { if (HAS) { ScrollTrigger.sort(); ScrollTrigger.refresh(); } });

const PSCENES = [
  { h: ['採用に関するご質問', '×', 0], seq: [[0, '<p class="tt">よくある質問</p>'], [250, '<div class="fq">応募に資格は必要ですか？</div>'], [400, '<div class="fq">シフトはいつ決まりますか？</div>'], [550, '<div class="fq">職場を見学できますか？</div>'], [800, '<div class="btn">AIに質問する →</div>']] },
  { h: ['AIに質問', '×', 0], seq: [[0, '<div class="me">夜勤なしでも働けますか？</div>'], [600, '<div class="dots"><i></i><i></i><i></i></div>'], [2000, 'CLEARDOTS<div class="ai">はい。パートの方は日勤だけでも働けます。<span class="src">参照元 <b>パート職員の勤務条件</b></span></div>']] },
  { h: ['採用担当者', '● 対応中', 1], seq: [[0, '<div class="me g">お迎えがあるので、16時に上がれますか？</div>'], [700, '<div class="dots"><i></i><i></i><i></i></div>']] },
  { h: ['担当者にメッセージを送る', '不在', 1], seq: [[0, '<p class="tt">現在、担当者は対応できません。伝言を残していただければ、後ほどご連絡します。</p>'], [300, '<div class="in">お名前</div>'], [420, '<div class="in">メールアドレス</div>'], [540, '<div class="in" style="height:70px">ご相談内容</div>'], [800, '<div class="btn g">送信する →</div>']] },
  { h: ['採用に関するご質問', '×', 0], seq: [[0, '<p class="tt">疑問は解けましたか？ このまま次の行動へ進めます。</p>'], [400, '<div class="btn">見学を申し込む</div>'], [600, '<div class="btn o">応募する</div>']] }];
function initPhone(pid, opts = {}) {
  const ph = document.getElementById(pid); if (!ph) return;
  const H = ph.querySelector('.chh'), Bd = ph.querySelector('.bd');
  const ctrls = [...document.querySelectorAll(`#${pid}Dots button` + (opts.capt ? `, #${opts.capt} button` : ''))];
  let cur=-1, timers=[], loop, paused=false;
  function suspend(){
    clearInterval(loop);
    for(const item of timers){
      clearTimeout(item.id);
      item.remaining = Math.max(0,item.due-performance.now());
    }
    ph.classList.add('paused');
  }
  function schedule(item){
    item.due = performance.now()+item.remaining;
    item.id = setTimeout(()=>{
      timers=timers.filter(x=>x!==item);
      item.run();
    },item.remaining);
  }
  function resume(){
    if(paused || dialog.open) return;
    ph.classList.remove('paused');
    timers.forEach(schedule);
    auto();
  }
  const pause=document.querySelector('#pause');
  pause.onclick=()=>{paused=!paused;pause.textContent=paused?'再生':'一時停止';if(paused)suspend();else resume()};
  const dialog=document.querySelector('dialog');
  document.querySelector('#read').onclick=()=>{suspend();dialog.showModal()};
  dialog.onclose=resume;
  PSCENES.forEach((s,i)=>{
    const entry=document.createElement('div');
    entry.innerHTML='<h3>'+ctrls[i].getAttribute('aria-label')+'</h3>'+s.seq.filter(x=>!x[1].includes('class="dots"')).map(x=>x[1].replace('CLEARDOTS','')).join('');
    document.querySelector('#examples').appendChild(entry);
  });
  function play(i) {
    if (i === cur) return; cur = i; timers.forEach(item=>clearTimeout(item.id)); timers = [];
    ctrls.forEach(c=>{c.classList.toggle('on',+c.dataset.s===i);c.setAttribute('aria-pressed',+c.dataset.s===i)});
    const S = PSCENES[i];
    H.className = 'chh' + (S.h[2] ? ' g' : ''); H.innerHTML = `${S.h[0]} <i>${S.h[1]}</i>`; Bd.innerHTML = '';
    S.seq.forEach(([t, html]) => {
      const run=()=>{
      if (html.startsWith('CLEARDOTS')) { Bd.querySelectorAll('.dots').forEach(d => d.remove()); html = html.slice(9); }
      const w = document.createElement('div'); w.innerHTML = html; const el = w.firstElementChild; if(!paused && !REDUCE) el.classList.add('fade'); Bd.appendChild(el);
      };
      if(paused || REDUCE) { run(); return; }
      const item={run,remaining:t};
      timers.push(item);
      schedule(item);
    });
    if (opts.onPlay) opts.onPlay(i);
  }
  function auto() { clearInterval(loop); if (!paused && !REDUCE && opts.auto !== false) loop = setInterval(() => play((cur + 1) % 5), opts.interval || 4200); }
  ctrls.forEach(c => c.addEventListener('click', () => { play(+c.dataset.s); auto(); }));
  play(0);auto();
  ph._play = play; return play;
}
window.addEventListener('DOMContentLoaded', () => initPhone('ph4'));

window.addEventListener('load',()=>{
  if(location.hash) requestAnimationFrame(()=>document.getElementById(location.hash.slice(1))?.scrollIntoView());
});

document.querySelectorAll('[data-event]').forEach(link=>link.addEventListener('click',()=>{
 if(location.hostname==='hrchat.robottte.com' && window.dataLayer){
  function track(){window.dataLayer.push(arguments)}
  const locationName = link.closest('footer') ? 'footer' : link.closest('header,section')?.id || 'header';
  track('event',link.dataset.event,{service:link.hostname==='hrpartner.robottte.com'?'hr-partner':'hr-chat',link_location:locationName});
 }
}));
document.querySelectorAll('details').forEach(d=>d.addEventListener('toggle',()=>{if(ANIM)ScrollTrigger.refresh()}));
