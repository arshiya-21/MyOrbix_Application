/* MyOrbix website assistant (21 Dec 2026).
   Preview: answers only from what this website says (the KB below). It never invents prices, customers or dates.
   Developer hook: window.ORBIX_ASSISTANT_ASK(question, history) -> Promise<string>. When it is set (for example to a
   server that calls an AI model with the KB below as its only source), its answer is shown instead of the KB match.
   history is [{role:'user'|'assistant', text}]. Keep the same rules on the server: website facts only, human in the loop. */
(function(){
  if(window.__oxa) return; window.__oxa=1;
  var KB=[
   {g:['what is','about','explain','tell me','what does'],k:['myorbix','overview','product'],a:'MyOrbix is operations software for process plants, built by MPM Infosoft. It reads data from your PLCs, SCADA and ERP, shows the plant as a live digital twin, and runs maintenance, alerts and plant records from the same screens.',x:['demo']},
   {k:['industry','industries','cement','steel','chemical','pharma','food','power','water','paper','mining','oil','gas','plastic','foundr','sector','suitable','fit','only for','process plant','kind of plant'],a:'MyOrbix is not tied to one industry. It is used for any process plant, batch or continuous, for example:\n• Cement: kiln, raw mill, cement mill, cooler\n• Steel and metals: furnaces, casting, rolling\n• Chemicals: reactors, distillation, dosing\n• Pharmaceuticals, food and beverage, power and utilities, water, paper, mining, oil and gas, plastics, foundry\nIf your plant runs on PLCs or SCADA, MyOrbix can be set up for it.',x:['invite']},
   {k:['module','modules','features','feature','what can','functions'],a:'MyOrbix has four modules in one application:\n• Digital Twin: factory view and live process view\n• Asset Performance: Command Centre, equipment, work orders, maintenance plans, inventory\n• Data Management: data integration and master data\n• Administration: users, roles, plant setup, audit log, system settings'},
   {k:['connect','connection','gateway','integrat','plc','scada','hmi','erp','sap','data source','opc','modbus','historian'],a:'MyOrbix connects through the MPM Gateway. It reads signals from PLCs, SCADA and HMI, and material and stock data from ERP. CSV and Excel import and export are also available.\nThe connection is read-only: MyOrbix does not control equipment and writes nothing back to your machines.'},
   {k:['safe','security','secure','control my','write','risk','cyber'],a:'The MPM Gateway only reads data. MyOrbix does not control equipment and writes nothing back to machines. Inside the application, each role sees only its own pages, and an audit log records every change with who and when.'},
   {k:['alert','alarm','ticket','notification','email','notify'],a:'Limits and repeat faults become alerts and tickets for the team that owns them, on screen and by email. MyOrbix alerts and suggests; your engineers approve every process change.'},
   {k:['kpi','equation','formula','engineered','efficiency','calculation'],a:'Engineered alerts turn an engineering equation into an Equipment KPI. You upload a picture of the equation or type the formula, link its inputs to live tags, and MyOrbix monitors it for every equipment.'},
   {k:['maintenance','work order','preventive','pm','plan','breakdown','approval'],a:'Preventive maintenance plans run by calendar days or running hours. They raise work orders on time, check spare parts first, and route each job for approval and closure.'},
   {k:['spare','inventory','stock','store','parts','material'],a:'Spares and inventory are linked to ERP material codes. Parts are checked and reserved before a planned job starts, and shortages are flagged.'},
   {k:['trace','traceability','batch','genealogy'],a:'Traceability follows a component or batch back through the process, the equipment and the conditions it went through.'},
   {k:['camera','cctv','video'],a:'Plant cameras can be viewed next to the process area they watch.'},
   {k:['ask myorbix','ask my','sandman','natural language','plain language','ask the plant'],a:'Ask MyOrbix lets your team ask questions about the plant in plain language and get answers from your plant\'s data.'},
   {k:['language','languages','chinese','japanese','german','english'],a:'The application is available in English, Chinese, Japanese and German.'},
   {k:['role','user','access','audit','permission','login'],a:'Each role sees only its pages, users and roles are managed by your administrator, and every change is recorded in the audit log with who and when.'},
   {k:['human','ai decide','automatic','autonomous','approve'],a:'Human in the loop: MyOrbix alerts and suggests. Every process change is approved by your engineers.'},
   {k:['onboard','start','get started','setup','set up','implement','install','how long','timeline','invite','join'],a:'MyOrbix is available by invitation:\n1. Request an invite\n2. Our team reviews it and contacts you\n3. We install the MPM Gateway and draw your plant with your team\n4. Your users go live by role, with alerts set to your limits',x:['invite']},
   {k:['demo','see it','trial','try','show me','presentation'],a:'You can request a guided demo on a live plant with our engineers: online, at our office or at your plant. It is shaped around your areas of interest.',x:['demo']},
   {k:['price','pricing','cost','licence','license','quote','how much','subscription'],a:'Pricing depends on your plant and what you need, so our team shares it after understanding your requirements. Book a demo or an invite and we will contact you.',x:['demo','invite']},
   {k:['cloud','on-prem','on premise','premise','hosting','server','offline'],a:'Hosting options are discussed with our team during onboarding. Request an invite and we will go through your plant\'s IT requirements.',x:['invite']},
   {k:['mpm','company','who','infosoft','group','built by'],a:'MyOrbix is built by MPM Infosoft Private Limited at IIT Madras Research Park, Chennai, part of the MPM Group, which has supported industry since 1984. The same team builds SANDMAN®, VComp-SP® and INODOSE®.'},
   {k:['contact','phone','call','email address','address','office','location','chennai','nagpur','reach'],a:'MPM Infosoft Private Limited\nChennai: B6/2, Phase II, 6th Floor, IIT Madras Research Park, Kanagam Road, Taramani, Chennai 600113\nNagpur: M-22 MIDC, Hingna Industrial Estate, Nagpur 440016\nPhone: +91 44 4959 7202\nEmail: info@myorbix.ai'},
   {k:['chairman','deepak','chowdhary','founder','leader','ceo'],a:'MPM is led by Mr. Deepak Chowdhary, Chairman-cum-Managing Director, with over four decades of experience in the foundry industry. He is a graduate of Mumbai University, completed executive education at Harvard Business School, and authored Green Sand Solutions for Iron Foundries.'},
   {k:['hello','hi','hey','good morning','good afternoon','good evening','namaste','vanakkam'],a:'Hello! I can answer questions about MyOrbix: what it does, which industries it suits, how it connects to your plant, and how to get started.'},
   {k:['thank','thanks','great','ok','okay'],a:'You are welcome. Anything else you would like to know about MyOrbix?'}
  ];
  var ACT={demo:['Book a demo','demo'],invite:['Request an invite','invite']};
  var FALLBACK='I can only answer from what this website says, and I could not find that here. Our team can answer it directly.';
  function norm(s){ return (' '+String(s||'').toLowerCase().replace(/[^a-z0-9\u0900-\u0dff ]+/g,' ').replace(/\s+/g,' ')+' ') }
  function match(q){ var t=norm(q), best=null, score=0;
    KB.forEach(function(e){ var s=0; e.k.forEach(function(k){ if(t.indexOf(' '+k)>=0) s+=k.length>3?2:1 }); (e.g||[]).forEach(function(k){ if(t.indexOf(' '+k)>=0) s+=0.5 }); if(s>score){ score=s; best=e } });
    return score?best:null }

  var css=document.createElement('link'); css.rel='stylesheet'; css.href=(document.currentScript&&document.currentScript.src||'assets/assistant.js').replace(/assistant\.js.*$/,'assistant.css'); document.head.appendChild(css);
  var mark='assets/ox-inf.svg';
  var btn=document.createElement('button'); btn.type='button'; btn.className='oxa-btn'; btn.setAttribute('aria-expanded','false'); btn.setAttribute('aria-controls','oxa');
  btn.innerHTML='<span class="oxa-mk" aria-hidden="true"><img src="'+mark+'" alt=""></span><span class="oxa-l">AskOrbix</span>'; btn.setAttribute('aria-label','Ask Orbix');
  var box=document.createElement('section'); box.className='oxa'; box.id='oxa'; box.setAttribute('role','dialog'); box.setAttribute('aria-label','Ask Orbix, the MyOrbix assistant');
  box.innerHTML='<button type="button" class="oxa-x oxa-xf" aria-label="Close assistant"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>'+
    '<div class="oxa-m" role="log" aria-live="polite"></div><div class="oxa-q"></div>'+
    '<form class="oxa-f"><div class="oxa-in"><label class="sr" for="oxa-in" style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)">Your question</label><input id="oxa-in" autocomplete="off" maxlength="400" placeholder="Ask Orbix a question…"><button type="submit" aria-label="Send" disabled><svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button></div></form>'+
    '<div class="oxa-note">Answers come from this website. For decisions, confirm with the MPM Infosoft team.</div>';
  document.body.appendChild(btn); document.body.appendChild(box);
  var M=box.querySelector('.oxa-m'), Q=box.querySelector('.oxa-q'), F=box.querySelector('.oxa-f'), I=box.querySelector('#oxa-in'), hist=[], started=false;

  function esc(s){ return String(s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]}) }
  function add(role,text,acts){ var d=document.createElement('div'); d.className='oxa-r '+(role==='user'?'me':'bot');
    d.innerHTML=esc(text).replace(/(info@myorbix\.ai)/g,'<a href="mailto:$1">$1</a>').replace(/(\+91 44 4959 7202)/g,'<a href="tel:+914449597202">$1</a>');
    if(acts&&acts.length){ var a=document.createElement('div'); a.className='oxa-acts'; acts.forEach(function(k,i){ var b=document.createElement('button'); b.type='button'; if(i===0) b.className='p'; b.textContent=ACT[k][0]; b.onclick=function(){ go(ACT[k][1]) }; a.appendChild(b) }); d.appendChild(a) }
    var row=d; if(role!=='user'){ row=document.createElement('div'); row.className='oxa-row'; row.innerHTML='<span class="oxa-av"><img src="'+mark+'" alt=""></span>'; row.appendChild(d) }
    M.appendChild(row); M.scrollTop=M.scrollHeight; hist.push({role:role==='user'?'user':'assistant',text:text}) }
  function go(k){ close(); var t=(k==='demo')?'demo':'invite', b=document.querySelector('.seg [data-form="'+t+'"]'); if(b){ b.click(); var r=document.getElementById('request'); if(r) r.scrollIntoView({behavior:'smooth'}) } else location.href='request.html?type='+t }
  function quick(){ Q.innerHTML=''; ['What is MyOrbix?','Which industries?','How does it connect?','How do I get started?'].forEach(function(t){ var b=document.createElement('button'); b.type='button'; b.textContent=t; b.onclick=function(){ ask(t) }; Q.appendChild(b) }) }
  var SUG=[['What is MyOrbix?','The platform in 30 seconds','<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>'],
    ['Which industries?','Cement, steel, pharma and more','<path d="M3 21V10l5 3V10l5 3V6l8 4v11z"/><path d="M3 21h18"/>'],
    ['How does it connect?','PLC, SCADA and ERP, read-only','<circle cx="5" cy="12" r="2.5"/><circle cx="19" cy="6" r="2.5"/><circle cx="19" cy="18" r="2.5"/><path d="M7.5 12h4l5-5M11.5 12l5 5"/>'],
    ['How do I get started?','From invite to go-live','<path d="M5 19c4-1 6-3 7-7l3-3a4 4 0 0 1 5 0 4 4 0 0 1 0 5l-3 3c-4 1-6 3-7 7"/><circle cx="15.5" cy="8.5" r="1.3"/>']];
  function welcome(){ var w=document.createElement('div'); w.className='oxa-w';
    w.innerHTML='<span class="oxa-av xl"><img src="'+mark+'" alt=""></span><h3>Hi, I am Orbix.</h3><p>Ask me about MyOrbix: what it does, which plants it suits, how it connects and how to start.</p><div class="oxa-sg"></div>';
    var g=w.querySelector('.oxa-sg');
    SUG.forEach(function(x){ var b=document.createElement('button'); b.type='button';
      b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true">'+x[2]+'</svg><b>'+esc(x[0])+'</b><small>'+esc(x[1])+'</small>';
      b.onclick=function(){ g.remove(); ask(x[0]) }; g.appendChild(b) });
    M.appendChild(w) }
  function typing(on){ var t=M.querySelector('.oxa-typing'); if(on&&!t){ t=document.createElement('div'); t.className='oxa-row oxa-typing'; t.innerHTML='<span class="oxa-av"><img src="'+mark+'" alt=""></span><span class="oxa-dots"><i></i><i></i><i></i></span>'; M.appendChild(t); M.scrollTop=M.scrollHeight } else if(!on&&t) t.remove() }
  function ask(q){ q=String(q||'').trim(); if(!q) return; Q.innerHTML=''; var sg=M.querySelector('.oxa-sg'); if(sg) sg.remove(); add('user',q); typing(true);
    var hook=typeof window.ORBIX_ASSISTANT_ASK==='function'?Promise.resolve(window.ORBIX_ASSISTANT_ASK(q,hist.slice(0,-1))).then(function(a){ return {a:String(a||FALLBACK),x:[]} }):null;
    (hook||new Promise(function(r){ setTimeout(function(){ var e=match(q); r(e?{a:e.a,x:e.x||[]}:{a:FALLBACK,x:['demo','invite']}) },450) }))
      .catch(function(){ return {a:'Sorry, I could not answer just now. Please try again, or contact our team.',x:['demo']} })
      .then(function(r){ typing(false); add('bot',r.a,r.x); if(!r.x.length) quick() }) }
  function open(){ box.classList.add('on'); btn.setAttribute('aria-expanded','true');
    if(!started){ started=true; welcome() }
    setTimeout(function(){ I.focus() },50) }
  function close(){ box.classList.remove('on'); btn.setAttribute('aria-expanded','false'); btn.focus() }
  btn.addEventListener('click',open); box.querySelector('.oxa-x').addEventListener('click',close);
  document.addEventListener('keydown',function(e){ if(e.key==='Escape'&&box.classList.contains('on')) close() });
  var S=F.querySelector('button'); I.addEventListener('input',function(){ S.disabled=!I.value.trim() });
  F.addEventListener('submit',function(e){ e.preventDefault(); var v=I.value; I.value=''; S.disabled=true; ask(v) });
  window.ORBIX_ASSISTANT_OPEN=open;
})();
