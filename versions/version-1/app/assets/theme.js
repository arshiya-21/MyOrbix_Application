/* Theme switch: Light (default) or Dark. Choice is kept in localStorage "orbix.theme" and shared by all website pages.
   Adapted from the reference site's theme.js; the default is light here. The header logo word swaps between
   myorbix-word-light.png (light) and myorbix-word-dark.png (dark); the infinity mark (ox-inf.svg) stays the same.
   window.ORBIX_THEME {get, set('dark'|'light')} */
(function(){ var K='orbix.theme', R=document.documentElement;
 function read(){ try{ return localStorage.getItem(K)==='dark'?'dark':'light' }catch(e){ return 'light' } }
 function paint(t){ R.setAttribute('data-theme',t);
  document.querySelectorAll('.hdr .logo img,.ft2 .logo img').forEach(function(i){ var s=i.getAttribute('src'); if(/-(dark|light)\.png$/.test(s)) i.setAttribute('src',s.replace(/-(dark|light)\.png$/,'-'+t+'.png')) });
  document.querySelectorAll('.thm button').forEach(function(b){ b.setAttribute('aria-pressed',String(b.dataset.t===t)) }) }
 function set(t){ t=t==='dark'?'dark':'light'; try{ localStorage.setItem(K,t) }catch(e){} paint(t) }
 window.ORBIX_THEME={get:function(){ return R.getAttribute('data-theme') },set:set}; paint(read());
 document.addEventListener('DOMContentLoaded',function(){ var l=document.querySelector('.hdr .logo'); if(!l) return; var d=document.createElement('div'); d.className='thm'; d.setAttribute('role','group'); d.setAttribute('aria-label','Theme');
  d.innerHTML='<button type="button" data-t="dark"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/></svg><span>Dark</span></button><button type="button" data-t="light"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4"/></svg><span>Light</span></button>';
  d.addEventListener('click',function(e){ var b=e.target.closest('button'); if(b) set(b.dataset.t) });
  l.insertAdjacentElement('afterend',d); paint(read()) });
 window.addEventListener('storage',function(e){ if(e.key===K) paint(read()) }) })();
