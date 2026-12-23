/* v7.1（2026-12-23）：每個角度可以旋轉照片（ST[角度].rot，單位度）。點位永遠存原始照片的位置，只有畫出來時才轉。
     格線固定在畫面上，永遠水平、垂直，不跟著照片轉、移動或縮放（要調水平就轉照片）。
   v7：下巴偏、OP 傾斜只要不是 0.0 就填入，並在該行後面帶入 mm／角度。
   v6：下巴偏 ≥1 mm、OP 傾斜 ≥1° 就填入（原本 1.5），提示訊息會顯示數值。
   v4：格線可以移動（✥ 拖格線 或 Shift＋拖曳）、旋轉、改格子大小、對齊臉中線。
 口外照分析（仿 Webceph Frontal / Soft-Tissue）：正面、微笑、側面三張照 → AI 自動定點 → 拖曳修正 → 算出數值 → 填入 Diagnosis summary 的口外部分。
   照片只在這台電腦上分析（送到本機工作站 127.0.0.1），不會上傳網路。
   座標：病人右側＝照片左邊（照片沒有左右翻轉）。 */
(function(){
// ---- 正常值（可以自己改）：'平均±範圍' 會用顏色標示（高於＝紅、低於＝綠、正常＝灰）；其他寫法只當參考 ----
const N={third:'1.0±0.1',lower:'2.0±0.3',fifth:'1.0±0.15',faceIdx:'1.3',gonZy:'0.7～0.8',chin:'0±2',cant:'0±2',mandDev:'0±2',goMe:'1.0±0.05',
  eU:'0±0.5',eL:'0±0.5',sU:'0±2',sL:'0±2',naso:'95±10',mento:'130±10',nasofr:'135±7',convex:'12±4',gummy:'0～2',mid:'0±1',op:'0±1.5',lipgap:'0～3'};
const VIEWS={
 front:{slot:'f1',name:'正面',pts:[['Tr','髮際線 Trichion（AI 只能估，請確認）'],["G'",'眉間 Glabella'],["Na'",'鼻根 Soft-tissue nasion'],['Sn','鼻下點 Subnasale'],['Sto_u','上唇下緣（中間）'],['Sto_l','下唇上緣（中間）'],["Me'",'頦下點 Menton'],
   ['Pu_R','右瞳孔（照片左邊）'],['Pu_L','左瞳孔'],['Ch_R','右嘴角'],['Ch_L','左嘴角'],['Fa_R','右臉外緣（眼睛高度）'],['Ex_R','右外眼角'],['En_R','右內眼角'],['En_L','左內眼角'],['Ex_L','左外眼角'],['Fa_L','左臉外緣'],
   ['Zy_R','右顴骨最寬處'],['Zy_L','左顴骨最寬處'],['Go_R','右下顎角'],['Go_L','左下顎角']]},
 smile:{slot:'f2',name:'微笑',pts:[['Pu_R','右瞳孔（照片左邊）'],['Pu_L','左瞳孔'],["Na'",'鼻根'],['Sto_u','上唇下緣（中間）'],['UMid','上門牙中線'],['LMid','下門牙中線（看得到才點）'],['UGm','上門牙牙齦邊緣（看得到牙齦才點）'],['OP_R','咬合平面線 右端（拖曳＝旋轉）'],['OP_L','咬合平面線 左端（拖曳＝旋轉）']],opt:['UMid','LMid','UGm','OP_R','OP_L']},
 side:{slot:'f4',name:'側面',pts:[["G'",'眉間 Glabella'],["Na'",'鼻根 Soft-tissue nasion'],['Pn','鼻尖 Pronasale'],['Cm','鼻小柱 Columella'],['Sn','鼻下點 Subnasale'],["A'",'上唇最凹 Soft-tissue A'],['UL','上唇最凸 Labrale sup.'],['Stms','上下唇交界 Stomion'],['LL','下唇最凸 Labrale inf.'],["B'",'下唇下最凹 Soft-tissue B'],["Pog'",'頦部最凸 Soft-tissue Pog'],["Me'",'頦下點 Menton']]}};
const C1='rgba(255,255,255,.7)',C2='rgba(125,211,252,.9)';   // 線只用兩種顏色：白＝參考線、淡藍＝量測線
const MASKS={front:[{id:'asym',name:'不對稱',pts:['Pu_R','Pu_L',"Na'",'Ch_R','Ch_L','Zy_R','Go_R','Zy_L','Go_L',"Me'"],groups:['不對稱']},
 {id:'vert',name:'垂直比例',pts:['Pu_R','Pu_L','Tr',"G'",'Sn','Sto_u','Sto_l',"Me'"],groups:['垂直比例（中 1/3＝1）','嘴唇']},
 {id:'trans',name:'橫向五等分',pts:['Pu_R','Pu_L','Fa_R','Ex_R','En_R','En_L','Ex_L','Fa_L','Zy_R','Zy_L','Go_R','Go_L'],groups:['橫向五等分（中間＝1）','臉型比例']},
 {id:'raw',name:'原圖',pts:[],groups:[]}],
 side:[{id:'eline',name:'E-line',pts:['Pn','Cm','Sn','UL','LL',"Pog'"],groups:['E-line（鼻尖–頦部）','S-line（鼻小柱–頦部）']},
  {id:'angle',name:'角度',pts:["G'","Na'",'Pn','Cm','Sn',"A'",'UL','Stms','LL',"B'","Pog'","Me'"],groups:['角度']},
  {id:'raw',name:'原圖',pts:[],groups:[]}]};
const MKS={front:'asym',side:'eline'};const MASK=()=>MASKS[V]?MASKS[V].find(m=>m.id===MKS[V]):null;
const ST={front:{pts:{}},smile:{pts:{}},side:{pts:{},profile:[],face:'right'},ipd:null};
const LS=()=>(typeof LS_KEY!=='undefined'?LS_KEY:'dx')+'::face';
try{const s=JSON.parse(localStorage.getItem(LS()));if(s)Object.assign(ST,s)}catch(e){}
const save=()=>{try{localStorage.setItem(LS(),JSON.stringify(ST))}catch(e){}};
// ---- 幾何 ----
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1]],dot=(a,b)=>a[0]*b[0]+a[1]*b[1],len=a=>Math.hypot(a[0],a[1]),dist=(a,b)=>len(sub(a,b)),unit=a=>{const l=len(a)||1;return [a[0]/l,a[1]/l]};
const deg=r=>r*180/Math.PI,ang=(a,b,c)=>{const u=sub(a,b),v=sub(c,b);return deg(Math.acos(Math.max(-1,Math.min(1,dot(u,v)/(len(u)*len(v)||1)))))};
const r1=x=>x==null||!isFinite(x)?null:Math.round(x*10)/10,r2=x=>x==null||!isFinite(x)?null:Math.round(x*100)/100;
function age(){const a=parseFloat((document.getElementById('f_age')||{}).value);return isNaN(a)?null:a}
function sex(){const s=(document.getElementById('f_sex')||{}).value;return s==='♀'?'F':s==='♂'?'M':null}
function ipdAuto(){const a=age(),s=sex();const T=[[6,50],[9,54],[12,57],[15,60],[18,s==='F'?61:63]];if(a==null)return s==='F'?61:62;
  if(a<=6)return 50;for(let i=1;i<T.length;i++)if(a<=T[i][0]){const [x0,y0]=T[i-1],[x1,y1]=T[i];return Math.round((y0+(y1-y0)*(a-x0)/(x1-x0))*10)/10}return T[4][1]}
const IPD=()=>ST.ipd||ipdAuto();
// 正面座標系：瞳孔連線＝水平參考線；過鼻根、垂直於它＝臉部中線。lat＞0＝照片右邊＝病人左側
function frame(P){if(!P.Pu_R||!P.Pu_L)return null;const h=unit(sub(P.Pu_L,P.Pu_R)),v=[-h[1],h[0]],O=P["Na'"]||[(P.Pu_R[0]+P.Pu_L[0])/2,(P.Pu_R[1]+P.Pu_L[1])/2];
  const k=IPD()/dist(P.Pu_R,P.Pu_L);return {h,v,O,k,lat:p=>dot(sub(p,O),h),ver:p=>dot(sub(p,O),v)}}
// 側面 mm 換算：先用 Ceph 片上點好的鼻尖–頦部長度；沒有就借正面照比例；再沒有就粗估
function sideScale(P){if(!P.Pn||!P["Pog'"])return null;const d=dist(P.Pn,P["Pog'"]);
  const C=window.CephTool&&window.CephTool.state;if(C&&C.pts&&C.pts['鼻尖']&&C.pts['下巴凸點']&&C.pts['點1']&&C.pts['點2']&&C.mm){const mm=dist(C.pts['鼻尖'],C.pts['下巴凸點'])/dist(C.pts['點1'],C.pts['點2'])*C.mm;return {k:mm/d,src:'用 Ceph 片上的鼻尖–頦部長度換算'}}
  const F=frame(ST.front.pts);if(F&&ST.front.size&&ST.side.size&&ST.front.size[0]===ST.side.size[0]&&ST.front.size[1]===ST.side.size[1])return {k:F.k,src:'估計：借用正面照的比例（同一台相機、同樣大小）'};
  return {k:62/d,src:'粗估：假設鼻尖–頦部約 62 mm（Ceph 點好鼻尖、下巴凸點後會自動改用 Ceph 換算）'}}
// ---- 計算 ----
// 瞳孔線和水平的夾角：照片轉過的話，用轉過之後的水平（其他數值都是點和點之間的關係，不受旋轉影響）
const pupilTilt=P=>deg(Math.atan2(P.Pu_L[1]-P.Pu_R[1],P.Pu_L[0]-P.Pu_R[0]))+rotOf('front');
function calc(view){const P=ST[view].pts,R=[],ok=k=>k.every(x=>P[x]);const row=(g,l,v,u,n,extra)=>R.push({g,l,v,u,n,extra});
  if(view==='front'){const F=frame(P);if(!F)return {R,miss:'需要兩眼瞳孔'};const G1='垂直比例（中 1/3＝1）';
    if(ok(['Tr',"G'",'Sn',"Me'"])){const a=F.ver(P["G'"])-F.ver(P.Tr),b=F.ver(P.Sn)-F.ver(P["G'"]),c=F.ver(P["Me'"])-F.ver(P.Sn);
      row(G1,'上 1/3',r1(a/b),'',N.third);row(G1,'中 1/3',1,'',N.third);row(G1,'下 1/3',r1(c/b),'',N.third);R.vert=[r1(a/b),1,r1(c/b)]}
    if(ok(['Sn','Sto_u','Sto_l',"Me'"])){const st=(F.ver(P.Sto_u)+F.ver(P.Sto_l))/2,a=st-F.ver(P.Sn),b=F.ver(P["Me'"])-st;row(G1,'下臉 上唇＝1：下唇＋頦',r1(b/a),'',N.lower)}
    if(ok(['Sto_u','Sto_l'])){const g=Math.max(0,F.ver(P.Sto_l)-F.ver(P.Sto_u))*F.k;row('嘴唇','上下唇間隙',r1(g),'mm',N.lipgap);R.gap=r1(g)}
    if(P["Me'"]){const d=F.lat(P["Me'"])*F.k;row('不對稱','下巴偏移',r1(Math.abs(d)),'mm',N.chin,Math.abs(d)<0.05?'':d>0?'往左':'往右');R.chin=d;
      R.mandDev=deg(Math.atan2(F.lat(P["Me'"]),F.ver(P["Me'"])));row('不對稱','下顎偏斜角',r1(Math.abs(R.mandDev)),'°',N.mandDev,d>0?'往左':'往右')}
    {const t=pupilTilt(P);row('不對稱','瞳孔線傾斜（跟照片水平比）',r1(Math.abs(t)),'°','',Math.abs(t)<0.05?'':t>0?'右高':'左高')}
    if(ok(['Ch_R','Ch_L'])){const d=sub(P.Ch_L,P.Ch_R),t=deg(Math.atan2(-dot(d,F.v),dot(d,F.h)));row('不對稱','嘴角線傾斜（跟瞳孔線比）',r1(Math.abs(t)),'°',N.cant,Math.abs(t)<0.05?'':t>0?'左高':'右高');R.cant=t}
    if(ok(['Go_R','Go_L',"Me'"])){const a=dist(P.Go_R,P["Me'"]),b=dist(P.Go_L,P["Me'"]);row('不對稱','下顎下緣長 右÷左',r1(a/b),'',N.goMe);R.goMe=a/b;R.goMeD=(a-b)*F.k}
    if(ok(['Zy_R','Zy_L','Go_R','Go_L',"Me'"])){row('不對稱','下顎角 右',r1(ang(P.Zy_R,P.Go_R,P["Me'"])),'°','');row('不對稱','下顎角 左',r1(ang(P.Zy_L,P.Go_L,P["Me'"])),'°','')}
    if(ok(['Fa_R','Ex_R','En_R','En_L','Ex_L','Fa_L'])){const x=k=>F.lat(P[k]),m=x('En_L')-x('En_R');
      [['右外 1/5','Fa_R','Ex_R'],['右眼','Ex_R','En_R'],['中間','En_R','En_L'],['左眼','En_L','Ex_L'],['左外 1/5','Ex_L','Fa_L']].forEach(([l,a,b])=>row('橫向五等分（中間＝1）',l,r1((x(b)-x(a))/m),'',N.fifth))}
    if(ok(['Tr',"Me'",'Zy_R','Zy_L']))row('臉型比例','臉高÷臉寬（Tr–Me′÷顴骨寬）',r2(dist(P.Tr,P["Me'"])/dist(P.Zy_R,P.Zy_L)),'',N.faceIdx);
    if(ok(['Go_R','Go_L','Zy_R','Zy_L']))row('臉型比例','下顎角寬÷顴骨寬',r2(dist(P.Go_R,P.Go_L)/dist(P.Zy_R,P.Zy_L)),'',N.gonZy);
    R.note=`mm 換算：假設瞳距 ${IPD()} mm`+(ST.ipd?'（手動）':'（依年齡、性別估計）');return {R}}
  if(view==='smile'){const F=frame(P);if(!F)return {R,miss:'需要兩眼瞳孔'};
    const md=(k,l,key)=>{if(!P[k])return;const d=F.lat(P[k])*F.k;row('中線（對臉部中線）',l,r1(Math.abs(d)),'mm',N.mid,Math.abs(d)<0.05?'':d>0?'偏左':'偏右');R[key]=d};
    md('UMid','上門牙中線','um');md('LMid','下門牙中線','lm');
    if(P.Sto_u&&P.UGm){const g=(F.ver(P.UGm)-F.ver(P.Sto_u))*F.k;row('笑齦','露出牙齦',r1(Math.max(0,g)),'mm',N.gummy);R.gummy=g}
    if(P.OP_R&&P.OP_L){const d=sub(P.OP_L,P.OP_R),t=deg(Math.atan2(-dot(d,F.v),dot(d,F.h)));row('咬合平面（對瞳孔線）','傾斜',r1(Math.abs(t)),'°',N.op,Math.abs(t)<0.05?'':t>0?'右低':'左低');R.op=t}
    if(!R.length)return {R,miss:'請自己點上門牙中線（還有看得到的下門牙中線、牙齦邊緣、壓舌板兩端）'};
    R.note=`mm 換算：假設瞳距 ${IPD()} mm`;return {R}}
  // 側面
  const S=sideScale(P);if(!S)return {R,miss:'需要鼻尖和頦部'};const dir=ST.side.face==='left'?-1:1;
  const sd=(p,a,b)=>{const d=unit(sub(b,a));let n=[d[1],-d[0]];if(n[0]*dir<0)n=[-n[0],-n[1]];return dot(sub(p,a),n)*S.k};   // 正＝在線的前面
  if(ok(['Pn',"Pog'",'UL','LL'])){R.eU=sd(P.UL,P.Pn,P["Pog'"]);R.eL=sd(P.LL,P.Pn,P["Pog'"]);row('E-line（鼻尖–頦部）','上唇',r1(R.eU),'mm',N.eU);row('E-line（鼻尖–頦部）','下唇',r1(R.eL),'mm',N.eL)}
  if(ok(['Cm',"Pog'",'UL','LL'])){row('S-line（鼻小柱–頦部）','上唇',r1(sd(P.UL,P.Cm,P["Pog'"])),'mm',N.sU);row('S-line（鼻小柱–頦部）','下唇',r1(sd(P.LL,P.Cm,P["Pog'"])),'mm',N.sL)}
  if(ok(['Cm','Sn','UL'])){R.naso=ang(P.Cm,P.Sn,P.UL);row('角度','鼻唇角',r1(R.naso),'°',N.naso)}
  if(ok(['LL',"B'","Pog'"])){R.mento=ang(P.LL,P["B'"],P["Pog'"]);row('角度','頦唇角',r1(R.mento),'°',N.mento)}
  if(ok(["G'","Na'",'Pn']))row('角度','鼻額角',r1(ang(P["G'"],P["Na'"],P.Pn)),'°',N.nasofr);
  if(ok(["G'",'Sn',"Pog'"])){const t=ang(P["G'"],P.Sn,P["Pog'"]),front=sd(P.Sn,P["G'"],P["Pog'"])>0;R.convex=front?180-t:t-180;row('角度','臉部凸度（G′–Sn–Pog′）',r1(R.convex),'°',N.convex)}
  R.note='mm 換算：'+S.src;return {R}}
function range(n){const m=/^(-?[\d.]+)±([\d.]+)$/.exec(n||'');return m?[+m[1]-+m[2],+m[1]+ +m[2]]:null}
function color(v,n){const r=range(n);if(v==null||!r)return '#6b7280';return v>r[1]?'#dc2626':v<r[0]?'#16a34a':'#6b7280'}
// ---- 畫面 ----
let M=null,img=null,cv,cx,view={s:1,x:0,y:0},FIT=1,cur=0,V='front',bright=100,contrast=100,grid=false,mag,mx,mouse=null;const HIST=[];
const PTS=()=>{const m=MASK();return m?VIEWS[V].pts.filter(([k])=>m.pts.includes(k)):VIEWS[V].pts},SP=()=>ST[V].pts,lab=k=>k.replace('_R',' R').replace('_L',' L');
const snap=()=>{HIST.push({V,pts:JSON.parse(JSON.stringify(SP())),cur});if(HIST.length>200)HIST.shift()};
function undo(){const h=HIST[HIST.length-1];if(!h)return;if(h.V!==V)return setView(h.V);HIST.pop();ST[V].pts=h.pts;cur=h.cur;save();panel();draw()}
function css(){if(document.getElementById('faceToolCss'))return;const st=document.createElement('style');st.id='faceToolCss';st.textContent=`#faceTool{position:fixed;inset:0;z-index:300;background:#111827;display:flex;color:#e5e7eb;font-size:13px}
 #faceTool .cv{flex:1;position:relative;overflow:hidden;cursor:crosshair}#faceTool .cv canvas{position:absolute;inset:0}
 #faceTool .side{width:440px;background:#1f2933;display:flex;flex-direction:column;border-left:1px solid #374151}
 #faceTool .hd{padding:10px 14px;display:flex;gap:6px;align-items:center;border-bottom:1px solid #374151}#faceTool .hd b{font-size:16px;flex:1}
 #faceTool button{background:#3b4a57;color:#fff;border:0;border-radius:6px;padding:6px 10px;cursor:pointer;font-family:inherit;font-size:13px}#faceTool button.p{background:#2f6f8f}#faceTool button.on{background:#c8a24a;color:#111}
 #faceTool .sc{overflow:auto;flex:1;padding:8px 14px}#faceTool .pt{display:flex;gap:6px;padding:3px 6px;border-radius:5px;cursor:pointer;align-items:center}#faceTool .pt.on{background:#2f6f8f}
 #faceTool .pt i{width:9px;height:9px;border-radius:50%;background:#6b7280;display:inline-block;flex:none}#faceTool .pt.ok i{background:#22c55e}#faceTool .pt small{color:#9ca3af;margin-left:auto;text-align:right}
 #faceTool table{width:100%;border-collapse:collapse;margin-top:4px}#faceTool td{padding:2px 4px;border-bottom:1px solid #374151}#faceTool td.v{text-align:right;font-weight:600;font-variant-numeric:tabular-nums;white-space:nowrap}
 #faceTool h4{margin:10px 0 2px;color:#93c5fd;font-size:13px}#faceTool .tip{background:#0b1220;border-radius:6px;padding:8px 10px;margin:8px 0;color:#d1d5db;line-height:1.6}
 #faceTool input[type=range]{width:110px;vertical-align:middle}#faceTool input[type=number]{width:60px}#faceTool .tabs{display:flex;gap:4px;padding:8px 14px 0}#faceTool .tabs button{flex:1}
 #faceTool .rot {
   position: absolute;
   left: 50%;
   bottom: 12px;
   display: flex;
   align-items: center;
   gap: 6px;
   padding: 7px 12px;
   transform: translateX(-50%);
   border: 1px solid rgba(217, 189, 124, .22);
   border-radius: 12px;
   background: rgba(21, 19, 16, .82);
   -webkit-backdrop-filter: blur(12px);
   backdrop-filter: blur(12px);
   color: #f0ebe1;
   white-space: nowrap;
 }
 #faceTool .rot b {
   color: #d9bd7c;
   font-weight: 600;
 }
 #faceTool .rot input[type=range] {
   width: 170px;
   accent-color: #d9bd7c;
 }
 #faceTool .rot input[type=number] {
   width: 62px;
   padding: 4px;
   border: 1px solid rgba(217, 189, 124, .3);
   border-radius: 5px;
   background: #24201a;
   color: #f0ebe1;
   color-scheme: dark;
   font-family: inherit;
   text-align: right;
 }`;document.head.appendChild(st)}
function open(v){css();if(!M){M=document.createElement('div');M.id='faceTool';document.body.appendChild(M);
  M.innerHTML=`<div class="cv"><canvas></canvas><div style="position:absolute;left:10px;top:10px;display:flex;gap:4px"><button id="ftZi" title="放大">＋</button><button id="ftZo" title="縮小">－</button><button id="ftZf">整張</button><button id="ftGrid" title="固定在畫面上的水平、垂直格線">格線</button><span id="ftGridOpt" style="display:none;position:absolute;left:0;top:40px;gap:4px;align-items:center;white-space:nowrap"><button id="ftGMove" title="打開後：拖曳畫面＝移動格線（照片不動）。沒打開時按住 Shift 拖曳也可以移動格線">✥ 拖格線</button><button id="ftGLess" title="格子變大">格 −</button><button id="ftGMore" title="格子變小">格 ＋</button><button id="ftGMid" title="中心十字移到軟組織臉中線（用 AI 點）">對齊臉中線</button><button id="ftGReset">重設</button></span></div><div id="ftMasks" style="position:absolute;left:50%;top:10px;transform:translateX(-50%);display:flex;gap:4px"></div>
   <div class="rot" title="轉照片，點和線會一起轉；數值和存檔的點位不變">
    <b>旋轉</b>
    <button id="ftRl" title="逆時針轉 0.5°">↺</button>
    <input type="range" id="ftRot" min="-15" max="15" step="0.1" value="0" title="照片旋轉角度（−15～＋15）">
    <button id="ftRr" title="順時針轉 0.5°">↻</button>
    <input type="number" id="ftRotV" min="-15" max="15" step="0.1" value="0" title="照片旋轉角度（−15～＋15）"><span>°</span>
    <button id="ftR0">歸零</button>
   </div></div>
  <div class="side"><div class="hd"><b>口外照分析</b><button class="p" id="ftFill">填入 Diagnosis</button><button id="ftClose">關閉</button></div>
  <div class="tabs">${Object.entries(VIEWS).map(([k,x])=>`<button data-v="${k}">${x.name}</button>`).join('')}</div>
  <div class="sc"><canvas id="ftMag" width="350" height="200" style="width:100%;border-radius:6px;background:#000;display:block;margin-top:6px"></canvas><div class="tip" id="ftTip"></div>
  <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center"><button class="p" id="ftAI">🤖 AI 自動定點</button><span id="ftAIs" style="color:#9ca3af"></span></div>
  <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px"><button id="ftPrev">◀ 上一點</button><button id="ftNext">下一點 ▶</button><button id="ftDel">刪除這點</button><button id="ftUndo">復原</button></div>
  <div style="margin-top:6px">亮度 <input type="range" id="ftB" min="40" max="200" value="100"> 對比 <input type="range" id="ftC" min="40" max="250" value="100"></div>
  <div id="ftIpd" style="margin-top:6px"></div><div id="ftRes"></div><div id="ftList" style="margin-top:8px"></div></div></div>`;
  cv=M.querySelector('canvas');cx=cv.getContext('2d');mag=M.querySelector('#ftMag');mx=mag.getContext('2d');
  M.querySelector('#ftClose').onclick=()=>{M.style.display='none'};M.querySelector('#ftFill').onclick=fill;M.querySelector('#ftAI').onclick=()=>ai(true);
  M.querySelectorAll('.tabs button').forEach(b=>b.onclick=()=>setView(b.dataset.v));
  M.querySelector('#ftB').oninput=e=>{bright=+e.target.value;draw()};M.querySelector('#ftC').oninput=e=>{contrast=+e.target.value;draw()};
  M.querySelector('#ftZi').onclick=()=>zoomAt(cv.width/2,cv.height/2,1.4);M.querySelector('#ftZo').onclick=()=>zoomAt(cv.width/2,cv.height/2,1/1.4);M.querySelector('#ftZf').onclick=()=>{fit();draw()};
  M.querySelector('#ftGrid').onclick=e=>{grid=!grid;e.target.classList.toggle('on',grid);M.querySelector('#ftGridOpt').style.display=grid?'inline-flex':'none';if(!grid){G.move=false;M.querySelector('#ftGMove').classList.remove('on');cv.style.cursor=''}draw()};
  M.querySelector('#ftGMove').onclick=e=>{G.move=!G.move;e.target.classList.toggle('on',G.move);cv.style.cursor=G.move?'move':''};
  M.querySelector('#ftRl').onclick=()=>setRot(rotOf()-.5);
  M.querySelector('#ftRr').onclick=()=>setRot(rotOf()+.5);
  M.querySelector('#ftR0').onclick=()=>setRot(0);
  M.querySelector('#ftRot').oninput=e=>setRot(+e.target.value);
  M.querySelector('#ftRotV').onchange=e=>setRot(parseFloat(e.target.value));
  M.querySelector('#ftGLess').onclick=()=>{G.n=Math.max(4,G.n-2);draw()};M.querySelector('#ftGMore').onclick=()=>{G.n=Math.min(40,G.n+2);draw()};
  M.querySelector('#ftGReset').onclick=()=>{G.dx=0;G.dy=0;G.n=12;draw()};
  M.querySelector('#ftGMid').onclick=()=>{const F=frame(SP());if(!F||!img)return alert('要先有 AI 點（瞳孔、鼻、下巴…）才能找臉中線');
    const o=toCv(F.O);
    G.dx=o[0]-cv.width/2;
    G.dy=o[1]-cv.height/2;
    draw()};
  M.querySelector('#ftPrev').onclick=()=>{if(!PTS().length)return;cur=(cur+PTS().length-1)%PTS().length;panel();draw()};M.querySelector('#ftNext').onclick=()=>{if(!PTS().length)return;cur=(cur+1)%PTS().length;panel();draw()};
  M.querySelector('#ftDel').onclick=()=>{if(!PTS()[cur])return;const k=PTS()[cur][0];if(SP()[k]){snap();delete SP()[k];save();panel();draw()}};M.querySelector('#ftUndo').onclick=undo;
  bind();window.addEventListener('resize',()=>{if(M.style.display!='none'){fit(true);draw()}})}
  M.style.display='flex';setView(v||V)}
function masksBar(){const b=M.querySelector('#ftMasks');b.innerHTML=MASKS[V]?MASKS[V].map(m=>`<button data-m="${m.id}" class="${m.id===MKS[V]?'on':''}">${m.name}</button>`).join(''):'';
  b.querySelectorAll('button').forEach(x=>x.onclick=()=>{MKS[V]=x.dataset.m;cur=Math.max(0,PTS().findIndex(([k])=>!SP()[k]));masksBar();panel();draw()})}
function setView(v){V=v;masksBar();M.querySelectorAll('.tabs button').forEach(b=>b.classList.toggle('on',b.dataset.v===v));const src=(typeof images!=='undefined'&&images[VIEWS[v].slot])||'';
  cur=Math.max(0,PTS().findIndex(([k])=>!SP()[k]));if(cur>=PTS().length)cur=0;M.querySelector('#ftAIs').textContent='';
  if(src){img=new Image();img.onload=()=>{if(V!==v)return;ST[V].size=[img.naturalWidth,img.naturalHeight];fit();draw();if(!Object.keys(SP()).length)ai(false)};img.onerror=()=>draw();img.src=src}else{img=null;fit();draw()}
  panel()}
function fit(keep){const r=cv.parentNode.getBoundingClientRect();cv.width=r.width;cv.height=r.height;if(keep||!img||!img.naturalWidth)return;
  const s=Math.min(r.width/img.naturalWidth,r.height/img.naturalHeight);FIT=s;view={s,x:(r.width-img.naturalWidth*s)/2,y:(r.height-img.naturalHeight*s)/2}}
// ---- 旋轉照片：點位存的是原始照片的位置，只有顯示和滑鼠換算時才轉 ----
const MAXROT=15;
const rotOf=v=>{                                      // 舊病例沒有這個欄位＝0
  const d=parseFloat(ST[v||V].rot);
  return isFinite(d)?Math.max(-MAXROT,Math.min(MAXROT,d)):0;
};
function spin(p,d){                                   // 繞著照片中心轉 d 度
  if(!d||!img)return p;
  const a=d*Math.PI/180,c=Math.cos(a),k=Math.sin(a);
  const ox=img.naturalWidth/2,oy=img.naturalHeight/2,x=p[0]-ox,y=p[1]-oy;
  return [ox+x*c-y*k,oy+x*k+y*c];
}
function place(c,sc,ox,oy){                           // 之後用照片座標畫的東西（照片、點、線）全部一起轉
  c.setTransform(sc,0,0,sc,ox,oy);
  const d=rotOf();
  if(!d||!img)return;
  const mx_=img.naturalWidth/2,my_=img.naturalHeight/2;
  c.translate(mx_,my_);
  c.rotate(d*Math.PI/180);
  c.translate(-mx_,-my_);
}
function upright(c,p,write){                          // 文字不跟著歪：繞著自己的位置轉回水平
  const d=rotOf();
  if(!d)return write(p[0],p[1]);
  c.save();
  c.translate(p[0],p[1]);
  c.rotate(-d*Math.PI/180);
  write(0,0);
  c.restore();
}
function setRot(d){
  ST[V].rot=isFinite(d)?Math.max(-MAXROT,Math.min(MAXROT,Math.round(d*10)/10)):rotOf();
  save();
  panel();
  draw();
}
function showRot(){
  M.querySelector('#ftRot').value=rotOf();
  M.querySelector('#ftRotV').value=rotOf().toFixed(1);
}
const flat=(px,py)=>[(px-view.x)/view.s,(py-view.y)/view.s];        // 畫面位置 → 轉過之後的照片
const toImg=(px,py)=>spin(flat(px,py),-rotOf());                    // 畫面位置 → 原始照片
const toCv=p=>{                                                     // 原始照片 → 畫面位置
  const q=spin(p,rotOf());
  return [q[0]*view.s+view.x,q[1]*view.s+view.y];
};
function zoomAt(px,py,f){const [ix,iy]=flat(px,py);view.s=Math.max(FIT*0.8,Math.min(FIT*10,view.s*f));view.x=px-ix*view.s;view.y=py-iy*view.s;draw()}
async function ai(ask){const src=img&&img.src;if(!src)return alert('這個角度還沒有照片。請先在「① 病例入口」放入'+VIEWS[V].name+'照。');
  if(ask&&Object.keys(SP()).length&&!confirm('AI 會取代目前的點（可以按「復原」回來）。要繼續嗎？'))return;
  const s=M.querySelector('#ftAIs'),v0=V;s.textContent='AI 定點中…';
  try{const blob=await (await fetch(src)).blob();const r=await (await fetch('/api/face/auto?view='+(V==='side'?'side':'front'),{method:'POST',body:blob})).json();
    if(r.error)throw new Error(r.error);if(V!==v0)return;snap();const P={};VIEWS[V].pts.forEach(([k])=>{if(r.pts[k]&&!(VIEWS[V].opt||[]).includes(k))P[k]=r.pts[k]});
    if(V==='smile'&&r.pts.Pu_R&&r.pts.Pu_L&&r.pts.Sto_u&&r.pts.Ch_R&&r.pts.Ch_L){const F=frame(P),y=r.pts.Sto_u,lr=F.lat(r.pts.Ch_R)-F.lat(y),ll=F.lat(r.pts.Ch_L)-F.lat(y),dy=(F.ver(r.pts.Ch_R)+F.ver(r.pts.Ch_L))/2-F.ver(y);
      const at=(a)=>[y[0]+F.h[0]*a+F.v[0]*dy,y[1]+F.h[1]*a+F.v[1]*dy];P.OP_R=at(lr);P.OP_L=at(ll)}
    ST[V].pts=P;if(V==='side'){ST.side.profile=r.profile||[];ST.side.face=r.face||'right'}save();cur=Math.max(0,PTS().findIndex(([k])=>!P[k]));panel();draw();
    s.textContent='AI 已點好，請逐點檢查、拖曳修正'+(V==='smile'?'；門牙中線、牙齦請自己點；咬合平面線拖兩端可以旋轉、拖中間圓圈可以移動':'')}catch(e){s.textContent='AI 定點失敗：'+e.message}}
function draw(){if(!cx)return;cx.setTransform(1,0,0,1,0,0);cx.fillStyle='#000';cx.fillRect(0,0,cv.width,cv.height);
  if(img&&img.naturalWidth){cx.filter=`brightness(${bright}%) contrast(${contrast}%)`;place(cx,view.s,view.x,view.y);cx.drawImage(img,0,0);cx.filter='none';
    if(grid)drawGrid()}
  else{cx.setTransform(1,0,0,1,0,0);cx.fillStyle='#9ca3af';cx.font='16px sans-serif';cx.fillText('這個角度還沒有照片（請先在「① 病例入口」放入）',30,50);return}
  try{overlay(cx,view.s,view.x,view.y)}catch(e){console.warn(e)}drawMag()}
// 格線：固定在畫面上，永遠水平、垂直；中間的十字比較亮。可以移動、改格子大小
const G={dx:0,dy:0,n:12,move:false};
function drawGrid(){
  const w=cv.width,h=cv.height,step=Math.max(8,Math.min(w,h)/G.n);
  const mid=(size,d)=>Math.round(size/2+d)+.5;        // 對到像素，1px 的線才不會糊
  const x0=mid(w,G.dx),y0=mid(h,G.dy);
  const lines=(from,size)=>{
    const out=[];
    for(let k=Math.ceil(-from/step);from+k*step<=size;k++)if(k)out.push(Math.round(from+k*step-.5)+.5);
    return out;
  };
  const rule=(xs,ys,color)=>{
    cx.strokeStyle=color;
    cx.beginPath();
    xs.forEach(x=>{
      cx.moveTo(x,0);
      cx.lineTo(x,h);
    });
    ys.forEach(y=>{
      cx.moveTo(0,y);
      cx.lineTo(w,y);
    });
    cx.stroke();
  };
  cx.save();
  cx.setTransform(1,0,0,1,0,0);
  cx.lineWidth=1;
  rule(lines(x0,w),lines(y0,h),'rgba(146,98,20,.82)');
  cx.lineWidth=2;
  rule([x0],[y0],'rgba(168,114,24,1)');
  cx.restore();
}
function overlay(c,sc,ox,oy){place(c,sc,ox,oy);const P=SP(),lw=2/sc,W=img&&img.naturalWidth?Math.max(img.naturalWidth,img.naturalHeight):3000;
  const L=(a,b,col,ext,dash)=>{if(!a||!b)return;c.strokeStyle=col;c.lineWidth=lw;c.setLineDash(dash?[8/sc,6/sc]:[]);let p=a,q=b;if(ext){const d=unit(sub(b,a));p=[a[0]-d[0]*ext,a[1]-d[1]*ext];q=[b[0]+d[0]*ext,b[1]+d[1]*ext]}c.beginPath();c.moveTo(...p);c.lineTo(...q);c.stroke();c.setLineDash([])};
  const mk=MASK();if(mk&&mk.id==='raw')return;
  if(V!=='side'){const F=frame(P);if(F){const O=F.O;if(!mk||mk.id==='asym'){L([O[0]-F.v[0]*W,O[1]-F.v[1]*W],[O[0]+F.v[0]*W,O[1]+F.v[1]*W],C1);L(P.Pu_R,P.Pu_L,C1,W)}
      const hl=(p,col)=>{if(p)L([p[0]-F.h[0]*W*.18,p[1]-F.h[1]*W*.18],[p[0]+F.h[0]*W*.18,p[1]+F.h[1]*W*.18],col,0,1)},vl=(p,col,s)=>{if(p)L([p[0]-F.v[0]*W*s,p[1]-F.v[1]*W*s],[p[0]+F.v[0]*W*s,p[1]+F.v[1]*W*s],col)};
      if(V==='front')drawFront(c,sc,P,F,L,hl,vl,W);
      else{vl(P.UMid,C2,.04);vl(P.LMid,C2,.04);hl(P.Sto_u,C2);hl(P.UGm,C2);L(P.OP_R,P.OP_L,C2,W*.03);
        if(P.OP_R&&P.OP_L){const m_=[(P.OP_R[0]+P.OP_L[0])/2,(P.OP_R[1]+P.OP_L[1])/2];c.strokeStyle=C2;c.lineWidth=1.5/sc;c.beginPath();c.arc(m_[0],m_[1],7/sc,0,7);c.stroke();
          const d=sub(P.OP_L,P.OP_R),t=deg(Math.atan2(-dot(d,F.v),dot(d,F.h)));tx(c,sc,[P.OP_L[0]+W*.035,P.OP_L[1]],'OP '+Math.abs(t).toFixed(1)+'°'+(Math.abs(t)>=0.05?(t>0?' 右低':' 左低'):''),tcol(Math.abs(t),N.op))}}}}
  else{const pr=ST.side.profile;if(pr&&pr.length>1){c.strokeStyle='rgba(255,255,255,.45)';c.lineWidth=lw;c.beginPath();c.moveTo(...pr[0]);pr.forEach(p=>c.lineTo(...p));c.stroke()}
    const S=sideScale(P),dir=ST.side.face==='left'?-1:1,off=(p,dx,dy)=>[p[0]+dir*W*dx,p[1]+W*dy],R_=calc('side').R,val=l=>{const x=R_.find(r=>r.l===l);return x?x.v:null};
    if(mk&&mk.id==='eline'){L(P.Pn,P["Pog'"],C2,W*.06);L(P.Cm,P["Pog'"],C1,W*.06,1);
      if(R_.eU!=null&&P.UL)tx(c,sc,off(P.UL,.02,0),(R_.eU>0?'+':'')+R_.eU.toFixed(1)+' mm',tcol(R_.eU,N.eU));
      if(R_.eL!=null&&P.LL)tx(c,sc,off(P.LL,.02,.01),(R_.eL>0?'+':'')+R_.eL.toFixed(1)+' mm',tcol(R_.eL,N.eL));
      if(P["Pog'"])tx(c,sc,off(P["Pog'"],.02,.03),'實線 E-line／虛線 S-line','rgba(255,255,255,.8)')}
    if(mk&&mk.id==='angle'){L(P.Cm,P.Sn,C2);L(P.Sn,P.UL,C2);L(P.LL,P["B'"],C2);L(P["B'"],P["Pog'"],C2);L(P["G'"],P["Na'"],C2);L(P["Na'"],P.Pn,C2);L(P["G'"],P.Sn,C1,0,1);L(P.Sn,P["Pog'"],C1,0,1);
      const lb=(p,l,n,dx,dy)=>{const v=val(l);if(p&&v!=null)tx(c,sc,off(p,dx,dy),l+' '+v.toFixed(1)+'°',tcol(v,n))};
      lb(P.Sn,'鼻唇角',N.naso,.025,.005);lb(P["B'"],'頦唇角',N.mento,.025,.005);lb(P["Na'"],'鼻額角',N.nasofr,.025,0);lb(P["Pog'"],'臉部凸度（G′–Sn–Pog′）',N.convex,.025,.03)}}
  PTS().forEach(([k],i)=>{const p=P[k];if(!p)return;const r=(i===cur?4.5:3)/sc;c.fillStyle=i===cur?'#facc15':'#ef4444';c.strokeStyle='#fff';c.lineWidth=1/sc;c.beginPath();c.arc(p[0],p[1],r,0,7);c.fill();c.stroke();
    c.font=`${12/sc}px sans-serif`;c.fillStyle='rgba(255,255,255,.85)';upright(c,p,(x,y)=>c.fillText(lab(k),x+7/sc,y-6/sc))})}
function drawMag(){if(!mx)return;const W=mag.width,H=mag.height;mx.setTransform(1,0,0,1,0,0);mx.fillStyle='#000';mx.fillRect(0,0,W,H);
  const c=mouse||(PTS()[cur]&&SP()[PTS()[cur][0]]);if(!c||!img||!img.naturalWidth){mx.fillStyle='#9ca3af';mx.font='13px sans-serif';mx.fillText('局部放大：滑鼠移到圖上',12,24);return}
  const z=Math.max(view.s*4,0.3),at=spin(c,rotOf()),ox=W/2-at[0]*z,oy=H/2-at[1]*z;mx.filter=`brightness(${bright}%) contrast(${contrast}%)`;place(mx,z,ox,oy);mx.drawImage(img,0,0);mx.filter='none';
  try{overlay(mx,z,ox,oy)}catch(e){}mx.setTransform(1,0,0,1,0,0);mx.strokeStyle='#ef4444';mx.lineWidth=1;mx.beginPath();mx.moveTo(W/2-10,H/2);mx.lineTo(W/2+10,H/2);mx.moveTo(W/2,H/2-10);mx.lineTo(W/2,H/2+10);mx.stroke()}
function bind(){let down=null;const vis=()=>M&&M.style.display!=='none';
  cv.onwheel=e=>{e.preventDefault();const d=Math.max(-60,Math.min(60,e.deltaMode===1?e.deltaY*16:e.deltaY));zoomAt(e.offsetX,e.offsetY,Math.exp(-d*0.0025))};
  cv.onmousemove=e=>{mouse=toImg(e.offsetX,e.offsetY);drawMag()};cv.onmouseleave=()=>{mouse=null;drawMag()};
  cv.onmousedown=e=>{const [ix,iy]=toImg(e.offsetX,e.offsetY);const hit=PTS().findIndex(([k])=>{const p=SP()[k];return p&&Math.hypot(p[0]-ix,p[1]-iy)<10/view.s});
    let opm=false;if(hit<0&&V==='smile'&&SP().OP_R&&SP().OP_L){const m_=[(SP().OP_R[0]+SP().OP_L[0])/2,(SP().OP_R[1]+SP().OP_L[1])/2];opm=Math.hypot(m_[0]-ix,m_[1]-iy)<12/view.s}
    down={x:e.offsetX,y:e.offsetY,vx:view.x,vy:view.y,hit,moved:false,btn:e.button,opm,o0:opm?[SP().OP_R.slice(),SP().OP_L.slice()]:null,i0:[ix,iy],gm:grid&&(G.move||e.shiftKey)&&hit<0&&!opm,g0:[G.dx,G.dy]};if(hit>=0&&e.button===0){cur=hit;panel()}};
  window.addEventListener('mousemove',e=>{if(!down||!vis())return;const r=cv.getBoundingClientRect(),ox=e.clientX-r.left,oy=e.clientY-r.top;
    if(Math.hypot(ox-down.x,oy-down.y)>3){if(!down.moved&&down.hit>=0&&down.btn===0)snap();down.moved=true}if(!down.moved)return;mouse=toImg(ox,oy);
    if(down.opm){const q=toImg(ox,oy),dx=q[0]-down.i0[0],dy=q[1]-down.i0[1];if(!down.sn){snap();down.sn=1}SP().OP_R=[down.o0[0][0]+dx,down.o0[0][1]+dy];SP().OP_L=[down.o0[1][0]+dx,down.o0[1][1]+dy];draw()}
    else if(down.hit>=0&&down.btn===0){SP()[PTS()[down.hit][0]]=toImg(ox,oy);draw()}else if(down.gm){G.dx=down.g0[0]+ox-down.x;G.dy=down.g0[1]+oy-down.y;draw()}else{view.x=down.vx+ox-down.x;view.y=down.vy+oy-down.y;draw()}});
  window.addEventListener('mouseup',()=>{if(!down)return;const d=down;down=null;
    if(!d.moved&&d.btn===2&&d.hit>=0){snap();cur=d.hit;delete SP()[PTS()[d.hit][0]]}
    if(!d.moved&&d.hit<0&&d.btn===0&&img&&PTS().length){snap();SP()[PTS()[cur][0]]=toImg(d.x,d.y);const nx=PTS().findIndex(([k],i)=>i>cur&&!SP()[k]);cur=nx>=0?nx:Math.min(cur+1,PTS().length-1)}
    save();panel();draw()});
  cv.oncontextmenu=e=>e.preventDefault();
  window.addEventListener('keyup',e=>{if(vis()&&e.code==='Space')e.preventDefault()});
  window.addEventListener('keydown',e=>{if(!vis()||/INPUT|SELECT|TEXTAREA/.test(e.target.tagName))return;
    if(e.code==='Space'){e.preventDefault();if(e.target.blur)e.target.blur();if(!e.repeat)placeAtMouse();return}
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();undo()}else if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();M.querySelector('#ftDel').click()}
    else if(!PTS().length)return;else if(e.key==='ArrowLeft'){cur=(cur+PTS().length-1)%PTS().length;panel();draw()}else if(e.key==='ArrowRight'){cur=(cur+1)%PTS().length;panel();draw()}else if(e.key==='Escape')M.style.display='none'})}
function panel(){if(!M)return;showRot();const P=SP(),done=PTS().filter(([k])=>P[k]).length;
  if(!PTS().length){M.querySelector('#ftTip').innerHTML='原圖模式';M.querySelector('#ftList').innerHTML=''}else
  M.querySelector('#ftTip').innerHTML=`<b>${VIEWS[V].name}照${MASK()?'・'+MASK().name:''}</b>　下一點：<b style="color:#facc15">${lab(PTS()[cur][0])}</b>（${PTS()[cur][1]}）<br>點圖片＝放這一點；拖曳點＝調整；右鍵點＝刪除；Ctrl+Z＝復原；←→＝換點；<b>空白鍵＝在滑鼠位置放點</b>；滾輪＝縮放；拖曳空白處＝移動。已點 ${done}/${PTS().length}`;
  M.querySelector('#ftList').innerHTML=PTS().map(([k,d],i)=>`<div class="pt ${i===cur?'on':''} ${P[k]?'ok':''}" data-i="${i}"><i></i>${lab(k)}<small>${d}</small></div>`).join('');
  M.querySelectorAll('#ftList .pt').forEach(x=>x.onclick=()=>{cur=+x.dataset.i;panel();draw()});
  const ip=M.querySelector('#ftIpd');ip.innerHTML=V==='side'?'':`瞳距 <input type="number" id="ftIpdV" step="0.5" value="${IPD()}"> mm <span style="color:#9ca3af">${ST.ipd?'（手動）':'（依年齡、性別估計，可改）'}</span>`;
  const iv=M.querySelector('#ftIpdV');if(iv)iv.onchange=e=>{const v=parseFloat(e.target.value);ST.ipd=isFinite(v)&&v>30?v:null;save();panel();draw()};
  const {R,miss}=calc(V);const res=M.querySelector('#ftRes');if(miss&&!R.length){res.innerHTML=`<div class="tip">${miss}</div>`;return}
  const mk=MASK();const groups=[...new Set(R.map(x=>x.g))].filter(g=>!mk||mk.groups.includes(g));if(mk&&mk.id==='raw'){res.innerHTML='<div class="tip">原圖：不顯示任何標記。上方可以切換其他分析。</div>';return}
  res.innerHTML=groups.map(g=>`<h4>${g}</h4><table>`+R.filter(x=>x.g===g).map(x=>`<tr><td>${x.l}</td><td class="v" style="color:${color(x.v,x.n)}">${x.v==null?'–':x.v+(x.u?' '+x.u:'')}${x.extra?' <small style="font-weight:400">'+x.extra+'</small>':''}</td><td style="color:#9ca3af;font-size:11px;text-align:right">${x.n||''}</td></tr>`).join('')+'</table>').join('')+(R.note?`<div class="tip" style="font-size:12px">${R.note}</div>`:'')}
// 正面：依遮罩畫線＋把數值直接寫在圖上（像 Webceph）
function tx(c,sc,p,t,col){if(!p)return;c.font=`bold ${14/sc}px sans-serif`;c.lineWidth=3/sc;c.strokeStyle='rgba(0,0,0,.75)';upright(c,p,(x,y)=>{
    c.strokeText(t,x,y);
    c.fillStyle=col||'#fff';
    c.fillText(t,x,y);
  })}
const tcol=(v,n)=>{const r=range(n);return v==null||!r?'#fff':v>r[1]?'#f87171':v<r[0]?'#4ade80':'#fff'};
function drawFront(c,sc,P,F,L,hl,vl,W){const mk=MASK().id,O=F.O,at=(lat,ver)=>[O[0]+F.h[0]*lat+F.v[0]*ver,O[1]+F.h[1]*lat+F.v[1]*ver];
  if(mk==='asym'){L(P.Ch_R,P.Ch_L,C2,W*.15);[['R',-1],['L',1]].forEach(([s_])=>{L(P['Zy_'+s_],P['Go_'+s_],C2);L(P['Go_'+s_],P["Me'"],C2)});
    const t=pupilTilt(P);tx(c,sc,at(F.lat(P.Pu_L)+W*.12,-W*.012),Math.abs(t).toFixed(1)+'°','#fff');
    if(P.Ch_R&&P.Ch_L){const d=sub(P.Ch_L,P.Ch_R),a=deg(Math.atan2(-dot(d,F.v),dot(d,F.h)));tx(c,sc,[P.Ch_L[0]+W*.06,P.Ch_L[1]-W*.01],Math.abs(a).toFixed(1)+'°'+(Math.abs(a)>=0.05?(a>0?' 左高':' 右高'):''),tcol(Math.abs(a),N.cant))}
    ['R','L'].forEach(s_=>{const g=P['Go_'+s_],z=P['Zy_'+s_],m=P["Me'"];if(g&&m){tx(c,sc,[(g[0]+m[0])/2+(s_==='R'?-W*.07:W*.01),(g[1]+m[1])/2+W*.02],(dist(g,m)*F.k).toFixed(1)+' mm','#fff');if(z)tx(c,sc,[g[0]+(s_==='R'?W*.01:-W*.06),g[1]-W*.012],ang(z,g,m).toFixed(1)+'°','#fff')}});
    if(P["Me'"]){const m=P["Me'"],d=F.lat(m)*F.k,base=at(0,F.ver(m));L(base,m,C1);tx(c,sc,[m[0]+W*.015,m[1]+W*.03],Math.abs(d).toFixed(1)+' mm'+(Math.abs(d)>=0.05?(d>0?' → 左':' ← 右'):''),tcol(Math.abs(d),N.chin))}}
  if(mk==='vert'){const ks=['Tr',"G'",'Sn',"Me'"];ks.forEach(k=>hl(P[k],C2));const st=P.Sto_u&&P.Sto_l?[(P.Sto_u[0]+P.Sto_l[0])/2,(P.Sto_u[1]+P.Sto_l[1])/2]:null;hl(st,C2);
    const x1=F.lat(P.Pu_L)+W*.13,x2=x1-W*.035;
    if(ks.every(k=>P[k])){const v=ks.map(k=>F.ver(P[k])),mid=v[2]-v[1];L(at(x1,v[0]),at(x1,v[3]),C1);
      [[0,1],[1,2],[2,3]].forEach(([a,b])=>{const r=(v[b]-v[a])/mid;tx(c,sc,at(x1+W*.01,(v[a]+v[b])/2),r.toFixed(1),tcol(r,N.third))})}
    if(P.Sn&&P["Me'"]&&st){const a=F.ver(P.Sn),m=F.ver(st),b=F.ver(P["Me'"]);L(at(x2,a),at(x2,b),C1);tx(c,sc,at(x2-W*.045,(a+m)/2),'1.0','#fff');tx(c,sc,at(x2-W*.045,(m+b)/2),((b-m)/(m-a)).toFixed(1),tcol((b-m)/(m-a),N.lower))}}
  if(mk==='trans'){const ks=['Fa_R','Ex_R','En_R','En_L','Ex_L','Fa_L'];ks.forEach(k=>vl(P[k],C2,.06));
    if(ks.every(k=>P[k])){const x=ks.map(k=>F.lat(P[k])),m=x[3]-x[2],y=Math.min(...ks.map(k=>F.ver(P[k])))-W*.075;
      for(let i=0;i<5;i++){const r=(x[i+1]-x[i])/m;tx(c,sc,at((x[i]+x[i+1])/2-W*.018,y),r.toFixed(1),tcol(r,N.fifth))}}
    if(P.Zy_R&&P.Zy_L){L(P.Zy_R,P.Zy_L,C2,0,1)}if(P.Go_R&&P.Go_L){L(P.Go_R,P.Go_L,C2,0,1);if(P.Zy_R&&P.Zy_L)tx(c,sc,[(P.Go_R[0]+P.Go_L[0])/2-W*.03,(P.Go_R[1]+P.Go_L[1])/2-W*.01],'Go/Zy '+(dist(P.Go_R,P.Go_L)/dist(P.Zy_R,P.Zy_L)).toFixed(2),'#fff')}}}
// 空白鍵＝在滑鼠位置放點（右手不用一直壓著左鍵）
function placeAtMouse(){if(!mouse||!img||!PTS().length)return;snap();SP()[PTS()[cur][0]]=mouse.slice();const nx=PTS().findIndex(([k],i)=>i>cur&&!SP()[k]);cur=nx>=0?nx:Math.min(cur+1,PTS().length-1);save();panel();draw()}
// ---- 填入 Diagnosis summary ----
function item(sel){const e=document.querySelector('#page-diag '+sel);return e&&e.closest('.diag-item')}
function setOpt(g,t){if(typeof selGroupByText==='function')selGroupByText(g,t)}
function clearOpt(g){document.querySelectorAll(`#page-diag .opt[data-group="${g}"]`).forEach(o=>o.classList.remove('sel'))}
// 數值小標籤（下巴偏的 mm／角度、OP 傾斜角度）：接在 Diagnosis 該行最後面，跟口外分析資料一起存（不改 Diagnosis 原本欄位，舊病例不受影響）
function fv(g,id,t){ST.fv=ST.fv||{};ST.fv[id]=t;save();fvShow(g,id)}
function fvShow(g,id){const it=item(`[data-group="${g}"]`);if(!it)return;let e=document.getElementById(id);const t=(ST.fv||{})[id]||'';
  if(!e){e=document.createElement('span');e.id=id;e.className='fvTag';e.style.cssText='margin-left:6px;padding:0 4px;border-bottom:1px solid #888;font-weight:400';it.appendChild(e)}e.textContent=t?'（'+t+'）':'';e.style.display=t?'':'none'}
setTimeout(()=>{fvShow('chin','fv_chin');fvShow('op','fv_op')},300);
function fill(){const out=[];const F=calc('front').R,S=calc('smile').R,D=calc('side').R;
  if(F.vert){const it=[...document.querySelectorAll('#page-diag .diag-item')].find(x=>/Vertical proportion/i.test(x.textContent));if(it){const b=it.querySelectorAll('.blank');F.vert.forEach((v,i)=>{if(b[i]&&v!=null)b[i].textContent=v.toFixed(1)});out.push('垂直比例')}}
  if(F.chin!=null){const c=Math.abs(F.chin),t=Math.abs(F.cant||0),gr=c<2&&t<2?'nil':(c>=4||t>=4?'severe':'slight');setOpt('asym',gr);
    const comp=[];if(c>=2)comp.push(`chin ${c.toFixed(1)}mm to ${F.chin>0?'L':'R'}`);if(t>=2)comp.push(`lip canting ${t.toFixed(1)}° (${F.cant>0?'L':'R'} side up)`);if(F.goMeD!=null&&Math.abs(F.goMeD)>=2)comp.push(`Go-Me' ${F.goMeD>0?'R':'L'} longer ${Math.abs(F.goMeD).toFixed(1)}mm`);
    const it=item('[data-group="asym"]');const b=it&&it.querySelector('.blank');if(b)b.textContent=gr==='nil'?'':comp.join(', ');
    const cr=Math.round(c*10)/10,ma=Math.abs(F.mandDev||0);if(cr>0){setOpt('chin',F.chin>0?'L':'R');fv('chin','fv_chin',`${cr.toFixed(1)} mm, ${ma.toFixed(1)}°`);out.push(`下巴偏 ${F.chin>0?'L':'R'} ${cr.toFixed(1)} mm、${ma.toFixed(1)}°`)}else{clearOpt('chin');fv('chin','fv_chin','');out.push('下巴正中 0.0 mm')}out.push('不對稱')}
  if(F.gap!=null){setOpt('lipinc',F.gap>=3?'+':'−');const it=item('[data-group="lipinc"]');const b=it&&it.querySelector('.blank');if(b)b.textContent=F.gap>=3?F.gap.toFixed(1):'';out.push('閉唇')}
  const mid=(k,g,gs)=>{if(S[k]==null)return;const d=S[k],on=Math.abs(d)<1;setOpt(g,on?'on':'off');const it=item(`[data-group="${g}"]`);const b=it&&it.querySelector('.blank');if(b)b.textContent=on?'':Math.abs(d).toFixed(1);
    if(on)clearOpt(gs);else setOpt(gs,d>0?'L':'R')};
  mid('um','um','ums');mid('lm','lm','lms');if(S.um!=null)out.push('中線');
  if(S.gummy!=null){setOpt('gummy',S.gummy>=3?'+':'−');out.push('笑齦')}
  if(S.op!=null){const o=Math.round(Math.abs(S.op)*10)/10;setOpt('op',o===0?'nil':S.op>0?'R':'L');fv('op','fv_op',o===0?'':o.toFixed(1)+'°');out.push(o===0?'OP nil（0.0°）':`OP ${S.op>0?'R':'L'} downward ${o.toFixed(1)}°`)}
  if(D.convex!=null){const r=range(N.convex);setOpt('prof',D.convex>r[1]?'Convex':D.convex<r[0]?'Concave':'Straight');out.push('側貌')}
  if(D.naso!=null){const r=range(N.naso);setOpt('naso',D.naso<r[0]?'Acute':D.naso>r[1]?'Blunt':'Normal');out.push('鼻唇角')}
  const lip=(v,g,n)=>{if(v==null)return;const r=range(n);setOpt(g,v>r[1]?'protrusive':v<r[0]?'retrusive':'on')};lip(D.eU,'ul',N.eU);lip(D.eL,'ll',N.eL);if(D.eU!=null)out.push('E-line');
  if(D.mento!=null){const r=range(N.mento);setOpt('mlf',D.mento<r[0]?'deep':D.mento>r[1]?'blunt':'normal');out.push('頦唇溝')}
  if(!out.length)return alert('還沒有可以填的結果，請先定點。');
  try{document.getElementById('page-diag').dispatchEvent(new Event('input',{bubbles:true}))}catch(e){}try{scheduleAutosave()}catch(e){}
  if(typeof toast==='function')toast('已填入口外：'+out.join('、')+'。請人工確認');M.style.display='none'}
// ---- 放進 Diagnosis summary ----
function insertBar(){if(document.getElementById('faceToolBar'))return;const h=[...document.querySelectorAll('#page-diag .sec-h')].find(x=>/^extraoral frontal/i.test(x.textContent.trim()));if(!h)return;
  const b=document.createElement('div');b.id='faceToolBar';b.textContent='📷 口外照分析（正面／微笑／側面）：AI 自動定點 → 算出比例、角度 → 填入下面的口外欄位';
  b.style.cssText='margin:0 0 10px;padding:8px 12px;border-radius:8px;background:#2f6f8f;color:#fff;font-size:13px;font-weight:600;cursor:pointer;text-align:center;';b.onclick=()=>open();h.before(b);
  const s=document.createElement('style');s.textContent='body.exporting #faceToolBar{display:none !important}';document.head.appendChild(s)}
insertBar();
document.addEventListener('click',e=>{const t=e.target;if(t&&t.matches&&t.matches('img[data-k="f1"]')){e.stopPropagation();e.preventDefault();open('front')}},true);
// 跟病例一起存／讀
if(typeof collectState==='function'){const oc=window.collectState;window.collectState=function(){return Object.assign(oc(),{face:JSON.parse(JSON.stringify(ST))})}}
if(typeof loadCase==='function'){const ol=window.loadCase;window.loadCase=function(e){const f=e&&e.target&&e.target.files&&e.target.files[0];
  if(f&&f.text)f.text().then(t=>{try{const d=JSON.parse(t);if(d.face){Object.assign(ST,{front:{pts:{}},smile:{pts:{}},side:{pts:{},profile:[],face:'right'}},d.face);save();if(M&&M.style.display!=='none'){panel();draw()}}}catch(x){}});return ol(e)}}
window.FaceTool={open,calc,state:ST,sideScale:P=>sideScale(P||ST.side.pts)};
})();
