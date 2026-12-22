/* 側貌模擬（軟組織剪影）：在側面照上拖動 Mx、U1、L1、Mn、Chin 五個硬組織把手（或直接輸入 mm）
   → 依文獻的軟硬組織比例算出軟組織移動 → 畫出治療後輪廓（藍）＋可把照片變形（Morph）。
   軟組織點、輪廓線用「口外照分析 → 側面」的結果（沒有的話自動定點）。
   比例在「比例設定」可以改（存在這台電腦，所有病人共用）。只是模擬，不代表實際結果。 */
(function(){
// ---------- 比例（軟組織移動 ÷ 硬組織移動）；陣列＝[前後, 上下] ----------
const DEF={u1:{Ls:{thin:.62,normal:.45,thick:.34}},l1:{Li:.71},
  mx:{Pn:[.25,.15],Sn:[.33,.28],"A'":[.52,.25],Ls:[.57,.30]},
  mnAdv:{Li:.59,"B'":1.06,"Pog'":.82,"Me'":.82},mnSet:{Li:.98,"B'":.99,"Pog'":.95,"Me'":.95},
  chinAdv:{Li:.3,"B'":.5,"Pog'":.9,"Me'":.9},chinSet:{Li:.3,"B'":.5,"Pog'":.7,"Me'":1.0}};
const ROWS=[ // [路徑, 說明, 出處, 暫定?]
 ['u1.Ls.thin','U1 前後 → 上唇（薄唇）','Zou 2016 中南大學學報（漢族女性）'],['u1.Ls.normal','U1 前後 → 上唇（一般）','Zou 2016；Fang 2023 KJO 為 0.37–0.47'],['u1.Ls.thick','U1 前後 → 上唇（厚唇）','Zou 2016'],
 ['l1.Li','L1 前後 → 下唇','Fang 2023 KJO（韓國女性）'],
 ['mx.Pn.0','上顎前後 → 鼻尖','San Miguel Moragas 2014 回顧'],['mx.Pn.1','上顎上下 → 鼻尖','同上（Mansour 1983）'],['mx.Sn.0','上顎前後 → Sn','同上（無 cinch／VY）'],['mx.Sn.1','上顎上下 → Sn','同上'],
 ["mx.A'.0",'上顎前後 → A′','同上'],["mx.A'.1",'上顎上下 → A′','同上（Radney 1981）'],['mx.Ls.0','上顎前後 → 上唇','同上（無 cinch／VY）'],['mx.Ls.1','上顎上下 → 上唇','同上'],
 ['mnAdv.Li','下顎前移 → 下唇','Shin 2010 JKAOMS（韓國）'],["mnAdv.B'",'下顎前移 → B′','Shin 2010'],["mnAdv.Pog'",'下顎前移 → Pog′','Shin 2010'],["mnAdv.Me'",'下顎前移 → Me′','暫定＝Pog′',1],
 ['mnSet.Li','下顎後退 → 下唇','Chen 2012 高雄醫學雜誌（台灣）'],["mnSet.B'",'下顎後退 → B′','Chen 2012'],["mnSet.Pog'",'下顎後退 → Pog′','Chen 2012'],["mnSet.Me'",'下顎後退 → Me′','暫定＝Pog′',1],
 ["chinAdv.Pog'",'頦成形前移 → Pog′','暫定（找不到東亞資料）',1],["chinAdv.Me'",'頦成形前移 → Me′','暫定',1],["chinAdv.B'",'頦成形前移 → B′','暫定',1],['chinAdv.Li','頦成形前移 → 下唇','暫定',1],
 ["chinSet.Pog'",'頦成形後退 → Pog′','Park 2013（韓國，轉引 Olate 2014）'],["chinSet.Me'",'頦成形後退 → Me′','同上'],["chinSet.B'",'頦成形後退 → B′','暫定',1],['chinSet.Li','頦成形後退 → 下唇','暫定（轉引數字 0.9 偏高，未採用）',1]];
const clone=o=>JSON.parse(JSON.stringify(o));
let RAT=clone(DEF);try{const s=JSON.parse(localStorage.getItem('simRatios'));if(s)RAT=Object.assign(clone(DEF),s)}catch(e){}
const getP=(o,p)=>p.split('.').reduce((a,k)=>a==null?a:a[k],o);
function setP(o,p,v){const ks=p.split('.');let a=o;ks.slice(0,-1).forEach(k=>a=a[k]);a[ks[ks.length-1]]=v}
const saveRat=()=>{try{localStorage.setItem('simRatios',JSON.stringify(RAT))}catch(e){}};
// ---------- 狀態 ----------
const HN=['Mx','U1','L1','Mn','Chin'],HD={Mx:'上顎（Le Fort I）',U1:'上門牙（矯正）',L1:'下門牙（矯正）',Mn:'下顎（BSSO／IVRO）',Chin:'頦部（頦成形）'};
const SM={off:{Mx:[0,0],U1:[0,0],L1:[0,0],Mn:[0,0],Chin:[0,0]},lip:'normal'};
const LS=()=>(typeof LS_KEY!=='undefined'?LS_KEY:'dx')+'::sim';
try{const s=JSON.parse(localStorage.getItem(LS()));if(s)Object.assign(SM,s)}catch(e){}
const save=()=>{try{localStorage.setItem(LS(),JSON.stringify(SM))}catch(e){}};
// ---------- 幾何 ----------
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1]],add=(...v)=>v.reduce((a,b)=>[a[0]+b[0],a[1]+b[1]],[0,0]),mul=(a,s)=>[a[0]*s,a[1]*s],dot=(a,b)=>a[0]*b[0]+a[1]*b[1],len=a=>Math.hypot(a[0],a[1]),dist=(a,b)=>len(sub(a,b)),unit=a=>{const l=len(a)||1;return [a[0]/l,a[1]/l]};
const ang=(a,b,c)=>{const u=sub(a,b),v=sub(c,b);return Math.acos(Math.max(-1,Math.min(1,dot(u,v)/(len(u)*len(v)||1))))*180/Math.PI};
const KEYS=['Pn','Cm','Sn',"A'",'UL','Stms','LL',"B'","Pog'","Me'"];
function side(){const F=window.FaceTool&&FaceTool.state&&FaceTool.state.side;return F||{pts:{},profile:[]}}
function geo(){const S=side(),P=S.pts;if(!['Pn','Sn','UL','LL',"Pog'","Me'"].every(k=>P[k]))return null;
  const dir=S.face==='left'?-1:1,L=dist(P.Pn,P["Me'"]),sc=window.FaceTool&&FaceTool.sideScale?FaceTool.sideScale(P):null,k=sc?sc.k:62/dist(P.Pn,P["Pog'"]);
  const A=P["A'"]||P.Sn,B=P["B'"]||P.LL,St=P.Stms||mul(add(P.UL,P.LL),.5);
  const base={Mx:add(A,[-dir*.13*L,0]),U1:add(mul(add(P.UL,St),.5),[-dir*.09*L,0]),L1:add(mul(add(St,P.LL),.5),[-dir*.09*L,.02*L]),Mn:add(B,[-dir*.13*L,0]),Chin:add(P["Pog'"],[-dir*.12*L,.03*L])};
  return {P,dir,L,k,base,src:sc?sc.src:'粗估'}}
const parent={U1:'Mx',L1:'Mn',Chin:'Mn'};
function hpos(G,n){let p=add(G.base[n],SM.off[n]);if(parent[n])p=add(p,SM.off[parent[n]]);return p}
const toHV=(G,o)=>[o[0]*G.dir*G.k,-o[1]*G.k],fromHV=(G,hv)=>[hv[0]*G.dir/G.k,-hv[1]/G.k];
const r2v=(hv,r)=>Array.isArray(r)?[hv[0]*r[0],hv[1]*r[1]]:[hv[0]*r,hv[1]*r];
// 每個軟組織點的移動（mm，[前後(+前), 上下(+上)]）
function softHV(G){const H={};HN.forEach(n=>H[n]=toHV(G,SM.off[n]));
  const mnR=H.Mn[0]>=0?RAT.mnAdv:RAT.mnSet,chR=H.Chin[0]>=0?RAT.chinAdv:RAT.chinSet,z=[0,0];
  const o={Pn:r2v(H.Mx,RAT.mx.Pn),Sn:r2v(H.Mx,RAT.mx.Sn),"A'":r2v(H.Mx,RAT.mx["A'"]),
    UL:add(r2v(H.Mx,RAT.mx.Ls),r2v(H.U1,RAT.u1.Ls[SM.lip]||RAT.u1.Ls.normal)),
    LL:add(r2v(H.Mn,mnR.Li),r2v(H.L1,RAT.l1.Li),r2v(H.Chin,chR.Li)),
    "B'":add(r2v(H.Mn,mnR["B'"]),r2v(H.Chin,chR["B'"])),"Pog'":add(r2v(H.Mn,mnR["Pog'"]),r2v(H.Chin,chR["Pog'"])),"Me'":add(r2v(H.Mn,mnR["Me'"]),r2v(H.Chin,chR["Me'"]))};
  o.Stms=mul(add(o.UL,o.LL),.5);o.Cm=mul(add(o.Pn,o.Sn),.5);return {soft:o,hard:H}}
// RBF：軟組織點照算好的量移動，離開輪廓（前後各 0.35L）和頸部的地方不動 → 一個平滑的位移場，輪廓和照片變形都用它
let FIELD=null;
// 上下嘴唇分開：以口裂（Stms）的水平線為界，上半部只受 Mx、U1 影響，下半部只受 L1、Mn、Chin 影響（只動 U1 時下唇不會跟著動）

function rbf(C,D,L){const s2=2*Math.pow(.06*L,2),n=C.length,K=[...Array(n)].map((_,i)=>[...Array(n)].map((_,j)=>Math.exp(-Math.pow(dist(C[i],C[j]),2)/s2)+(i===j?1e-6:0)));return {C,Wt:solve(K,D),s2}}
function buildField(G){const {soft}=softHV(G),P=G.P,L=G.L,st=P.Stms||mul(add(P.UL,P.LL),.5);
  const half=(keys,extra,zeros)=>{const C=[],D=[];
    keys.forEach(k=>{if(!P[k])return;C.push(P[k]);D.push(fromHV(G,soft[k]||[0,0]));C.push(add(P[k],[-G.dir*.35*L,0]));D.push([0,0]);C.push(add(P[k],[G.dir*.35*L,0]));D.push([0,0])});
    extra.forEach(([p,d])=>{C.push(p);D.push(d);C.push(add(p,[-G.dir*.35*L,0]));D.push([0,0]);C.push(add(p,[G.dir*.35*L,0]));D.push([0,0])});
    zeros.forEach(p=>{C.push(p);D.push([0,0])});return rbf(C,D,L)};
  const up=half(['Pn','Cm','Sn',"A'",'UL'],[[add(st,[0,-.01*L]),fromHV(G,soft.UL)]],["G'","Na'"].filter(k=>P[k]).map(k=>P[k]));
  const me=P["Me'"],lo=half(['LL',"B'","Pog'","Me'"],[[add(st,[0,.01*L]),fromHV(G,soft.LL)]],[[-.05,.3],[-.4,.3],[.3,.3],[-.5,0]].map(([a,b])=>add(me,[G.dir*a*L,b*L])));
  FIELD={up,lo,y:st[1]};return FIELD}
function solve(A,B){const n=A.length,M=A.map((r,i)=>[...r,B[i][0],B[i][1]]);
  for(let c=0;c<n;c++){let p=c;for(let r=c+1;r<n;r++)if(Math.abs(M[r][c])>Math.abs(M[p][c]))p=r;[M[c],M[p]]=[M[p],M[c]];const d=M[c][c]||1e-12;
    for(let r=0;r<n;r++){if(r===c)continue;const f=M[r][c]/d;if(f)for(let k=c;k<n+2;k++)M[r][k]-=f*M[c][k]}}
  return M.map((r,i)=>[r[n]/r[i],r[n+1]/r[i]])}
function fieldIn(F,p){let x=0,y=0;const {C,Wt,s2}=F;for(let i=0;i<C.length;i++){const dx=p[0]-C[i][0],dy=p[1]-C[i][1],g=Math.exp(-(dx*dx+dy*dy)/s2);if(g<1e-5)continue;x+=Wt[i][0]*g;y+=Wt[i][1]*g}return [x,y]}
function fieldAt(p,which){if(!FIELD)return [0,0];return fieldIn((which||(p[1]<FIELD.y?'up':'lo'))==='up'?FIELD.up:FIELD.lo,p)}
// ---------- 畫面 ----------
let GS=0,BR=100,CT=100,M=null,img=null,cv,cx,view={s:1,x:0,y:0},FIT=1,T=1,morph=true,lines=true,REG=null,dragH=null;
function css(){if(document.getElementById('simCss'))return;const st=document.createElement('style');st.id='simCss';st.textContent=`#simTool{position:fixed;inset:0;z-index:310;background:#111827;display:flex;color:#e5e7eb;font-size:13px}
 #simTool .cv{flex:1;position:relative;overflow:hidden;cursor:grab}#simTool .cv canvas{position:absolute;inset:0}
 #simTool .side{width:430px;background:#1f2933;display:flex;flex-direction:column;border-left:1px solid #374151}
 #simTool .hd{padding:10px 14px;display:flex;gap:6px;align-items:center;border-bottom:1px solid #374151}#simTool .hd b{font-size:16px;flex:1}
 #simTool button{background:#3b4a57;color:#fff;border:0;border-radius:6px;padding:6px 10px;cursor:pointer;font-family:inherit;font-size:13px}#simTool button.p{background:#2f6f8f}#simTool button.on{background:#c8a24a;color:#111}
 #simTool .sc{overflow:auto;flex:1;padding:8px 14px}#simTool table{width:100%;border-collapse:collapse;margin-top:4px}#simTool td{padding:3px 4px;border-bottom:1px solid #374151}
 #simTool td.v{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}#simTool h4{margin:12px 0 2px;color:#93c5fd;font-size:13px}
 #simTool .tip{background:#0b1220;border-radius:6px;padding:8px 10px;margin:8px 0;color:#d1d5db;line-height:1.6}#simTool input[type=number]{width:58px;font-family:inherit}
 #simTool input.r{width:52px}#simTool small{color:#9ca3af}`;document.head.appendChild(st)}
async function open(){const src=(typeof images!=='undefined'&&images.f4)||'';if(!src)return alert('還沒有側面照。請先在「① 病例入口」放入側面照。');
  css();if(!M){M=document.createElement('div');M.id='simTool';document.body.appendChild(M);
  M.innerHTML=`<div class="cv"><canvas></canvas><div style="position:absolute;left:10px;top:10px;display:flex;gap:4px;align-items:center">
    <button id="smZi">＋</button><button id="smZo">－</button><button id="smZf">整張</button><button id="smMorph">照片變形</button><button id="smLines">輪廓線</button>
    <span style="margin-left:8px;background:rgba(0,0,0,.5);padding:4px 8px;border-radius:6px">治療前 <input type="range" id="smT" min="0" max="100" value="100" style="vertical-align:middle"> 模擬</span>
    <span style="margin-left:6px;background:rgba(0,0,0,.5);padding:4px 8px;border-radius:6px">亮度 <input type="range" id="smB" min="0" max="200" value="100" style="width:90px;vertical-align:middle"> 對比 <input type="range" id="smC" min="50" max="400" value="100" style="width:90px;vertical-align:middle"> <button id="smSil" title="把臉調成黑色剪影，比較不會被眼睛、五官干擾">剪影</button> <button id="smNor">還原</button></span></div>
    <div style="position:absolute;left:10px;bottom:10px;background:rgba(0,0,0,.55);padding:6px 10px;border-radius:6px;font-size:12px">橘線＝治療前輪廓　藍線＝模擬後輪廓　黃點＝可拖曳的硬組織把手（空心圈＝原位置）</div></div>
   <div class="side"><div class="hd"><b>側貌模擬（軟組織剪影）</b><button id="smRe" title="重新用 AI 抓側面輪廓和軟組織點（會取代口外分析側面的點）">重抓輪廓</button><button class="p" id="smSave">存成圖片</button><button id="smClose">關閉</button></div>
   <div class="sc"><div class="tip">拖曳圖上的黃點，或在下面輸入 mm（前後：＋往前／－往後；上下：＋往上／－往下）。<br>Mx 會帶著 U1 一起動；Mn 會帶著 L1 和 Chin 一起動。U1、L1、Chin 輸入的是「額外」的移動量。<br><small>只是依文獻平均比例的模擬，個體差異很大。</small></div>
   <div id="smIn"></div><div style="margin-top:6px">上唇厚度 <select id="smLip"><option value="thin">薄</option><option value="normal">一般</option><option value="thick">厚</option></select>
    <button id="smReset" style="margin-left:8px">全部歸零</button></div>
   <div id="smRes"></div><div id="smNote" class="tip" style="font-size:12px"></div>
   <details style="margin-top:8px"><summary style="cursor:pointer;color:#93c5fd">比例設定（軟組織移動 ÷ 硬組織移動）</summary><div id="smRat"></div></details></div></div>`;
  cv=M.querySelector('canvas');cx=cv.getContext('2d');
  M.querySelector('#smClose').onclick=()=>{M.style.display='none'};M.querySelector('#smSave').onclick=savePng;M.querySelector('#smRe').onclick=async()=>{if(!confirm('重新用 AI 抓側面輪廓和軟組織點？（口外分析側面的點也會一起更新）'))return;await autoSide(img.src);REG=null;fit();update();M.querySelector('#smNote').textContent='已重新抓輪廓'};
  M.querySelector('#smZi').onclick=()=>zoomAt(cv.width/2,cv.height/2,1.4);M.querySelector('#smZo').onclick=()=>zoomAt(cv.width/2,cv.height/2,1/1.4);M.querySelector('#smZf').onclick=()=>{fit();draw()};
  M.querySelector('#smMorph').onclick=()=>{morph=!morph;btns();draw()};M.querySelector('#smLines').onclick=()=>{lines=!lines;btns();draw()};
  M.querySelector('#smT').oninput=e=>{T=+e.target.value/100;draw()};
  const setBC=(b,c,g)=>{GS=g||0;BR=b;CT=c;M.querySelector('#smB').value=b;M.querySelector('#smC').value=c;draw()};
  M.querySelector('#smB').oninput=e=>{BR=+e.target.value;draw()};M.querySelector('#smC').oninput=e=>{CT=+e.target.value;draw()};
  M.querySelector('#smSil').onclick=()=>setBC(70,400,1);M.querySelector('#smNor').onclick=()=>setBC(100,100);
  M.querySelector('#smLip').onchange=e=>{SM.lip=e.target.value;save();update()};
  M.querySelector('#smReset').onclick=()=>{HN.forEach(n=>SM.off[n]=[0,0]);save();update()};
  bind();window.addEventListener('resize',()=>{if(M.style.display!=='none'){fit(true);draw()}})}
  M.style.display='flex';M.querySelector('#smLip').value=SM.lip;btns();
  img=new Image();img.onload=async()=>{fit();if(!geo())await autoSide(src);REG=null;update()};img.src=src}
function btns(){M.querySelector('#smMorph').classList.toggle('on',morph);M.querySelector('#smLines').classList.toggle('on',lines)}
async function autoSide(src){M.querySelector('#smNote').textContent='側面還沒定點，AI 自動定點中…';
  try{const blob=await (await fetch(src)).blob();const r=await (await fetch('/api/face/auto?view=side',{method:'POST',body:blob})).json();if(r.error)throw new Error(r.error);
    const S=side();S.pts=r.pts;S.profile=r.profile||[];S.face=r.face||'right';S.size=r.size;try{localStorage.setItem((typeof LS_KEY!=='undefined'?LS_KEY:'dx')+'::face',JSON.stringify(FaceTool.state))}catch(e){}
  }catch(e){M.querySelector('#smNote').textContent='自動定點失敗：'+e.message+'。請先到「口外照分析 → 側面」把點點好。'}}
function fit(keep){const r=cv.parentNode.getBoundingClientRect();cv.width=r.width;cv.height=r.height;if(keep||!img||!img.naturalWidth)return;
  const G=geo();if(G){const P=G.P,x0=Math.min(...KEYS.filter(k=>P[k]).map(k=>P[k][0]))-.9*G.L,x1=Math.max(...KEYS.filter(k=>P[k]).map(k=>P[k][0]))+.6*G.L,y0=(P["Na'"]||P.Pn)[1]-.3*G.L,y1=P["Me'"][1]+.4*G.L;
    const s=Math.min(r.width/(x1-x0),r.height/(y1-y0));FIT=Math.min(r.width/img.naturalWidth,r.height/img.naturalHeight);view={s,x:(r.width-(x1+x0)*s)/2,y:(r.height-(y1+y0)*s)/2};return}
  const s=Math.min(r.width/img.naturalWidth,r.height/img.naturalHeight);FIT=s;view={s,x:(r.width-img.naturalWidth*s)/2,y:(r.height-img.naturalHeight*s)/2}}
const toImg=(px,py)=>[(px-view.x)/view.s,(py-view.y)/view.s];
function zoomAt(px,py,f){const [ix,iy]=toImg(px,py);view.s=Math.max(FIT*0.8,Math.min(FIT*12,view.s*f));view.x=px-ix*view.s;view.y=py-iy*view.s;draw()}
function update(){const G=geo();if(G)buildField(G);panel();draw()}
// 變形用的小圖（只取臉下半部，縮小到最長邊 1000px，速度比較快）
function region(G){if(REG&&REG.img===img)return REG;const P=G.P,ks=KEYS.filter(k=>P[k]);
  let x0=Math.min(...ks.map(k=>P[k][0]))-.6*G.L,x1=Math.max(...ks.map(k=>P[k][0]))+.6*G.L,y0=(P["Na'"]||P.Pn)[1]-.15*G.L,y1=P["Me'"][1]+.5*G.L;
  x0=Math.max(0,x0);y0=Math.max(0,y0);x1=Math.min(img.naturalWidth,x1);y1=Math.min(img.naturalHeight,y1);
  const s=Math.min(1,1000/Math.max(x1-x0,y1-y0)),c=document.createElement('canvas');c.width=Math.round((x1-x0)*s);c.height=Math.round((y1-y0)*s);
  c.getContext('2d').drawImage(img,x0,y0,x1-x0,y1-y0,0,0,c.width,c.height);REG={img,c,x0,y0,x1,y1,s};return REG}
function drawWarp(c,G,t,sc){['up','lo'].forEach(w=>{const R=region(G);c.save();c.beginPath();if(w==='up')c.rect(R.x0,R.y0,R.x1-R.x0,FIELD.y-R.y0);else c.rect(R.x0,FIELD.y,R.x1-R.x0,R.y1-FIELD.y);c.clip();warpHalf(c,G,t,sc,w);c.restore()})}
function warpHalf(c,G,t,sc,w){const ee=1.2/sc,R=region(G),N=26,W=R.x1-R.x0,H=R.y1-R.y0,V=[];
  for(let j=0;j<=N;j++){V.push([]);for(let i=0;i<=N;i++){const p=[R.x0+W*i/N,R.y0+H*j/N],edge=i===0||j===0||i===N||j===N,d=edge?[0,0]:mul(fieldAt(p,w),t);V[j].push({s:p,d:add(p,d)})}}
  const tri=(a,b,e)=>{const [x0,y0]=a.s,[x1,y1]=b.s,[x2,y2]=e.s,[u0,v0]=a.d,[u1,v1]=b.d,[u2,v2]=e.d,den=(x0*(y1-y2)+x1*(y2-y0)+x2*(y0-y1));if(!den)return;
    const A=(u0*(y1-y2)+u1*(y2-y0)+u2*(y0-y1))/den,B=(v0*(y1-y2)+v1*(y2-y0)+v2*(y0-y1))/den,Cc=(u0*(x2-x1)+u1*(x0-x2)+u2*(x1-x0))/den,D=(v0*(x2-x1)+v1*(x0-x2)+v2*(x1-x0))/den,
      E=(u0*(x1*y2-x2*y1)+u1*(x2*y0-x0*y2)+u2*(x0*y1-x1*y0))/den,F=(v0*(x1*y2-x2*y1)+v1*(x2*y0-x0*y2)+v2*(x0*y1-x1*y0))/den;
    const cxm=(u0+u1+u2)/3,cym=(v0+v1+v2)/3,ex=(u,v)=>{const dx=u-cxm,dy=v-cym,l=Math.hypot(dx,dy)||1;return [u+dx/l*ee,v+dy/l*ee]};
    c.save();c.beginPath();c.moveTo(...ex(u0,v0));c.lineTo(...ex(u1,v1));c.lineTo(...ex(u2,v2));c.closePath();c.clip();c.transform(A,B,Cc,D,E,F);
    c.drawImage(R.c,R.x0,R.y0,W,H);c.restore()};
  for(let j=0;j<N;j++)for(let i=0;i<N;i++){const a=V[j][i],b=V[j][i+1],d=V[j+1][i],e=V[j+1][i+1];tri(a,b,e);tri(a,e,d)}}
function render(c,sc,ox,oy,t,opt){c.setTransform(sc,0,0,sc,ox,oy);const G=geo();c.filter=`${GS?'grayscale(1) ':''}brightness(${BR}%) contrast(${CT}%)`;c.drawImage(img,0,0);
  if(G&&morph&&t>0&&FIELD)drawWarp(c,G,t,sc);c.filter='none';if(!G)return;
  const pr=side().profile||[],lw=2/sc;
  if(lines&&pr.length>1){const line=(f,col,dash)=>{c.strokeStyle=col;c.lineWidth=lw;c.setLineDash(dash?[8/sc,6/sc]:[]);c.beginPath();pr.forEach((p,i)=>{const q=f(p);i?c.lineTo(...q):c.moveTo(...q)});c.stroke();c.setLineDash([])};
    const y0=(G.P["Na'"]||G.P.Pn)[1]-.2*G.L,y1=G.P["Me'"][1]+.35*G.L,inR=p=>p[1]>y0&&p[1]<y1;
    const prr=pr.filter(inR);if(prr.length>1){const L2=(f,col,dash)=>{c.strokeStyle=col;c.lineWidth=lw;c.setLineDash(dash?[8/sc,6/sc]:[]);c.beginPath();prr.forEach((p,i)=>{const q=f(p);i?c.lineTo(...q):c.moveTo(...q)});c.stroke();c.setLineDash([])};
      L2(p=>p,'rgba(251,146,60,.95)',t>0);if(t>0)L2(p=>add(p,mul(fieldAt(p),t)),'rgba(96,165,250,.95)')}}
  if(opt&&opt.noHandles)return;
  HN.forEach(n=>{const b0=parent[n]?add(G.base[n],SM.off[parent[n]]):G.base[n],p=hpos(G,n);
    c.strokeStyle='rgba(250,204,21,.8)';c.lineWidth=1.5/sc;c.beginPath();c.arc(G.base[n][0],G.base[n][1],6/sc,0,7);c.stroke();
    if(len(SM.off[n])>0.5){c.beginPath();c.moveTo(...b0);c.lineTo(...p);c.stroke()}
    c.fillStyle=dragH===n?'#fde047':'#facc15';c.strokeStyle='#1e3a8a';c.lineWidth=1.5/sc;c.beginPath();c.arc(p[0],p[1],7/sc,0,7);c.fill();c.stroke();
    c.font=`bold ${13/sc}px sans-serif`;c.lineWidth=3/sc;c.strokeStyle='rgba(0,0,0,.7)';c.strokeText(n,p[0]-G.dir*34/sc-8/sc,p[1]-9/sc);c.fillStyle='#fff';c.fillText(n,p[0]-G.dir*34/sc-8/sc,p[1]-9/sc)})}
function draw(){if(!cx)return;cx.setTransform(1,0,0,1,0,0);cx.fillStyle='#000';cx.fillRect(0,0,cv.width,cv.height);if(!img||!img.naturalWidth)return;render(cx,view.s,view.x,view.y,T)}
function bind(){let down=null;const vis=()=>M&&M.style.display!=='none';
  cv.onwheel=e=>{e.preventDefault();const d=Math.max(-60,Math.min(60,e.deltaMode===1?e.deltaY*16:e.deltaY));zoomAt(e.offsetX,e.offsetY,Math.exp(-d*0.0025))};
  cv.onmousedown=e=>{const G=geo();const q=toImg(e.offsetX,e.offsetY);let h=null;if(G)HN.forEach(n=>{if(dist(hpos(G,n),q)<12/view.s)h=n});
    down={x:e.offsetX,y:e.offsetY,vx:view.x,vy:view.y,h,o0:h?SM.off[h].slice():null,q0:q};dragH=h;cv.style.cursor=h?'move':'grabbing'};
  window.addEventListener('mousemove',e=>{if(!down||!vis())return;const r=cv.getBoundingClientRect(),ox=e.clientX-r.left,oy=e.clientY-r.top;
    if(down.h){const q=toImg(ox,oy);SM.off[down.h]=[down.o0[0]+q[0]-down.q0[0],down.o0[1]+q[1]-down.q0[1]];const G=geo();if(G)buildField(G);draw();panel(true)}
    else{view.x=down.vx+ox-down.x;view.y=down.vy+oy-down.y;draw()}});
  window.addEventListener('mouseup',()=>{if(!down)return;down=null;dragH=null;cv.style.cursor='grab';save();panel();draw()})}
const f1=x=>(Math.round(x*10)/10).toFixed(1),sg=x=>(x>0.04?'+':'')+f1(x);
function panel(quick){if(!M)return;const G=geo();const res=M.querySelector('#smRes'),inn=M.querySelector('#smIn');
  if(!G){inn.innerHTML='';res.innerHTML='<div class="tip">需要側面的軟組織點（鼻尖、Sn、上下唇、Pog′、Me′）。請先到「口外照分析 → 側面」確認點的位置。</div>';return}
  const {soft,hard}=softHV(G);
  if(!quick||!inn.children.length){inn.innerHTML='<table><tr><td></td><td class="v"><small>前後 mm</small></td><td class="v"><small>上下 mm</small></td></tr>'+HN.map(n=>`<tr><td><b>${n}</b> <small>${HD[n]}</small></td><td class="v"><input type="number" step="0.5" data-n="${n}" data-a="0"></td><td class="v"><input type="number" step="0.5" data-n="${n}" data-a="1"></td></tr>`).join('')+'</table>';
    inn.querySelectorAll('input').forEach(x=>x.onchange=()=>{const n=x.dataset.n,a=+x.dataset.a,hv=toHV(G,SM.off[n]);hv[a]=parseFloat(x.value)||0;SM.off[n]=fromHV(G,hv);save();update()})}
  inn.querySelectorAll('input').forEach(x=>{if(document.activeElement!==x)x.value=f1(hard[x.dataset.n][+x.dataset.a])});
  const P=G.P,aft=k=>P[k]?add(P[k],fromHV(G,soft[k]||[0,0])):null,sd=(p,a,b)=>{const d=unit(sub(b,a));let n=[d[1],-d[0]];if(n[0]*G.dir<0)n=[-n[0],-n[1]];return dot(sub(p,a),n)*G.k};
  const NM={Pn:'鼻尖',Sn:'鼻下點 Sn',"A'":"A′",UL:'上唇',Stms:'口裂',LL:'下唇',"B'":"B′","Pog'":"Pog′","Me'":"Me′"};
  let h='<h4>軟組織移動（模擬）</h4><table><tr><td></td><td class="v"><small>前後</small></td><td class="v"><small>上下</small></td></tr>'+Object.keys(NM).filter(k=>P[k]).map(k=>`<tr><td>${NM[k]}</td><td class="v">${sg(soft[k][0])} mm</td><td class="v">${sg(soft[k][1])} mm</td></tr>`).join('')+'</table>';
  const row=(l,b,a,u)=>`<tr><td>${l}</td><td class="v">${b==null?'–':f1(b)+u}</td><td class="v">${a==null?'–':f1(a)+u}</td></tr>`;
  const eB=k=>sd(P[k],P.Pn,P["Pog'"]),eA=k=>sd(aft(k),aft('Pn'),aft("Pog'"));
  h+='<h4>治療前 → 模擬</h4><table><tr><td></td><td class="v"><small>治療前</small></td><td class="v"><small>模擬</small></td></tr>'+row('上唇 對 E-line',eB('UL'),eA('UL'),' mm')+row('下唇 對 E-line',eB('LL'),eA('LL'),' mm');
  if(P.Cm&&P.Sn)h+=row('鼻唇角',ang(P.Cm,P.Sn,P.UL),ang(aft('Cm'),aft('Sn'),aft('UL')),'°');
  if(P["B'"])h+=row('頦唇角',ang(P.LL,P["B'"],P["Pog'"]),ang(aft('LL'),aft("B'"),aft("Pog'")),'°');
  res.innerHTML=h+'</table>';
  M.querySelector('#smNote').innerHTML='mm 換算：'+G.src+'<br>下顎、頦部依移動方向自動用「前移」或「後退」的比例。';
  if(!quick)ratios()}
function ratios(){const box=M.querySelector('#smRat');box.innerHTML='<table>'+ROWS.map(([p,l,s,t])=>`<tr><td>${l}<br><small>${s}</small></td><td class="v"><input class="r" type="number" step="0.01" data-p="${p}" value="${getP(RAT,p)}" style="${t?'background:#fef3c7':''}"></td></tr>`).join('')+
  '</table><div style="margin-top:6px"><small>黃底＝暫定值（沒有東亞文獻），請用你找到的台大資料替換。</small> <button id="smRatDef">恢復預設</button></div>';
  box.querySelectorAll('input').forEach(x=>x.onchange=()=>{const v=parseFloat(x.value);if(isFinite(v)){setP(RAT,x.dataset.p,v);saveRat();update()}});
  box.querySelector('#smRatDef').onclick=()=>{if(confirm('比例全部恢復預設？')){RAT=clone(DEF);saveRat();update()}}}
// 存成圖片：左＝治療前、右＝模擬（照片變形＋輪廓線），存進病人資料夾
async function savePng(){const G=geo();if(!G)return;const P=G.P,ks=KEYS.filter(k=>P[k]);
  const x0=Math.max(0,Math.min(...ks.map(k=>P[k][0]))-1.1*G.L),x1=Math.min(img.naturalWidth,Math.max(...ks.map(k=>P[k][0]))+.45*G.L),y0=Math.max(0,(P["G'"]||P["Na'"]||P.Pn)[1]-.35*G.L),y1=Math.min(img.naturalHeight,P["Me'"][1]+.45*G.L);
  const ph=900,s=ph/(y1-y0),pw=Math.round((x1-x0)*s),c=document.createElement('canvas');c.width=pw*2+30;c.height=ph+90;const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);
  const ml=morph;[[0,0],[1,pw+30]].forEach(([t,ox])=>{g.save();g.beginPath();g.rect(ox,40,pw,ph);g.clip();morph=true;render(g,s,ox-x0*s,40-y0*s,t,{noHandles:true});g.restore()});morph=ml;
  g.setTransform(1,0,0,1,0,0);g.fillStyle='#222';g.font='bold 24px sans-serif';g.fillText('治療前',10,30);g.fillText('模擬',pw+40,30);
  const {hard}=softHV(G),mv=HN.filter(n=>len(hard[n])>=0.05).map(n=>`${n} ${hard[n][0]>=0?'前':'後'}${f1(Math.abs(hard[n][0]))}${Math.abs(hard[n][1])>=0.05?(hard[n][1]>0?' 上':' 下')+f1(Math.abs(hard[n][1])):''} mm`).join('、');
  g.font='16px sans-serif';g.fillStyle='#444';g.fillText((mv||'沒有移動')+'　（依文獻平均比例模擬，僅供參考）',10,ph+70);
  const blob=await new Promise(r=>c.toBlob(r,'image/png'));const key=(typeof WS_P!=='undefined'&&WS_P)||'';
  const d=new Date(),name=`側貌模擬_${d.getFullYear()}${String(d.getMonth()+1).padStart(2,'0')}${String(d.getDate()).padStart(2,'0')}.png`;
  if(key){try{const r=await (await fetch('/api/diagnosis/save?key='+encodeURIComponent(key)+'&name='+encodeURIComponent(name),{method:'POST',body:blob})).json();if(r.error)throw new Error(r.error);if(typeof toast==='function')toast('已存到病人資料夾：'+name+(r.backup?'（舊檔已備份）':''));return}catch(e){alert('存檔失敗：'+e.message+'，改成下載。')}}
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click()}
// ---------- 放進 Diagnosis summary（Extraoral lateral view 上方）----------
function insertBar(){if(document.getElementById('simToolBar'))return;const h=[...document.querySelectorAll('#page-diag .sec-h')].find(x=>/^extraoral lateral/i.test(x.textContent.trim()));if(!h)return;
  const b=document.createElement('div');b.id='simToolBar';b.textContent='🧪 側貌模擬：拖動上顎、門牙、下顎、頦部 → 看軟組織輪廓怎麼變（可存成前後對照圖）';
  b.style.cssText='margin:0 0 10px;padding:8px 12px;border-radius:8px;background:#4b5f73;color:#fff;font-size:13px;font-weight:600;cursor:pointer;text-align:center;';b.onclick=open;h.before(b);
  const s=document.createElement('style');s.textContent='body.exporting #simToolBar{display:none !important}';document.head.appendChild(s)}
insertBar();
if(typeof collectState==='function'){const oc=window.collectState;window.collectState=function(){return Object.assign(oc(),{sim:JSON.parse(JSON.stringify(SM))})}}
if(typeof loadCase==='function'){const ol=window.loadCase;window.loadCase=function(e){const f=e&&e.target&&e.target.files&&e.target.files[0];
  if(f&&f.text)f.text().then(t=>{try{const d=JSON.parse(t);if(d.sim){Object.assign(SM,d.sim);save()}}catch(x){}});return ol(e)}}
window.SimTool={open,state:SM,softHV:()=>{const G=geo();return G?softHV(G):null},ratios:()=>RAT};
})();
