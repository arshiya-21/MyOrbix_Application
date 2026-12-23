"""Build app/arch-preview.html: landing.html with the Architecture section redesigned as
'steps on the left, live log on the right'. landing.html itself is not changed."""
import re
import pathlib

APP = pathlib.Path(__file__).resolve().parent.parent / "app"
src = (APP / "landing.html").read_text(encoding="utf-8")

sec = re.search(r'<section class="sec" id="architecture">.*?</section>', src, re.S).group(0)
items = re.findall(r'<li data-s="\d">(.*?)</li>', sec, re.S)
assert len(items) == 4


def part(li: str, pat: str) -> str:
    return re.search(pat, li, re.S).group(0)


steps = []
for i, li in enumerate(items):
    icon = part(li, r'<span class="fic".*?</span>')
    h3 = part(li, r'<h3>.*?</h3>')
    p = part(li, r'<p>.*?</p>')
    fk = part(li, r'<span class="fk">.*?</span>')
    steps.append(
        f'<li class="vs" data-s="{i}"><span class="vnode"><span class="sn">{i + 1:02d}</span></span>'
        f'<div class="vbody"><div class="vtop">{icon}{h3}</div>{p}{fk}</div></li>')

HEAD = re.search(r'<div class="head">.*?</div>', sec, re.S).group(0)
HIL = part(sec, r'<p class="hil">.*?</p>')
FT_H3 = part(sec, r'<div class="ftxt">\s*<h3>.*?</h3>').split("<h3>")[1].split("</h3>")[0]
FT_P = re.search(r'<div class="ftxt">.*?</h3>\s*(<p>.*?</p>)', sec, re.S).group(1)

NEW_SEC = f'''<section class="sec" id="architecture">
  <div class="wrap">
    {HEAD}
    <div class="vflow rv" id="vflow">
      <ol class="vsteps"><span class="vrail" aria-hidden="true"><i id="vfill"></i></span>{"".join(steps)}</ol>
      <div class="vright">
        <h3 class="vh">{FT_H3}</h3>
        {FT_P.replace("<p>", '<p class="vp">')}
        <div class="vlog" role="img" aria-label="Example event log: a reading crosses its limit, an alert and a ticket are raised, and an engineer approves the action">
          <div class="vlh"><span>Event log</span><span class="vtabs" id="vtabs"></span></div>
          <ul id="vlogl"></ul>
        </div>
        {HIL.replace('class="hil"', 'class="hil vhil"')}
      </div>
    </div>
  </div>
</section>'''

CSS = """
/* Architecture preview: steps on the left, live event log on the right */
#architecture .vflow{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,6fr);gap:56px;align-items:start}
.vsteps{list-style:none;margin:0;padding:0;position:relative}
.vrail{position:absolute;left:21px;top:22px;bottom:22px;width:2px;background:#E3E6DC}
.vrail i{position:absolute;left:0;top:0;width:100%;height:0;background:var(--gd);transition:height .6s ease}
.vs{position:relative;display:grid;grid-template-columns:44px 1fr;gap:18px;padding:0 0 10px}
.vs:last-child{padding-bottom:0}
.vnode{position:relative;z-index:1;width:44px;height:44px;border-radius:50%;background:#fff;border:1.5px solid #D5D9CC;display:flex;align-items:center;justify-content:center;transition:border-color .3s,background .3s,box-shadow .3s}
.vnode .sn{font:400 14px/1 var(--fs);color:#8E8E94;transition:color .3s}
.vs.past .vnode{border-color:var(--gd)}
.vs.past .vnode .sn{color:var(--gd)}
.vs.on .vnode{background:var(--gd);border-color:var(--gd);box-shadow:0 0 0 6px rgba(139,171,42,.18)}
.vs.on .vnode .sn{color:#fff}
.vbody{padding:9px 16px 10px;border:1px solid transparent;border-radius:8px;transition:background .3s,border-color .3s}
.vs.on .vbody{background:#F6F8F0;border-color:#E3E8D3}
.vtop{display:flex;align-items:center;gap:12px}
.vtop .fic{width:30px;height:30px;color:var(--gd);flex:none;display:inline-flex}
.vtop .fic svg,.vtop .fic img{width:30px;height:30px}
.vtop h3{margin:0;font:500 18px/1.3 var(--f);color:var(--tx)}
.vbody p{margin:6px 0 0;font-size:14.5px;line-height:1.55}
.vbody .fk{display:block;margin-top:6px;font:600 12px var(--f);letter-spacing:.02em;color:#6B6F66}
.vs.on .vbody .fk{color:var(--gd)}
.vright .vh{margin:4px 0 0;font:400 24px/1.3 var(--fs);color:var(--tx)}
.vright .vp{margin:8px 0 0;font-size:15px;line-height:1.6}
.vlog{margin-top:18px;border:1px solid var(--ln);background:#FAFAF8;border-radius:8px;padding:12px 18px 6px}
.vlh{display:flex;align-items:center;justify-content:space-between;gap:12px;padding-bottom:10px;border-bottom:1px solid var(--ln);font:600 11.5px var(--f);letter-spacing:.12em;text-transform:uppercase;color:#55594F}
.vtabs{display:flex;gap:6px;letter-spacing:0;text-transform:none}
.vtabs button{all:unset;cursor:pointer;font:500 12px var(--f);color:#55594F;padding:4px 10px;border:1px solid var(--ln);border-radius:999px;background:#fff}
.vtabs button[aria-selected=true]{background:var(--gd);border-color:var(--gd);color:#fff}
.vtabs button:focus-visible{outline:2px solid var(--gd);outline-offset:2px}
#vlogl{list-style:none;margin:0;padding:0}
#vlogl li{display:grid;grid-template-columns:44px 92px 1fr auto;gap:10px;align-items:center;padding:10px 0;border-bottom:1px solid #EEF0EA;font-size:14px;opacity:0;transform:translateY(6px);transition:opacity .45s,transform .45s}
#vlogl li:last-child{border-bottom:0}
#vlogl li.in{opacity:1;transform:none}
#vlogl .ft{font:500 12.5px var(--fm,monospace);color:#6B6F66}
#vlogl .fw{font:600 11px var(--f);letter-spacing:.04em;color:#6B6F66;text-transform:uppercase}
#vlogl .fm{color:var(--tx);display:flex;align-items:center;gap:8px}
#vlogl .fm::before{content:"";width:7px;height:7px;border-radius:50%;background:#B8BCB0;flex:none}
#vlogl li.r .fm::before{background:#D23B2E}#vlogl li.a .fm::before{background:#D9901C}#vlogl li.g .fm::before{background:var(--gd)}#vlogl li.n .fm::before{background:#8E8E94}
#vlogl .fv{font:600 13px var(--f);color:#55594F;text-align:right}
#vlogl li.r .fv{color:#C0352A}#vlogl li.a .fv{color:#A86B0C}#vlogl li.g .fv{color:var(--gd)}
.vhil{margin-top:16px}
@media (min-width:1181px) and (min-height:600px){
  #architecture.fit .vflow{gap:48px}
}
@media (min-width:1181px) and (max-height:780px){
  .vs{padding-bottom:4px}.vbody{padding:6px 16px 7px}.vbody p{margin-top:4px}.vbody .fk{margin-top:4px}
  #architecture.fit .head{margin-bottom:18px}.vlog{margin-top:14px}.vhil{margin-top:12px}
}
@media (max-width:980px){#architecture .vflow{grid-template-columns:1fr;gap:32px}}
@media (max-width:560px){#vlogl li{grid-template-columns:40px 1fr auto}#vlogl .fw{display:none}.vlh{flex-wrap:wrap}}
@media (prefers-reduced-motion:reduce){.vrail i,.vnode,.vbody,#vlogl li{transition:none}}
.hopt-tag{position:fixed;left:16px;bottom:16px;z-index:60;font:600 12px var(--f);letter-spacing:.04em;background:#141414;color:#fff;padding:8px 12px;border-radius:4px}
.hopt-tag a{color:#C8DC7A;margin-left:10px;text-decoration:none}
"""

JS = r"""
/* Steps light up in turn while the matching event-log row comes in; three examples rotate (example values). */
(function(){ var f=document.getElementById('vflow'), L=document.getElementById('vlogl'), T=document.getElementById('vtabs'), fill=document.getElementById('vfill'); if(!f||!L) return;
  var st=[].slice.call(f.querySelectorAll('.vs'));
  var WHO=['Plant floor','Gateway','MyOrbix','Engineers','Engineers'], STEP=[0,1,2,3,3];
  var SC=[
   {name:'Kiln',rows:[['Kiln inlet temperature','1,182 °C','r'],['Reading received · read-only','Every 10 s','n'],['Limit 1,150 °C crossed for 3 min','Equipment KPI','a'],['Alert to Process team · Ticket T-1042','Assigned','a'],['Feed rate reduced · approved by shift engineer','Closed','g']]},
   {name:'Cooler fan',rows:[['Cooler fan vibration','7.8 mm/s','r'],['Reading received · read-only','Every 10 s','n'],['Above 6.5 mm/s, rising for 20 min','Limit + trend','a'],['Alert to Maintenance · Work order WO-2217','Planned','a'],['Bearing check approved by maintenance lead','Closed','g']]},
   {name:'Feed pump',rows:[['Feed pump discharge pressure','2.1 bar','r'],['Reading received · read-only','Every 10 s','n'],['Pump efficiency equation below 62 %','Equipment KPI','a'],['Alert to Utilities team · Ticket T-1058','Assigned','a'],['Standby pump started · approved by engineer','Closed','g']]}];
  var reduce=matchMedia('(prefers-reduced-motion: reduce)').matches, k=0, n=0, tm=0, seen=false;
  T.innerHTML=SC.map(function(s,i){ return '<button type="button" role="tab" aria-selected="false">'+s.name+'</button>' }).join('');
  var tabs=[].slice.call(T.querySelectorAll('button'));
  function t(m){ var d=new Date(Date.now()+m*60000); return ('0'+d.getHours()).slice(-2)+':'+('0'+d.getMinutes()).slice(-2) }
  function load(){ L.innerHTML=SC[k].rows.map(function(r,i){ return '<li class="'+r[2]+'"><span class="ft">'+t(i)+'</span><span class="fw">'+WHO[i]+'</span><span class="fm">'+r[0]+'</span><span class="fv">'+r[1]+'</span></li>' }).join('');
    tabs.forEach(function(b,i){ b.setAttribute('aria-selected',String(i===k)) }) }
  function mark(i){ var s=i<0?-1:STEP[i]; st.forEach(function(e,x){ e.classList.toggle('on',x===s); e.classList.toggle('past',x<s) });
    var on=st[Math.max(0,s)]; fill.style.height=s<0?'0px':(on.offsetTop+22-22)+'px' }
  function step(){ if(n===0){ load(); mark(-1) } var li=L.children[n]; if(li) li.classList.add('in'); mark(n); n++;
    if(n<5) tm=setTimeout(step,1600); else tm=setTimeout(function(){ n=0; k=(k+1)%SC.length; step() },4200) }
  tabs.forEach(function(b,i){ b.addEventListener('click',function(){ clearTimeout(tm); k=i; n=0; step() }) });
  load();
  if(reduce){ [].forEach.call(L.children,function(l){ l.classList.add('in') }); mark(4); return }
  var io=new IntersectionObserver(function(es){ es.forEach(function(e){ if(e.isIntersecting&&!tm){ step() } else if(!e.isIntersecting&&tm){ clearTimeout(tm); tm=0; n=0 } }) },{threshold:.25}); io.observe(f);
})();
"""

out = src.replace(sec, NEW_SEC, 1)
out = re.sub(r'<script id="flow-js">.*?</script>', "", out, count=1, flags=re.S)
tag = '<div class="hopt-tag">Architecture preview · steps + live log<a href="landing.html#architecture">Current</a></div>'
out = out.replace("</body>", f'<style id="arch-preview">{CSS}</style>\n<script id="arch-preview-js">{JS}</script>\n{tag}\n</body>', 1)
(APP / "arch-preview.html").write_text(out, encoding="utf-8")
print("wrote arch-preview.html")
