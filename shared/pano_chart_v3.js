/* v3：牙齒畫得更擬真（釉質、彎曲牙根、牙髓、CEJ）、大圖模式牙位圖縮小讓環景片更大、診斷按鈕改 4 組柔和顏色。
   Panoramic findings 牙位圖：全口牙齒小圖＋常用診斷，點一點就產生 Findings（寫進 Panoramic findings 的 Others）。
   雙向：先點牙齒（可多顆）再點診斷＝這些牙齒都加上／拿掉這個診斷；先點診斷（變成「刷子」）再點牙齒＝一顆一顆加上／拿掉。
   顯示在右側預覽區（Panoramic findings 的環景片下面）。 */
(function(){
// 4 組、4 個柔和顏色：缺少（灰）、治療／假牙（藍灰）、病灶（紅）、萌發問題（琥珀）
const GR={abs:['缺少','#9ca3af'],tx:['治療／假牙','#64748b'],path:['病灶','#c2410c'],erup:['萌發','#b45309']};
const DX=[['missing','Missing','缺牙','abs'],['cong','Congenitally missing','先天缺牙','abs'],
 ['impl','Implant','植牙','tx'],['crown','Crown','牙冠／假牙','tx'],['bridge','Bridge','牙橋','tx'],['rct','RCT','根管治療','tx'],['resto','Restoration','填補','tx'],
 ['caries','Caries','蛀牙','path'],['pa','Periapical lesion','根尖病灶','path'],['cyst','Cyst','囊腫','path'],['resorp','Root resorption','牙根吸收','path'],['rr','Residual root','殘根','path'],
 ['impact','Impacted','阻生','erup'],['unerupt','Unerupted','未萌發','erup'],['super','Supernumerary','多生牙','erup']].map(d=>[d[0],d[1],d[2],GR[d[3]][1],d[3]]);
const DXM=Object.fromEntries(DX.map(d=>[d[0],d]));
const UP=[18,17,16,15,14,13,12,11,21,22,23,24,25,26,27,28],LO=[48,47,46,45,44,43,42,41,31,32,33,34,35,36,37,38];
const UPD=[55,54,53,52,51,61,62,63,64,65],LOD=[85,84,83,82,81,71,72,73,74,75];
const PN={dx:{},primary:false,note:''};
const LS=()=>(typeof LS_KEY!=='undefined'?LS_KEY:'dx')+'::pano';
try{const s=JSON.parse(localStorage.getItem(LS()));if(s)Object.assign(PN,s)}catch(e){}
const save=()=>{try{localStorage.setItem(LS(),JSON.stringify(PN))}catch(e){}};
let sel=new Set(),brush=null;
const ORDER=[...UP,...UPD,...LOD,...LO];
const has=(t,d)=>(PN.dx[t]||[]).includes(d);
function toggle(t,d,on){const a=PN.dx[t]||[];const i=a.indexOf(d);if(on===undefined)on=i<0;if(on&&i<0)a.push(d);if(!on&&i>=0)a.splice(i,1);if(a.length)PN.dx[t]=a;else delete PN.dx[t]}
// ---------- 牙齒小圖（上顎牙根朝上；下顎翻過來）----------
function shape(t){const k=t%10,prim=Math.floor(t/10)>=5;const ty=prim?(k<=2?'i':k===3?'c':'m'):(k===2?'l':k===1?'i':k===3?'c':k<=5?'p':k===8?'w':'m');
  const C={i:'M5,34 C4,41 3.5,49 4.5,56 Q12,60 19.5,56 C20.5,49 20,41 19,34 Q12,36.5 5,34 Z',
   l:'M6,34 C5,41 5,49 6,55.5 Q12,59 18,55.5 C19,49 19,41 18,34 Q12,36 6,34 Z',
   c:'M5,34 C3.5,41 4,49 7,54 Q10,58 12,60 Q14,58 17,54 C20,49 20.5,41 19,34 Q12,36.5 5,34 Z',
   p:'M4,34 C2.5,41 2.5,49 5,55 Q7.5,58.5 10,56 Q12,54 14,56 Q16.5,58.5 19,55 C21.5,49 21.5,41 20,34 Q12,36.5 4,34 Z',
   m:'M2,34 C0.5,41 0.5,50 2.5,55.5 Q5,59 8,56.5 Q10,55 12,56.5 Q14,55 16,56.5 Q19,59 21.5,55.5 C23.5,50 23.5,41 22,34 Q12,37 2,34 Z',
   w:'M3,34 C1.5,41 1.5,49 3.5,54.5 Q6,58 9,55.5 Q12,57 15,55.5 Q18,58 20.5,54.5 C22.5,49 22.5,41 21,34 Q12,36.5 3,34 Z'}[ty];
  const R={i:'M6.5,34.5 C7,24 9,13 11.5,5 Q12.5,3.5 13.5,5 C16,13 17.5,24 17.5,34.5 Z',
   l:'M7.5,34.5 C8,25 9.5,15 11.5,8 Q12.5,6.5 13.5,8.5 C15,15 16.5,25 16.5,34.5 Z',
   c:'M6.5,34.5 C7,23 8.5,11 11.5,1.5 Q12.5,0 13.5,2 C16,11 17.5,23 17.5,34.5 Z',
   p:'M6.5,34.5 C7,25 9,14 11.5,7 Q12.5,5.5 13.5,7.5 C15.5,14 17,25 17.5,34.5 Z',
   m:'M3,34.5 C2.5,26 3.5,16 6.5,9 Q7.5,7.5 8.5,9.5 C9.5,16 10.5,25 11.5,31 Q12,32 12.5,31 C13.5,25 14.5,16 16,9.5 Q17,7.5 18,9 C20.5,16 21.5,26 21,34.5 Z',
   w:'M4,34.5 C4,27 5.5,19 9,13 Q12,10.5 15,13 C18.5,19 20,27 20,34.5 Z'}[ty];
  const P={i:'M12,9 C11,20 10,30 10,40 Q12,43 14,40 C14,30 13,20 12,9',l:'M12,11 C11.3,21 10.6,30 10.5,39 Q12,42 13.5,39 C13.4,30 12.7,21 12,11',
   c:'M12,5 C11,18 10,30 10,41 Q12,45 14,41 C14,30 13,18 12,5',p:'M12,10 C11.3,21 10.5,31 9.5,39 Q12,42 14.5,39 C13.5,31 12.7,21 12,10',
   m:'M7.5,12 C7,22 7.5,31 8,37 Q12,41 16,37 C16.5,31 17,22 16.5,12 M8,37 Q12,35 16,37',w:'M12,15 C10,24 9,31 8.5,37 Q12,40.5 15.5,37 C15,31 14,24 12,15'}[ty];
  const apex={i:[[12.5,4]],l:[[12.5,7]],c:[[12.5,1]],p:[[12.5,6]],m:[[7.5,8],[17,8]],w:[[12,11]]}[ty];return {crown:C,root:R,pulp:P,apex,ty}}
function tooth(t,x,y,lower,small){const s=shape(t),d=PN.dx[t]||[],on=sel.has(t),S=small?.8:1;
  let g=`<g transform="translate(${x},${y}) scale(${S},${lower?-S:S}) ${lower?'translate(0,-62)':''}" data-t="${t}" style="cursor:pointer">`;
  g+=`<rect x="-1" y="-2" width="26" height="66" rx="4" fill="${on?'#dbeafe':'transparent'}" stroke="${on?'#93c5fd':brush?'rgba(0,0,0,.06)':'none'}"/>`;
  const miss=d.includes('missing')||d.includes('cong');const op=miss?.25:1;
  if(d.includes('impl')){g+=`<rect x="8" y="6" width="8" height="28" rx="2" fill="#94a3b8"/>`;for(let i=9;i<34;i+=4)g+=`<line x1="7" y1="${i}" x2="17" y2="${i}" stroke="#475569" stroke-width="1"/>`;g+=`<path d="${s.crown}" fill="#d6dbe1" stroke="#64748b" stroke-width=".8"/>`}
  else if(d.includes('rr')){g+=`<path d="${s.root}" fill="url(#pcRoot)" stroke="#9a8460" stroke-width=".9"/><path d="M5,34 Q12,31 19,34" fill="none" stroke="#9a8460" stroke-width="1" stroke-dasharray="1.5 1.2"/>`}
  else{const rot=d.includes('impact')?' transform="rotate(28 12 34)"':'',sh=d.includes('unerupt')?' transform="translate(0,-10)"':'';
    const pro=d.includes('crown')||d.includes('bridge');
    g+=`<g opacity="${op}"${rot}${sh}><path d="${s.root}" fill="url(#pcRoot)" stroke="#a89878" stroke-width=".8"/><path d="${s.pulp}" fill="none" stroke="${d.includes('rct')?'#475569':'#e3c9b8'}" stroke-width="${d.includes('rct')?2:1.4}" stroke-linecap="round"/>
      <path d="${s.crown}" fill="${pro?'url(#pcPro)':'url(#pcEn)'}" stroke="${pro?'#8b7d55':'#a89f8e'}" stroke-width=".8"/><path d="M4.5,34.3 Q12,36.8 19.5,34.3" fill="none" stroke="rgba(150,130,100,.45)" stroke-width=".7"/>`;
    if(d.includes('caries'))g+=`<path d="M6.5,46 q2.5,-3 5,0 q-0.5,3 -2.5,3.5 q-2,-0.5 -2.5,-3.5 z" fill="#5b4330" opacity=".85"/>`;
    if(d.includes('resto'))g+=`<path d="M12.5,41 h5.5 q1,3.5 -0.5,7 h-4.5 q-1.2,-3.5 -0.5,-7z" fill="#e2e8f0" stroke="#64748b" stroke-width=".8"/>`;
    if(d.includes('resorp'))s.apex.forEach(([ax,ay])=>{g+=`<rect x="${ax-4}" y="${ay-2}" width="8" height="7" fill="#fff"/><line x1="${ax-4}" y1="${ay+5}" x2="${ax+4}" y2="${ay+5}" stroke="#c2410c" stroke-width="1.6"/>`});
    g+='</g>'}
  if(d.includes('bridge'))g+=`<line x1="-2" y1="40" x2="26" y2="40" stroke="#8b7d55" stroke-width="2"/>`;
  if(d.includes('pa'))s.apex.slice(0,1).forEach(([ax,ay])=>{g+=`<circle cx="${ax}" cy="${ay}" r="4.5" fill="rgba(194,65,12,.15)" stroke="#c2410c" stroke-width=".9"/>`});
  if(d.includes('cyst'))g+=`<ellipse cx="12" cy="2" rx="9" ry="6" fill="rgba(194,65,12,.1)" stroke="#c2410c" stroke-width=".9" stroke-dasharray="2 1.5"/>`;
  if(miss)g+=`<line x1="3" y1="10" x2="21" y2="58" stroke="#9ca3af" stroke-width="1.5"/><line x1="21" y1="10" x2="3" y2="58" stroke="#9ca3af" stroke-width="1.5"/>`;
  if(d.includes('super'))g+=`<text x="20" y="8" font-size="12" font-weight="700" fill="#b45309" ${lower?'transform="scale(1,-1) translate(0,-14)"':''}>+</text>`;
  g+='</g>';
  // 牙位號碼＋診斷色點
  const ny=lower?y-6:y+76*S;g+=`<text x="${x+12*S}" y="${lower?y+62*S+14:y-6}" font-size="${small?9:10}" text-anchor="middle" fill="#374151" data-t="${t}" style="cursor:pointer">${t}</text>`;
  [...new Set(d.map(k=>DXM[k]&&DXM[k][4]).filter(Boolean))].forEach((gk,i)=>{g+=`<circle cx="${x+4+i*6}" cy="${lower?y-6:y+70*S}" r="2.3" fill="${GR[gk][1]}"/>`});return g}
function svg(){const W=16*28,pr=PN.primary;let h=0,g='';const yU=14,yUD=pr?yU+92:0,yLD=pr?yUD+78:0,yL=pr?yLD+82:yU+100;
  UP.forEach((t,i)=>g+=tooth(t,2+i*28,yU,false));
  if(pr){UPD.forEach((t,i)=>g+=tooth(t,2+(i+3)*28+(i>=5?0:0),yUD,false,true));LOD.forEach((t,i)=>g+=tooth(t,2+(i+3)*28,yLD,true,true))}
  LO.forEach((t,i)=>g+=tooth(t,2+i*28,yL,true));h=yL+62+36;
  g+=`<line x1="${2+8*28-2}" y1="4" x2="${2+8*28-2}" y2="${h-4}" stroke="#d1d5db" stroke-dasharray="3 3"/><text x="4" y="${h-2}" font-size="9" fill="#9ca3af">病人右側 R</text><text x="${W-4}" y="${h-2}" font-size="9" fill="#9ca3af" text-anchor="end">L 病人左側</text>`;
  const defs=`<defs><linearGradient id="pcEn" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#eef0f2"/><stop offset=".45" stop-color="#ffffff"/><stop offset="1" stop-color="#e4e6e9"/></linearGradient>
   <linearGradient id="pcRoot" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ead9bd"/><stop offset=".5" stop-color="#f7eedf"/><stop offset="1" stop-color="#e2cfaf"/></linearGradient>
   <linearGradient id="pcPro" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#d9c58f"/><stop offset=".5" stop-color="#f3e6bd"/><stop offset="1" stop-color="#cdb87f"/></linearGradient></defs>`;
  return `<svg viewBox="0 0 ${W+4} ${h}" style="width:100%;background:#fff;border:1px solid #e5e7eb;border-radius:8px;user-select:none">${defs}${g}</svg>`}
// ---------- 產生 Findings 文字 ----------
function text(){const parts=[];DX.forEach(([k,en])=>{const ts=ORDER.filter(t=>has(t,k)).sort((a,b)=>a-b);if(ts.length)parts.push(en+': '+ts.map(t=>'#'+t).join(', '))});if(PN.note.trim())parts.push(PN.note.trim());return parts.join('; ')}
function othersBlank(){const h=[...document.querySelectorAll('#page-diag .sec-h')].find(x=>/^panoramic findings/i.test(x.textContent.trim()));if(!h)return null;
  let el=h.nextElementSibling;while(el&&!(el.classList&&el.classList.contains('sec-h'))){if(/others/i.test(el.textContent))return el.querySelector('.blank');el=el.nextElementSibling}return null}
function write(){const b=othersBlank();if(b){b.textContent=text();try{document.getElementById('page-diag').dispatchEvent(new Event('input',{bubbles:true}))}catch(e){}try{scheduleAutosave()}catch(e){}}}
// ---------- 介面（放在右側預覽區）----------
function widget(box){const w=document.createElement('div');w.id='panoChart';w.style.cssText='margin-top:10px;font-size:13px;color:#222';box.appendChild(w);draw(w)}
function draw(w){w=w||document.getElementById('panoChart');if(!w)return;
  const cnt=k=>ORDER.filter(t=>has(t,k)).length;
  const isBig=w.id==='pcBig';
  w.innerHTML=`<div style="font-weight:700;margin-bottom:4px">🦷 牙位 Findings ${isBig?'':'<button class="btn" id="pcOpenBig" style="padding:3px 10px;font-size:12px;margin-left:6px">🔍 大圖模式（環景片＋牙位一起）</button>'}</div>
   <div style="font-size:12px;color:#666;margin-bottom:6px">${brush?`<b style="color:#1f2937">「${DXM[brush][2]}」刷子模式</b>：點牙齒＝加上／拿掉。再點一次這個診斷結束。`:sel.size?`已選 ${sel.size} 顆：點右邊診斷＝這些牙都加上／拿掉。`:'先點牙齒（可多顆）再點診斷；或先點診斷，再點牙齒。'}</div>
   ${svg()}
   <div class="pcDx" style="margin-top:6px">${Object.entries(GR).map(([gk,[gn,gc]])=>`<div style="display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin-bottom:4px"><span style="font-size:11px;color:#6b7280;width:64px;flex:none"><i style="display:inline-block;width:7px;height:7px;border-radius:50%;background:${gc};margin-right:4px"></i>${gn}</span>${DX.filter(d=>d[4]===gk).map(([k,en,zh])=>{const n=cnt(k),act=brush===k||(sel.size&&[...sel].every(t=>has(t,k)));
     return `<button data-dx="${k}" title="${en}" style="border:1px solid ${act?'#1f2937':'#d1d5db'};background:${act?'#1f2937':'#fff'};color:${act?'#fff':'#374151'};border-radius:12px;padding:2px 9px;font-size:12px;cursor:pointer;font-family:inherit">${zh}${n?` <b style="color:${act?'#fff':gc}">${n}</b>`:''}</button>`}).join('')}</div>`).join('')}</div>
   <div style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap;align-items:center"><button id="pcClr" class="btn light" style="padding:3px 10px;font-size:12px">取消選取</button>
     <label style="font-size:12px"><input type="checkbox" id="pcPrim" ${PN.primary?'checked':''}> 顯示乳牙</label><button id="pcAll" class="btn light" style="padding:3px 10px;font-size:12px">全部清除</button></div>
   <div style="margin-top:6px;font-size:12px">補充文字 <input id="pcNote" value="${PN.note.replace(/"/g,'&quot;')}" style="width:70%;font-family:inherit" placeholder="例如：mesiodens between #11 #21"></div>
   <div style="margin-top:6px;padding:6px 8px;background:#f8f6f0;border-radius:6px;font-size:12px"><b>→ 寫入 Others：</b>${text()||'（還沒有）'}</div>`;
  w.querySelectorAll('[data-t]').forEach(el=>el.onclick=e=>{e.stopPropagation();const t=+el.getAttribute('data-t');
    if(brush){toggle(t,brush);save();write()}else{sel.has(t)?sel.delete(t):sel.add(t)}draw(w)});
  w.querySelectorAll('[data-dx]').forEach(b=>b.onclick=()=>{const k=b.dataset.dx;
    if(brush){brush=brush===k?null:k}else if(sel.size){const on=![...sel].every(t=>has(t,k));sel.forEach(t=>toggle(t,k,on));save();write()}else brush=k;draw(w)});
  const ob=w.querySelector('#pcOpenBig');if(ob)ob.onclick=big;
  w.querySelector('#pcClr').onclick=()=>{sel.clear();brush=null;draw(w)};
  w.querySelector('#pcPrim').onchange=e=>{PN.primary=e.target.checked;save();draw(w)};
  w.querySelector('#pcAll').onclick=()=>{if(confirm('清除所有牙位診斷？')){PN.dx={};sel.clear();brush=null;save();write();draw(w)}};
  const nt=w.querySelector('#pcNote');nt.onchange=()=>{PN.note=nt.value;save();write();draw(w)}}
// ---------- 大圖模式：上面環景片（可放大、拖曳、調亮度對比），下面牙位圖＋診斷，一邊看一邊點 ----------
let BV={s:1,x:0,y:0},BI=null,BB=100,BC=100;
function big(){let B=document.getElementById('pcBigM');
  if(!B){B=document.createElement('div');B.id='pcBigM';B.style.cssText='position:fixed;inset:0;z-index:330;background:#111827;display:flex;flex-direction:column';document.body.appendChild(B);
    const st=document.createElement('style');st.textContent=`#pcBigM .v{position:relative;flex:1 1 72%;min-height:200px;overflow:hidden;cursor:grab}#pcBigM .v canvas{position:absolute;inset:0}
     #pcBigM .tb{position:absolute;left:10px;top:10px;display:flex;gap:6px;align-items:center;background:rgba(0,0,0,.55);padding:6px 10px;border-radius:8px;color:#e5e7eb;font-size:13px}
     #pcBigM .tb button{background:#3b4a57;color:#fff;border:0;border-radius:6px;padding:5px 10px;cursor:pointer;font-family:inherit}
     #pcBig{flex:0 0 28%;background:#fff;padding:6px 12px;display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);column-gap:14px;align-content:start;overflow:auto;font-size:12px}
     #pcBig>svg{grid-column:1;grid-row:1/span 7;height:calc(28vh - 16px);width:100%}#pcBig .pcDx button{padding:1px 7px!important;font-size:11.5px!important}`;document.head.appendChild(st);
    B.innerHTML=`<div class="v"><canvas></canvas><div class="tb"><b>環景片</b><button data-z="1.3">＋</button><button data-z="0.77">－</button><button id="pbFit">整張</button>
      亮度 <input type="range" id="pbB" min="40" max="200" value="100" style="width:90px;vertical-align:middle"> 對比 <input type="range" id="pbC" min="40" max="250" value="100" style="width:90px;vertical-align:middle">
      <span style="color:#9ca3af">滾輪縮放・拖曳移動・Esc 關閉</span><button id="pbX" style="background:#b45309">關閉</button></div></div><div id="pcBig"></div>`;
    const cv=B.querySelector('canvas'),cx=cv.getContext('2d'),V=B.querySelector('.v');let down=null;
    const fit=()=>{const r=V.getBoundingClientRect();cv.width=r.width;cv.height=r.height;if(!BI||!BI.naturalWidth)return;const s=Math.min(r.width/BI.naturalWidth,r.height/BI.naturalHeight);BV={s,x:(r.width-BI.naturalWidth*s)/2,y:(r.height-BI.naturalHeight*s)/2}};
    const paint=()=>{cx.setTransform(1,0,0,1,0,0);cx.fillStyle='#000';cx.fillRect(0,0,cv.width,cv.height);if(!BI||!BI.naturalWidth){cx.fillStyle='#9ca3af';cx.font='16px sans-serif';cx.fillText('還沒有環景片（請先在「① 病例入口」放入）',30,50);return}
      cx.filter=`brightness(${BB}%) contrast(${BC}%)`;cx.setTransform(BV.s,0,0,BV.s,BV.x,BV.y);cx.drawImage(BI,0,0);cx.filter='none'};
    const zoom=(px,py,f)=>{const ix=(px-BV.x)/BV.s,iy=(py-BV.y)/BV.s;BV.s=Math.max(.05,Math.min(20,BV.s*f));BV.x=px-ix*BV.s;BV.y=py-iy*BV.s;paint()};
    B._fit=()=>{fit();paint()};
    cv.onwheel=e=>{e.preventDefault();zoom(e.offsetX,e.offsetY,Math.exp(-Math.max(-60,Math.min(60,e.deltaY))*.0025))};
    cv.onmousedown=e=>{down={x:e.clientX,y:e.clientY,vx:BV.x,vy:BV.y};V.style.cursor='grabbing'};
    window.addEventListener('mousemove',e=>{if(!down)return;BV.x=down.vx+e.clientX-down.x;BV.y=down.vy+e.clientY-down.y;paint()});window.addEventListener('mouseup',()=>{down=null;V.style.cursor='grab'});
    B.querySelectorAll('[data-z]').forEach(b=>b.onclick=()=>zoom(cv.width/2,cv.height/2,+b.dataset.z));B.querySelector('#pbFit').onclick=B._fit;
    B.querySelector('#pbB').oninput=e=>{BB=+e.target.value;paint()};B.querySelector('#pbC').oninput=e=>{BC=+e.target.value;paint()};
    const close=()=>{B.style.display='none';draw()};B.querySelector('#pbX').onclick=close;
    window.addEventListener('keydown',e=>{if(B.style.display!=='none'&&e.key==='Escape')close()});window.addEventListener('resize',()=>{if(B.style.display!=='none')B._fit()})}
  B.style.display='flex';const src=(typeof images!=='undefined'&&images.xray_pano)||'';BI=new Image();BI.onload=()=>B._fit();if(src)BI.src=src;B._fit();draw(B.querySelector('#pcBig'))}
// 點右側的環景片縮圖 → 直接開大圖模式
document.addEventListener('click',e=>{const t=e.target;if(t&&t.matches&&t.matches('img[data-k="xray_pano"]')){e.stopPropagation();e.preventDefault();big()}},true);
// 掛到右側預覽區：切到 Panoramic findings 時出現
if(typeof renderPanel==='function'){const orp=renderPanel;window.renderPanel=function(t){orp(t);try{if(/^panoramic findings/i.test(t||'')){const p=document.getElementById('diagPhotoPanel');if(p&&!p.querySelector('#panoChart'))widget(p)}}catch(e){console.warn(e)}}}
if(typeof collectState==='function'){const oc=window.collectState;window.collectState=function(){return Object.assign(oc(),{pano:JSON.parse(JSON.stringify(PN))})}}
if(typeof loadCase==='function'){const ol=window.loadCase;window.loadCase=function(e){const f=e&&e.target&&e.target.files&&e.target.files[0];
  if(f&&f.text)f.text().then(t=>{try{const d=JSON.parse(t);if(d.pano){Object.assign(PN,{dx:{},primary:false,note:''},d.pano);save();draw()}}catch(x){}});return ol(e)}}
window.PanoChart={state:PN,text,draw,big};
})();
