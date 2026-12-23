"""Build app/caps-orbit.html: landing.html with the Capabilities photos and list
replaced by an orbit of the 9 capabilities (same style as the MPM Group orbit).
landing.html itself is not changed."""
import re, pathlib, html

APP = pathlib.Path(__file__).resolve().parent.parent / "app"
src = (APP / "landing.html").read_text(encoding="utf-8")

# Wording taken from the current Capabilities cards; short labels for the circles.
CAPS = [
    ("Live digital twin", "Digital twin", "Draw the plant once from the equipment library, link tags, and see running, stopped and alarm states live.", "twin"),
    ("Engineered alerts", "Engineered alerts", "Turn an engineering equation into an Equipment KPI: upload a picture of it or type the formula, then link the inputs to tags.", "eq"),
    ("Preventive maintenance", "Maintenance", "Plans by days or running hours raise work orders on time and route them for approval and closure.", "wrench"),
    ("Smart Alerts and tickets", "Alerts and tickets", "Limits and repeat faults become alerts and tickets for the team that owns them, on screen and by email.", "bell"),
    ("Ask MyOrbix", "Ask MyOrbix", "Ask questions about the plant in plain language and get answers from your plant's data.", "chat"),
    ("Spares and inventory", "Spares", "Stock linked to ERP material codes. Parts are checked and reserved before a job starts.", "box"),
    ("Traceability", "Traceability", "Follow a component or batch back through the process, equipment and conditions it went through.", "route"),
    ("Cameras by process area", "Cameras", "View plant cameras next to the process they watch.", "cam"),
    ("Roles and audit log", "Roles and audit", "Each role sees only its pages. Every change is recorded with who and when.", "shield"),
]

# Simple line icons (24x24, stroke only).
ICONS = {
    "twin": '<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M8 20h8M12 16v4M6.5 12l3-3 2.5 2 4.5-4.5"/>',
    "eq": '<path d="M3.5 16.5a8.5 8.5 0 0 1 17 0"/><path d="M12 16.5l4.2-5.2"/><circle cx="12" cy="16.5" r="1.3"/><path d="M18.3 9.2l1.4-1.2M5.7 9.2L4.3 8M12 6.2V4.6"/><path d="M5 20h14"/>',
    "wrench": '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
    "bell": '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
    "chat": '<path d="M4 5h16v10H9l-4 4v-4H4z"/><path d="M8 9h8M8 12h5"/>',
    "box": '<path d="M3.5 7.5L12 3l8.5 4.5v9L12 21l-8.5-4.5z"/><path d="M3.5 7.5L12 12l8.5-4.5M12 12v9"/>',
    "route": '<circle cx="5.5" cy="18.5" r="2"/><circle cx="18.5" cy="5.5" r="2"/><path d="M7.5 18.5h7a3 3 0 0 0 0-6h-5a3 3 0 0 1 0-6h7"/>',
    "cam": '<rect x="3" y="7" width="13" height="10" rx="1.5"/><path d="M16 10.5l5-3v9l-5-3"/>',
    "shield": '<path d="M12 3l7.5 3v5.5c0 4.5-3.2 8-7.5 9.5-4.3-1.5-7.5-5-7.5-9.5V6z"/><path d="M9 12l2.2 2.2L15.5 10"/>',
}

def svg(k, cls="ci"):
    return (f'<svg class="{cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" '
            f'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{ICONS[k]}</svg>')

nodes = "".join(
    f'<button type="button" class="cnode" data-n="{i+1:02d}" data-name="{html.escape(t)}" '
    f'data-desc="{html.escape(d)}" data-icon="{ic}" aria-pressed="false"><span class="cnn">{i+1:02d}</span>{svg(ic)}'
    f'<span class="cl2">{html.escape(lab)}</span></button>'
    for i, (t, lab, d, ic) in enumerate(CAPS))
dots = "".join(f'<button type="button" role="tab" aria-selected="false" aria-label="{html.escape(t)}"></button>' for t, *_ in CAPS)
icon_tpl = "".join(f'<template data-k="{k}">{svg(k, "cpi")}</template>' for k in ICONS)

BLOCK = f'''<div class="corbit rv">
      <div class="cpanel" aria-live="polite">
        <div class="cptop"><span class="cpn" id="cN">01</span><span class="cpico" id="cIco"></span></div>
        <b id="cName"></b><p id="cDesc"></p>
        <div class="cdots" role="tablist" aria-label="Capabilities">{dots}</div>
        <p class="cnote">All nine work in one application, on the same live plant data read through the MPM Gateway.</p>
      </div>
      <div class="cstage" id="cstage"><svg class="clines" aria-hidden="true"></svg><div class="cring r1" aria-hidden="true"></div><div class="cring r2" aria-hidden="true"></div>
        <div class="ccore"><img src="assets/ox-mark.png" alt=""><span>MyORBIX</span></div>
        {nodes}
      </div>
    </div>{icon_tpl}'''

CSS = """
/* Capabilities orbit (preview) */
.corbit{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,7fr);gap:40px;align-items:center;border:1px solid var(--ln);background:#fff;padding:20px 34px}
.cpanel{position:relative;display:flex;flex-direction:column;justify-content:center;min-height:280px}
.cptop{display:flex;align-items:center;gap:16px}
.cpn{font:400 30px/1 var(--fs);color:var(--gd)}
.cpico{width:52px;height:52px;border-radius:50%;border:1px solid rgba(86,118,26,.35);display:inline-flex;align-items:center;justify-content:center;color:var(--gd);background:#F6F8F0}
.cpico .cpi{width:26px;height:26px}
.cpanel b{display:block;margin-top:18px;font:400 28px/1.25 var(--fs);color:var(--tx)}
.cpanel #cDesc{margin:10px 0 0;font-size:16px;line-height:1.65;max-width:460px;min-height:3.3em}
.cpanel.swap .cptop,.cpanel.swap b,.cpanel.swap #cDesc{animation:oIn .5s ease both}
.cpanel.swap b{animation-delay:.05s}.cpanel.swap #cDesc{animation-delay:.1s}
.cdots{display:flex;gap:8px;margin-top:22px;flex-wrap:wrap}
.cdots button{all:unset;cursor:pointer;width:22px;height:4px;background:#D9DCD3;transition:background .25s,width .25s}
.cdots button[aria-selected=true]{background:var(--gd);width:40px}
.cdots button:focus-visible{outline:2px solid var(--gd);outline-offset:4px}
.cnote{margin:22px 0 0;padding-top:14px;border-top:1px solid var(--ln);font-size:13.5px;color:var(--mu)}
.cstage{position:relative;aspect-ratio:1.3;width:100%;min-height:360px;overflow:hidden;background:radial-gradient(closest-side,rgba(139,171,42,.10),transparent 75%)}
.clines{position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none}
.clines line{stroke:rgba(86,118,26,.18);stroke-width:1;stroke-dasharray:3 5}
.clines line.on{stroke:var(--gd);stroke-width:1.6;stroke-dasharray:none}
.clines .cpulse{fill:var(--g-hi)}
.cring{position:absolute;left:50%;top:50%;border:1px dashed rgba(86,118,26,.30);border-radius:50%;transform:translate(-50%,-50%);pointer-events:none}
.cring.r1{width:84%;height:74%}
.cring.r2{width:40%;height:36%;border-style:solid;border-color:rgba(86,118,26,.12)}
.ccore{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:5;width:132px;height:132px;border-radius:50%;background:#fff;border:1px solid var(--ln);box-shadow:0 18px 40px -18px rgba(30,40,10,.4),0 0 0 10px rgba(139,171,42,.07);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px}
.ccore::after{content:"";position:absolute;inset:-10px;border-radius:50%;border:1px solid rgba(86,118,26,.25);animation:oPulse 3.2s ease-out infinite}
.ccore img{width:46px;height:auto}
.ccore span{font:700 13px var(--f);letter-spacing:.06em;color:#2A2D31}
.cnode{all:unset;box-sizing:border-box;position:absolute;left:0;top:0;width:108px;height:108px;padding:10px;border-radius:50%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;background:#fff;border:1px solid var(--ln);box-shadow:0 14px 30px -18px rgba(0,0,0,.45);cursor:pointer;color:#3A3E44;transition:border-color .2s,box-shadow .2s,color .2s;will-change:transform}
.cnode .ci{width:28px;height:28px;color:var(--gd)}
.cnode .cnn{font:400 12px/1 var(--fs);color:var(--gd)}
.cnode .cl2{font:600 11.5px/1.15 var(--f);text-align:center;max-width:84px}
.cnode[aria-pressed=true]{border:2px solid var(--gd);color:var(--gd);box-shadow:0 18px 36px -16px rgba(40,60,10,.55),0 0 0 6px rgba(139,171,42,.14)}
.cnode:focus-visible{outline:2px solid var(--gd);outline-offset:3px}
@media (max-width:980px){.corbit{grid-template-columns:1fr;padding:24px}.cpanel{min-height:0;order:2}}
@media (max-width:620px){.cstage{aspect-ratio:.9;min-height:0}.cnode .cnn{font-size:9px}.cnode{width:74px;height:74px;padding:6px;gap:2px}.cnode .ci{width:22px;height:22px}.cnode .cl2{font-size:9px;max-width:64px}.ccore{width:84px;height:84px}.ccore img{width:32px}.ccore span{font-size:10px}}
@media (max-width:380px){.cnode{width:64px;height:64px}.cnode .cl2{display:none}}
@media (prefers-reduced-motion:reduce){.ccore::after,.cpanel.swap .cptop,.cpanel.swap b,.cpanel.swap #cDesc{animation:none}}
@media (min-width:1181px) and (min-height:600px){
  #capabilities.fit .corbit{padding:14px 34px}
  #capabilities.fit .cstage{width:min(100%,calc((100svh - 300px) * 1.3));margin:0 auto;min-height:0}
}
.hopt-tag{position:fixed;left:16px;bottom:16px;z-index:60;font:600 12px var(--f);letter-spacing:.04em;background:#141414;color:#fff;padding:8px 12px;border-radius:4px}
.hopt-tag a{color:#C8DC7A;margin-left:10px;text-decoration:none}
"""

JS = r"""
(function(){
  var st=document.getElementById('cstage'); if(!st) return;
  var nodes=[].slice.call(st.querySelectorAll('.cnode')), lines=st.querySelector('.clines'), dots=[].slice.call(document.querySelectorAll('.cdots button'));
  var cN=document.getElementById('cN'), cIco=document.getElementById('cIco'), cName=document.getElementById('cName'), cDesc=document.getElementById('cDesc'), pnl=document.querySelector('.cpanel');
  var N=nodes.length, rot=-Math.PI/2, cur=0, auto=true, hover=false, visible=true, last=0, raf=0, autoT=0, cyc=0;
  var reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
  lines.innerHTML=nodes.map(function(){return '<line/>'}).join('')+'<circle class="cpulse" r="3.5"/>';
  var L=[].slice.call(lines.querySelectorAll('line')), P=lines.querySelector('.cpulse');
  function geo(){ var r=st.getBoundingClientRect(), nw=nodes[0].offsetWidth, nh=nodes[0].offsetHeight; return {w:r.width,h:r.height,cx:r.width/2,cy:r.height/2,rx:r.width/2-nw/2-6,ry:r.height/2-nh/2-8} }
  function place(t){ var g=geo(); lines.setAttribute('viewBox','0 0 '+g.w+' '+g.h);
    nodes.forEach(function(n,i){ var a=rot+i*2*Math.PI/N, x=g.cx+g.rx*Math.cos(a), y=g.cy+g.ry*Math.sin(a), d=(Math.sin(a)+1)/2;
      var sc=0.92+0.1*d; n.style.transform='translate('+(x-n.offsetWidth/2)+'px,'+(y-n.offsetHeight/2)+'px) scale('+sc.toFixed(3)+')';
      n.style.zIndex=String(10+Math.round(d*20));
      var l=L[i]; l.setAttribute('x1',g.cx); l.setAttribute('y1',g.cy); l.setAttribute('x2',x); l.setAttribute('y2',y); l.setAttribute('class',i===cur?'on':'') });
    var a2=rot+cur*2*Math.PI/N, f=((t||0)/1400)%1, x2=g.cx+g.rx*Math.cos(a2), y2=g.cy+g.ry*Math.sin(a2);
    P.setAttribute('cx',g.cx+(x2-g.cx)*f); P.setAttribute('cy',g.cy+(y2-g.cy)*f); P.style.opacity=reduce?0:(1-f).toFixed(2) }
  function show(i,user){ cur=i; var n=nodes[i];
    nodes.forEach(function(x,k){ x.setAttribute('aria-pressed',String(k===i)) }); dots.forEach(function(d,k){ d.setAttribute('aria-selected',String(k===i)) });
    pnl.classList.remove('swap'); void pnl.offsetWidth; pnl.classList.add('swap');
    cN.textContent=n.dataset.n; cName.textContent=n.dataset.name; cDesc.textContent=n.dataset.desc;
    var tp=document.querySelector('template[data-k="'+n.dataset.icon+'"]'); cIco.innerHTML=tp?tp.innerHTML:'';
    if(user){ auto=false; clearTimeout(autoT); autoT=setTimeout(function(){ auto=true },12000) }
    if(reduce) place(0) }
  nodes.forEach(function(n,i){ n.addEventListener('click',function(){ show(i,true) }); n.addEventListener('mouseenter',function(){ hover=true; show(i,true) }); n.addEventListener('mouseleave',function(){ hover=false }); n.addEventListener('focus',function(){ show(i,true) }) });
  dots.forEach(function(d,i){ d.addEventListener('click',function(){ show(i,true) }) });
  function loop(t){ raf=0; if(!visible) return; var dt=last?Math.min(50,t-last):16; last=t;
    if(!hover&&!reduce) rot+=dt*0.00006; /* slow turn; 01..09 stay in clockwise order */
    if(auto&&!reduce){ cyc+=dt; if(cyc>4200){ cyc=0; show((cur+1)%N) } }
    place(t); if(!reduce) raf=requestAnimationFrame(loop) }
  function kick(){ if(!raf) raf=requestAnimationFrame(loop) }
  show(0); place(0); kick();
  addEventListener('resize',function(){ place(0) });
  if('ResizeObserver' in window) new ResizeObserver(function(){ place(0) }).observe(st);
  if('IntersectionObserver' in window) new IntersectionObserver(function(es){ visible=es[0].isIntersecting; if(visible){ last=0; kick() } }).observe(st);
})();
"""

sec = re.search(r'(<section class="sec" id="capabilities">.*?<div class="head">.*?</div>\s*)(.*?)(\s*</div>\s*</section>)', src, re.S)
assert sec and 'class="capf' in sec.group(2)
out = src[:sec.start(2)] + BLOCK + src[sec.end(2):]
tag = '<div class="hopt-tag">Capabilities preview · orbit<a href="landing.html#capabilities">Current</a></div>'
out = out.replace("</body>", f'<style id="caps-orbit">{CSS}</style>\n<script id="caps-orbit-js">{JS}</script>\n{tag}\n</body>', 1)
(APP / "caps-orbit.html").write_text(out, encoding="utf-8")
print("wrote caps-orbit.html")
