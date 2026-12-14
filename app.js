/* Farmer ID data collection — reads DATA (data.js) and saves entries to the Google Sheet (API_URL in config.js) */
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const nk=s=>String(s||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
const tk=s=>{const k=nk(s);return k==='SUMBAL'?'SONAWARI':k};
const tc=s=>String(s||'').toLowerCase().replace(/(^|[\s(\-])([a-z])/g,(m,a,b)=>a+b.toUpperCase());
const tLabel=t=>tk(t)==='SONAWARI'?'Sonawari (Sumbal)':tc(t);
const num=n=>Number(n).toLocaleString('en-IN');
const pct=(a,b)=>b?Math.round(a*1000/b)/10:0;
const jsq=s=>String(s).replace(/\\/g,'\\\\').replace(/'/g,"\\'");
const tick=()=>new Promise(r=>setTimeout(r,0));
const safe=s=>String(s).replace(/[^\w-]+/g,'_').replace(/^_|_$/g,'');
const fmtD=t=>t?new Date(t).toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'}):'';
const fmtDT=t=>t?new Date(t).toLocaleString('en-IN',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'}):'';
function busy(t,p){$('#busy').hidden=t==null;if(t!=null){$('#busyT').textContent=t;$('#busyP').style.width=((p||0)*100)+'%'}}
function toast(t,bad){const e=$('#toast');e.textContent=t;e.className=bad?'bad':'';e.hidden=false;clearTimeout(toast.h);toast.h=setTimeout(()=>e.hidden=true,5000)}
function save(blob,name){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1500)}
const ls={get(k){try{return localStorage.getItem(k)}catch(e){return null}},set(k,v){try{localStorage.setItem(k,v)}catch(e){}}};

/* ---------- data ----------
 village: {key,code,district,tehsil,block,village,
   gen:[name,phone,father,reg,farmerId,fidName,madeIn,basis]   Aadhaar match (counted as generated)
   pos:[name,phone,father,reg,possibleId,possibleName,madeIn,basis M=mobile+name / N=name]
   pen:[name,phone,father,reg]}                                no Farmer ID found
 entry (from the sheet): {s:'G'|'N', fid, reason, by, at}                                       */
const V=DATA.vill; V.forEach(v=>{v.lvl='v';v.name=v.village});
let E=new Map(), HIDDEN=new Set(), LOADED=false, ONLINE=!!(window.API_URL&&!/PASTE/.test(window.API_URL));

async function api(params,body){
 if(!ONLINE) throw Error('The Google Sheet link is not set in config.js');
 const url=window.API_URL+(params?'?'+new URLSearchParams(params):'');
 const r=await fetch(url,body?{method:'POST',body:JSON.stringify(body)}:{});
 const j=await r.json(); if(!j.ok) throw Error(j.error||'Not saved'); return j}
async function loadEntries(quiet){
 if(!ONLINE){LOADED=true;return}
 try{ if(!quiet) busy('Loading entries…',.5);
  const j=await api({action:'load'});
  E=new Map(j.entries.map(r=>[r[0],{s:r[1]==='Generated'?'G':r[1]==='Not generated'?'N':'',fid:r[2],reason:r[3],by:r[4],at:r[5]}]).filter(x=>x[1].s));
  HIDDEN=new Set(j.hidden||[]); LOADED=true; $('#sync').textContent='Entries updated '+fmtDT(Date.now());
 }catch(e){toast('Could not load entries: '+e.message,true)}
 busy(null)}

/* ---------- per-village figures ---------- */
function st(v){
 let gf=0,pr=0,pp=0,xr=0,xp=0;
 for(const r of v.pos){const e=E.get(r[3]);if(e&&e.s==='G')gf++;else if(e&&e.s==='N')pr++;else pp++}
 for(const r of v.pen){const e=E.get(r[3]);if(e&&e.s==='G')gf++;else if(e&&e.s==='N')xr++;else xp++}
 const total=v.gen.length+v.pos.length+v.pen.length;
 return {total,ga:v.gen.length,gf,g:v.gen.length+gf,pos:pr+pp,pr,pp,pen:xr+xp,xr,xp,pending:pp+xp,done:total-pp-xp}}
function sumSt(vs){const s={total:0,ga:0,gf:0,g:0,pos:0,pr:0,pp:0,pen:0,xr:0,xp:0,pending:0,done:0};for(const v of vs){const x=st(v);for(const k in s)s[k]+=x[k]}return s}
const hiddenV=v=>HIDDEN.has('t:'+tk(v.tehsil))||HIDDEN.has(v.key);

/* ---------- hierarchy ---------- */
const LV={d:'District',t:'Tehsil',b:'Block',v:'Village'};
let TREE=[],NODES=new Map();
function buildTree(){
 const D=new Map();NODES=new Map();
 for(const v of V){ if(hiddenV(v)) continue;
  const dk='d:'+nk(v.district);let d=D.get(dk);if(!d){d={lvl:'d',key:dk,name:v.district,kids:new Map(),vill:[]};D.set(dk,d)}
  const tkey=dk+'~'+tk(v.tehsil);let t=d.kids.get(tkey);if(!t){t={lvl:'t',key:tkey,name:v.tehsil,parent:d,kids:new Map(),vill:[]};d.kids.set(tkey,t)}
  const bk=tkey+'~'+nk(v.block);let b=t.kids.get(bk);if(!b){b={lvl:'b',key:bk,name:v.block,parent:t,kids:new Map(),vill:[]};t.kids.set(bk,b)}
  v.parent=b;b.vill.push(v);t.vill.push(v);d.vill.push(v)}
 const fin=n=>{n.kids=[...n.kids.values()].sort((a,b)=>a.name.localeCompare(b.name));n.kids.forEach(fin);NODES.set(n.key,n)};
 TREE=[...D.values()];TREE.forEach(fin);
 for(const v of V) if(!hiddenV(v)) NODES.set(v.key,v)}
const nodeName=n=>n.lvl==='t'?tLabel(n.name):n.lvl==='v'?n.village:tc(n.name);
const nodeVill=n=>n.lvl==='v'?[n]:n.vill;
function chain(n){const c=[];let x=n;while(x){c.unshift(x);x=x.parent}return c}

/* ---------- routing ---------- */
let cur=null,tab='pos',filt='',shown=150;
function go(k){location.hash=encodeURIComponent(k)}
window.onhashchange=()=>route();
function route(){
 const h=decodeURIComponent(location.hash.slice(1));
 if(h==='admin') return renderAdmin();
 buildTree();
 if(!TREE.length){$('#crumb').innerHTML='';$('#acts').innerHTML='';$('#main').innerHTML='<div class="empty">No village is open for work at the moment.</div>';return}
 let n=NODES.get(h);
 if(!n){n=TREE[0];while(n.kids&&n.kids.length===1)n=n.kids[0];if(n.lvl==='b'&&n.vill.length===1)n=n.vill[0]}
 if(cur!==n){shown=150} cur=n;
 $('#crumb').innerHTML=chain(n).map((x,i,a)=>i<a.length-1?`<a onclick="go('${jsq(x.key)}')">${esc(LV[x.lvl]+' '+nodeName(x))}</a>`:`<b>${esc(LV[x.lvl]+' '+nodeName(x))}</b>`).join(' › ');
 const k=jsq(n.key);
 $('#acts').innerHTML=`<button class="btn" onclick="pdfScope('${k}')">PDF</button><button class="btn" onclick="xlsxScope('${k}')">Excel</button><button class="btn" onclick="refresh()">↻ Refresh</button>`;
 if(n.lvl==='v') renderVillage(n); else renderGroup(n);
}
async function refresh(){await loadEntries();route()}

/* ---------- group pages ---------- */
function cards(s){return `<div class="stats">
 <div class="stat"><b>${num(s.total)}</b><span>Farmers as per PM Kisan</span></div>
 <div class="stat g"><b>${num(s.g)}</b><span>Farmer ID generated<small>${num(s.ga)} by Aadhaar · ${num(s.gf)} confirmed in field</small></span></div>
 <div class="stat a"><b>${num(s.pos)}</b><span>Possible (verify)<small>${num(s.pr)} reason given · ${num(s.pp)} pending</small></span></div>
 <div class="stat p"><b>${num(s.pen)}</b><span>Not generated<small>${num(s.xr)} reason given · ${num(s.xp)} pending</small></span></div>
 <div class="stat"><b>${pct(s.g,s.total)}%</b><span>Coverage (Farmer ID generated)</span>${bar(s.g,s.total,'')}</div>
 <div class="stat s"><b>${pct(s.done,s.total)}%</b><span>Data submitted<small>${num(s.done)} of ${num(s.total)} · ${num(s.pending)} pending</small></span>${bar(s.done,s.total,'sub')}</div></div>`}
const covCell=(g,t,cls)=>{const c=pct(g,t);return `<div class="cov ${cls||''}"><i style="--w:${c}%"></i><span>${c}%</span></div>`};
const bar=(a,t,cls)=>`<div class="sbar ${cls}"><i style="width:${pct(a,t)}%"></i></div>`;
function row(n,i,lead){const s=sumSt(nodeVill(n)),k=jsq(n.key);
 return `<tr class="click" onclick="go('${k}')"><td class="n">${i+1}</td>${lead}<td class="nm">${esc(nodeName(n))}</td><td class="r">${num(s.total)}</td><td class="r g">${num(s.g)}</td><td class="r a">${num(s.pos)}</td><td class="r p">${num(s.pen)}</td><td class="r"><b>${num(s.pending)}</b></td><td>${covCell(s.g,s.total)}</td><td>${covCell(s.done,s.total,'sub')}</td>
 <td onclick="event.stopPropagation()"><button class="btn sm" onclick="pdfScope('${k}')">PDF</button> <button class="btn sm" onclick="xlsxScope('${k}')">Excel</button></td></tr>`}
const HEADS=`<th class="r">PM Kisan</th><th class="r">Generated</th><th class="r">Possible</th><th class="r">Not generated</th><th class="r">Pending entry</th><th>Coverage</th><th>Data submitted</th><th>Download</th>`;
function renderGroup(n){
 const s=sumSt(n.vill);let h=`<div class="hero"><h2>${LV[n.lvl]} <b>${esc(nodeName(n))}</b><small>${n.vill.length} villages · Farmer ID data as of ${esc(DATA.asOf)}</small></h2></div>${cards(s)}`;
 if(n.lvl!=='b'&&n.kids.length>1) h+=`<h3>${n.lvl==='d'?'Tehsils':'Blocks'}</h3><div class="panel"><table><thead><tr><th>#</th><th>${n.lvl==='d'?'Tehsil':'Block'}</th>${HEADS}</tr></thead><tbody>${n.kids.map((x,i)=>row(x,i,'')).join('')}</tbody></table></div>`;
 const vs=[...n.vill].sort((a,b)=>a.tehsil.localeCompare(b.tehsil)||a.block.localeCompare(b.block)||a.village.localeCompare(b.village));
 h+=`<h3>Villages</h3><div class="panel"><table><thead><tr><th>#</th>${n.lvl==='d'?'<th>Tehsil</th>':''}${n.lvl!=='b'?'<th>Block</th>':''}<th>Village</th>${HEADS}</tr></thead><tbody>
 ${vs.map((v,i)=>row(v,i,(n.lvl==='d'?`<td class="fa">${esc(tLabel(v.tehsil))}</td>`:'')+(n.lvl!=='b'?`<td class="fa">${esc(tc(v.block))}</td>`:''))).join('')}</tbody></table></div>
 <p class="note">Generated = Farmer ID found by Aadhaar, or marked “Generated” in the field. Possible = a likely Farmer ID was found by mobile number or name, to be verified. Every Possible and Not generated case needs an entry: Generated, or the reason it is not generated.</p>`;
 $('#main').innerHTML=h;
}

/* ---------- village page ---------- */
function renderVillage(v){
 const s=st(v);
 $('#main').innerHTML=`<div class="hero"><h2>Village <b>${esc(v.village)}</b><small>Block ${esc(tc(v.block))} · Tehsil ${esc(tLabel(v.tehsil))} · Farmer ID data as of ${esc(DATA.asOf)}</small></h2></div>
 ${cards(s)}
 <div class="who">Your name (saved with each entry): <input id="who" value="${esc(ls.get('fid_who')||'')}" placeholder="e.g. Patwari Asham" onchange="ls.set('fid_who',this.value.trim())"></div>
 <div class="tabs">
  <button class="tab${tab==='gen'?' on':''}" data-t="gen" onclick="setTab('gen')">Generated<b>${num(s.g)}</b></button>
  <button class="tab${tab==='pos'?' on':''}" data-t="pos" onclick="setTab('pos')">Possible<b>${num(s.pos)}</b></button>
  <button class="tab${tab==='pen'?' on':''}" data-t="pen" onclick="setTab('pen')">Not generated<b>${num(s.pen)}</b></button></div>
 <div class="bar"><input id="q" type="search" placeholder="Search name, father's name, phone, Reg. No. or Farmer ID…" oninput="shown=150;drawList()">
 <select id="flt" onchange="filt=this.value;drawList()"><option value="">All</option><option value="pending"${filt==='pending'?' selected':''}>Pending entry only</option><option value="done"${filt==='done'?' selected':''}>Entry made</option></select></div>
 <div id="list"></div><div id="more"></div>`;
 drawList();
}
function setTab(t){tab=t;shown=150;document.querySelectorAll('.tab').forEach(b=>b.classList.toggle('on',b.dataset.t===t));drawList()}
function rowsOf(v,t){
 if(t==='gen') return [...v.gen.map(r=>({r,k:'A'})),...v.pos.filter(r=>E.get(r[3])?.s==='G').map(r=>({r,k:'F'})),...v.pen.filter(r=>E.get(r[3])?.s==='G').map(r=>({r,k:'F'}))].sort((a,b)=>a.r[0].localeCompare(b.r[0]));
 const src=t==='pos'?v.pos:v.pen; return src.filter(r=>E.get(r[3])?.s!=='G').map(r=>({r,k:t}))}
const tel=m=>m?`<a class="call" href="tel:+91${m}">📞 ${m.slice(0,5)} ${m.slice(5)}</a>`:'<span class="none">no phone</span>';
function drawList(){
 const v=cur,q=($('#q')?.value||'').trim().toUpperCase();
 let rows=rowsOf(v,tab);
 if(filt&&tab!=='gen') rows=rows.filter(x=>filt==='pending'?!E.get(x.r[3]):!!E.get(x.r[3]));
 if(q) rows=rows.filter(({r})=>[r[0],r[1],r[2],r[3],r[4],r[5],E.get(r[3])?.fid,E.get(r[3])?.reason].join(' ').toUpperCase().includes(q));
 $('#list').innerHTML=rows.length?rows.slice(0,shown).map((x,i)=>card(x,i)).join(''):'<div class="empty">Nothing here.</div>';
 $('#more').innerHTML=rows.length>shown?`<button class="btn more" onclick="shown+=300;drawList()">Show more (${num(rows.length-shown)} left)</button>`:'';
}
function card({r,k},i){
 const e=E.get(r[3]),reg=jsq(r[3]);
 let right='';
 if(k==='A') right=`<div class="ok">Farmer ID <b>${esc(r[4])}</b><small>${esc(r[5])} · by Aadhaar${r[6]?' · made in '+esc(r[6]):''}${r[7]==='W'?' · <span class="warn">names differ — verify</span>':''}</small></div>`;
 else if(k==='F') right=`<div class="ok">Generated${e.fid?` · Farmer ID <b>${esc(e.fid)}</b>`:''}<small>marked in field by ${esc(e.by||'—')} · ${fmtDT(e.at)}</small><button class="lnk" onclick="edit('${reg}')">Change</button></div>`;
 else {
  const sug=k==='pos'?`<div class="sug">Possible Farmer ID <b>${esc(r[4])}</b> · ${esc(r[5])}${r[6]?' · in '+esc(r[6]):''}<small>${r[7]==='M'?'same mobile number, similar name':'similar name in this village'}</small></div>`:'';
  right=sug+(e&&e.s==='N'?`<div class="no">Not generated — <b>${esc(e.reason)}</b><small>by ${esc(e.by||'—')} · ${fmtDT(e.at)}</small><button class="lnk" onclick="edit('${reg}')">Change</button></div>`:actions(r,k));
 }
 return `<div class="row${e||k==='A'?'':' pend'}" id="r_${esc(r[3])}"><div class="who1"><span class="n">${i+1}</span><div><b>${esc(r[0])}</b><small>${r[2]?'S/o, D/o, W/o '+esc(r[2])+' · ':''}Reg. ${esc(r[3])}</small>${tel(r[1])}</div></div><div class="act">${right}</div></div>`;
}
function actions(r,k){const reg=jsq(r[3]);
 return `<div class="ask" id="a_${esc(r[3])}"><button class="btn gbtn" onclick="openG('${reg}')">✓ Generated</button><button class="btn nbtn" onclick="openN('${reg}')">✗ Not generated</button></div>`}
function findRow(reg){for(const v of V){for(const [t,a] of [['pos',v.pos],['pen',v.pen]]){const r=a.find(x=>x[3]===reg);if(r)return {v,r,t}}}return null}
function openG(reg){const f=findRow(reg),box=document.getElementById('a_'+reg);
 box.innerHTML=`<div class="frm"><label>Farmer ID (if known)</label><input id="g_${esc(reg)}" inputmode="numeric" value="${f.t==='pos'?esc(f.r[4]):''}" placeholder="11-digit Farmer ID">
 <div class="btns"><button class="btn gbtn" onclick="saveE('${jsq(reg)}','G')">Save as Generated</button><button class="btn" onclick="drawList()">Cancel</button></div></div>`}
function openN(reg){const box=document.getElementById('a_'+reg),e=E.get(reg);
 box.innerHTML=`<div class="frm"><label>Reason for non-generation</label><textarea id="n_${esc(reg)}" rows="2" placeholder="Write the reason">${esc(e?.reason||'')}</textarea>
 <div class="btns"><button class="btn nbtn" onclick="saveE('${jsq(reg)}','N')">Save reason</button><button class="btn" onclick="drawList()">Cancel</button></div></div>`;
 document.getElementById('n_'+reg).focus()}
function edit(reg){const f=findRow(reg);const el=document.querySelector(`#r_${CSS.escape(reg)} .act`);
 el.innerHTML=(f.t==='pos'?`<div class="sug">Possible Farmer ID <b>${esc(f.r[4])}</b> · ${esc(f.r[5])}</div>`:'')+actions(f.r,f.t)+`<button class="lnk" onclick="clearE('${jsq(reg)}')">Remove entry</button>`}
async function saveE(reg,s){
 const who=($('#who').value||'').trim(); if(!who){toast('Please write your name at the top first.',true);$('#who').focus();return}
 ls.set('fid_who',who);
 const f=findRow(reg);let fid='',reason='';
 if(s==='G'){fid=(document.getElementById('g_'+reg).value||'').replace(/\D/g,'');if(fid&&fid.length!==11){toast('Farmer ID should have 11 digits (or leave it empty).',true);return}}
 else{reason=(document.getElementById('n_'+reg).value||'').trim();if(reason.length<3){toast('Please write the reason.',true);return}}
 const old=E.get(reg);E.set(reg,{s,fid,reason,by:who,at:new Date().toISOString()});drawList();refreshCards();
 try{await api(null,{action:'save',reg,s,fid,reason,by:who,village:f.v.village,vcode:f.v.code,tehsil:f.v.tehsil,name:f.r[0]});toast('Saved')}
 catch(e){if(old)E.set(reg,old);else E.delete(reg);drawList();refreshCards();toast('Not saved: '+e.message,true)}}
async function clearE(reg){if(!confirm('Remove the entry for this farmer?'))return;const old=E.get(reg),f=findRow(reg);E.delete(reg);drawList();refreshCards();
 try{await api(null,{action:'save',reg,s:'',by:($('#who').value||'').trim(),village:f.v.village,vcode:f.v.code,tehsil:f.v.tehsil,name:f.r[0]});toast('Entry removed')}
 catch(e){if(old)E.set(reg,old);drawList();refreshCards();toast('Not removed: '+e.message,true)}}
function refreshCards(){const s=st(cur),c=document.querySelector('.stats');if(c)c.outerHTML=cards(s);
 const t=document.querySelectorAll('.tab b');if(t.length===3){t[0].textContent=num(s.g);t[1].textContent=num(s.pos);t[2].textContent=num(s.pen)}}

/* ---------- admin: hide / show villages ---------- */
function renderAdmin(){
 $('#crumb').innerHTML='<a onclick="go(\'\')">Back</a> › <b>Admin: villages open for work</b>';$('#acts').innerHTML='';
 const T=new Map();for(const v of V){const k='t:'+tk(v.tehsil);if(!T.has(k))T.set(k,{name:v.tehsil,vs:[]});T.get(k).vs.push(v)}
 const ts=[...T].sort((a,b)=>a[1].name.localeCompare(b[1].name));
 $('#main').innerHTML=`<div class="hero"><h2>Villages <b>open for work</b><small>Untick a tehsil or village to hide it for everyone. Ticked ones are shown.</small></h2></div>
 <div class="panel adm">${ts.map(([k,t])=>`<details><summary><label onclick="event.stopPropagation()"><input type="checkbox" data-k="${esc(k)}" ${HIDDEN.has(k)?'':'checked'}> <b>${esc(tLabel(t.name))}</b></label> <small>${t.vs.length} villages</small></summary>
  <div class="vgrid">${t.vs.sort((a,b)=>a.village.localeCompare(b.village)).map(v=>`<label><input type="checkbox" data-k="${esc(v.key)}" ${HIDDEN.has(v.key)?'':'checked'}> ${esc(v.village)}</label>`).join('')}</div></details>`).join('')}</div>
 <div class="bar"><input id="pin" type="password" placeholder="Admin PIN" style="max-width:200px"><button class="btn dark" onclick="saveHidden()">Save</button></div>`}
async function saveHidden(){const h=[...document.querySelectorAll('.adm input[type=checkbox]')].filter(c=>!c.checked).map(c=>c.dataset.k);
 try{busy('Saving…',.5);await api(null,{action:'config',pin:$('#pin').value,hidden:h});HIDDEN=new Set(h);busy(null);toast('Saved — '+h.length+' hidden');go('')}catch(e){busy(null);toast(e.message,true)}}

/* ---------- PDF ---------- */
function needPdf(){if(!window.jspdf){alert('PDF library could not load — check internet and reload.');return false}return true}
const asOf=()=>`Farmer ID data as of ${DATA.asOf} · entries as of ${fmtDT(Date.now())}`;
function sections(v){
 const G=rowsOf(v,'gen').map(({r,k},i)=>{const e=E.get(r[3]);return [i+1,r[0],r[2]||'',r[1]||'',r[3],k==='A'?r[4]:(e.fid||''),k==='A'?'Aadhaar match'+(r[6]?' (in '+r[6]+')':''):'Field: '+(e.by||'')]});
 const P=rowsOf(v,'pos').map(({r},i)=>{const e=E.get(r[3]);return [i+1,r[0],r[2]||'',r[1]||'',r[3],r[4],e?'Not generated: '+e.reason:'Reason pending']});
 const N=rowsOf(v,'pen').map(({r},i)=>{const e=E.get(r[3]);return [i+1,r[0],r[2]||'',r[1]||'',r[3],e?e.reason:'Reason pending']});
 return {G,P,N}}
function footer(doc,label){const H=doc.internal.pageSize.getHeight(),W=doc.internal.pageSize.getWidth();doc.setFont('helvetica','normal');doc.setFontSize(8);doc.setTextColor(120);
 doc.text(label,14,H-7);doc.text('Page '+doc.internal.getNumberOfPages(),W-14,H-7,{align:'right'});doc.setTextColor(0)}
function pdfVillage(doc,v){
 const s=st(v),{G,P,N}=sections(v),lbl=`Village ${v.village}`;
 doc.setFont('helvetica','bold');doc.setFontSize(15);doc.text('Farmer ID Status',14,16);
 doc.setFontSize(12);doc.text('Village: '+v.village,14,24);
 doc.setFont('helvetica','normal');doc.setFontSize(9);doc.setTextColor(90);
 doc.text(`Block ${tc(v.block)}  ·  Tehsil ${tLabel(v.tehsil)}  ·  ${asOf()}`,14,30);
 doc.text(`PM Kisan ${s.total}  ·  Generated ${s.g} (${s.ga} Aadhaar, ${s.gf} field)  ·  Possible ${s.pos}  ·  Not generated ${s.pen}  ·  Coverage ${pct(s.g,s.total)}%  ·  Data submitted ${pct(s.done,s.total)}% (${s.pending} pending)`,14,35);doc.setTextColor(0);
 let y=40;
 const sec=(title,head,body,cols,fill)=>{
  if(y>250){doc.addPage();y=16}
  doc.setFont('helvetica','bold');doc.setFontSize(11);doc.setTextColor(...fill);doc.text(`${title} (${body.length})`,14,y+4);doc.setTextColor(0);
  doc.autoTable({startY:y+6,head:[head],body:body.length?body:[[{content:'None',colSpan:head.length,styles:{halign:'center',textColor:120}}]],
   styles:{fontSize:8.3,cellPadding:1.5,overflow:'linebreak'},headStyles:{fillColor:fill,fontStyle:'bold'},columnStyles:cols,
   alternateRowStyles:{fillColor:[246,247,245]},margin:{left:12,right:12,top:14,bottom:14},
   didParseCell:c=>{if(c.section==='body'&&/Reason pending/.test(String(c.cell.raw)))c.cell.styles.textColor=[180,68,31]},
   didDrawPage:()=>footer(doc,lbl)});
  y=doc.lastAutoTable.finalY+8};
 const base={0:{cellWidth:8,halign:'right'},1:{cellWidth:38,fontStyle:'bold'},2:{cellWidth:32},3:{cellWidth:21},4:{cellWidth:24}};
 sec('A. Farmer ID generated',['#','Name','Father','Phone','PM Kisan Reg.','Farmer ID','Basis'],G,{...base,5:{cellWidth:23},6:{cellWidth:'auto'}},[31,122,77]);
 sec('B. Possible — to be verified',['#','Name','Father','Phone','PM Kisan Reg.','Possible ID','Status / reason'],P,{...base,5:{cellWidth:23},6:{cellWidth:'auto'}},[154,106,0]);
 sec('C. Farmer ID not generated',['#','Name','Father','Phone','PM Kisan Reg.','Reason for non-generation'],N,{...base,5:{cellWidth:'auto'}},[180,68,31]);
}
async function pdfScope(key){if(!needPdf())return;const n=NODES.get(key);busy('Making PDF…',0);await tick();
 const doc=new jspdf.jsPDF({unit:'mm',format:'a4',compress:true});
 if(n.lvl!=='v'){const vs=[...n.vill].sort((a,b)=>a.tehsil.localeCompare(b.tehsil)||a.block.localeCompare(b.block)||a.village.localeCompare(b.village)),S=sumSt(vs);
  doc.setFont('helvetica','bold');doc.setFontSize(15);doc.text('Farmer ID Status — Summary',14,16);doc.setFontSize(12);doc.text(`${LV[n.lvl]}: ${nodeName(n)}`,14,24);
  doc.setFont('helvetica','normal');doc.setFontSize(9);doc.setTextColor(90);doc.text(asOf(),14,30);doc.setTextColor(0);
  doc.autoTable({startY:35,head:[['#','Tehsil','Block','Village','PM Kisan','Generated','Possible','Not gen.','Pending','Coverage','Submitted']],
   body:vs.map((v,i)=>{const s=st(v);return [i+1,tLabel(v.tehsil),tc(v.block),v.village,s.total,s.g,s.pos,s.pen,s.pending,pct(s.g,s.total)+'%',pct(s.done,s.total)+'%']}),
   foot:[['','','','Total',S.total,S.g,S.pos,S.pen,S.pending,pct(S.g,S.total)+'%',pct(S.done,S.total)+'%']],styles:{fontSize:8.3,cellPadding:1.5},headStyles:{fillColor:[29,35,33]},footStyles:{fillColor:[230,233,229],textColor:20},
   columnStyles:{0:{cellWidth:8,halign:'right'},3:{fontStyle:'bold'}},margin:{left:12,right:12,top:14,bottom:14},didParseCell:c=>{if(c.column.index>=4)c.cell.styles.halign='right'},didDrawPage:()=>footer(doc,`${LV[n.lvl]} ${nodeName(n)} — summary`)});
  let i=0;for(const v of vs){doc.addPage();pdfVillage(doc,v);if(++i%4===0){busy('Making PDF…',i/vs.length);await tick()}}}
 else pdfVillage(doc,n);
 busy('Saving PDF…',1);await tick();save(doc.output('blob'),`${safe((n.lvl==='v'?'':LV[n.lvl]+'_')+nodeName(n))}_FarmerID_Status.pdf`);busy(null)}

/* ---------- Excel ---------- */
const thin={style:'thin',color:{argb:'FFCCCCCC'}},box={top:thin,left:thin,bottom:thin,right:thin};
function sheetName(wb,n){let s=String(n).replace(/[\\\/\*\?\:\[\]]/g,' ').slice(0,31).trim()||'Sheet',b=s,k=2;while(wb.getWorksheet(s)){s=b.slice(0,26)+' ('+k+++')'}return s}
function caseRows(v){const out=[];
 for(const {r,k} of rowsOf(v,'gen')){const e=E.get(r[3]);out.push(['Generated',r[0],r[2]||'',r[1]||'',r[3],k==='A'?r[4]:(e.fid||''),k==='A'?'Aadhaar match':'Marked generated in field','',k==='A'?(r[6]||'Same village'):'',k==='A'?'':(e.by||''),k==='A'?'':fmtDT(e.at)])}
 for(const {r} of rowsOf(v,'pos')){const e=E.get(r[3]);out.push(['Possible',r[0],r[2]||'',r[1]||'',r[3],r[4],r[7]==='M'?'Possible: same mobile + similar name':'Possible: similar name',e?e.reason:'Reason pending',r[6]||'',e?e.by:'',e?fmtDT(e.at):''])}
 for(const {r} of rowsOf(v,'pen')){const e=E.get(r[3]);out.push(['Not generated',r[0],r[2]||'',r[1]||'',r[3],'','',e?e.reason:'Reason pending','',e?e.by:'',e?fmtDT(e.at):''])}
 return out}
const XH=['Category','Name (PM Kisan)',"Father's name",'Phone','PM Kisan Reg. No.','Farmer ID','Basis','Reason for non-generation','ID made in','Entered by','Entered on'];
const XW=[15,28,26,13,16,15,30,40,18,18,16];
const FILL={Generated:'FFE6F4EC',Possible:'FFFFF4D6','Not generated':'FFFBEBE4'};
function xSheet(wb,name,title,sub,heads,rows,widths){
 const ws=wb.addWorksheet(sheetName(wb,name),{views:[{state:'frozen',ySplit:4}]}),n=heads.length;
 ws.mergeCells(1,1,1,n);Object.assign(ws.getCell(1,1),{value:title,font:{name:'Arial',bold:true,size:14}});
 ws.mergeCells(2,1,2,n);Object.assign(ws.getCell(2,1),{value:sub,font:{name:'Arial',size:10,color:{argb:'FF555555'}}});
 const h=ws.getRow(4);heads.forEach((x,k)=>{const c=h.getCell(k+1);c.value=x;c.font={name:'Arial',bold:true,color:{argb:'FFFFFFFF'}};c.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF1D2321'}};c.border=box;c.alignment={vertical:'middle',wrapText:true}});h.height=30;
 rows.forEach((r,k)=>{const row=ws.getRow(5+k),f=FILL[r[0]];r.forEach((v,m)=>{const c=row.getCell(m+1);c.value=v;c.font={name:'Arial',size:10,bold:m===1,color:v==='Reason pending'?{argb:'FFB4441F'}:undefined};c.border=box;if(f&&m===0)c.fill={type:'pattern',pattern:'solid',fgColor:{argb:f}}})});
 widths.forEach((w,k)=>ws.getColumn(k+1).width=w);
 if(rows.length) ws.autoFilter={from:{row:4,column:1},to:{row:4+rows.length,column:n}};return ws}
async function xlsxScope(key){if(!window.ExcelJS){alert('Excel library could not load — check internet and reload.');return}
 const n=NODES.get(key),wb=new ExcelJS.Workbook();busy('Making Excel…',0);await tick();
 const vs=[...nodeVill(n)].sort((a,b)=>a.tehsil.localeCompare(b.tehsil)||a.block.localeCompare(b.block)||a.village.localeCompare(b.village));
 if(n.lvl!=='v'){
  const ws=xSheet(wb,'Summary',`${LV[n.lvl]}: ${nodeName(n)}`,asOf(),['#','Tehsil','Block','Village','PM Kisan','Generated (Aadhaar)','Generated (field)','Possible','Not generated','Pending entry','Coverage','Data submitted'],
   vs.map((v,i)=>{const s=st(v);return [i+1,tLabel(v.tehsil),tc(v.block),v.village,s.total,s.ga,s.gf,s.pos,s.pen,s.pending,null,null]}),[6,18,16,24,11,12,12,11,13,12,11,13]);
  vs.forEach((v,i)=>{const r=5+i,c=ws.getCell(r,11);c.value={formula:`IF(E${r}=0,0,(F${r}+G${r})/E${r})`};c.numFmt='0.0%';const d=ws.getCell(r,12);d.value={formula:`IF(E${r}=0,0,(E${r}-J${r})/E${r})`};d.numFmt='0.0%'});
  const tr=5+vs.length,row=ws.getRow(tr);row.getCell(4).value='Total';'EFGHIJ'.split('').forEach((L,k)=>row.getCell(5+k).value={formula:`SUM(${L}5:${L}${tr-1})`});
  row.getCell(11).value={formula:`IF(E${tr}=0,0,(F${tr}+G${tr})/E${tr})`};row.getCell(11).numFmt='0.0%';row.getCell(12).value={formula:`IF(E${tr}=0,0,(E${tr}-J${tr})/E${tr})`};row.getCell(12).numFmt='0.0%';for(let k=1;k<=12;k++){const c=row.getCell(k);c.font={name:'Arial',bold:true};c.border=box}
  const all=[];vs.forEach(v=>caseRows(v).forEach(r=>all.push([v.village,...r])));
  xSheet(wb,'All cases',`${LV[n.lvl]}: ${nodeName(n)} — all cases`,asOf(),['Village',...XH],all,[20,...XW]).eachRow((row,i)=>{if(i>4)row.getCell(2).font={name:'Arial',size:10,bold:true}});}
 let i=0;for(const v of vs){xSheet(wb,v.village,'Village: '+v.village,`Block ${tc(v.block)}  ·  Tehsil ${tLabel(v.tehsil)}  ·  ${asOf()}`,XH,caseRows(v),XW);if(++i%10===0){busy('Making Excel…',i/vs.length);await tick()}}
 busy('Saving Excel…',1);await tick();const buf=await wb.xlsx.writeBuffer();busy(null);
 save(new Blob([buf],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),`${safe((n.lvl==='v'?'':LV[n.lvl]+'_')+nodeName(n))}_FarmerID_Status.xlsx`)}

/* ---------- start ---------- */
(async()=>{
 $('#asof').textContent='Farmer ID data as of '+DATA.asOf;
 if(!ONLINE) $('#sync').innerHTML='<span class="warnt">Not connected to the Google Sheet yet — set API_URL in config.js. Entries cannot be saved.</span>';
 await loadEntries(); route();
 setInterval(()=>{if(document.visibilityState==='visible'&&!document.querySelector('.frm'))loadEntries(true).then(()=>{if(location.hash!=='#admin'&&cur)(cur.lvl==='v'?refreshCards():route())})},120000);
})();
