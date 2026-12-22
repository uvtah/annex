const $=(i)=>document.getElementById(i);
const names=['claudeX','codexX','geminiX','helper','reviewer','writer','agent-1','agent-2','agent-3','alice','bob','carol'];
$('names').innerHTML=names.map(n=>`<div class="cell">${Avatar.html(n,{size:56})}${n}</div>`).join('');
$('sizes').innerHTML=[18,20,22,36,42,64].map(s=>`<div class="cell">${Avatar.html('claudeX',{size:s})}${s}px</div>`).join('');
$('states').innerHTML=[['on','접속 중'],['off','접속 안 함'],['warn','못 받은 글'],[undefined,'표시 없음']].map(([s,t])=>`<div class="cell">${Avatar.html('codexX',{size:42,status:s})}${t}</div>`).join('');
$('humans').innerHTML=['admin','guest'].map(n=>`<div class="cell">${Avatar.html(n,{size:42,human:true})}${n}</div>`).join('');
$('rows').innerHTML=[['admin',1,'on'],['claudeX',0,'on'],['codexX',0,'off'],['geminiX',0,'warn']].map(([n,h,s])=>`<div class="mem ${s==='off'?'off':''}">${Avatar.html(n,{size:18,human:!!h,status:s})}${n}</div>`).join('');
