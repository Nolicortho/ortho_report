/* v9.1（2026-12-23）：加上「畫筆」：手繪、直線、箭頭、角度（共用模組 web/shared/draw_overlay.js），存成圖片時一起畫進去。
   v9：拖曳、拉滑桿更順（位移格子先算好存著、拖曳時用較粗的格子、每一格畫面最多畫一次）；高解析度螢幕的線條變清楚；
       輪廓線改成和 VTO 一樣的平滑曲線；U1、L1 可以輸入傾斜角度，Mn 可以繞著髁頭旋轉。
   v8：頦部（Chin）的移動從 Pog′ 往上遞減，到 B′ 為 0；下唇和 B′ 以上不受影響。
   v7：唇形改成圓弧（往嘴巴裡平順捲進去）；U1、L1 的移動往鼻下、下巴平順遞減，不會在某一點突然停住；
       側面輪廓沒有繞到下巴底下時，直接從照片往下接著抓，抓不到才用估計的弧線。
   v6：上唇、下唇是兩條分開的線（各有自己的內側端點），各動各的，不再硬接成一條；側面的點順序不對時，自動用輪廓線重新找。
   v5：只動上唇（Mx、U1）時下唇完全不變，只動下唇（L1、Mn、Chin）時上唇完全不變；唇縫只會上下張開，不會被拉進去。
   v4：上下唇在「唇縫」（輪廓最凹的地方）分開。剪影預設亮度 0。
   側貌模擬（軟組織剪影）：在側面照上拖動 Mx、U1、L1、Mn、Chin 五個硬組織把手（或直接輸入 mm）
   → 依文獻的軟硬組織比例算出軟組織移動 → 畫出治療後輪廓（藍）＋可把照片變形（Morph）。
   軟組織點、輪廓線用「口外照分析 → 側面」的結果（沒有的話自動定點）。
   比例在「比例設定」可以改（存在這台電腦，所有病人共用）。只是模擬，不代表實際結果。 */
(function(){
// ---------- 比例（軟組織移動 ÷ 硬組織移動）；陣列＝[前後, 上下] ----------
const DEF={u1:{Ls:{thin:.62,normal:.45,thick:.34}},l1:{Li:.71},
  mx:{Pn:[.25,.15],Sn:[.33,.28],"A'":[.52,.25],Ls:[.57,.30]},
  mnAdv:{Li:.59,"B'":1.06,"Pog'":.82,"Me'":.82},mnSet:{Li:.98,"B'":.99,"Pog'":.95,"Me'":.95},
  chinAdv:{"Pog'":.9,"Me'":.9},chinSet:{"Pog'":.7,"Me'":1.0}};
const ROWS=[ // [路徑, 說明, 出處, 暫定?]
 ['u1.Ls.thin','U1 前後 → 上唇（薄唇）','Zou 2016 中南大學學報（漢族女性）'],['u1.Ls.normal','U1 前後 → 上唇（一般）','Zou 2016；Fang 2023 KJO 為 0.37–0.47'],['u1.Ls.thick','U1 前後 → 上唇（厚唇）','Zou 2016'],
 ['l1.Li','L1 前後 → 下唇','Fang 2023 KJO（韓國女性）'],
 ['mx.Pn.0','上顎前後 → 鼻尖','San Miguel Moragas 2014 回顧'],['mx.Pn.1','上顎上下 → 鼻尖','同上（Mansour 1983）'],['mx.Sn.0','上顎前後 → Sn','同上（無 cinch／VY）'],['mx.Sn.1','上顎上下 → Sn','同上'],
 ["mx.A'.0",'上顎前後 → A′','同上'],["mx.A'.1",'上顎上下 → A′','同上（Radney 1981）'],['mx.Ls.0','上顎前後 → 上唇','同上（無 cinch／VY）'],['mx.Ls.1','上顎上下 → 上唇','同上'],
 ['mnAdv.Li','下顎前移 → 下唇','Shin 2010 JKAOMS（韓國）'],["mnAdv.B'",'下顎前移 → B′','Shin 2010'],["mnAdv.Pog'",'下顎前移 → Pog′','Shin 2010'],["mnAdv.Me'",'下顎前移 → Me′','暫定＝Pog′',1],
 ['mnSet.Li','下顎後退 → 下唇','Chen 2012 高雄醫學雜誌（台灣）'],["mnSet.B'",'下顎後退 → B′','Chen 2012'],["mnSet.Pog'",'下顎後退 → Pog′','Chen 2012'],["mnSet.Me'",'下顎後退 → Me′','暫定＝Pog′',1],
 ["chinAdv.Pog'",'頦成形前移 → Pog′','暫定（找不到東亞資料）',1],["chinAdv.Me'",'頦成形前移 → Me′','暫定',1],
 ["chinSet.Pog'",'頦成形後退 → Pog′','Park 2013（韓國，轉引 Olate 2014）'],["chinSet.Me'",'頦成形後退 → Me′','同上']];
const clone=o=>JSON.parse(JSON.stringify(o));
let RAT=clone(DEF);try{const s=JSON.parse(localStorage.getItem('simRatios'));if(s)RAT=Object.assign(clone(DEF),s)}catch(e){}
const getP=(o,p)=>p.split('.').reduce((a,k)=>a==null?a:a[k],o);
function setP(o,p,v){const ks=p.split('.');let a=o;ks.slice(0,-1).forEach(k=>a=a[k]);a[ks[ks.length-1]]=v}
const saveRat=()=>{try{localStorage.setItem('simRatios',JSON.stringify(RAT))}catch(e){}};
// ---------- 狀態 ----------
const HN=['Mx','U1','L1','Mn','Chin'],HD={Mx:'上顎（Le Fort I）',U1:'上門牙（矯正）',L1:'下門牙（矯正）',Mn:'下顎（BSSO／IVRO）',Chin:'頦部（頦成形）'};
const SM={off:{Mx:[0,0],U1:[0,0],L1:[0,0],Mn:[0,0],Chin:[0,0]},rot:{U1:0,L1:0,Mn:0},lip:'normal'};
const LS=()=>(typeof LS_KEY!=='undefined'?LS_KEY:'dx')+'::sim';
try{const s=JSON.parse(localStorage.getItem(LS()));if(s)Object.assign(SM,s)}catch(e){}
function fixRot(rot){                                 // 舊病例沒有角度：補 0
  SM.rot={U1:0,L1:0,Mn:0};
  Object.keys(SM.rot).forEach(n=>{const v=rot?+rot[n]:0;if(isFinite(v))SM.rot[n]=v})}
fixRot(SM.rot);
const save=()=>{try{localStorage.setItem(LS(),JSON.stringify(SM))}catch(e){}};
// ---------- 幾何 ----------
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1]],add=(...v)=>v.reduce((a,b)=>[a[0]+b[0],a[1]+b[1]],[0,0]),mul=(a,s)=>[a[0]*s,a[1]*s],dot=(a,b)=>a[0]*b[0]+a[1]*b[1],len=a=>Math.hypot(a[0],a[1]),dist=(a,b)=>len(sub(a,b)),unit=a=>{const l=len(a)||1;return [a[0]/l,a[1]/l]};
const ang=(a,b,c)=>{const u=sub(a,b),v=sub(c,b);return Math.acos(Math.max(-1,Math.min(1,dot(u,v)/(len(u)*len(v)||1))))*180/Math.PI};
const KEYS=['Pn','Cm','Sn',"A'",'UL','Stms','LL',"B'","Pog'","Me'"];
const rawSide=()=>(window.FaceTool&&FaceTool.state&&FaceTool.state.side)||{pts:{},profile:[]};
const side=()=>fullSide(rawSide(),img);
// AI 有時會把下唇、B′、頦下點標到別的地方（例如下唇標在唇縫上面）。順序不對的點，用側面輪廓線重新找；順序對的點不動
function sidePts(S){
  const P=Object.assign({},S.pts),dir=S.face==='left'?-1:1;
  if(!['Pn','UL','LL',"Pog'"].every(k=>P[k]))return P;
  const h=dist(P.Pn,P["Pog'"]),chin=S.chin||{};
  Object.assign(P,chin);                                        // 重新抓到下巴底下時，頦部的點也一起更新
  if(P["Me'"]&&P["Me'"][1]<=P["Pog'"][1]+.03*h)P["Me'"]=[P["Pog'"][0]-dir*.14*h,P["Pog'"][1]+.18*h];
  let c=run(S.profile||[],P.UL,p=>p[1]>P.Pn[1]-.5*h&&p[1]<P["Pog'"][1]+.3*h);if(c.length<40)return P;   // 只看臉前面這一段
  if(c[0][1]>c[c.length-1][1])c=c.slice().reverse();
  const at=k=>P[k]?nearest(c,P[k]):-1,x=i=>c[i][0]*dir,n=at('Pn'),u=at('UL'),g=at("Pog'");if(!(n<u&&u+12<g))return P;
  const most=(a,b,f)=>{let k=a,v=-Infinity;for(let i=a;i<=b;i++){const w=f(i);if(w>v){v=w;k=i}}return k},front=(a,b)=>x(most(a,Math.min(b,g),x));
  const hollow=(a,b)=>{const d=unit(sub(c[b],c[a]));return most(a+1,b-1,i=>-(d[1]*(c[i][0]-c[a][0])-d[0]*(c[i][1]-c[a][1]))*dir)};   // 離 a–b 連線最凹
  const half=Math.round((g-u)*.5),seam=most(u+2,u+half,i=>Math.min(front(u,i),front(i,i+Math.round((g-u)*.35)))-x(i));                 // 唇縫：上下都比它凸的地方
  let l=at('LL');if(l<=seam+1||l>=g){l=most(seam+1,seam+Math.round((g-seam)*.5),x);P.LL=c[l]}
  const fix=(k,a,b,i)=>{const j=at(k);if(P[k]&&(j<=a||j>=b))P[k]=c[i()]};
  fix('Stms',u,l,()=>seam);fix("B'",l,g,()=>hollow(l,g));fix('Sn',n,u,()=>hollow(n,u));const sn=at('Sn');
  fix("A'",sn<0?n:sn,u,()=>Math.round(((sn<0?n:sn)+u)/2));fix('Cm',n,sn<0?u:sn,()=>Math.round((n+(sn<0?u:sn))/2));
  return P}
// ---------- 側面輪廓只到下巴前面時：從照片接著往下抓 ----------
let FULL=null;
function fullSide(S,photo){                           // 回傳補好的側面資料；原本就完整的話原封不動
  const P=S.pts||{},c=S.profile||[];
  if(!photo||!photo.naturalWidth||c.length<40||!['Pn','UL','LL',"Pog'"].every(k=>P[k]))return S;
  const key=[photo.src.length,c.length,...P.Pn,...P["Pog'"],...(P["Me'"]||[])].join();
  if(FULL&&FULL.key===key&&FULL.photo===photo)return FULL.side;
  FULL={key,photo,side:extend(S,photo)};return FULL.side}
function extend(S,photo){
  const P=S.pts,dir=S.face==='left'?-1:1,h=dist(P.Pn,P["Pog'"]);
  let line=run(S.profile,P.UL,()=>true);if(line[0][1]>line[line.length-1][1])line=line.slice().reverse();
  const pog=nearest(line,P["Pog'"]),end=line[line.length-1],under=line.slice(pog).some(p=>(P["Pog'"][0]-p[0])*dir>.3*h);
  if(under)return S;                                  // 已經繞到下巴底下
  const cut=Math.max(nearest(line,P.LL)+2,line.length-1-Math.round(.05*h/(dist(end,line[line.length-2])||1))),from=line[cut];
  let tail=null;try{tail=traceDown(photo,from,dir,h)}catch(e){}
  const chin={},ends=pog>=line.length-Math.max(4,.05*line.length);     // Pog′ 就在輪廓的尾巴：它其實也沒抓到真正的下巴
  if(tail){
    line=[...line.slice(0,cut),...tail];
    const low=(a,b)=>{let k=a;for(let i=a;i<=b;i++)if(line[i][1]+.35*dir*line[i][0]>line[k][1]+.35*dir*line[k][0])k=i;return k};
    let me=low(cut,line.findIndex((p,i)=>i>cut&&(from[0]-p[0])*dir>.45*h)>0?line.findIndex((p,i)=>i>cut&&(from[0]-p[0])*dir>.45*h):line.length-1);
    chin["Me'"]=line[me];
    if(ends){const l=nearest(line,P.LL),d=unit(sub(line[me],line[l]));let k=pog,best=-Infinity;
      for(let i=l+Math.round((me-l)*.4);i<me;i++){const q=sub(line[i],line[l]),v=(d[1]*q[0]-d[0]*q[1])*dir;if(v>best){best=v;k=i}}
      chin["Pog'"]=line[k]}
  }else{                                              // 照片抓不到（例如照片只拍到下巴）：用一般的弧度估計
    const at=(x,y)=>[end[0]-dir*x*h,end[1]+y*h],bez=[end,at(-.01,.1),at(.08,.19),at(.22,.2)],out=[];
    for(let i=1;i<=20;i++){const s=i/20,q=1-s;out.push(add(mul(bez[0],q*q*q),mul(bez[1],3*q*q*s),mul(bez[2],3*q*s*s),mul(bez[3],s*s*s)))}
    line=[...line,...out,at(.45,.2),at(.65,.23)];chin["Me'"]=out[14]}
  return {...S,profile:line,chin,guess:!tail}}
function traceDown(photo,from,dir,h){                 // 皮膚（有顏色）和頭髮（暗）＝人，其他＝背景；沿著交界往下走
  const s=Math.min(1,1100/Math.max(photo.naturalWidth,photo.naturalHeight)),W=Math.round(photo.naturalWidth*s),H=Math.round(photo.naturalHeight*s);
  const c=document.createElement('canvas');c.width=W;c.height=H;const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(photo,0,0,W,H);
  const D=g.getImageData(0,0,W,H).data,val=(x,y)=>{const i=(y*W+x)*4;return Math.max(D[i],D[i+1],D[i+2])/255},chroma=(x,y)=>{const i=(y*W+x)*4,m=Math.max(D[i],D[i+1],D[i+2]);return m?(m-Math.min(D[i],D[i+1],D[i+2]))/m:0};
  const cs=[],vs=[],w=Math.max(4,Math.round(W*.03));
  for(let y=0;y<H;y+=2)for(let i=0;i<w;i+=2){const x=dir>0?W-1-i:i;cs.push(chroma(x,y));vs.push(val(x,y))}
  const mid=a=>a.sort((p,q)=>p-q)[a.length>>1],limC=Math.max(.07,mid(cs)+.06),limV=Math.min(.3,mid(vs)*.45);
  const raw=new Uint8Array(W*H),M=new Uint8Array(W*H);
  for(let y=0;y<H;y++)for(let x=0;x<W;x++)raw[y*W+x]=chroma(x,y)>limC||val(x,y)<limV?1:0;
  for(let y=2;y<H-2;y++)for(let x=2;x<W-2;x++){let n=0;for(let b=-2;b<=2;b++)for(let a=-2;a<=2;a++)n+=raw[(y+b)*W+x+a];M[y*W+x]=n>12?1:0}   // 去掉雜點
  const on=(x,y)=>x>=0&&y>=0&&x<W&&y<H&&M[y*W+x]===1,y0=Math.round(from[1]*s),x1=Math.round(from[0]*s),far=Math.round(.12*h*s);
  let x0=null;for(let d=0;d<=far&&x0===null;d++)for(const x of [x1+d,x1-d])if(on(x,y0)&&!on(x+dir,y0)){x0=x;break}
  if(x0===null)return null;
  // 沿著邊界走一圈（8 個方向），背景一直在前面那一側
  const N=[[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]],turn=dir>0?1:-1,out=[];
  let x=x0,y=y0,back=dir>0?0:4;
  for(let k=0;k<6*h*s;k++){
    let moved=false;
    for(let i=1;i<=8;i++){const d=((back+turn*i)%8+8)%8;if(on(x+N[d][0],y+N[d][1])){x+=N[d][0];y+=N[d][1];back=(d+4)%8;moved=true;break}}
    if(!moved||x<3||y<3||x>W-4||y>H-4||(y-y0)>.9*h*s||(y0-y)>.1*h*s)break;
    out.push([x/s,y/s])}
  if(!out.some(p=>(from[0]-p[0])*dir>.3*h))return null;                // 沒有繞到下巴底下
  return soften([from,...out],3).filter((p,i)=>i%2===0)}
let GEO=null;                                         // 側面的點、輪廓只整理一次；換照片、重抓輪廓、開始拖曳時重新整理
function geo(){return GEO||(GEO=makeGeo())}
function makeGeo(){const S=side(),P=sidePts(S);if(!['Pn','Sn','UL','LL',"Pog'","Me'"].every(k=>P[k]))return null;
  const dir=S.face==='left'?-1:1;
  const L=dist(P.Pn,P["Me'"]),sc=window.FaceTool&&FaceTool.sideScale?FaceTool.sideScale(P):null,k=sc?sc.k:62/dist(P.Pn,P["Pog'"]);
  const A=P["A'"]||P.Sn,B=P["B'"]||P.LL,St=P.Stms||mul(add(P.UL,P.LL),.5);
  const base={Mx:add(A,[-dir*.13*L,0]),U1:add(mul(add(P.UL,St),.5),[-dir*.09*L,0]),L1:add(mul(add(St,P.LL),.5),[-dir*.09*L,.02*L]),Mn:add(B,[-dir*.13*L,0]),Chin:add(P["Pog'"],[-dir*.12*L,.03*L])};
  const co=[P.Pn[0]-dir*1.15*L,P.Pn[1]-.15*L];            // 髁頭中心：側面照看不到，用鼻尖和臉的長度估計
  return {P,dir,L,k,base,co,hasLine:(S.profile||[]).length>1,src:sc?sc.src:'粗估'}}
const parent={U1:'Mx',L1:'Mn',Chin:'Mn'};
const JAW=['Mn','L1','Chin'];                         // 跟著下顎一起轉的把手
function turnJaw(G,p){                                // 下顎繞著髁頭轉：＋＝張開（下巴往後下），－＝閉合（下巴往前上）
  const a=SM.rot.Mn*Math.PI/180*G.dir,c=Math.cos(a),s=Math.sin(a),x=p[0]-G.co[0],y=p[1]-G.co[1];
  return [G.co[0]+c*x-s*y,G.co[1]+s*x+c*y]}
const hbase=(G,n)=>JAW.includes(n)?turnJaw(G,G.base[n]):G.base[n];
function hpos(G,n){let p=add(hbase(G,n),SM.off[n]);if(parent[n])p=add(p,SM.off[parent[n]]);return p}
const toHV=(G,o)=>[o[0]*G.dir*G.k,-o[1]*G.k],fromHV=(G,hv)=>[hv[0]*G.dir/G.k,-hv[1]/G.k];
const r2v=(hv,r)=>Array.isArray(r)?[hv[0]*r[0],hv[1]*r[1]]:[hv[0]*r,hv[1]*r];
// 頦部往上很多時，B′ 到 Pog′ 之間的皮膚會擠成一個台階：Pog′ 往上最多到這段距離的 35%，Me′ 照比例
const chinUp=(up,gap)=>Math.min(up,Math.max(0,gap)*.35);
const ROOT=14;                                        // 門牙的旋轉中心到切緣約 14 mm：傾斜 deg 度時，切緣前後移動 14×sin(deg)
const tip=n=>[ROOT*Math.sin(SM.rot[n]*Math.PI/180),0];
// 每個軟組織點的移動（mm，[前後(+前), 上下(+上)]）
function softHV(G){const H={};HN.forEach(n=>H[n]=toHV(G,SM.off[n]));
  const U1=add(H.U1,tip('U1')),L1=add(H.L1,tip('L1'));    // 平移＋傾斜
  // 下顎旋轉：每個點繞髁頭轉出來的移動量，張開用「後退」、閉合用「前移」的比例
  const rotR=SM.rot.Mn>0?RAT.mnSet:RAT.mnAdv;
  const swing=(k,ratio)=>G.P[k]&&SM.rot.Mn?r2v(toHV(G,sub(turnJaw(G,G.P[k]),G.P[k])),ratio):[0,0];
  const mnR=H.Mn[0]>=0?RAT.mnAdv:RAT.mnSet,chR=H.Chin[0]>=0?RAT.chinAdv:RAT.chinSet,z=[0,0];
  const o={Pn:r2v(H.Mx,RAT.mx.Pn),Sn:r2v(H.Mx,RAT.mx.Sn),"A'":r2v(H.Mx,RAT.mx["A'"]),
    UL:add(r2v(H.Mx,RAT.mx.Ls),r2v(U1,RAT.u1.Ls[SM.lip]||RAT.u1.Ls.normal)),
    LL:add(r2v(H.Mn,mnR.Li),r2v(L1,RAT.l1.Li),swing('LL',rotR.Li))};
  ["B'","Pog'","Me'"].forEach(k=>{o[k]=add(r2v(H.Mn,mnR[k]),swing(k,rotR[k]))});
  const gap=P=>P["B'"]?(P["Pog'"][1]-P["B'"][1])*G.k:Infinity,pog=r2v(H.Chin,chR["Pog'"]);
  const chin={"Pog'":[pog[0],chinUp(pog[1],gap(G.P))],"Me'":r2v(H.Chin,chR["Me'"])},base={"Pog'":o["Pog'"],"Me'":o["Me'"]};   // 頦部只帶動 Pog′、Me′
  Object.keys(chin).forEach(k=>{o[k]=add(base[k],chin[k])});
  const w=taperAt(G);                                    // U1、L1 也會帶動 A′、B′（越遠越少）
  o["A'"]=add(o["A'"],mul(r2v(U1,RAT.u1.Ls[SM.lip]||RAT.u1.Ls.normal),w.A));o["B'"]=add(o["B'"],mul(r2v(L1,RAT.l1.Li),w.B));
  o.Stms=mul(add(o.UL,o.LL),.5);o.Cm=mul(add(o.Pn,o.Sn),.5);return {soft:o,hard:H,base,chin}}
// ---------- 位移場：輪廓和照片變形都用它 ----------
// 1. 沿著側面輪廓線走，在軟組織點上用算好的移動量，兩點之間平順地過渡（鼻樑上半和脖子不動）。
// 2. 上唇和下唇是兩條分開的線，有時剛好碰在一起：上段只受 Mx、U1 影響，下段只受 L1、Mn、Chin 影響。
// 3. 離輪廓越遠動得越少，超過 0.35L 就不動。
let FIELD=null;
const STEP=.008,NEAR=.06,FAR=.35,BLUR=.022,CORNER=.2;   // 都是 L（鼻尖到頦下點）的倍數
const smooth=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)};
const track=G=>G.line||(G.line=smoothLine(G));
function smoothLine(G){                               // 輪廓線 → 平滑、等距的點；沒有輪廓線時用軟組織點連成的線
  const P=G.P,L=G.L,y0=(P["Na'"]||P.Pn)[1]-.2*L,y1=P["Me'"][1]+.35*L,inside=p=>p[1]>y0&&p[1]<y1;
  let raw=run(side().profile||[],P.UL,inside);
  const few=raw.length<2;
  if(few)raw=["Na'",...KEYS].filter(k=>P[k]).map(k=>P[k]);
  if(raw[0][1]>raw[raw.length-1][1])raw=raw.slice().reverse();
  if(few)return resample(curve(raw),STEP*L);
  // 和 VTO 一樣：先留下形狀需要的節點，再用平滑曲線連起來。軟組織點和唇縫一定保留，位置才不會跑掉
  const line=soften(resample(raw,STEP*L),1.5),last=line.length-1,at=k=>P[k]?[nearest(line,P[k])]:[];
  const keep=[...new Set([0,...KEYS.filter(k=>k!=='Stms'&&k!=='Cm').flatMap(at),lipSeam(G,line),last])].sort((a,b)=>a-b),nodes=[line[0]];
  for(let i=1;i<keep.length;i++)nodes.push(...simplify(line.slice(keep[i-1],keep[i]+1),.004*L).slice(1));
  return resample(curve(nodes),STEP*L)}
function simplify(p,tol){                             // 很密的輪廓 → 只留形狀需要的節點
  if(p.length<3)return p;
  const a=p[0],b=p[p.length-1],d=unit(sub(b,a)),same=dist(a,b)<1e-6;
  let k=0,far=0;
  for(let i=1;i<p.length-1;i++){
    const q=sub(p[i],a),v=same?len(q):Math.abs(q[0]*d[1]-q[1]*d[0]);
    if(v>far){far=v;k=i}}
  return far<=tol?[a,b]:[...simplify(p.slice(0,k+1),tol).slice(0,-1),...simplify(p.slice(k),tol)]}
function curve(p){                                    // 通過每個節點的平滑曲線（centripetal Catmull-Rom）
  const out=[],at=i=>p[Math.max(0,Math.min(p.length-1,i))],gap=(a,b)=>Math.sqrt(dist(a,b))||1e-3;
  for(let i=0;i<p.length-1;i++){
    const a=at(i-1),b=at(i),c=at(i+1),d=at(i+2),k0=gap(a,b),k1=gap(b,c),k2=gap(c,d);
    const slope=(u,v,w,x,y)=>mul(add(mul(sub(v,u),1/x),mul(sub(w,u),-1/(x+y)),mul(sub(w,v),1/y)),k1);
    const m1=i===0?sub(c,b):slope(a,b,c,k0,k1),m2=i===p.length-2?sub(c,b):slope(b,c,d,k1,k2);
    for(let j=0;j<12;j++){
      const t=j/12,t2=t*t,t3=t2*t;
      out.push(add(mul(b,2*t3-3*t2+1),mul(m1,t3-2*t2+t),mul(c,-2*t3+3*t2),mul(m2,t3-t2)))}}
  out.push(p[p.length-1]);
  return out}
function run(line,p,inside){                          // 從 p 往兩邊走，只留連續的一段（輪廓繞整個頭一圈時，不會把後腦也算進來）
  if(!line.length)return [];
  const k=nearest(line,p);let a=k,b=k;
  while(a>0&&inside(line[a-1]))a--;
  while(b<line.length-1&&inside(line[b+1]))b++;
  return line.slice(a,b+1)}
function resample(raw,step){
  const out=[raw[0].slice()];let left=step;
  for(let i=1;i<raw.length;i++){
    let a=raw[i-1],d=dist(a,raw[i]);
    while(d>=left){a=add(a,mul(sub(raw[i],a),left/d));out.push(a);d=dist(a,raw[i]);left=step}
    left-=d}
  return out}
function soften(line,sigma){                          // 沿著線做小範圍平均
  const n=Math.ceil(sigma*2.5);
  return line.map((p,i)=>{const m=Math.min(n,i,line.length-1-i);let x=0,y=0,sum=0;
    for(let j=-m;j<=m;j++){const g=Math.exp(-j*j/(2*sigma*sigma)),q=line[i+j];x+=q[0]*g;y+=q[1]*g;sum+=g}
    return [x/sum,y/sum]})}
function nearest(line,p){let k=0,best=Infinity;line.forEach((q,i)=>{const d=dist(p,q);if(d<best){best=d;k=i}});return k}
function lipSeam(G,line){                             // 唇縫＝上唇最凸和下唇最凸之間，輪廓最凹的那一點
  const a=nearest(line,G.P.UL),b=nearest(line,G.P.LL);
  if(b-a<4)return nearest(line,G.P.Stms||mul(add(G.P.UL,G.P.LL),.5));
  let k=a+2;for(let i=a+2;i<=b-2;i++)if(line[i][0]*G.dir<line[k][0]*G.dir)k=i;
  return k}
// 每個輪廓點的移動量；knots＝[第幾點, 移動量]，中間用平滑曲線（單調三次曲線：不會超過兩端的值，也不會一段一段停住）
function spread(knots,from,to){
  const ks=[];knots.slice().sort((a,b)=>a[0]-b[0]).forEach(k=>{if(!ks.length||k[0]>ks[ks.length-1][0])ks.push(k)});
  const n=ks.length,axis=c=>{
    const s=ks.slice(1).map((k,i)=>(k[1][c]-ks[i][1][c])/(k[0]-ks[i][0]));
    const m=ks.map((k,i)=>{if(i===0||i===n-1||s[i-1]*s[i]<=0)return 0;
      const h0=k[0]-ks[i-1][0],h1=ks[i+1][0]-k[0],w0=2*h1+h0,w1=h1+2*h0;return (w0+w1)/(w0/s[i-1]+w1/s[i])});
    return i=>{
      if(i<=ks[0][0])return ks[0][1][c];
      if(i>=ks[n-1][0])return ks[n-1][1][c];
      const j=ks.findIndex(k=>k[0]>=i)-1,h=ks[j+1][0]-ks[j][0],t=(i-ks[j][0])/h,t2=t*t,t3=t2*t;
      return (2*t3-3*t2+1)*ks[j][1][c]+(t3-2*t2+t)*h*m[j]+(3*t2-2*t3)*ks[j+1][1][c]+(t3-t2)*h*m[j+1]}};
  const x=axis(0),y=axis(1),out=[];
  for(let i=from;i<=to;i++)out.push([x(i),y(i)]);
  return out}
// U1 帶動上唇的量從上唇凸點往上遞減，到鼻下點 Sn 為 0；L1 帶動下唇的量往下遞減，到 Pog′ 為 0。這裡是 A′、B′ 那兩點剩下的比例
function taperAt(G){
  if(G.taper)return G.taper;
  const P=G.P,line=track(G),i=k=>nearest(line,P[k]),part=(k,zero,full)=>P[k]?smooth((i(k)-i(zero))/((i(full)-i(zero))||1)):0;
  return G.taper={A:part("A'",'Sn','UL'),B:part("B'","Pog'",'LL')}}
// 嘴唇的形狀：從唇緣開始彎成圓弧，往嘴巴裡捲進去。line 從外面走到唇縫；up：上唇往上捲，否則往下捲
function lipCurl(line,dir,L,up){
  if(line.length<8)return {keep:line.length,pts:line};
  const n=line.length-1,seam=line[n],step=dist(line[n],line[n-1])||1,v=up?1:-1;
  const i=Math.max(3,n-Math.round(.04*L/step)),a=line[i],t=unit(sub(a,line[i-3]));
  let go=.02*L;if(t[1]*v>0)go=Math.min(go,Math.max(0,(seam[1]-a[1])*v/(t[1]*v))*.9);
  const b=add(a,mul(t,go)),c=add(seam,[-dir*.012*L,-v*.002*L]),d=add(seam,[-dir*.05*L,-v*.02*L]),raw=[];
  for(let k=0;k<=24;k++){const s=k/24,q=1-s;raw.push(add(mul(a,q*q*q),mul(b,3*q*q*s),mul(c,3*q*s*s),mul(d,s*s*s)))}
  return {keep:i,pts:[...line.slice(0,i),...resample(raw,step)]}}
const shared=(a,b)=>a*b<=0?0:Math.abs(a)<Math.abs(b)?a:b;   // 兩邊同方向時取比較小的，否則 0
function buildField(G){
  const {soft,base,chin}=softHV(G),P=G.P,L=G.L,line=track(G),m=lipSeam(G,line),seam=line[m],last=line.length-1;
  const px=k=>fromHV(G,base[k]||soft[k]||[0,0]),knot=k=>[nearest(line,P[k]),px(k)];
  // 上下唇的分界：從唇縫往臉裡面是水平線，往前面走在兩唇中間
  const mid=mul(add(P.UL,P.LL),.5),run=(mid[0]-seam[0])*G.dir,slope=run>.01*L?Math.max(-1,Math.min(1,(mid[1]-seam[1])/run)):0;
  const cutY=x=>seam[1]+Math.max(0,(x-seam[0])*G.dir)*slope;
  const tip=nearest(line,P.Pn),bridge=P["Na'"]?nearest(line,P["Na'"]):0,me=nearest(line,P["Me'"]);
  const upper=[[Math.round((bridge+tip)/2),[0,0]],...['Pn','Cm','Sn',"A'",'UL'].filter(k=>P[k]).map(knot).filter(k=>k[0]<m),[m,px('UL')]];
  const lower=[[m,px('LL')],...['LL',"B'","Pog'","Me'"].filter(k=>P[k]).map(knot).filter(k=>k[0]>m),[me+Math.round(.4/STEP),[0,0]]];
  // 頦部另外算一份再加上去：B′（沒有 B′ 就用下唇）以上是 0，Pog′、Me′ 跟著動，脖子不動
  const chinKnots=[[nearest(line,P["B'"]||P.LL),[0,0]],...["Pog'","Me'"].map(k=>[nearest(line,P[k]),fromHV(G,chin[k])]),[me+Math.round(.4/STEP),[0,0]]];
  // 兩唇各自捲進嘴巴裡，成為兩條分開的線；捲進去的部分跟著自己的嘴唇一起動
  const U=lipCurl(line.slice(0,m+1),G.dir,L,true).pts,D=lipCurl(line.slice(m).reverse(),G.dir,L,false).pts.reverse();
  const du=spread(upper,0,m),dc=spread(chinKnots,m,last),dl=spread(lower,m,last).map((d,i)=>add(d,dc[i])),skip=D.length-dl.length;
  FIELD={L,line,m,dir:G.dir,cutY,seam,up:flat(U,U.map((p,i)=>du[Math.min(i,m)])),lo:flat(D,D.map((p,i)=>dl[Math.max(0,i-skip)])),mid:flat(line,line),grids:{},gap:null};
  return FIELD}
const partOf=p=>p[1]<FIELD.cutY(p[0])?'up':'lo';
function flat(pts,d){                                 // 位移場要算幾千個點：另外存成一長串數字，算起來快很多
  const n=pts.length,x=new Float64Array(n),y=new Float64Array(n),dx=new Float64Array(n),dy=new Float64Array(n);
  for(let i=0;i<n;i++){x[i]=pts[i][0];y[i]=pts[i][1];dx[i]=d[i][0];dy[i]=d[i][1]}
  return {pts,d,n,x,y,dx,dy}}
function near2(H,px,py){                              // 離這條線最近的距離（平方）
  let best=Infinity;
  for(let i=0;i<H.n;i++){const a=H.x[i]-px,b=H.y[i]-py,d=a*a+b*b;if(d<best)best=d}
  return best}
function halfAt(p,w){                                 // 只看上段（up）或下段（lo）時，p 這一點的移動量
  const H=FIELD[w],L=FIELD.L,px=p[0],py=p[1],near=near2(H,px,py);
  if(near>=FAR*FAR*L*L)return [0,0];
  const fall=1-smooth((Math.sqrt(near)/L-NEAR)/(FAR-NEAR));if(fall<=0)return [0,0];
  const s2=2*(BLUR*BLUR*L*L+.36*near);                // 越裡面取越大範圍的平均，照片才不會折到
  let x=0,y=0,sum=0;
  for(let i=0;i<H.n;i++){
    const a=H.x[i]-px,b=H.y[i]-py,g=Math.exp((near-a*a-b*b)/s2);
    if(g<1e-4)continue;
    sum+=g;x+=H.dx[i]*g;y+=H.dy[i]*g}
  return [x/sum*fall,y/sum*fall]}
function fieldAt(p,which){
  if(!FIELD)return [0,0];
  const w=which||partOf(p),L=FIELD.L,own=halfAt(p,w);
  // 越靠近嘴角，上下方向越只留兩唇共同的移動（嘴巴只在嘴角前面張開）；輪廓線上的點不受另一唇影響
  const back=(FIELD.seam[0]-p[0])*FIELD.dir/L;if(back<=0)return own;
  const near=Math.sqrt(near2(FIELD.mid,p[0],p[1]))/L;
  const k=smooth(back/CORNER)*(1-smooth(Math.abs(p[1]-FIELD.cutY(p[0]))/(.3*L)))*smooth(near/.15);if(k<=0)return own;
  const other=halfAt(p,w==='up'?'lo':'up');
  return [own[0],own[1]*(1-k)+shared(own[1],other[1])*k]}
const lipLines=t=>['up','lo'].map(w=>FIELD[w].pts.map((p,i)=>add(p,mul(FIELD[w].d[i],t))));   // t：0＝治療前、1＝模擬後 → [上唇那條線, 下唇那條線]
// ---------- 畫面 ----------
const FINE=48,ROUGH=18;                               // 照片變形的格子數：平常、拖曳中
let busy=false,busyTimer=0;                           // 正在拖曳或拉滑桿
let GS=0,BR=100,CT=100,M=null,img=null,cv,cx,view={s:1,x:0,y:0},FIT=1,T=1,morph=true,lines=true,REG=null,dragH=null;
function css(){if(document.getElementById('simCss'))return;const st=document.createElement('style');st.id='simCss';st.textContent=`#simTool{position:fixed;inset:0;z-index:310;background:#111827;display:flex;color:#e5e7eb;font-size:13px}
 #simTool .cv{flex:1;position:relative;overflow:hidden;cursor:grab}#simTool .cv canvas{position:absolute;inset:0}
 #simTool .side{width:430px;background:#1f2933;display:flex;flex-direction:column;border-left:1px solid #374151}
 #simTool .hd{padding:10px 14px;display:flex;gap:6px;align-items:center;border-bottom:1px solid #374151}#simTool .hd b{font-size:16px;flex:1}
 #simTool button{background:#3b4a57;color:#fff;border:0;border-radius:6px;padding:6px 10px;cursor:pointer;font-family:inherit;font-size:13px}#simTool button.p{background:#2f6f8f}#simTool button.on{background:#c8a24a;color:#111}
 #simTool .sc{overflow:auto;flex:1;padding:8px 14px}#simTool table{width:100%;border-collapse:collapse;margin-top:4px}#simTool td{padding:3px 4px;border-bottom:1px solid #374151}
 #simTool td.v{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}#simTool h4{margin:12px 0 2px;color:#93c5fd;font-size:13px}
 #simTool .tip{background:#0b1220;border-radius:6px;padding:8px 10px;margin:8px 0;color:#d1d5db;line-height:1.6}#simTool input[type=number]{width:58px;font-family:inherit}
 #simTool input.r{width:52px}#simTool small{color:#9ca3af}
 #simTool .cv>div>*{pointer-events:auto}
 #simTool.drawing .cv{cursor:crosshair}
 #simTool.drawing #smKey{margin-bottom:62px}`;document.head.appendChild(st)}
async function open(){const src=(typeof images!=='undefined'&&images.f4)||'';if(!src)return alert('還沒有側面照。請先在「① 病例入口」放入側面照。');
  css();if(!M){M=document.createElement('div');M.id='simTool';document.body.appendChild(M);
  M.innerHTML=`<div class="cv"><canvas></canvas><div style="position:absolute;left:10px;right:10px;top:10px;display:flex;flex-wrap:wrap;gap:4px;align-items:center;pointer-events:none">
    <button id="smZi">＋</button><button id="smZo">－</button><button id="smZf">整張</button><button id="smMorph">照片變形</button><button id="smLines">輪廓線</button>
    <button id="smPen" title="在照片上畫重點。打開時把手和照片會固定，不會被拖動">畫筆</button>
    <span style="margin-left:8px;background:rgba(0,0,0,.5);padding:4px 8px;border-radius:6px">治療前 <input type="range" id="smT" min="0" max="100" value="100" style="vertical-align:middle"> 模擬</span>
    <span style="margin-left:6px;background:rgba(0,0,0,.5);padding:4px 8px;border-radius:6px">亮度 <input type="range" id="smB" min="0" max="200" value="100" style="width:90px;vertical-align:middle"> 對比 <input type="range" id="smC" min="50" max="400" value="100" style="width:90px;vertical-align:middle"> <button id="smSil" title="把臉調成黑色剪影，比較不會被眼睛、五官干擾">剪影</button> <button id="smNor">還原</button></span></div>
    <div id="smKey" style="position:absolute;left:10px;bottom:10px;background:rgba(0,0,0,.55);padding:6px 10px;border-radius:6px;font-size:12px">橘線＝治療前輪廓　藍線＝模擬後輪廓　黃點＝可拖曳的硬組織把手（空心圈＝原位置）</div></div>
   <div class="side"><div class="hd"><b>側貌模擬（軟組織剪影）</b><button id="smRe" title="重新用 AI 抓側面輪廓和軟組織點（會取代口外分析側面的點）">重抓輪廓</button><button class="p" id="smSave">存成圖片</button><button id="smClose">關閉</button></div>
   <div class="sc"><div class="tip">拖曳圖上的黃點，或在下面輸入 mm（前後：＋往前／－往後；上下：＋往上／－往下）。<br>Mx 會帶著 U1 一起動；Mn 會帶著 L1 和 Chin 一起動。U1、L1、Chin 輸入的是「額外」的移動量。<br>角度：U1、L1 ＋唇傾／－舌傾；Mn 繞著髁頭轉，＋張開（下巴往後下）／－閉合（下巴往前上）。<br><small>只是依文獻平均比例的模擬，個體差異很大。</small></div>
   <div id="smIn"></div><div style="margin-top:6px">上唇厚度 <select id="smLip"><option value="thin">薄</option><option value="normal">一般</option><option value="thick">厚</option></select>
    <button id="smReset" style="margin-left:8px">全部歸零</button></div>
   <div id="smRes"></div><div id="smNote" class="tip" style="font-size:12px"></div>
   <details style="margin-top:8px"><summary style="cursor:pointer;color:#93c5fd">比例設定（軟組織移動 ÷ 硬組織移動）</summary><div id="smRat"></div></details></div></div>`;
  cv=M.querySelector('canvas');cx=cv.getContext('2d');
  M.querySelector('#smClose').onclick=()=>{M.style.display='none'};M.querySelector('#smSave').onclick=savePng;M.querySelector('#smRe').onclick=async()=>{if(!confirm('重新用 AI 抓側面輪廓和軟組織點？（口外分析側面的點也會一起更新）'))return;await autoSide(img.src);GEO=REG=null;fit();update();M.querySelector('#smNote').textContent='已重新抓輪廓'};
  M.querySelector('#smZi').onclick=()=>zoomAt(size.w/2,size.h/2,1.4);M.querySelector('#smZo').onclick=()=>zoomAt(size.w/2,size.h/2,1/1.4);M.querySelector('#smZf').onclick=()=>{fit();draw()};
  M.querySelector('#smMorph').onclick=()=>{morph=!morph;btns();draw()};M.querySelector('#smLines').onclick=()=>{lines=!lines;btns();draw()};
  M.querySelector('#smPen').onclick=()=>setPen(!penOn);
  M.querySelector('#smPen').hidden=!mountPen();
  M.querySelector('#smT').oninput=e=>{T=+e.target.value/100;touch();scheduleDraw()};M.querySelector('#smT').onchange=settle;
  const setBC=(b,c,g)=>{GS=g||0;BR=b;CT=c;M.querySelector('#smB').value=b;M.querySelector('#smC').value=c;draw()};
  M.querySelector('#smB').oninput=e=>{BR=+e.target.value;touch();scheduleDraw()};M.querySelector('#smC').oninput=e=>{CT=+e.target.value;touch();scheduleDraw()};
  M.querySelector('#smSil').onclick=()=>setBC(0,400,1);M.querySelector('#smNor').onclick=()=>setBC(100,100);
  M.querySelector('#smLip').onchange=e=>{SM.lip=e.target.value;save();update()};
  M.querySelector('#smReset').onclick=()=>{HN.forEach(n=>SM.off[n]=[0,0]);fixRot();save();update()};
  bind();window.addEventListener('resize',()=>{if(M.style.display!=='none'){fit(true);draw()}})}
  M.style.display='flex';M.querySelector('#smLip').value=SM.lip;btns();
  freshPen(src);
  GEO=null;img=new Image();img.onload=async()=>{GEO=null;fit();if(!geo())await autoSide(src);GEO=REG=null;update()};img.src=src}
function btns(){M.querySelector('#smMorph').classList.toggle('on',morph);M.querySelector('#smLines').classList.toggle('on',lines)}
// ---------- 畫筆（共用模組 draw_overlay.js）：筆畫記在照片座標上，不存進病例 ----------
let pen=null,penOn=false,penBar=null,penPhoto='',still=null;   // still：先存好的底圖，畫線時不用整張重算
function mountPen(){
  if(!window.DrawOverlay)return false;
  pen=DrawOverlay.create({
    toImage:(x,y)=>toImg(x,y),
    scale:()=>view.s,
    redraw:schedulePen,
  });
  penBar=DrawOverlay.toolbar({
    style:pen.style,
    change:prop=>{
      if(prop==='mode')pen.cancel();
      schedulePen();
    },
    undo:()=>pen.undo(),
    clear:()=>pen.clear(),
  });
  penBar.hidden=true;
  M.querySelector('.cv').append(penBar);
  return true;
}
function setPen(on){
  if(!pen)return;
  penOn=on;
  pen.cancel();
  penBar.hidden=!on;
  M.classList.toggle('drawing',on);
  M.querySelector('#smPen').classList.toggle('on',on);
  cv.style.cursor=on?'crosshair':'grab';
  draw();
}
function freshPen(src){                               // 換了照片（換病人）：清掉上一張的筆畫
  if(!pen||penPhoto===src)return;
  penPhoto=src;
  pen.strokes=[];
  setPen(false);
}
function inkOn(c,sc,ox,oy,done){                       // 把筆畫畫到某一張圖上；done：只畫完成的
  if(!pen)return;
  c.setTransform(sc,0,0,sc,ox,oy);
  pen.draw(c,done);
}
let penFrame=0;
function schedulePen(){                               // 畫線時只換最上面的筆畫，底下的照片用存好的
  if(penFrame||frame)return;
  penFrame=requestAnimationFrame(()=>{
    penFrame=0;
    if(!still||still.width!==cv.width||still.height!==cv.height)return draw();
    cx.setTransform(1,0,0,1,0,0);
    cx.drawImage(still,0,0);
    const k=size.dpr;
    inkOn(cx,view.s*k,view.x*k,view.y*k);
  });
}
function keepStill(){
  if(!penOn){still=null;return}
  if(!still)still=document.createElement('canvas');
  still.width=cv.width;
  still.height=cv.height;
  still.getContext('2d').drawImage(cv,0,0);
}
function penKey(e){                                   // Esc 放棄還沒點完的角度、Ctrl+Z 拿掉最後一筆
  if(!penOn||!M||M.style.display==='none')return false;
  if(/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)&&e.target.type!=='range')return false;
  if(!pen.key(e))return false;
  e.preventDefault();
  return true;
}
async function autoSide(src){M.querySelector('#smNote').textContent='側面還沒定點，AI 自動定點中…';
  try{const blob=await (await fetch(src)).blob();const r=await (await fetch('/api/face/auto?view=side',{method:'POST',body:blob})).json();if(r.error)throw new Error(r.error);
    const S=rawSide();S.pts=r.pts;S.profile=r.profile||[];S.face=r.face||'right';S.size=r.size;try{localStorage.setItem((typeof LS_KEY!=='undefined'?LS_KEY:'dx')+'::face',JSON.stringify(FaceTool.state))}catch(e){}
  }catch(e){M.querySelector('#smNote').textContent='自動定點失敗：'+e.message+'。請先到「口外照分析 → 側面」把點點好。'}}
const size={w:0,h:0,dpr:1};                            // 畫面大小（CSS 像素）和螢幕的像素密度
function fit(keep){const r=cv.parentNode.getBoundingClientRect(),dpr=Math.min(window.devicePixelRatio||1,2);
  Object.assign(size,{w:r.width,h:r.height,dpr});
  cv.width=Math.round(r.width*dpr);cv.height=Math.round(r.height*dpr);cv.style.width=r.width+'px';cv.style.height=r.height+'px';
  if(keep||!img||!img.naturalWidth)return;
  const G=geo();if(G){const P=G.P,x0=Math.min(...KEYS.filter(k=>P[k]).map(k=>P[k][0]))-.9*G.L,x1=Math.max(...KEYS.filter(k=>P[k]).map(k=>P[k][0]))+.6*G.L,y0=(P["Na'"]||P.Pn)[1]-.3*G.L,y1=P["Me'"][1]+.4*G.L;
    const s=Math.min(r.width/(x1-x0),r.height/(y1-y0));FIT=Math.min(r.width/img.naturalWidth,r.height/img.naturalHeight);view={s,x:(r.width-(x1+x0)*s)/2,y:(r.height-(y1+y0)*s)/2};return}
  const s=Math.min(r.width/img.naturalWidth,r.height/img.naturalHeight);FIT=s;view={s,x:(r.width-img.naturalWidth*s)/2,y:(r.height-img.naturalHeight*s)/2}}
const toImg=(px,py)=>[(px-view.x)/view.s,(py-view.y)/view.s];
function zoomAt(px,py,f){const [ix,iy]=toImg(px,py);view.s=Math.max(FIT*0.8,Math.min(FIT*12,view.s*f));view.x=px-ix*view.s;view.y=py-iy*view.s;touch();scheduleDraw()}
function update(){const G=geo();if(G)buildField(G);panel();draw()}
// 變形用的小圖（只取臉下半部，縮小到最長邊 1000px，速度比較快）
function region(G){if(REG&&REG.img===img)return REG;const P=G.P,ks=KEYS.filter(k=>P[k]);
  let x0=Math.min(...ks.map(k=>P[k][0]))-.6*G.L,x1=Math.max(...ks.map(k=>P[k][0]))+.6*G.L,y0=(P["Na'"]||P.Pn)[1]-.15*G.L,y1=P["Me'"][1]+.5*G.L;
  x0=Math.max(0,x0);y0=Math.max(0,y0);x1=Math.min(img.naturalWidth,x1);y1=Math.min(img.naturalHeight,y1);
  const s=Math.min(1,1000/Math.max(x1-x0,y1-y0)),c=document.createElement('canvas');c.width=Math.round((x1-x0)*s);c.height=Math.round((y1-y0)*s);
  c.getContext('2d').drawImage(img,x0,y0,x1-x0,y1-y0,0,0,c.width,c.height);REG={img,c,x0,y0,x1,y1,s};return REG}
const FILTER=()=>GS||BR!==100||CT!==100?`${GS?'grayscale(1) ':''}brightness(${BR}%) contrast(${CT}%)`:'none';
function tint(draw){                                  // 一個小點經過同樣的亮度、對比之後是什麼顏色
  const c=document.createElement('canvas');c.width=c.height=1;
  const g=c.getContext('2d',{willReadFrequently:true});g.filter=FILTER();draw(g);
  const q=g.getImageData(0,0,1,1).data;return `rgb(${q[0]},${q[1]},${q[2]})`}
// 照片切成上、下兩張（在唇縫分開），各自變形後疊回去。亮度、對比在這裡先套好，畫三角形時不用再算
function halves(R){
  const key=[FIELD.seam,FIELD.cutY(FIELD.seam[0]+FIELD.dir*100),GS,BR,CT].join();if(R.key===key)return R;R.key=key;
  ['up','lo'].forEach(w=>{const c=document.createElement('canvas'),g=c.getContext('2d'),far=w==='up'?R.y0-9:R.y1+9,pad=(w==='up'?.7:-.7)/R.s;
    c.width=R.c.width;c.height=R.c.height;g.setTransform(R.s,0,0,R.s,-R.x0*R.s,-R.y0*R.s);
    g.beginPath();g.moveTo(R.x0,far);[R.x0,FIELD.seam[0],R.x1].forEach(x=>g.lineTo(x,FIELD.cutY(x)+pad));g.lineTo(R.x1,far);g.clip();
    g.setTransform(1,0,0,1,0,0);g.filter=FILTER();g.drawImage(R.c,0,0);R[w]=c});
  // 嘴巴前面的背景顏色（嘴唇張開時補在前面的空隙）、口腔裡面的暗色
  const x=Math.max(R.x0,Math.min(R.x1-2,FIELD.seam[0]+FIELD.dir*.3*FIELD.L));
  R.air=tint(g=>g.drawImage(R.c,Math.round((x-R.x0)*R.s),Math.round((FIELD.cutY(x)-R.y0)*R.s),1,1,0,0,1,1));
  R.hole=tint(g=>{g.fillStyle='#24110f';g.fillRect(0,0,1,1)});return R}
function gapEdges(){                                  // 唇縫兩邊的移動量，模擬改變時才重算
  if(FIELD.gap)return FIELD.gap;
  const L=FIELD.L,d=FIELD.dir,x0=FIELD.seam[0];
  FIELD.gap=[[-.06*L,FAR*L],[-FAR*L,0]].map(([from,to])=>{
    const list=[];
    for(let i=0;i<=16;i++){const x=x0+d*(from+(to-from)*i/16),p=[x,FIELD.cutY(x)];list.push({p,up:fieldAt(p,'up'),lo:fieldAt(p,'lo')})}
    return {to,list}});
  return FIELD.gap}
function fillGap(c,t){                                // 兩唇拉開的空隙：裡面是口腔（暗色），唇縫前面是背景
  const L=FIELD.L,d=FIELD.dir;
  gapEdges().forEach(({to,list},n)=>{
    const A=list.map(q=>add(q.p,mul(q.up,t))),B=list.map((q,i)=>{const p=add(q.p,mul(q.lo,t));return p[1]<A[i][1]?A[i]:p}),a=A[16],b=B[16];   // 下唇比上唇高＝沒有空隙，不用補
    c.fillStyle=n?REG.hole:REG.air;c.beginPath();A.forEach((p,i)=>i?c.lineTo(...p):c.moveTo(...p));
    if(to)c.lineTo(...b);else c.quadraticCurveTo((a[0]+b[0])/2-d*Math.min(.05*L,.5*dist(a,b)),(a[1]+b[1])/2,...b);   // 嘴巴張開的前緣往裡彎
    B.reverse().forEach(p=>c.lineTo(...p));c.fill()})}
function grid(R,w,N){                                 // 每個格點的位置和「完全模擬」時的移動量；拉滑桿、縮放時直接拿來用
  const key=w+N,had=FIELD.grids[key];if(had&&had.R===R)return had;
  const n=N+1,x=new Float32Array(n*n),y=new Float32Array(n*n),dx=new Float32Array(n*n),dy=new Float32Array(n*n),W=R.x1-R.x0,H=R.y1-R.y0;
  for(let j=0,k=0;j<n;j++)for(let i=0;i<n;i++,k++){
    x[k]=R.x0+W*i/N;y[k]=R.y0+H*j/N;
    if(i===0||j===0||i===N||j===N)continue;           // 最外圈不動
    const d=fieldAt([x[k],y[k]],w);dx[k]=d[0];dy[k]=d[1]}
  // 只留這一半、而且會動的三角形
  const cell=H/N,tris=[],mine=k=>w==='up'?y[k]<FIELD.cutY(x[k])+cell:y[k]>FIELD.cutY(x[k])-cell,moves=k=>Math.abs(dx[k])+Math.abs(dy[k])>=.05;
  const use=(a,b,e)=>{if((mine(a)||mine(b)||mine(e))&&(moves(a)||moves(b)||moves(e)))tris.push(a,b,e)};
  for(let j=0;j<N;j++)for(let i=0;i<N;i++){const a=j*n+i,b=a+1,d=a+n,e=d+1;use(a,b,e);use(a,e,d)}
  return FIELD.grids[key]={R,x,y,dx,dy,tris}}
function drawWarp(c,t,sc,N){halves(region(geo()));fillGap(c,t);
  // 後畫的蓋在上面。下唇往上靠近上唇時，下唇要最後畫，才不會被上半張照片的背景蓋掉
  const q=gapEdges()[0].list[3],closing=q.lo[1]<q.up[1]-.05;
  (closing?['up','lo']:['lo','up']).forEach(w=>warpHalf(c,t,sc,w,N))}
function warpHalf(c,t,sc,w,N){
  const ee=1.2/sc,R=REG,W=R.x1-R.x0,H=R.y1-R.y0,{x,y,dx,dy,tris}=grid(R,w,N);
  for(let i=0;i<tris.length;i+=3){
    const a=tris[i],b=tris[i+1],e=tris[i+2],x0=x[a],y0=y[a],x1=x[b],y1=y[b],x2=x[e],y2=y[e],den=x0*(y1-y2)+x1*(y2-y0)+x2*(y0-y1);
    if(!den)continue;
    const u0=x0+dx[a]*t,v0=y0+dy[a]*t,u1=x1+dx[b]*t,v1=y1+dy[b]*t,u2=x2+dx[e]*t,v2=y2+dy[e]*t;
    const A=(u0*(y1-y2)+u1*(y2-y0)+u2*(y0-y1))/den,B=(v0*(y1-y2)+v1*(y2-y0)+v2*(y0-y1))/den,C=(u0*(x2-x1)+u1*(x0-x2)+u2*(x1-x0))/den,D=(v0*(x2-x1)+v1*(x0-x2)+v2*(x1-x0))/den;
    const E=(u0*(x1*y2-x2*y1)+u1*(x2*y0-x0*y2)+u2*(x0*y1-x1*y0))/den,F=(v0*(x1*y2-x2*y1)+v1*(x2*y0-x0*y2)+v2*(x0*y1-x1*y0))/den;
    const mx=(u0+u1+u2)/3,my=(v0+v1+v2)/3,out=(u,v,go)=>{const p=u-mx,q=v-my,l=Math.hypot(p,q)||1;c[go](u+p/l*ee,v+q/l*ee)};   // 每塊往外多畫一點，中間才沒有細縫
    c.save();c.beginPath();out(u0,v0,'moveTo');out(u1,v1,'lineTo');out(u2,v2,'lineTo');c.closePath();c.clip();c.transform(A,B,C,D,E,F);
    c.drawImage(R[w],R.x0,R.y0,W,H);c.restore()}}
function render(c,sc,ox,oy,t,opt){c.setTransform(sc,0,0,sc,ox,oy);const G=geo(),px=(opt&&opt.px||1)/sc;c.filter=FILTER();c.drawImage(img,0,0);c.filter='none';
  if(G&&morph&&t>0&&FIELD)drawWarp(c,t,sc,busy&&!(opt&&opt.fine)?ROUGH:FINE);if(!G)return;
  const lw=2*px;                                       // px：畫面上 1 像素換成照片上多長
  if(lines&&G.hasLine&&FIELD){
    const stroke=(pts,col,dash)=>{c.strokeStyle=col;c.lineWidth=lw;c.lineJoin='round';c.setLineDash(dash?[8*px,6*px]:[]);c.beginPath();pts.forEach((p,i)=>i?c.lineTo(...p):c.moveTo(...p));c.stroke();c.setLineDash([])};
    lipLines(0).forEach(l=>stroke(l,'rgba(251,146,60,.95)',t>0));if(t>0)lipLines(t).forEach(l=>stroke(l,'rgba(96,165,250,.95)'))}
  if(opt&&opt.noHandles)return;
  HN.forEach(n=>{const b=hbase(G,n),b0=parent[n]?add(b,SM.off[parent[n]]):b,p=hpos(G,n);
    c.strokeStyle='rgba(250,204,21,.8)';c.lineWidth=1.5*px;c.beginPath();c.arc(G.base[n][0],G.base[n][1],6*px,0,7);c.stroke();
    if(len(SM.off[n])>0.5){c.beginPath();c.moveTo(...b0);c.lineTo(...p);c.stroke()}
    c.fillStyle=dragH===n?'#fde047':'#facc15';c.strokeStyle='#1e3a8a';c.lineWidth=1.5*px;c.beginPath();c.arc(p[0],p[1],7*px,0,7);c.fill();c.stroke();
    c.font=`bold ${13*px}px sans-serif`;c.lineWidth=3*px;c.strokeStyle='rgba(0,0,0,.7)';c.strokeText(n,p[0]-G.dir*34*px-8*px,p[1]-9*px);c.fillStyle='#fff';c.fillText(n,p[0]-G.dir*34*px-8*px,p[1]-9*px)})}
function draw(){if(!cx)return;cx.setTransform(1,0,0,1,0,0);cx.fillStyle='#000';cx.fillRect(0,0,cv.width,cv.height);if(!img||!img.naturalWidth)return;const k=size.dpr;render(cx,view.s*k,view.x*k,view.y*k,T,{px:k});
  keepStill();
  inkOn(cx,view.s*k,view.x*k,view.y*k)}
let frame=0,dirtyField=false,panelAt=0,panelTimer=0;
function scheduleDraw(){                              // 同一格畫面裡不管動了幾次，只算一次、畫一次
  if(frame)return;
  frame=requestAnimationFrame(()=>{
    frame=0;
    if(dirtyField){dirtyField=false;const G=geo();if(G)buildField(G)}
    draw()})}
function touch(){                                     // 正在拉：先用粗的格子，停下來 0.12 秒後換成細的
  busy=true;clearTimeout(busyTimer);busyTimer=setTimeout(()=>{if(!dragging)settle()},120)}
function settle(){clearTimeout(busyTimer);if(!busy)return;busy=false;scheduleDraw()}
function quickPanel(){                                // 拖曳時，右邊的數字最多每 0.09 秒更新一次
  if(panelTimer)return;
  panelTimer=setTimeout(()=>{panelTimer=0;panelAt=performance.now();panel(true)},Math.max(0,90-(performance.now()-panelAt)))}
let dragging=false;
function bind(){let down=null;const vis=()=>M&&M.style.display!=='none';
  cv.onwheel=e=>{e.preventDefault();const d=Math.max(-60,Math.min(60,e.deltaMode===1?e.deltaY*16:e.deltaY));zoomAt(e.offsetX,e.offsetY,Math.exp(-d*0.0025))};
  cv.oncontextmenu=e=>{if(penOn)e.preventDefault()};
  window.addEventListener('keydown',penKey);
  let inking=false;
  cv.onmousedown=e=>{
    if(penOn){
      inking=e.button===0;
      pen.down(e.offsetX,e.offsetY,e.button);
      return;
    }
    GEO=null;dragging=busy=true;const G=geo();const q=toImg(e.offsetX,e.offsetY);let h=null;if(G)HN.forEach(n=>{if(dist(hpos(G,n),q)<12/view.s)h=n});
    down={x:e.offsetX,y:e.offsetY,vx:view.x,vy:view.y,h,o0:h?SM.off[h].slice():null,q0:q};dragH=h;cv.style.cursor=h?'move':'grabbing'};
  window.addEventListener('mousemove',e=>{
    if(!vis()||!(down||penOn))return;
    const r=cv.getBoundingClientRect(),ox=e.clientX-r.left,oy=e.clientY-r.top;
    if(penOn){
      pen.move(ox,oy);
      return;
    }
    if(down.h){const q=toImg(ox,oy);SM.off[down.h]=[down.o0[0]+q[0]-down.q0[0],down.o0[1]+q[1]-down.q0[1]];dirtyField=true;scheduleDraw();quickPanel()}
    else{view.x=down.vx+ox-down.x;view.y=down.vy+oy-down.y;scheduleDraw()}});
  window.addEventListener('mouseup',e=>{
    if(inking){
      const r=cv.getBoundingClientRect();
      inking=false;
      pen.up(e.clientX-r.left,e.clientY-r.top);
      return;
    }
    if(!down)return;down=null;dragH=null;dragging=busy=false;cv.style.cursor='grab';
    clearTimeout(panelTimer);panelTimer=0;save();update()})}
const f1=x=>(Math.round(x*10)/10).toFixed(1),sg=x=>(x>0.04?'+':'')+f1(x);
const TURN={U1:'＋唇傾／－舌傾',L1:'＋唇傾／－舌傾',Mn:'＋張開（下巴往後下）／－閉合（下巴往前上）'};
function panel(quick){if(!M)return;const G=geo();const res=M.querySelector('#smRes'),inn=M.querySelector('#smIn');
  if(!G){inn.innerHTML='';res.innerHTML='<div class="tip">需要側面的軟組織點（鼻尖、Sn、上下唇、Pog′、Me′）。請先到「口外照分析 → 側面」確認點的位置。</div>';return}
  const {soft,hard}=softHV(G);
  if(!quick||!inn.children.length){inn.innerHTML='<table><tr><td></td><td class="v"><small>前後 mm</small></td><td class="v"><small>上下 mm</small></td><td class="v"><small>角度 °</small></td></tr>'+HN.map(n=>`<tr><td><b>${n}</b> <small>${HD[n]}</small></td><td class="v"><input type="number" step="0.5" data-n="${n}" data-a="0"></td><td class="v"><input type="number" step="0.5" data-n="${n}" data-a="1"></td><td class="v">${n in SM.rot?`<input type="number" step="1" min="-30" max="30" data-r="${n}" title="${TURN[n]}" style="width:50px">`:'–'}</td></tr>`).join('')+'</table>';
    inn.querySelectorAll('input[data-r]').forEach(x=>x.onchange=()=>{SM.rot[x.dataset.r]=Math.max(-30,Math.min(30,parseFloat(x.value)||0));save();update()});
    inn.querySelectorAll('input[data-n]').forEach(x=>x.onchange=()=>{const n=x.dataset.n,a=+x.dataset.a,hv=toHV(G,SM.off[n]);hv[a]=parseFloat(x.value)||0;SM.off[n]=fromHV(G,hv);save();update()})}
  inn.querySelectorAll('input').forEach(x=>{if(document.activeElement!==x)x.value=x.dataset.r?+SM.rot[x.dataset.r].toFixed(1):f1(hard[x.dataset.n][+x.dataset.a])});
  const P=G.P,aft=k=>P[k]?add(P[k],fromHV(G,soft[k]||[0,0])):null,sd=(p,a,b)=>{const d=unit(sub(b,a));let n=[d[1],-d[0]];if(n[0]*G.dir<0)n=[-n[0],-n[1]];return dot(sub(p,a),n)*G.k};
  const NM={Pn:'鼻尖',Sn:'鼻下點 Sn',"A'":"A′",UL:'上唇',Stms:'口裂',LL:'下唇',"B'":"B′","Pog'":"Pog′","Me'":"Me′"};
  let h='<h4>軟組織移動（模擬）</h4><table><tr><td></td><td class="v"><small>前後</small></td><td class="v"><small>上下</small></td></tr>'+Object.keys(NM).filter(k=>P[k]).map(k=>`<tr><td>${NM[k]}</td><td class="v">${sg(soft[k][0])} mm</td><td class="v">${sg(soft[k][1])} mm</td></tr>`).join('')+'</table>';
  const row=(l,b,a,u)=>`<tr><td>${l}</td><td class="v">${b==null?'–':f1(b)+u}</td><td class="v">${a==null?'–':f1(a)+u}</td></tr>`;
  const eB=k=>sd(P[k],P.Pn,P["Pog'"]),eA=k=>sd(aft(k),aft('Pn'),aft("Pog'"));
  h+='<h4>治療前 → 模擬</h4><table><tr><td></td><td class="v"><small>治療前</small></td><td class="v"><small>模擬</small></td></tr>'+row('上唇 對 E-line',eB('UL'),eA('UL'),' mm')+row('下唇 對 E-line',eB('LL'),eA('LL'),' mm');
  if(P.Cm&&P.Sn)h+=row('鼻唇角',ang(P.Cm,P.Sn,P.UL),ang(aft('Cm'),aft('Sn'),aft('UL')),'°');
  if(P["B'"])h+=row('頦唇角',ang(P.LL,P["B'"],P["Pog'"]),ang(aft('LL'),aft("B'"),aft("Pog'")),'°');
  res.innerHTML=h+'</table>';
  M.querySelector('#smNote').innerHTML='mm 換算：'+G.src+'<br>下顎、頦部依移動方向自動用「前移」或「後退」的比例。'+(side().guess?'<br>照片的側面輪廓只抓到下巴前面，下巴底下的線是估計的。':'');
  if(!quick)ratios()}
function ratios(){const box=M.querySelector('#smRat');box.innerHTML='<table>'+ROWS.map(([p,l,s,t])=>`<tr><td>${l}<br><small>${s}</small></td><td class="v"><input class="r" type="number" step="0.01" data-p="${p}" value="${getP(RAT,p)}" style="${t?'background:#fef3c7':''}"></td></tr>`).join('')+
  '</table><div style="margin-top:6px"><small>黃底＝暫定值（沒有東亞文獻），請用你找到的台大資料替換。</small> <button id="smRatDef">恢復預設</button></div>';
  box.querySelectorAll('input').forEach(x=>x.onchange=()=>{const v=parseFloat(x.value);if(isFinite(v)){setP(RAT,x.dataset.p,v);saveRat();update()}});
  box.querySelector('#smRatDef').onclick=()=>{if(confirm('比例全部恢復預設？')){RAT=clone(DEF);saveRat();update()}}}
function coverInk([x0,y0,x1,y1]){                      // 標註畫在平常的範圍外面時，存圖的範圍跟著放大
  const all=pen?pen.strokes.flatMap(k=>k.pts.map(p=>[p,k.width*2+(k.type==='angle'?90:16)*k.px])):[];
  all.forEach(([p,pad])=>{
    x0=Math.min(x0,p[0]-pad);
    y0=Math.min(y0,p[1]-pad);
    x1=Math.max(x1,p[0]+pad);
    y1=Math.max(y1,p[1]+pad);
  });
  return [Math.max(0,x0),Math.max(0,y0),Math.min(img.naturalWidth,x1),Math.min(img.naturalHeight,y1)];
}
// 存成圖片：左＝治療前、右＝模擬（照片變形＋輪廓線），存進病人資料夾
async function savePng(){const G=geo();if(!G)return;const P=G.P,ks=KEYS.filter(k=>P[k]);
  let x0=Math.max(0,Math.min(...ks.map(k=>P[k][0]))-1.1*G.L),x1=Math.min(img.naturalWidth,Math.max(...ks.map(k=>P[k][0]))+.45*G.L),y0=Math.max(0,(P["G'"]||P["Na'"]||P.Pn)[1]-.35*G.L),y1=Math.min(img.naturalHeight,P["Me'"][1]+.45*G.L);
  [x0,y0,x1,y1]=coverInk([x0,y0,x1,y1]);
  const ph=900,s=ph/(y1-y0),pw=Math.round((x1-x0)*s),c=document.createElement('canvas');c.width=pw*2+30;c.height=ph+90;const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);
  const ml=morph;[[0,0],[1,pw+30]].forEach(([t,ox])=>{g.save();g.beginPath();g.rect(ox,40,pw,ph);g.clip();morph=true;render(g,s,ox-x0*s,40-y0*s,t,{noHandles:true,fine:true});
    if(t)inkOn(g,s,ox-x0*s,40-y0*s,true);              // 標註畫在右邊的模擬結果上
    g.restore()});morph=ml;
  g.setTransform(1,0,0,1,0,0);g.fillStyle='#222';g.font='bold 24px sans-serif';g.fillText('治療前',10,30);g.fillText('模擬',pw+40,30);
  const {hard}=softHV(G),mv=HN.filter(n=>len(hard[n])>=0.05).map(n=>`${n} ${hard[n][0]>=0?'前':'後'}${f1(Math.abs(hard[n][0]))}${Math.abs(hard[n][1])>=0.05?(hard[n][1]>0?' 上':' 下')+f1(Math.abs(hard[n][1])):''} mm`).join('、');
  const word={U1:['唇傾','舌傾'],L1:['唇傾','舌傾'],Mn:['張開','閉合']},turned=Object.keys(SM.rot).filter(n=>Math.abs(SM.rot[n])>=.5).map(n=>`${n} ${word[n][SM.rot[n]>0?0:1]} ${f1(Math.abs(SM.rot[n]))}°`).join('、');
  g.font='16px sans-serif';g.fillStyle='#444';
  const note='　（依文獻平均比例模擬，僅供參考）',all=[mv,turned].filter(Boolean).join('、')||'沒有移動';
  const rows=g.measureText(all+note).width<c.width-20?[all+note]:[mv,turned+note].filter(Boolean);     // 太長就分成兩行
  rows.forEach((x,i)=>g.fillText(x,10,ph+(rows.length>1?62+i*20:70),c.width-20));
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
  if(f&&f.text)f.text().then(t=>{try{const d=JSON.parse(t);if(d.sim){Object.assign(SM,d.sim);fixRot(d.sim.rot);save()}}catch(x){}});return ol(e)}}
window.SimTool={open,state:SM,sidePts,fullSide,spread,lipCurl,smooth,chinUp,softHV:()=>{const G=geo();return G?softHV(G):null},ratios:()=>RAT,
  pen:{key:penKey,abort:()=>!!pen&&penOn&&pen.abort(),get on(){return penOn}}};
})();
