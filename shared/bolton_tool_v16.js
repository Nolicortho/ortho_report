/* 2026-12-24（檔名不變）：Bolton 先點牙位徽章、再調那顆牙的 M／D 點；加大的隱形點擊範圍；近遠心點高低差警示。只改畫面和操作，量測公式和存檔格式沒有動。 */
/* 2026-12-25（檔名不變）：修正點位飛到顎蓋、空間深處：射線只取看得到的外表面，拖曳和重點時不會跳到很深的地方（hitAll、hitNear）。 */
/* v16：模型檢視的角度按鈕、看哪一顎都移到右邊面板（拿掉上顎透明度）；加上 TPA、Nance、MSE、LHA（model_show_v2.js）。 */
/* v15：模型檢視可以只看上顎、只看下顎；加上畫筆和裝置圖示（model_show_v1.js）。 */
/* v14：卡尺可以「傾斜」（紫色把手，頰側／正面看時拖）：沿牙齒長軸量近遠心寬度。
   v13：卡尺多一個橘色「旋轉把手」，直接在模型上拖就能轉卡尺方向；方向按鈕移到面板最上面。
   v12：游標卡尺：每顆牙兩片平行的「卡尺面」（垂直於近遠心方向，預設沿牙弓、可以轉），寬度＝兩片面的距離（點偏頰側、舌側、高低都不影響）。
   v10b：輔助視角會把擋在點前面的牙齒／牙齦切掉。
   v10：點有深度感（被擋住的點變淡）、左下輔助視角（垂直方向看同一點，可以直接在那裡拖）、牙齒寬度改量咬合平面上的距離（不受高低誤差影響）。
   v9：牙弓線改成平面上的曲線（不再沿牙齒高低起伏）；換模式時清掉舊的點；Curve of Spee 平面格線變淡。
   v8：OJ／OB 改用 sagittal plane（16、26、11／21 三點）；切面圖用實心模型（表面亮、切開內面暗）＋清楚的咬合面小圖；Bolton 手動點預設不連動。
   v7：牙弓線改成左右對稱（前端點只沿中線移動）；OJ／OB 改成半透明 3D 模型側面＋切面位置小圖；填入時說明沒填的原因。
   v5：相鄰牙的近遠心點分開顯示＋接觸點一起拖、全部清除自己點、牙弓線（SR／SA）、OJ／OB 切面量測。
   口掃 STL 工具：①模型檢視（上下顎咬合、實際大小比例尺、量距離）②Bolton（每顆牙近遠心接觸點）③Curve of Spee
   AI 先預估點的位置 → 醫師修正 → 填入 Diagnosis，修正結果存給 AI 下次參考。STL 只在這台電腦上讀。
   用正交相機（沒有透視），畫面上的比例尺就是實際 mm。 */
(function(){
const C=window.BoltonCore,TEETH=C.TEETH;
const NAME={upper:'上顎',lower:'下顎'};
const ST={mode:'view',arch:'upper',upper:{pts:{},missing:{},manual:{},ai:null,rot:{},tilt:{}},lower:{pts:{},missing:{},manual:{},ai:null,rot:{},tilt:{}},flip:{upper:false,lower:false},
  cos:{fix:{},fillR:false},meas:[],link:false,linkV2:1,inset:true,ojob:{side:'R',R:{},L:{}}};
const LS=()=>(typeof LS_KEY!=='undefined'?LS_KEY:'dx')+'::bolton';
try{const s=JSON.parse(localStorage.getItem(LS()));if(s){Object.assign(ST,s);ST.cos=Object.assign({fix:{},fillR:false},s.cos||{});ST.meas=s.meas||[];ST.ojob=Object.assign({side:'R',R:{},L:{}},s.ojob||{});if(!s.linkV2){ST.link=false;ST.linkV2=1}}}catch(e){}
const save=()=>{try{localStorage.setItem(LS(),JSON.stringify(ST))}catch(e){}};
const A=()=>ST[ST.arch];
const COSP=[['C46','46 頰側牙尖最高點'],['C36','36 頰側牙尖最高點'],['CInc','下顎前牙最高點'],['CDL','左側最深點（33–35 頰側牙尖）'],['CDR','右側最深點（43–45 頰側牙尖）']];
// 目前模式的點：Bolton＝每顆牙近遠心；Spee＝5 點；檢視＝沒有
function PTS(){if(ST.mode==='cos')return COSP;if(ST.mode==='ojob')return OJS().step==='plane'?[['S16','16（近心頰側牙尖）'],['S26','26（近心頰側牙尖）'],['SI','11／21 正中點']]:[['U','上顎正中門牙切端'],['L','下顎正中門牙切端']];if(ST.mode!=='bolton')return [];
  return TEETH[ST.arch].flatMap((t,i)=>i<6?[[t+'d',t+' 遠心'],[t+'m',t+' 近心']]:[[t+'m',t+' 近心'],[t+'d',t+' 遠心']]).filter(([k])=>!A().missing[parseInt(k)])}
let COS=null;                                                          // 目前算出來的 Curve of Spee
const SP=()=>ST.mode==='cos'?(COS?COS.pts:{}):ST.mode==='ojob'?OJS().plane:A().pts;
const D3=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
function frame3(arch,t){const ax=axisOf(arch,t);if(!ax)return null;const th=((ST[arch].tilt||{})[t]||0)*Math.PI/180,co=Math.cos(th),si=Math.sin(th);
  return {ax0:ax,nrm:[-ax[1],ax[0],0],ax3:[ax[0]*co,ax[1]*co,-si],v:[ax[0]*si,ax[1]*si,co]}}       // ax3＝量寬度的方向；v＝卡尺面裡「往上」（傾斜後沿牙齒長軸）
function width(arch,t){const S=ST[arch];if(S.manual[t]>0)return +S.manual[t];if(S.missing[t])return null;const m=S.pts[t+'m'],d=S.pts[t+'d'];if(!m||!d)return null;
  const X=MESH[arch];if(!X||!X.F)return D3(m,d);const a=C.toC(X.F,m),b=C.toC(X.F,d),ax=axisOf(arch,t);
  if(!ax)return Math.hypot(a[0]-b[0],a[1]-b[1]);const f=frame3(arch,t);return Math.abs((b[0]-a[0])*f.ax3[0]+(b[1]-a[1])*f.ax3[1]+(b[2]-a[2])*f.ax3[2])}   // 卡尺：兩片面的垂直距離
const curTooth=()=>{const k=curKey&&curKey();return k&&/^\d+[md]$/.test(k)?parseInt(k):null};
function caliper(t,H){const X=MESH[ST.arch],P=A().pts;if(!t||!X)return;const m=P[t+'m'],d=P[t+'d'],f=frame3(ST.arch,t);if(!f||!(m||d))return;const F=X.F;
  const {ax3,v,nrm}=f,c=midC(ST.arch,t)||C.toC(F,m||d),HW=5.5,HH=6,dot=(p,q)=>p[0]*q[0]+p[1]*q[1]+p[2]*q[2],at=(...ts)=>[0,1,2].map(k=>ts.reduce((s,[w,vv])=>s+w*vv[k],0));
  const quad=(q,col)=>{const dq=[q[0]-c[0],q[1]-c[1],q[2]-c[2]],s_=dot(dq,ax3),h=dot(dq,v);                         // 卡尺面：寬 11 mm（頰舌）、沿長軸高 12 mm
    const cs=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,w])=>C.fromC(F,at([1,c],[s_,ax3],[HW*u,nrm],[h+HH*w*.5+HH*.25,v])));
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute([...cs[0],...cs[1],...cs[2],...cs[0],...cs[2],...cs[3]],3));
    const pl=new THREE.Mesh(g,new THREE.MeshBasicMaterial({color:col,transparent:true,opacity:.22,side:THREE.DoubleSide,depthWrite:false}));pl.renderOrder=8;extra.add(pl);
    const eg=new THREE.BufferGeometry().setFromPoints([...cs,cs[0]].map(p=>new THREE.Vector3(...p)));const el=new THREE.Line(eg,new THREE.LineBasicMaterial({color:col,transparent:true,opacity:.9}));el.renderOrder=9;extra.add(el);
    return {top:C.fromC(F,at([1,c],[s_,ax3],[h+HH*.75,v])),h}};
  const a=m&&quad(C.toC(F,m),0xf87171),b=d&&quad(C.toC(F,d),0x60a5fa);
  if(a&&b){
    topLine(a.top,b.top,heightLevel(heightGap(t)));
    CAL={t,top:[0,1,2].map(k=>(a.top[k]+b.top[k])/2)};
  }
  const hTop=Math.max(a?a.h:0,b?b.h:0)+HH+1.5;
  const handle=(p,col,k,from)=>{
    const hs=new THREE.Mesh(ball(.55),new THREE.MeshBasicMaterial({color:col,depthTest:false}));
    hs.renderOrder=13;
    hs.position.set(...p);
    H.add(hs);
    addHit(hs,k,HIT_R.handle,.55);
    const lg=new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...from),new THREE.Vector3(...p)]);const ll=new THREE.Line(lg,new THREE.LineDashedMaterial({color:col,dashSize:.6,gapSize:.4,depthTest:false}));ll.computeLineDistances();ll.renderOrder=12;extra.add(ll)};
  // 橘色把手（頰側那一端）：繞垂直軸轉；紫色把手（卡尺頂端）：沿頰舌軸傾斜
  const out=(nrm[0]*c[0]+nrm[1]*c[1])>0?1:-1,mid=C.fromC(F,at([1,c],[HH*.5,v])),hp=C.fromC(F,at([1,c],[out*(HW+1.2),nrm],[HH*.5,v])),tp=C.fromC(F,at([1,c],[hTop,v]));
  handle(hp,0xfb923c,'ROT',mid);handle(tp,0xa78bfa,'TILT',mid);
  CAL=Object.assign(CAL||{t},{rot:hp,tilt:tp})}
function tiltDrag(e){const H=host(),t=curTooth(),X=MESH[ST.arch];if(!H||!t||!X)return;const c=midC(ST.arch,t),f=frame3(ST.arch,t);if(!c||!f)return;
  scene.updateMatrixWorld(true);const r=R3.domElement.getBoundingClientRect();let v=new THREE.Vector2(((e.clientX-r.left)/r.width)*2-1,-((e.clientY-r.top)/r.height)*2+1),cm=camera;
  if(inIns(e)){v=new THREE.Vector2((e.clientX-r.left-INS.x)/INS.w*2-1,-((e.clientY-r.top-INS.y)/INS.h)*2+1);cm=cam2}
  raycaster.setFromCamera(v,cm);const cw=new THREE.Vector3(...C.fromC(X.F,c)).applyMatrix4(H.matrixWorld),nw=new THREE.Vector3(...C.fromC(X.F,[c[0]+f.nrm[0],c[1]+f.nrm[1],c[2]])).applyMatrix4(H.matrixWorld).sub(cw).normalize();
  const pt=new THREE.Vector3();if(!raycaster.ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(nw,cw),pt))return;
  const q=C.toC(X.F,toLocal(H,pt)),dq=[q[0]-c[0],q[1]-c[1],q[2]-c[2]],u=dq[0]*f.ax0[0]+dq[1]*f.ax0[1],w=dq[2];if(Math.hypot(u,w)<1)return;
  let ang=Math.round(Math.atan2(u,w)*180/Math.PI*2)/2;ang=Math.max(-45,Math.min(45,ang));const T=A().tilt||(A().tilt={});if(ang)T[t]=ang;else delete T[t];
  NOPANEL=true;refresh();NOPANEL=false;const el=M.querySelector('#btTiltV');if(el)el.textContent=ang?(ang>0?'+':'')+ang+'°':'0°'}
function rotDrag(e){const H=host(),t=curTooth(),X=MESH[ST.arch];if(!H||!t||!X)return;const c=midC(ST.arch,t);if(!c)return;
  scene.updateMatrixWorld(true);const r=R3.domElement.getBoundingClientRect();let v=new THREE.Vector2(((e.clientX-r.left)/r.width)*2-1,-((e.clientY-r.top)/r.height)*2+1),cm=camera;
  if(inIns(e)){v=new THREE.Vector2((e.clientX-r.left-INS.x)/INS.w*2-1,-((e.clientY-r.top-INS.y)/INS.h)*2+1);cm=cam2}
  raycaster.setFromCamera(v,cm);const cw=new THREE.Vector3(...C.fromC(X.F,c)).applyMatrix4(H.matrixWorld),zw=new THREE.Vector3(...C.fromC(X.F,[c[0],c[1],c[2]+1])).applyMatrix4(H.matrixWorld).sub(cw).normalize();
  const pt=new THREE.Vector3();if(!raycaster.ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(zw,cw),pt))return;     // 滑鼠投到這顆牙高度的水平面上
  const q=C.toC(X.F,toLocal(H,pt));let n=[q[0]-c[0],q[1]-c[1]];const L=Math.hypot(...n);if(L<.8)return;n=[n[0]/L,n[1]/L];
  const R=A().rot||(A().rot={}),old=R[t]||0;delete R[t];const b=axisOf(ST.arch,t);if(old)R[t]=old;if(!b)return;
  let ax=[n[1],-n[0]];if(ax[0]*b[0]+ax[1]*b[1]<0)ax=[-ax[0],-ax[1]];
  let ang=Math.round(Math.atan2(b[0]*ax[1]-b[1]*ax[0],b[0]*ax[0]+b[1]*ax[1])*180/Math.PI*2)/2;ang=Math.max(-60,Math.min(60,ang));
  if(ang)R[t]=ang;else delete R[t];NOPANEL=true;refresh();NOPANEL=false;const el=M.querySelector('#btRotV');if(el)el.textContent=ang?(ang>0?'+':'')+ang+'°':'沿牙弓'}
let CAL=null;
// ---------- 先選牙位再調點、隱形點擊範圍、高低差警示（只影響畫面和操作，不影響量測）----------
// 單位都是 mm
const LOOK={
  cur:{r:.42,ghost:.24},                             // 正在調整的點；ghost＝被牙齒擋住時的透明度
  mate:{r:.38,ghost:.18},                            // 同一顆牙的另一點
  other:{r:.3,ghost:.15},                            // 其他牙（只有「顯示全部 MD 點」時才畫）
};
const HIT_R={tooth:.9,handle:.95,arc:.6,other:.45};                                      // 滑鼠抓得到的半徑（看不見）
const DZ={warn:1.2,bad:2};                                                               // 近、遠心點高低差的門檻
const DZ_LINE={ok:0xfacc15,warn:0xfb923c,bad:0xff6b6b};
const DZ_TEXT={ok:'#a89f8f',warn:'#fb923c',bad:'#f87171'};
const SHOW_ALL_KEY='btShowAllMD';                                                        // 只存在瀏覽器，不存進病例
let showAll=false;
try{
  showAll=localStorage.getItem(SHOW_ALL_KEY)==='1';
}catch(e){}
function setShowAll(on){
  showAll=on;
  try{
    localStorage.setItem(SHOW_ALL_KEY,on?'1':'0');
  }catch(e){}
  refresh();
}
// 選牙：cur＝目前這一點在 PTS() 的第幾個；-1＝沒有選牙，只看牙位
let lastTooth=null;
function selectTooth(t){
  const ix=PTS().findIndex(([k])=>k===t+'m');
  if(ix<0)return;
  cur=ix;
  refresh();
}
function overview(on){
  if(on){
    lastTooth=curTooth();
    cur=-1;
    refresh();
    return;
  }
  cur=0;
  if(lastTooth)selectTooth(lastTooth);
  if(curTooth()!==lastTooth)refresh();
}
function step(dir){                                  // 上一點、下一點
  const n=PTS().length;
  if(!n)return;
  if(cur<0)cur=dir>0?0:n-1;
  else cur=(cur+n+dir)%n;
  refresh();
}
const BALLS={};
function ball(r){                                    // 同樣大小的球共用一份，拖曳時一直重畫也不會佔記憶體
  if(!BALLS[r])BALLS[r]=new THREE.SphereGeometry(r,14,10);
  return BALLS[r];
}
function dropExtra(){
  while(extra.children.length){
    const o=extra.children[0];
    extra.remove(o);
    if(o.geometry)o.geometry.dispose();
  }
}
let hitTargets=[];
function addHit(marker,k,r,seen){                    // 在看得到的小點外面加一顆看不見的大球，滑鼠點到大球就算抓到；seen＝看得到的半徑
  const h=new THREE.Mesh(ball(r),new THREE.MeshBasicMaterial({transparent:true,opacity:0,depthWrite:false,depthTest:false}));
  h.userData.k=k;
  h.userData.seen=seen;
  marker.userData.k=k;
  marker.add(h);
  markers[k]=marker;
  hitTargets.push(h);
}
const RING_LIFT=1;                                   // 白圈往鏡頭方向移 1 mm，才不會被點自己所在的牙面切掉一半
function addRing(marker,geo){                        // 目前這一點外面的白圈（外緣加一圈細黑邊，在淺色模型上也看得到），永遠正對鏡頭
  const size=geo.parameters.radius;
  const add=(r1,r2,color,opacity,depthTest)=>{
    const look={color,transparent:true,opacity,depthTest,depthWrite:false};
    const ring=new THREE.Mesh(new THREE.RingGeometry(r1,r2,36),new THREE.MeshBasicMaterial(look));
    ring.scale.setScalar(size);
    ring.renderOrder=12;
    ring.onBeforeRender=function(gl,sc,cam){
      const p=new THREE.Vector3().setFromMatrixPosition(this.matrixWorld);
      const toCamera=new THREE.Vector3(0,0,1).applyQuaternion(cam.quaternion);
      p.addScaledVector(toCamera,RING_LIFT);
      this.matrixWorld.compose(p,cam.quaternion,this.scale);
    };
    marker.add(ring);
  };
  add(1.16,1.42,0xffffff,.3,false);                  // 被牙齒擋住時只剩這一圈淡的
  add(1.16,1.42,0xffffff,1,true);
  add(1.42,1.54,0x111827,.7,true);
}
function addPoint(H,k,pos,isCur){                    // 畫一個可以拖的點
  const bolton=ST.mode==='bolton',mine=bolton&&parseInt(k)===curTooth();
  if(bolton&&!mine&&!showAll)return;                                       // 其他牙的點不畫，也不在可以抓的名單裡
  const side=k.slice(-1)==='m'?0xf87171:0x60a5fa;                          // 近心紅、遠心藍
  const base=ST.mode==='cos'?.4:.3;
  const look=bolton?(isCur?LOOK.cur:mine?LOOK.mate:LOOK.other):{r:isCur?base*1.5:base,ghost:.28};
  const color=isCur?0xfacc15:bolton?side:0xff3b3b;
  const {r,ghost}=look;
  const geo=ball(r);
  const s=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({color,depthTest:false,transparent:true,opacity:ghost}));   // 淡的：被擋住時看到這個
  s.renderOrder=10;
  s.position.set(...pos);
  const front=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({color}));    // 實心：點在看得到的面上才看得到
  front.renderOrder=11;
  s.add(front);
  if(bolton&&isCur)addRing(s,geo);
  H.add(s);
  addHit(s,k,Math.max(r,isCur||mine?HIT_R.tooth:HIT_R.other),r);
}
function heightGap(t){                               // 近心、遠心點的高低差：垂直咬合平面的方向，mm
  const X=MESH[ST.arch],P=A().pts,m=t&&P[t+'m'],d=t&&P[t+'d'];
  if(!X||!X.F||!m||!d)return null;
  const mc=C.toC(X.F,m),dc=C.toC(X.F,d);
  return Math.abs(mc[2]-dc[2]);
}
const heightLevel=dz=>dz==null||dz<DZ.warn?'ok':dz<DZ.bad?'warn':'bad';
function showHeight(){                               // 右邊面板的文字；拖曳時只改這一行，不重畫整個面板
  const el=M.querySelector('#btDz');
  if(!el)return;
  const dz=heightGap(curTooth()),level=heightLevel(dz);
  const tail={ok:'',warn:'（建議轉頰側檢查）',bad:'（兩點不在同一高度）'}[level];
  el.textContent=dz==null?'':(level==='ok'?'':'⚠ ')+'高低差 '+dz.toFixed(1)+' mm'+tail;
  el.style.color=DZ_TEXT[level];
  el.style.fontWeight=level==='ok'?'400':'700';
}
function topLine(p,q,level){                         // 卡尺頂端連線：正常＝黃細線；偏高＝橘色粗線；太高＝珊瑚紅、更粗的虛線
  const a=new THREE.Vector3(...p),b=new THREE.Vector3(...q);
  if(level==='ok'){
    const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints([a,b]),new THREE.LineBasicMaterial({color:DZ_LINE.ok,depthTest:false}));
    line.renderOrder=12;
    extra.add(line);
    return;
  }
  const len=a.distanceTo(b),dir=b.clone().sub(a).normalize();
  const turn=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),dir);
  const parts=level==='bad'?Math.max(3,Math.round(len/1.2)):1;             // 虛線分成幾段
  const step=len/parts,fill=level==='bad'?.68:1;
  const geo=new THREE.CylinderGeometry(level==='bad'?.16:.08,level==='bad'?.16:.08,step*fill,8);
  for(let i=0;i<parts;i++){
    const bar=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({color:DZ_LINE[level],depthTest:false}));
    bar.position.copy(a).addScaledVector(dir,step*(i+.5));
    bar.quaternion.copy(turn);
    bar.renderOrder=12;
    extra.add(bar);
  }
}
// 滑鼠點到哪一個點：①先看目前這顆牙的兩個點和把手，點中就一定是它；②都沒點中才看其他牙（按住 Shift＝不換牙）
const FAR=12;                                        // 比滑鼠下的模型表面深超過 12 mm＝在牙弓對側，不算點中
function pick(ev){
  const H=host();
  if(!H)return null;
  aim(ev);
  const center=new THREE.Vector3(),t=ST.mode==='bolton'?curTooth():null;
  const found=raycaster.intersectObjects(hitTargets,false).map(h=>{
    h.object.getWorldPosition(center);
    const {k,seen}=h.object.userData;
    return {k,seen,depth:h.distance,off:raycaster.ray.distanceToPoint(center)};
  });
  const closest=list=>list.reduce((best,x)=>!best||x.off<best.off?x:best,null);
  const isArc=x=>/^A[RLF]$/.test(x.k);                                     // 綠色牙弓線的把手
  const isMine=x=>x.k==='ROT'||x.k==='TILT'||!!t&&parseInt(x.k)===t;
  let mine=found.filter(isMine);
  if(mine.length){
    const wall=raycaster.intersectObject(H,false)[0];
    if(wall)mine=mine.filter(x=>x.depth-wall.distance<FAR);
  }
  if(mine.length)return closest([...mine,...found.filter(isArc)]);
  const noSwitch=ST.mode==='bolton'&&ev.shiftKey;
  const others=found.filter(x=>!isMine(x)&&(isArc(x)||!noSwitch));
  if(!others.length)return null;
  const front=Math.min(...others.map(x=>x.depth));
  return closest(others.filter(x=>isArc(x)||x.depth<front+3));             // 前後重疊時取靠近鏡頭的那一群
}
function grabOffset(ev,k){                           // 沒有剛好點在中心時，記下差多少，拖的時候點才不會先跳一下
  const mk=markers[k],p=SP()[k],H=host(),v=new THREE.Vector3();
  if(p)v.set(...p).applyMatrix4(H.matrixWorld);
  else mk.getWorldPosition(v);
  v.project(camera);
  const r=R3.domElement.getBoundingClientRect();
  return [r.left+(v.x+1)/2*r.width-ev.clientX,r.top+(1-v.y)/2*r.height-ev.clientY];
}
// ---------- 牙位徽章：點哪顆牙，就調哪顆牙 ----------
const BADGE_LIFT=3;                                  // 比近遠心點往咬合面抬高多少 mm
const badges={};
function badge(t){                                   // 每顆牙只建立一次，之後只改位置
  if(badges[t])return badges[t];
  const e=document.createElement('div');
  e.className='bt-tooth';
  e.textContent=t;
  e.title='調整 '+t;
  const canvas=R3.domElement;
  const relay=ev=>{                                  // 右鍵平移、滾輪縮放交給下面的模型
    ev.preventDefault();
    canvas.dispatchEvent(new ev.constructor(ev.type,ev));
  };
  e.addEventListener('mousedown',ev=>{
    if(ev.button!==0||nearPoint(ev,e))return relay(ev);
    ev.preventDefault();
    selectTooth(t);
  });
  e.addEventListener('wheel',relay,{passive:false});
  e.addEventListener('contextmenu',ev=>ev.preventDefault());
  labelBox.appendChild(e);
  badges[t]=e;
  return e;
}
function nearPoint(ev,e){                            // 徽章剛好蓋到目前這顆牙的點或把手時，離滑鼠近的優先
  const got=pick(ev);
  if(!got||(got.k!=='ROT'&&got.k!=='TILT'&&parseInt(got.k)!==curTooth()))return false;
  if(+e.textContent===curTooth())return true;
  const r=e.getBoundingClientRect(),ppm=R3.domElement.clientHeight/VS;
  const toBadge=Math.hypot(ev.clientX-r.left-r.width/2,ev.clientY-r.top-r.height/2);
  return got.off<=got.seen||got.off*ppm<toBadge;
}
const inInset=(x,y)=>!!INS&&x>INS.x-20&&x<INS.x+INS.w+20&&y>INS.y-30&&y<INS.y+INS.h;
function toScreen(p,obj){                            // 模型上的點 → 畫面上的 px
  const v=new THREE.Vector3(...p).applyMatrix4(obj.matrixWorld).project(camera),el=R3.domElement;
  return [(v.x+1)/2*el.clientWidth,(1-v.y)/2*el.clientHeight];
}
function placeBadges(H){
  const X=MESH[ST.arch],active=ST.mode==='bolton'&&H&&X,P=A().pts,sel=curTooth();
  const list=[],spots={},ppm=R3.domElement.clientHeight/VS;
  if(active)TEETH[ST.arch].forEach(t=>{
    const one=P[t+'m']||P[t+'d'];
    if(!one||A().missing[t])return;
    const c=midC(ST.arch,t)||C.toC(X.F,one),top=C.fromC(X.F,[c[0],c[1],c[2]+BADGE_LIFT]);
    const [x,y]=toScreen(top,H);
    list.push({t,x,y,z:new THREE.Vector3(...top).applyMatrix4(H.matrixWorld).z});
  });
  // 被另一側的牙擋住、或和比較靠近鏡頭的徽章疊在一起，就不放；目前這顆牙一定放
  const covered=a=>list.some(b=>{
    if(b===a)return false;
    const dx=Math.abs(a.x-b.x),dy=Math.abs(a.y-b.y);
    if(b.z-a.z>12&&dx<4.5*ppm&&dy<8*ppm)return true;
    return Math.hypot(dx,dy)<18&&(b.t===sel||b.z>a.z);
  });
  list.forEach(a=>{
    if(!inInset(a.x,a.y)&&(a.t===sel||!covered(a)))spots[a.t]=[a.x,a.y];
  });
  Object.keys(spots).forEach(badge);
  Object.entries(badges).forEach(([t,e])=>{
    const at=spots[t];
    e.style.display=at?'':'none';
    if(!at)return;
    e.style.left=at[0]+'px';
    e.style.top=at[1]+'px';
    e.classList.toggle('on',+t===sel);
  });
}
function sideLetters(H){                             // 目前這顆牙的點旁邊寫 M、D，往牙齒外側偏一點
  const t=curTooth();
  if(ST.mode!=='bolton'||!H||!t)return;
  const at=s=>A().pts[t+s]&&toScreen(disp(t+s),H),spot={m:at('m'),d:at('d')};
  ['m','d'].forEach(s=>{
    const p=spot[s],q=spot[s==='m'?'d':'m'];
    if(!p)return;
    let dx=1,dy=0;
    const len=q?Math.hypot(p[0]-q[0],p[1]-q[1]):0;
    if(len>1){
      dx=(p[0]-q[0])/len;
      dy=(p[1]-q[1])/len;
    }
    const x=p[0]+dx*17,y=p[1]+dy*17;
    if(inInset(x,y))return;
    const e=document.createElement('div');
    e.className='lab bt-side '+s;
    e.textContent=s.toUpperCase();
    e.style.left=x+'px';
    e.style.top=y+'px';
    labelBox.appendChild(e);
  });
}
function tiltSeen(H){                                // 從咬合面看，傾斜把手正好在牙齒上面，不寫字，免得蓋住點
  const [x,y]=toScreen(CAL.tilt,H),[u,v]=toScreen(CAL.top||CAL.rot,H);
  return Math.hypot(x-u,y-v)>24;
}
function widthLabel(H,txt){                          // 寬度寫在牙齒舌側（旋轉把手的另一邊），不蓋住 M、D 點
  const t=CAL.t,P=A().pts,[mx,my]=toScreen(P[t+'m'],H),[dx,dy]=toScreen(P[t+'d'],H),[rx,ry]=toScreen(CAL.rot,H);
  const cx=(mx+dx)/2,cy=(my+dy)/2,len=Math.hypot(dx-mx,dy-my)||1;
  let nx=-(dy-my)/len,ny=(dx-mx)/len;
  const toRot=nx*(rx-cx)+ny*(ry-cy);
  if(toRot>8||(Math.abs(toRot)<=8&&ny<0)){
    nx=-nx;
    ny=-ny;
  }
  const x=cx+nx*46,y=cy+ny*30;
  if(inInset(x,y))return;
  const e=document.createElement('div');
  e.className='lab';
  e.textContent=txt;
  e.style.left=x+'px';
  e.style.top=y+'px';
  labelBox.appendChild(e);
}
function setCursor(c){
  if(R3&&R3.domElement.style.cursor!==c)R3.domElement.style.cursor=c;
}
// ---------- 卡尺方向：在咬合平面上、沿牙弓（模型擬合的牙弓曲線切線）；可以每顆牙自己轉幾度（扭轉的牙）----------
function midC(arch,t){const P=ST[arch].pts,m=P[t+'m'],d=P[t+'d'],X=MESH[arch];if(!m||!d||!X)return null;const a=C.toC(X.F,m),b=C.toC(X.F,d);return [(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2]}
function axisOf(arch,t){const X=MESH[arch];if(!X)return null;const T=TEETH[arch],i=T.indexOf(t);if(i<0)return null;
  const c=midC(arch,t);let v=null;
  if(c){try{if(!X.HM)X.HM=C.heightmap(X.pos,X.F);if(!X.AC)X.AC=C.archCurve(X.HM);v=[1,X.AC.df(c[0])]}catch(e){X.AC=null}}   // 模型本身擬合的牙弓曲線在這顆牙位置的切線（不受其他牙的點影響）
  if(!v){const pv=i>0?midC(arch,T[i-1]):null,nx=i<T.length-1?midC(arch,T[i+1]):null;
    if(pv&&nx)v=[nx[0]-pv[0],nx[1]-pv[1]];else if(c&&(pv||nx)){const o=pv||nx;v=pv?[c[0]-o[0],c[1]-o[1]]:[o[0]-c[0],o[1]-c[1]]}}
  if(!v){const P=ST[arch].pts,m=P[t+'m'],d=P[t+'d'];if(!m||!d)return null;const a=C.toC(X.F,m),b=C.toC(X.F,d);v=[b[0]-a[0],b[1]-a[1]]}
  const L=Math.hypot(...v);if(L<1e-6)return null;v=[v[0]/L,v[1]/L];const r=((ST[arch].rot||{})[t]||0)*Math.PI/180;
  return [v[0]*Math.cos(r)-v[1]*Math.sin(r),v[0]*Math.sin(r)+v[1]*Math.cos(r)]}
function sums(arch){const r={};[['33',[1,2,3]],['66',[1,2,3,4,5,6]]].forEach(([n,ks])=>{let s=0,ok=true;TEETH[arch].forEach(t=>{if(!ks.includes(t%10))return;const w=width(arch,t);if(w==null)ok=false;else s+=w});r[n]=ok?s:null});return r}
// ---------- 3D ----------
let M=null,R3=null,scene,camera,rig,VS=90,markers={},extra,labelBox,ov,cur=0,MESH={},VIEW={},mouse=null,raycaster,measA=null,measOn=false,gridOn=false;const HIST=[];
const snap=()=>{HIST.push({mode:ST.mode,arch:ST.arch,pts:JSON.parse(JSON.stringify(ST.mode==='cos'?ST.cos.fix:ST.mode==='ojob'?ST.ojob:{pts:A().pts,arc:A().arc||null})),cur});if(HIST.length>200)HIST.shift()};
function undo(){const h=HIST.pop();if(!h)return;if(h.mode==='cos')ST.cos.fix=h.pts;else if(h.mode==='ojob')ST.ojob=h.pts;else{ST[h.arch].pts=h.pts.pts||h.pts;if(h.pts.arc)ST[h.arch].arc=h.pts.arc}cur=h.cur;save();if(ST.mode==='cos')recos();refresh()}
function css(){if(document.getElementById('btCss'))return;const s=document.createElement('style');s.id='btCss';s.textContent=`#btTool{position:fixed;inset:0;z-index:320;background:#111827;display:flex;color:#e5e7eb;font-size:13px}
 #btTool .cv{flex:1;position:relative;overflow:hidden}#btTool .cv canvas{display:block;position:absolute;left:0;top:0}#btTool .lab{position:absolute;pointer-events:none;font:bold 12px sans-serif;color:#fff;text-shadow:0 0 3px #000,0 0 3px #000;transform:translate(-50%,-50%);white-space:nowrap}
 #btTool .side{width:410px;background:#1f2933;display:flex;flex-direction:column;border-left:1px solid #374151}#btTool .hd{padding:10px 14px;display:flex;gap:6px;align-items:center;border-bottom:1px solid #374151}#btTool .hd b{font-size:16px;flex:1}
 #btTool button{background:#3b4a57;color:#fff;border:0;border-radius:6px;padding:6px 10px;cursor:pointer;font-family:inherit;font-size:13px}#btTool button.p{background:#2f6f8f}#btTool button.on{background:#c8a24a;color:#111}
 #btTool .sc{overflow:auto;flex:1;padding:8px 14px}#btTool .bt-views>div{display:flex;flex-wrap:wrap;gap:6px;margin:5px 0 11px}#btTool .tip{background:#0b1220;border-radius:6px;padding:8px 10px;margin:8px 0;color:#d1d5db;line-height:1.6}
 #btTool table{width:100%;border-collapse:collapse}#btTool td{padding:2px 4px;border-bottom:1px solid #374151}#btTool td.v{text-align:right;font-variant-numeric:tabular-nums}#btTool tr.on td{background:#2f6f8f}
 #btTool input[type=number]{width:56px;font-family:inherit}#btTool h4{margin:10px 0 2px;color:#93c5fd;font-size:13px}#btTool small{color:#9ca3af}#btTool .big{font-size:20px;font-weight:700;color:#fde68a}#btTool #btSec{position:absolute;left:0;top:0;width:100%;height:100%;z-index:5;display:none;background:transparent;cursor:crosshair}#btTool label{cursor:pointer}
 #btTool .bt-tooth {
   position: absolute;
   transform: translate(-50%, -50%);
   padding: 2px 6px;
   border: 1px solid rgba(168, 159, 143, .55);
   border-radius: 999px;
   background: rgba(15, 14, 12, .78);
   backdrop-filter: blur(3px);
   color: #f0ebe1;
   font: bold 12px/16px sans-serif;
   pointer-events: auto;
   cursor: pointer;
   user-select: none;
 }
 #btTool .bt-tooth:hover {
   border-color: #e7cfa0;
   box-shadow: 0 0 0 1px #e7cfa0;
   transform: translate(-50%, -50%) scale(1.12);
 }
 #btTool .bt-tooth.on {
   border-color: #f3e3bd;
   background: #d9bd7c;
   color: #15110a;
   cursor: default;
 }
 #btTool .bt-side { font-size: 14px }
 #btTool .bt-side.m { color: #fca5a5 }
 #btTool .bt-side.d { color: #93c5fd }
 #btTool td.bt-pick { cursor: pointer }
 #btTool td.bt-pick:hover { color: #e7cfa0 }`;document.head.appendChild(s)}
async function open(mode,view){if(!window.THREE)return alert('3D 元件沒有載入（web/vendor/three.min.js）');css();
  if(!M){M=document.createElement('div');M.id='btTool';document.body.appendChild(M);
  M.innerHTML=`<div class="cv"><canvas id="btOv" style="pointer-events:none;z-index:2"></canvas><div id="btLabs" style="position:absolute;inset:0;pointer-events:none;z-index:3"></div>
     <div style="position:absolute;left:10px;top:10px;display:flex;gap:4px;flex-wrap:wrap;z-index:4" id="btViews"></div>
     <canvas id="btSec"></canvas><div id="btMsg" style="position:absolute;left:50%;top:45%;transform:translate(-50%,-50%);font-size:16px;color:#cbd5e1;z-index:6"></div>
     <div style="position:absolute;left:10px;bottom:10px;background:rgba(0,0,0,.55);padding:6px 10px;border-radius:6px;font-size:12px;z-index:4">左鍵拖曳空白＝旋轉　右鍵拖曳＝移動　滾輪＝縮放　點模型＝放點　拖曳點＝調整　空白鍵＝在滑鼠位置放點</div></div>
   <div class="side"><div class="hd"><b>口掃模型</b><button class="p" id="btFill" title="把 Bolton 總寬、Curve of Spee 填進 Diagnosis，並把修正後的點存給 AI 學習">填入＋AI 學習</button><button id="btClose">關閉</button></div>
   <div style="display:flex;gap:4px;padding:8px 14px 0"><button data-m="view" style="flex:1">模型檢視</button><button data-m="bolton" style="flex:1">Bolton</button><button data-m="cos" style="flex:1">Curve of Spee</button><button data-m="ojob" style="flex:1">OJ／OB</button></div>
   <div class="sc" id="btSc"></div></div>`;
  M.querySelector('#btClose').onclick=()=>{M.style.display='none'};M.querySelector('#btFill').onclick=fill;
  M.querySelectorAll('[data-m]').forEach(b=>b.onclick=()=>setMode(b.dataset.m));labelBox=M.querySelector('#btLabs');ov=M.querySelector('#btOv');init3d();secBind()}
  M.style.display='flex';resize();await setMode(mode||ST.mode||'view');if(view&&ST.mode==='view')setView(view)}
function init3d(){const cv=M.querySelector('.cv');R3=new THREE.WebGLRenderer({antialias:true});R3.setPixelRatio(window.devicePixelRatio||1);cv.insertBefore(R3.domElement,cv.firstChild);
  scene=new THREE.Scene();scene.background=new THREE.Color(0x111827);camera=new THREE.OrthographicCamera(-50,50,50,-50,-3000,3000);camera.position.set(0,0,1000);scene.add(camera);
  scene.add(new THREE.AmbientLight(0xffffff,.45));const dl=new THREE.DirectionalLight(0xffffff,.75);dl.position.set(30,40,100);camera.add(dl);
  rig=new THREE.Group();scene.add(rig);raycaster=new THREE.Raycaster();extra=new THREE.Group();bind();window.addEventListener('resize',()=>{if(M&&M.style.display!=='none'){resize();draw()}});
  if(window.ModelShow)ModelShow.mount({box:cv,gl:R3,scene,camera,rig,VIEW,draw,teeth:teethOf})}                    // 模型上的畫筆、裝置圖示（model_show）
function resize(){const cv=M.querySelector('.cv'),r=cv.getBoundingClientRect();R3.setSize(r.width,r.height);ov.width=r.width;ov.height=r.height;ov.style.width=r.width+'px';ov.style.height=r.height+'px';cam();if(ST.mode==='ojob')secDraw()}
function cam(){const r=M.querySelector('.cv').getBoundingClientRect(),a=r.width/Math.max(1,r.height);camera.left=-VS*a/2;camera.right=VS*a/2;camera.top=VS/2;camera.bottom=-VS/2;camera.updateProjectionMatrix()}
function draw(){if(!R3)return;if(window.ModelShow)ModelShow.update(ST.mode==='view');R3.render(scene,camera);drawInset();overlay();labels()}
// ---------- 左下輔助視角：從跟主畫面垂直的方向看「目前這一點」（主畫面看咬合面 → 這裡看頰側；主畫面看頰側／正面 → 這裡看咬合面）----------
let INS=null;const cam2=new THREE.OrthographicCamera(-1,1,1,-1,-3000,3000);
const curKey=()=>{const L=PTS();return L[cur]&&L[cur][0]};
function drawInset(){INS=null;if(!['bolton','cos'].includes(ST.mode)||!ST.inset)return;const H=host(),k=curKey(),mk=k&&markers[k];if(!H||!mk)return;
  scene.updateMatrixWorld(true);const P=new THREE.Vector3();mk.getWorldPosition(P);const X=MESH[ST.arch];if(!X)return;
  const nW=new THREE.Vector3(0,0,1).applyQuaternion(rig.quaternion).normalize(),fW=new THREE.Vector3(0,1,0).applyQuaternion(rig.quaternion).normalize();
  let dir,up,lab;if(Math.abs(nW.z)>0.7){const q=C.toC(X.F,SP()[k]||[0,0,0]);dir=new THREE.Vector3(q[0],q[1],0);if(dir.length()<1)dir.set(0,1,0);dir.normalize().applyQuaternion(rig.quaternion);up=nW.clone();lab='頰側'}
  else{dir=nW.clone();up=fW.clone();lab='咬合面'}
  const el=R3.domElement,W=el.clientWidth,Hc=el.clientHeight,w=Math.min(320,W*.3),h=w*.72,x=12,y=Hc-h-52,hs=6.5;
  cam2.left=-hs*w/h;cam2.right=hs*w/h;cam2.top=hs;cam2.bottom=-hs;cam2.position.copy(P).addScaledVector(dir,300);cam2.up.copy(up);cam2.lookAt(P);
  // 擋在這一點前面的牙齒／牙齦切掉：沿視線找「這一點所在的牙面」（離這一點最近、在鏡頭這一側的交點），只保留它前面 1.5 mm 以後的東西
  let cut=false;cam2.near=-3000;{const rc=new THREE.Raycaster(cam2.position.clone(),dir.clone().negate());const hs=rc.intersectObject(H,false).filter(x=>x.distance<=300.6);
    if(hs.length){const t=hs[hs.length-1].distance;if(t-1.5>0){cam2.near=t-1.5;cut=hs.length>1||t<299}}}
  cam2.updateProjectionMatrix();cam2.updateMatrixWorld(true);
  R3.setScissorTest(true);R3.setViewport(x,Hc-y-h,w,h);R3.setScissor(x,Hc-y-h,w,h);R3.render(scene,cam2);R3.setScissorTest(false);R3.setViewport(0,0,W,Hc);
  INS={x,y,w,h,lab:lab+(cut?'，前面擋住的已切開':'')}}
const inIns=e=>{if(!INS)return false;const r=R3.domElement.getBoundingClientRect(),px=e.clientX-r.left,py=e.clientY-r.top;return px>=INS.x&&px<=INS.x+INS.w&&py>=INS.y&&py<=INS.y+INS.h};
// 比例尺（實際 mm）＋格線
function overlay(){const g=ov.getContext('2d'),W=ov.width,H=ov.height;g.clearRect(0,0,W,H);const ppm=H/VS;
  if(INS){g.save();g.strokeStyle='#facc15';g.lineWidth=2;g.strokeRect(INS.x,INS.y,INS.w,INS.h);g.fillStyle='rgba(17,24,39,.85)';g.fillRect(INS.x,INS.y-22,INS.w,22);
    g.fillStyle='#fde68a';g.font='13px sans-serif';g.fillText(`輔助視角（${INS.lab}）：在這裡拖曳／點一下＝調整黃色這一點`,INS.x+6,INS.y-6);
    g.strokeStyle='rgba(250,204,21,.6)';g.lineWidth=1;const cx=INS.x+INS.w/2,cy=INS.y+INS.h/2;g.beginPath();g.moveTo(cx-10,cy);g.lineTo(cx+10,cy);g.moveTo(cx,cy-10);g.lineTo(cx,cy+10);g.stroke();g.restore()}
  if(gridOn){const step=ppm*VS>0&&ppm>6?1:5;g.lineWidth=1;for(let mm=0;mm*ppm<Math.max(W,H);mm+=step){const x=W/2+mm*ppm,x2=W/2-mm*ppm,y=H/2+mm*ppm,y2=H/2-mm*ppm,major=mm%10===0;
      g.strokeStyle=major?'rgba(255,255,255,.28)':(mm%5===0?'rgba(255,255,255,.15)':'rgba(255,255,255,.06)');g.beginPath();[x,x2].forEach(v=>{g.moveTo(v,0);g.lineTo(v,H)});[y,y2].forEach(v=>{g.moveTo(0,v);g.lineTo(W,v)});g.stroke()}}
  const nice=[1,2,5,10,20,50].find(v=>v*ppm>=80)||50,L=nice*ppm,x0=W-L-24,y0=H-44;g.fillStyle='rgba(0,0,0,.55)';g.fillRect(x0-10,y0-24,L+20,40);
  g.strokeStyle='#fff';g.lineWidth=3;g.beginPath();g.moveTo(x0,y0);g.lineTo(x0+L,y0);g.moveTo(x0,y0-6);g.lineTo(x0,y0+6);g.moveTo(x0+L,y0-6);g.lineTo(x0+L,y0+6);g.stroke();
  if(nice>=2){g.lineWidth=1;for(let i=1;i<nice;i++){const x=x0+i*ppm;g.beginPath();g.moveTo(x,y0-3);g.lineTo(x,y0+3);g.stroke()}}
  g.fillStyle='#fff';g.font='bold 13px sans-serif';g.textAlign='center';g.fillText(nice+' mm（實際大小）',x0+L/2,y0-9);g.textAlign='left'}
// ---------- 讀 STL ----------
async function loadArch(arch){if(MESH[arch])return MESH[arch];const X=await loadRaw(arch);const o=arch==='upper'?'lower':'upper';
  if(!MESH[o]&&!loadArch.busy){loadArch.busy=1;try{await loadRaw(o)}catch(e){}loadArch.busy=0}reconcile();return X}
// 上下顎是咬合對齊的口掃時：兩顎的「往前」方向應該一樣；不一樣＝其中一顎前後判斷反了，把比較沒把握的那一顎用另一顎的方向重算
function reconcile(){const U=MESH.upper,L=MESH.lower;if(!U||!L||U.rc)return;U.rc=L.rc=1;const dt=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  if(dt(U.F.z,L.F.z)>-0.8||dt(U.F.y,L.F.y)>0.3)return;
  const [W,a,S]=(U.F.sc||0)>=(L.F.sc||0)?[L,'lower',U]:[U,'upper',L];let nf;try{nf=C.frame(W.pos,a,S.F.y)}catch(e){return}
  W.F=nf;W.mesh.matrix.copy(frameMatrix(nf));W.HM=null;W.fixed=true;Object.keys(SNC).forEach(k=>delete SNC[k]);
  const P=ST[a];if(P.ai&&JSON.stringify(P.ai)===JSON.stringify(P.pts))P.pts={}}                    // 之前 AI 用反的方向點的、你還沒改過 → 重新預估
async function loadRaw(arch){if(MESH[arch])return MESH[arch];const key=(typeof WS_P!=='undefined'&&WS_P)||'';const msg=(M&&M.querySelector('#btMsg'))||{set textContent(v){}};
  msg.textContent='讀取 '+NAME[arch]+' STL…';const f=await (await fetch('/api/bolton/files?key='+encodeURIComponent(key))).json();if(f.error)throw new Error(f.error);
  const rel=f[arch];if(!rel)throw new Error('病人資料夾裡找不到'+NAME[arch]+'的 STL（檔名要有 upper／lower）');
  const buf=await (await fetch('/api/diagnosis/file?key='+encodeURIComponent(key)+'&rel='+encodeURIComponent(rel))).arrayBuffer();const pos=C.parseSTL(buf);if(!pos.length){msg.textContent='';throw new Error(NAME[arch]+'的 STL 檔案不完整，讀不到模型')}
  const F=C.frame(pos,arch),g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(pos,3));g.computeVertexNormals();g.computeBoundingSphere();
  const mesh=new THREE.Mesh(g,new THREE.MeshPhongMaterial({color:0xe9e1d3,specular:0x333333,shininess:30,side:THREE.DoubleSide}));mesh.matrixAutoUpdate=false;mesh.matrix.copy(frameMatrix(F));
  msg.textContent='';MESH[arch]={pos,F,mesh,rel,g};return MESH[arch]}
function frameMatrix(F){const B=new THREE.Matrix4().makeBasis(new THREE.Vector3(...F.x),new THREE.Vector3(...F.y),new THREE.Vector3(...F.z)).transpose();return B.multiply(new THREE.Matrix4().makeTranslation(-F.c[0],-F.c[1],-F.c[2]))}
function clearRig(){
  Object.values(markers).forEach(o=>o.parent&&o.parent.remove(o));
  dropExtra();
  while(rig.children.length)rig.remove(rig.children[0]);
  markers={};
  hitTargets=[];
  setCursor('');
}
// ---------- 模式 ----------
async function setMode(m){ST.mode=m;save();M.querySelectorAll('[data-m]').forEach(b=>b.classList.toggle('on',b.dataset.m===m));clearRig();cur=0;measA=null;measOn=false;
  const vb=M.querySelector('#btViews'),secOn=m==='ojob';M.querySelector('#btSec').style.display=secOn?'block':'none';labelBox.style.display=secOn?'none':'';
  try{if(m==='ojob'){vb.innerHTML='';await loadArch('lower');await loadArch('upper');OJS();await ojDefaults(false);const sec=M.querySelector('#btSec');
      if(ST.ojob.step!=='cut'||!sfCalc()){ST.ojob.step='plane';sec.style.display='none';labelBox.style.display='';const X=MESH.upper;rig.add(X.mesh);X.mesh.add(extra);
        vb.innerHTML='<button data-v="occ">咬合面</button><button data-v="front">正面</button><button id="btGrid">格線</button>';setView('occ')}
      else{sec.style.display='block';labelBox.style.display='none';ojPrep();ojMeshes();await ojLearn();for(const sd of ['R','L']){const O=ST.ojob[sd];if(!O.U&&!O.L&&!O.manual)ojAuto(sd,false)}ojFit()}}
    else if(m==='view'){vb.innerHTML='<button id="btGrid">格線</button>';                          // 角度、看哪一顎的按鈕在右邊面板（panel）
      const L=await loadArch('lower');let U=null;try{U=await loadArch('upper')}catch(e){if(/不完整/.test(e.message)){const n=document.createElement('span');n.textContent=e.message;n.style.cssText='align-self:center;color:#fca5a5';vb.append(n)}}
      VIEW.lower=new THREE.Mesh(L.g,new THREE.MeshPhongMaterial({color:0xe9e1d3,specular:0x333333,shininess:30,side:THREE.DoubleSide}));
      const Mx=frameMatrix(L.F);VIEW.lower.matrixAutoUpdate=false;VIEW.lower.matrix.copy(Mx);rig.add(VIEW.lower);
      if(U){VIEW.upper=new THREE.Mesh(U.g,new THREE.MeshPhongMaterial({color:0xd9cdb8,specular:0x333333,shininess:30,side:THREE.DoubleSide,transparent:true,opacity:1}));VIEW.upper.matrixAutoUpdate=false;VIEW.upper.matrix.copy(Mx);rig.add(VIEW.upper)}else VIEW.upper=null;
      if(!U)want='both';
      rig.add(extra);setView('front')}
    else{vb.innerHTML='<button data-v="occ">咬合面</button><button data-v="front">正面</button><button data-v="right">◀ 側面</button><button data-v="left">側面 ▶</button><button id="btGrid">格線</button><button id="btIns" title="左下角從垂直方向看目前這一點，可以直接在那裡拖">輔助視角</button>'+(m==='bolton'?'<button id="btFlip" title="牙位左右顛倒時按這個">左右對調</button>':'');
      if(m==='cos')ST.arch='lower';const X=await loadArch(ST.arch);rig.add(X.mesh);X.mesh.add(extra);
      if(m==='bolton'&&!Object.keys(A().pts).length&&!A().manualOnly)await ai(false);
      if(m==='cos'){if(!Object.keys(ST.lower.pts).length){await ai(false,'lower')}recos()}
      setView('occ')}
    vb.querySelectorAll('[data-v]').forEach(b=>b.onclick=()=>setView(b.dataset.v));const gb=vb.querySelector('#btGrid');if(gb){gb.classList.toggle('on',gridOn);gb.onclick=()=>{gridOn=!gridOn;gb.classList.toggle('on',gridOn);draw()}}const ib=vb.querySelector('#btIns');if(ib){ib.classList.toggle('on',ST.inset!==false);ib.onclick=()=>{ST.inset=ST.inset===false;ib.classList.toggle('on',ST.inset);save();draw()}}
    const fb=vb.querySelector('#btFlip');if(fb)fb.onclick=flipLR}catch(e){M.querySelector('#btMsg').textContent='❌ '+e.message}
  refresh()}
const Q=cols=>new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(...cols[0]),new THREE.Vector3(...cols[1]),new THREE.Vector3(...cols[2])));
function viewQ(v){if(v==='front')return Q([[-1,0,0],[0,0,1],[0,1,0]]);if(v==='right')return Q([[0,0,1],[1,0,0],[0,1,0]]);if(v==='left')return Q([[0,0,-1],[-1,0,0],[0,1,0]]);
  if(v==='uocc')return Q([[-1,0,0],[0,1,0],[0,0,-1]]);return new THREE.Quaternion()}
// 要看哪一顎：want＝醫師按的；看咬合面時自動只留那一顎，回到正面、側面再恢復
let want='both',shown='both';
function showArch(a){shown=a;
  if(VIEW.upper){VIEW.upper.visible=a!=='lower';VIEW.upper.material.opacity=1}
  if(VIEW.lower)VIEW.lower.visible=a!=='upper'||!VIEW.upper;
  M.querySelectorAll('[data-arch]').forEach(b=>b.classList.toggle('on',b.dataset.arch===a))}
function setView(v){rig.position.set(0,0,0);let q=new THREE.Quaternion();
  if(ST.mode==='view'){// 下顎座標：x＝病人右、y＝前、z＝往上（咬合）
    q=viewQ(v);
    showArch(v==='uocc'?'upper':v==='locc'?'lower':want);VS=v==='front'||v==='right'||v==='left'?60:80}
  else{if(v==='front')q.setFromAxisAngle(new THREE.Vector3(1,0,0),-Math.PI/2);
    if(v==='right'||v==='left'){q.setFromAxisAngle(new THREE.Vector3(1,0,0),-Math.PI/2);q.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),(v==='right'?1:-1)*Math.PI/2))}VS=80}
  rig.quaternion.copy(q);cam();refresh()}
async function ai(ask,arch){arch=arch||ST.arch;const X=await loadArch(arch);const S=ST[arch];if(ask&&Object.keys(S.pts).length&&!confirm('AI 會取代目前這一顎的點（可以按「復原」回來）。要繼續嗎？'))return;
  const s=M.querySelector('#btAIs');if(s)s.textContent='AI 預估中…';await new Promise(r=>setTimeout(r,30));
  try{let learned=[];try{learned=(await (await fetch('/api/bolton/model?arch='+arch)).json()).cases||[]}catch(e){}
    const r=C.predict(X.pos,arch,learned,ST.flip[arch],X.F);if(arch===ST.arch)snap();const P={};r.teeth.forEach(t=>{P[t.t+'m']=t.m;P[t.t+'d']=t.d});S.pts=P;S.ai=JSON.parse(JSON.stringify(P));S.manualOnly=false;cur=0;save();
    if(s)s.textContent=`AI 已預估（參考 ${learned.length} 個你修正過的病例${learned.length<2?'，目前用平均牙齒寬度':''}${X.fixed?'；已依另一顎自動校正前後方向':''}）。請逐點檢查、拖曳修正`}catch(e){if(s)s.textContent='AI 預估失敗：'+e.message}}
function recos(){const X=MESH.lower;if(!X)return;if(!X.HM)X.HM=C.heightmap(X.pos,X.F);COS=C.cos(X.pos,X.F,X.HM,ST.lower.pts,ST.cos.fix)||{pts:{}}}
function flipLR(){snap();const P=A().pts,N={};const pair=t=>({1:2,2:1,3:4,4:3}[Math.floor(t/10)])*10+t%10;Object.keys(P).forEach(k=>{N[pair(parseInt(k))+k.slice(-1)]=P[k]});
  A().pts=N;ST.flip[ST.arch]=!ST.flip[ST.arch];save();refresh()}
// ---------- 畫點、面板 ----------
function host(){if(ST.mode==='ojob')return OJS().step==='plane'&&MESH.upper?MESH.upper.mesh:null;return ST.mode==='view'?null:MESH[ST.arch]&&MESH[ST.arch].mesh}
function refresh(){if(!M)return;CAL=null;const P=SP(),L=PTS();if(cur>=L.length)cur=0;
  Object.values(markers).forEach(o=>o.parent&&o.parent.remove(o));
  markers={};
  hitTargets=[];
  dropExtra();
  const V=(p)=>new THREE.Vector3(...p),line=(a,b,col,dash)=>{
    const g=new THREE.BufferGeometry().setFromPoints([V(a),V(b)]);
    const look={color:col,depthTest:false};
    const l=new THREE.Line(g,dash?new THREE.LineDashedMaterial({...look,dashSize:.6,gapSize:.4}):new THREE.LineBasicMaterial(look));
    if(dash)l.computeLineDistances();
    l.renderOrder=9;
    extra.add(l);
  };
  const H=host();
  if(H){
    Object.entries(P).forEach(([k,p])=>{
      if(p)addPoint(H,k,ST.mode==='bolton'?disp(k):p,!!L[cur]&&L[cur][0]===k);
    });
    if(ST.mode==='bolton')TEETH[ST.arch].forEach(t=>{
      const mine=t===curTooth();
      if(!P[t+'m']||!P[t+'d']||(mine?ST.caliper!==false:!showAll))return;
      line(disp(t+'m'),disp(t+'d'),0x94a3b8);
    });
    if(ST.mode==='bolton'&&ST.caliper!==false)caliper(curTooth(),H);
    if(ST.mode==='bolton'&&A().arc&&A().arc.on){const ar=arcCalc(ST.arch);if(ar){for(let i=1;i<ar.pts3.length;i++)line(ar.pts3[i-1],ar.pts3[i],0x4ade80);
      ['AR','AL','AF'].forEach(k=>{const p=k==='AF'?ar.front3:A().arc[k];if(!p)return;
        const s=new THREE.Mesh(ball(.45),new THREE.MeshBasicMaterial({color:0x4ade80,depthTest:false}));
        s.renderOrder=11;
        s.position.set(...p);
        H.add(s);
        addHit(s,k,HIT_R.arc,.45);
      })}}
    if(ST.mode==='cos'&&COS&&COS.n){const X=MESH.lower,F=X.F,c=k=>COS.pts[k];
      // 平面：三點的三角形（半透明）＋往外延伸
      const a=c('C46'),b=c('C36'),e=c('CInc');if(a&&b&&e){const A0=C.toC(F,a),B0=C.toC(F,b),E0=C.toC(F,e),n=COS.n,ctr=[0,1,2].map(i=>(A0[i]+B0[i]+E0[i])/3);
        let e1=[1-n[0]*n[0],-n[0]*n[1],-n[0]*n[2]];const l1=Math.hypot(...e1);e1=e1.map(v=>v/l1);const e2=[n[1]*e1[2]-n[2]*e1[1],n[2]*e1[0]-n[0]*e1[2],n[0]*e1[1]-n[1]*e1[0]];
        const P2=(u,w)=>C.fromC(F,[0,1,2].map(i=>ctr[i]+e1[i]*u+e2[i]*w)),HU=34,HW=30;
        const g=new THREE.BufferGeometry().setFromPoints([V(P2(-HU,-HW)),V(P2(HU,-HW)),V(P2(HU,HW)),V(P2(-HU,HW))]);g.setIndex([0,1,2,0,2,3]);
        const pl=new THREE.Mesh(g,new THREE.MeshBasicMaterial({color:0x38bdf8,transparent:true,opacity:.2,side:THREE.DoubleSide,depthTest:true,depthWrite:false}));pl.renderOrder=8;extra.add(pl);
        for(let u=-HU;u<=HU+.01;u+=HU/Math.round(HU/10))line(P2(u,-HW),P2(u,HW),0x3b82a6);for(let w=-HW;w<=HW+.01;w+=HW/Math.round(HW/10))line(P2(-HU,w),P2(HU,w),0x3b82a6);
        line(a,b,0xffffff);line(b,e,0xffffff);line(e,a,0xffffff)}
      ['CDL','CDR'].forEach(k=>{const p=c(k);if(!p||!a)return;const q=C.toC(F,p),A0=C.toC(F,a),n=COS.n,d=(A0[0]-q[0])*n[0]+(A0[1]-q[1])*n[1]+(A0[2]-q[2])*n[2];const foot=C.fromC(F,[q[0]+n[0]*d,q[1]+n[1]*d,q[2]+n[2]*d]);line(p,foot,0xfacc15,true)})}}
  if(ST.mode==='ojob'&&H){const Q=OJS().plane;if(Q.S16&&Q.S26)line(Q.S16,Q.S26,0xfacc15);if(Q.S16&&Q.S26&&Q.SI){const m=Q.S16.map((v,i)=>(v+Q.S26[i])/2),d=V3.n(V3.sub(Q.SI,m));line(m,Q.SI.map((v,i)=>v+d[i]*6),0x4ade80);line(Q.S16,Q.SI,0x94a3b8,true);line(Q.S26,Q.SI,0x94a3b8,true)}}
  if(ST.mode==='view')ST.meas.forEach(m=>{line(m.a,m.b,0xfacc15)});if(measA&&ST.mode==='view'){const s=new THREE.Mesh(new THREE.SphereGeometry(.35,10,8),new THREE.MeshBasicMaterial({color:0xfacc15,depthTest:false}));s.position.set(...measA);s.renderOrder=10;extra.add(s)}
  if(!NOPANEL)panel();draw();if(ST.mode==='ojob')secDraw()}
const ANGLES=[['front','正面'],['right','右側'],['left','左側'],['uocc','上顎咬合面'],['locc','下顎咬合面']],ARCHES=[['both','上下顎都看'],['upper','只看上顎'],['lower','只看下顎']];
// 每顆牙的近心、遠心點（模型檢視的座標）：先用醫師點好的，沒有的用自動預估
function teethOf(arch){const X=MESH[arch],V=VIEW[arch],out={};if(!X||!V)return out;
  const P={};try{C.predict(X.pos,arch,[],ST.flip[arch],X.F).teeth.forEach(t=>{P[t.t+'m']=t.m;P[t.t+'d']=t.d})}catch(e){}
  Object.assign(P,Object.fromEntries(Object.entries(ST[arch].pts||{}).filter(([,p])=>p)));
  const at=p=>new THREE.Vector3(...p).applyMatrix4(V.matrix).toArray();
  TEETH[arch].forEach(t=>{if(P[t+'m']&&P[t+'d'])out[t]={m:at(P[t+'m']),d:at(P[t+'d'])}});return out}
function panel(){const sc=M.querySelector('#btSc'),L=PTS(),k=L[cur],f=x=>x==null?'–':x.toFixed(1);
  if(ST.mode==='view'){const U=MESH.upper,Lo=MESH.lower;
    sc.innerHTML=`<div class="tip">上下顎依口掃的咬合位置一起顯示。用的是<b>正交投影</b>（沒有透視），右下角比例尺就是實際 mm，可以直接拿來目測；「格線」每格 1 mm（粗線 5、10 mm）。<br><small>${Lo?Lo.rel:''}<br>${U?U.rel:''}</small></div>
      <div class="bt-views"><b>看的角度</b><div>${ANGLES.map(([v,n])=>`<button data-v="${v}">${n}</button>`).join('')}</div>
        <b>看哪一顎</b><div>${ARCHES.map(([a,n])=>`<button data-arch="${a}" class="${shown===a?'on':''}" ${U?'':'disabled'}>${n}</button>`).join('')}</div></div>
      <div style="margin-top:6px;display:flex;gap:6px"><button id="btMeas" class="${measOn?'on':''}">📏 量距離</button><button id="btMeasC">清除量測</button></div>
      <div class="tip" style="font-size:12px">量距離：按「量距離」→ 在模型上點兩點，就會顯示兩點之間的 3D 距離。</div>
      <table>${ST.meas.map((m,i)=>`<tr><td>量測 ${i+1}</td><td class="v">${D3(m.a,m.b).toFixed(1)} mm</td></tr>`).join('')}</table>`;
    sc.querySelectorAll('[data-v]').forEach(b=>b.onclick=()=>setView(b.dataset.v));
    sc.querySelectorAll('[data-arch]').forEach(b=>b.onclick=()=>{want=b.dataset.arch;showArch(want);refresh()});
    sc.querySelector('#btMeas').onclick=()=>{measOn=!measOn;measA=null;refresh()};sc.querySelector('#btMeasC').onclick=()=>{ST.meas=[];measA=null;save();refresh()};return}
  if(ST.mode==='bolton'){
    sc.innerHTML=`<div style="display:flex;gap:4px"><button data-a="upper" style="flex:1" class="${ST.arch==='upper'?'on':''}">上顎</button><button data-a="lower" style="flex:1" class="${ST.arch==='lower'?'on':''}">下顎</button></div>
     <div style="display:flex;gap:6px;margin-top:6px">
       <button data-overview class="${cur<0?'on':''}" style="flex:1" title="不選任何一顆牙，只看牙位分布。在模型外的空白處雙擊也可以">只看牙位</button>
       <button data-mdall class="${showAll?'on':''}" style="flex:1" title="同時看到整顎每顆牙的近心（紅）、遠心（藍）點">顯示全部 MD 點</button></div>
     <div class="tip"><b>${NAME[ST.arch]}</b>　下一點：<b style="color:#facc15">${k?k[1]:'—'}</b><br><small>點模型上的牙位數字＝換牙</small><br><small>${MESH[ST.arch]?MESH[ST.arch].rel:''}</small><div id="btDz"></div>
       ${curTooth()&&ST.caliper!==false?`<div style="margin-top:6px;padding-top:6px;border-top:1px solid #374151">${curTooth()} 的卡尺方向 <b id="btRotV" style="color:#fde68a">${((A().rot||{})[curTooth()]||0)?((A().rot||{})[curTooth()]>0?'+':'')+(A().rot||{})[curTooth()]+'°':'沿牙弓'}</b>
         <button data-rot="-2" title="快捷鍵 [">⟲ 2°</button> <button data-rot="2" title="快捷鍵 ]">⟳ 2°</button> <button data-rot="0">回到沿牙弓</button>
         <br>傾斜（沿牙齒長軸） <b id="btTiltV" style="color:#c4b5fd">${((A().tilt||{})[curTooth()]||0)?((A().tilt||{})[curTooth()]>0?'+':'')+(A().tilt||{})[curTooth()]+'°':'0°'}</b> <button data-tilt="-2">◁ 2°</button> <button data-tilt="2">▷ 2°</button> <button data-tilt="0">歸零</button>
         <br><small style="color:#9ca3af">直接拖模型上的把手：<b style="color:#fb923c">橘色</b>＝咬合面看時轉（對齊頰舌連線）；<b style="color:#c4b5fd">紫色</b>＝頰側／正面看時傾斜（對齊牙齒長軸）</small></div>`:''}</div>
     <div style="display:flex;gap:6px;flex-wrap:wrap"><button class="p" id="btAI">🤖 AI 預估位置</button><button id="btPrev">◀ 上一點</button><button id="btNext">下一點 ▶</button><button id="btDel">刪除這點</button><button id="btUndo">復原</button><button id="btClr" title="把這一顎的點全部清掉，自己從頭點">🧹 全部清除</button></div>
     <div style="margin-top:8px;padding:8px 10px;background:#1f2937;border-radius:8px"><label><input type="checkbox" id="btCal" ${ST.caliper!==false?'checked':''}> <b>游標卡尺</b>：寬度＝紅、藍兩片面的距離</label>
       <div style="font-size:12px;color:#9ca3af;margin-top:2px">把紅點、藍點拖到近心、遠心最突出的地方，讓兩片面剛好夾住牙齒；點偏頰側、舌側、高低都不影響長度。</div>
</div>
     <label style="display:block;margin-top:6px"><input type="checkbox" id="btLink" ${ST.link?'checked':''}> 相鄰兩顆牙的接觸點一起放、一起拖 <small>（預設關閉：每顆牙的近心、遠心各自點）</small></label>
     <div style="font-size:12px;color:#9ca3af;margin-top:2px"><span style="color:#f87171">●</span> 近心　<span style="color:#60a5fa">●</span> 遠心${showAll?'（畫面上各往自己的牙齒內側偏一點，避免疊在一起；量的是原位置）':''}</div>
     <div id="btAIs" style="color:#9ca3af;margin-top:4px">${A().manualOnly&&!Object.keys(A().pts).length?'已清除：請從 '+(k?k[1]:'')+' 開始自己點':''}</div>
     <table><tr><td><small>牙位</small></td><td class="v"><small>寬度 mm</small></td><td class="v"><small>手動</small></td><td class="v"><small>缺</small></td></tr>${TEETH[ST.arch].map(t=>{const w=width(ST.arch,t),on=k&&parseInt(k[0])===t;
       return `<tr class="${on?'on':''}"><td class="bt-pick" data-pick="${t}">${t}</td><td class="v bt-pick" data-pick="${t}">${f(w)}</td><td class="v"><input type="number" step="0.1" data-t="${t}" value="${A().manual[t]||''}"></td><td class="v"><input type="checkbox" data-mi="${t}" ${A().missing[t]?'checked':''}></td></tr>`}).join('')}</table>`;
    const U=sums('upper'),Lo=sums('lower');let h=`<h4>總寬</h4><table><tr><td></td><td class="v">3-3</td><td class="v">6-6</td></tr><tr><td>上顎</td><td class="v">${f(U['33'])}</td><td class="v">${f(U['66'])}</td></tr><tr><td>下顎</td><td class="v">${f(Lo['33'])}</td><td class="v">${f(Lo['66'])}</td></tr></table>`;
    if(U['33']&&Lo['33'])h+=`<div style="margin-top:4px">Anterior ${(Lo['33']/U['33']*100).toFixed(1)}%　<small>（77.2±1.65）</small></div>`;if(U['66']&&Lo['66'])h+=`<div>Overall ${(Lo['66']/U['66']*100).toFixed(1)}%　<small>（91.3±1.91）</small></div>`;
    sc.insertAdjacentHTML('beforeend',h+arcPanel()+'<div class="tip" style="font-size:12px">缺牙或要用別的數字：勾「缺」，在「手動」填寬度（例如用對側同名牙）。寬度＝游標卡尺兩片面的距離（沿近遠心方向；點偏頰舌、高低都不影響）。</div>');arcBind(sc);
    sc.querySelectorAll('[data-a]').forEach(b=>b.onclick=async()=>{ST.arch=b.dataset.a;await setMode('bolton')});
    sc.querySelector('#btAI').onclick=async()=>{await ai(true);refresh()};sc.querySelector('#btPrev').onclick=()=>step(-1);sc.querySelector('#btNext').onclick=()=>step(1);
    sc.querySelector('[data-overview]').onclick=()=>overview(cur>=0);
    sc.querySelector('[data-mdall]').onclick=()=>setShowAll(!showAll);
    sc.querySelectorAll('[data-pick]').forEach(b=>b.onclick=()=>selectTooth(+b.dataset.pick));
    showHeight();
    sc.querySelector('#btDel').onclick=delCur;sc.querySelector('#btUndo').onclick=undo;
    sc.querySelector('#btClr').onclick=()=>{if(!confirm('清除'+NAME[ST.arch]+'全部的點，自己從頭點？（可以按「復原」回來）'))return;snap();A().pts={};A().manualOnly=true;cur=0;save();refresh()};
    sc.querySelector('#btLink').onchange=e=>{ST.link=e.target.checked;save()};
    {const cb=sc.querySelector('#btCal');if(cb)cb.onchange=e=>{ST.caliper=e.target.checked;save();refresh()};
     const rot=dv=>{const t=curTooth();if(!t)return;snap();const R=A().rot||(A().rot={});R[t]=dv===0?0:(R[t]||0)+dv;if(!R[t])delete R[t];save();refresh()};
     sc.querySelectorAll('[data-rot]').forEach(b=>b.onclick=()=>rot(+b.dataset.rot));
     sc.querySelectorAll('[data-tilt]').forEach(b=>b.onclick=()=>{const t=curTooth();if(!t)return;snap();const T=A().tilt||(A().tilt={}),dv=+b.dataset.tilt;T[t]=dv===0?0:Math.max(-45,Math.min(45,(T[t]||0)+dv));if(!T[t])delete T[t];save();refresh()})}
    sc.querySelectorAll('input[data-t]').forEach(x=>x.onchange=()=>{const v=parseFloat(x.value);if(v>0)A().manual[x.dataset.t]=v;else delete A().manual[x.dataset.t];save();refresh()});
    sc.querySelectorAll('input[data-mi]').forEach(x=>x.onchange=()=>{if(x.checked)A().missing[x.dataset.mi]=true;else delete A().missing[x.dataset.mi];save();refresh()});return}
  if(ST.mode==='ojob'){ojPanel(sc,k);return}
  // Curve of Spee
  sc.innerHTML=`<div class="tip">規則：46、36 頰側牙尖最高點＋下顎前牙最高點 → 一個平面；左側（33–35）、右側（43–45）頰側牙尖離平面最深的距離。藍色大平面每格 5 mm，方便目測。<br>下一點：<b style="color:#facc15">${k?k[1]:'—'}</b></div>
    <div style="display:flex;gap:6px;flex-wrap:wrap"><button class="p" id="btCosAI">🤖 自動找點</button><button id="btPrev">◀ 上一點</button><button id="btNext">下一點 ▶</button><button id="btUndo">復原</button></div>
    <div style="margin-top:10px">左側 Curve of Spee　<span class="big">${COS&&COS.left!=null?COS.left.toFixed(1):'–'}</span> mm</div>
    <div>右側 Curve of Spee　<span class="big">${COS&&COS.right!=null?COS.right.toFixed(1):'–'}</span> mm</div>
    <div class="tip" style="font-size:12px">拖曳 46、36、前牙的點，平面會跟著重算，最深點也會自動重找；最深點也可以自己拖（拖過就固定）。負值＝牙尖在平面上面（平坦或反向）。<br>Curve of Spee 會用到 Bolton 的牙位（知道哪顆是 33–35），Bolton 點要先大致正確。</div>`;
  sc.querySelector('#btCosAI').onclick=()=>{snap();ST.cos.fix={};save();recos();refresh()};sc.querySelector('#btPrev').onclick=()=>step(-1);sc.querySelector('#btNext').onclick=()=>step(1);
  sc.querySelector('#btUndo').onclick=undo}
function delCur(){const k=PTS()[cur]&&PTS()[cur][0];if(ST.mode==='ojob'){const O=OJS().step==='plane'?OJS().plane:ST.ojob[ST.ojob.side];if(k&&O[k]){snap();delete O[k];save();refresh()}return}if(ST.mode!=='bolton'||!k||!A().pts[k])return;snap();delete A().pts[k];save();refresh()}
function labels(){if(!labelBox)return;labelBox.querySelectorAll('.lab').forEach(e=>e.remove());const r=R3.domElement.getBoundingClientRect();scene.updateMatrixWorld(true);
  const put=(p,obj,txt,dy)=>{const v=new THREE.Vector3(...p).applyMatrix4(obj.matrixWorld).project(camera);const lx=(v.x+1)/2*r.width,ly=(1-v.y)/2*r.height+(dy||-14);if(inInset(lx,ly))return;   // 輔助視角框裡不放主畫面的標籤
    const e=document.createElement('div');e.className='lab';e.textContent=txt;e.style.left=lx+'px';e.style.top=ly+'px';labelBox.appendChild(e)};
  const H=host();
  placeBadges(H);
  sideLetters(H);
  if(ST.mode==='bolton'&&H&&CAL){const w=width(ST.arch,CAL.t);
    if(w!=null&&CAL.top)widthLabel(H,`↔ ${w.toFixed(1)} mm`);
    if(CAL.rot)put(CAL.rot,H,'⟲ 轉（咬合面看）',-14);
    if(CAL.tilt&&tiltSeen(H))put(CAL.tilt,H,'⤡ 傾斜（頰側看）',-14);
  }
  if(ST.mode==='bolton'&&H&&A().arc&&A().arc.on){const ar=arcCalc(ST.arch);const T=TEETH[ST.arch];if(ar){put(A().arc.AR,H,T[0]+' 近心',18);put(A().arc.AL,H,T[11]+' 近心',18);put(ar.front3,H,'SA '+ar.SA.toFixed(1)+' mm',-22)}}
  if(ST.mode==='ojob'&&H){const Q=OJS().plane;[['S16','16'],['S26','26'],['SI','11／21']].forEach(([k,t])=>{if(Q[k])put(Q[k],H,t)})}
  if(ST.mode==='cos'&&H&&COS){[['C46','46'],['C36','36'],['CInc','前牙']].forEach(([k,t])=>{if(COS.pts[k])put(COS.pts[k],H,t)});
    if(COS.pts.CDL&&COS.left!=null)put(COS.pts.CDL,H,'左 '+COS.left.toFixed(1)+' mm',18);if(COS.pts.CDR&&COS.right!=null)put(COS.pts.CDR,H,'右 '+COS.right.toFixed(1)+' mm',18)}
  if(ST.mode==='view'){ST.meas.forEach(m=>put([(m.a[0]+m.b[0])/2,(m.a[1]+m.b[1])/2,(m.a[2]+m.b[2])/2],rig,D3(m.a,m.b).toFixed(1)+' mm'));
    const Lo=MESH.lower;if(Lo&&Lo.g.boundingSphere){const R=Lo.g.boundingSphere.radius*.6;put([R,0,0],rig,'病人右側 R',0);put([-R,0,0],rig,'病人左側 L',0)}}
  if(ST.mode!=='view'&&H){const P=ST[ST.arch].pts,t6=ST.arch==='upper'?[16,26]:[46,36];[[t6[0],'R'],[t6[1],'L']].forEach(([t,s])=>{const p=P[t+'d'];if(p&&ST.mode==='bolton')put(p,H,s,16)})}}
// 滑鼠位置 → 射線。輔助視角把前面擋住的牙齒切掉了，射線也要從切面（cam2.near）開始，才不會打到看不見的牙壁
function aim(ev){
  scene.updateMatrixWorld(true);
  const r=R3.domElement.getBoundingClientRect(),inset=inIns(ev);
  const x=ev.clientX-r.left-(inset?INS.x:0),y=ev.clientY-r.top-(inset?INS.y:0);
  const w=inset?INS.w:r.width,h=inset?INS.h:r.height;
  const cam=inset?cam2:camera,minDist=inset?Math.max(0,cam2.near):0;
  raycaster.setFromCamera(new THREE.Vector2(x/w*2-1,-(y/h)*2+1),cam);
  raycaster.near=minDist;
  return {cam,minDist};
}
// 射線打到的全部位置，由近到遠：去掉被切掉的部分；口掃是空心的，只留面向鏡頭的外表面
function hitAll(ev,objs){
  const {minDist}=aim(ev);
  const all=raycaster.intersectObjects(objs.filter(o=>o&&o.visible),false).filter(h=>h.distance>=minDist);
  const normalMatrix=new THREE.Matrix3(),normal=new THREE.Vector3();
  const outer=all.filter(h=>{
    if(!h.face)return true;
    normalMatrix.getNormalMatrix(h.object.matrixWorld);
    normal.copy(h.face.normal).applyMatrix3(normalMatrix);
    return normal.dot(raycaster.ray.direction)<0;
  });
  return outer.length?outer:all;
}
function hit(ev,objs){
  return hitAll(ev,objs)[0];
}
// 調整已經有的點：取離原位置最近的表面；全部都太遠＝滑鼠穿過牙縫打到後面，回傳 null，點留在原位
// slide＝拖曳時滑鼠一次移動很多：深度差在範圍內就可以跟過去，不然快速拖曳會卡住
function hitNear(ev,H,prevLocal,maxJumpMm,slide){
  const hits=hitAll(ev,[H]);
  if(!hits.length)return null;
  if(!prevLocal)return hits[0];
  const prevW=new THREE.Vector3(...prevLocal).applyMatrix4(H.matrixWorld);
  let best=null;
  hits.forEach(h=>{
    const dist=h.point.distanceTo(prevW);
    if(!best||dist<best.dist)best={h,dist};
  });
  if(best.dist<=maxJumpMm)return best.h;
  if(!slide)return null;
  const depth=h=>Math.abs(h.point.clone().sub(prevW).dot(raycaster.ray.direction));
  return depth(hits[0])<=maxJumpMm?hits[0]:null;
}
const JUMP={drag:6,inset:8,place:10};                // 允許點一次移動多遠，mm
let noticeTimer=0;
function notice(txt){                                // 借用高低差那一行，4 秒後恢復
  const el=M.querySelector('#btDz');
  if(!el)return;
  el.textContent=txt;
  el.style.color=DZ_TEXT.warn;
  el.style.fontWeight='700';
  clearTimeout(noticeTimer);
  noticeTimer=setTimeout(showHeight,4000);
}
// 點一下重放已經有的點
function hitReplace(ev,H,prevLocal){
  const near=hitNear(ev,H,prevLocal,JUMP.place);
  if(near)return near;
  const first=hit(ev,[H]);
  if(!first)return null;
  const up=new THREE.Vector3(0,0,1).applyQuaternion(rig.quaternion);
  if(!inIns(ev)&&up.z>.7)return first;               // 從咬合面看，不會穿過牙縫，可以直接放到遠的地方
  notice('⚠ 離原點太遠（可能穿過牙縫），請轉回咬合面或拖曳微調');
  return null;
}
const toLocal=(obj,pw)=>{const p=pw.clone().applyMatrix4(new THREE.Matrix4().copy(obj.matrixWorld).invert());return [p.x,p.y,p.z]};
function setPt(k,p){if(ST.mode==='ojob'){OJS().plane[k]=p;return}if(/^A[RLF]$/.test(k)){A().arc[k]=p;return}if(ST.mode==='cos'){ST.cos.fix[k]=p;recos()}else A().pts[k]=p}
function place(ev){if(ST.mode==='view'){if(!measOn)return;const h=hit(ev,[VIEW.lower,VIEW.upper]);if(!h)return;const p=toLocal(rig,h.point);if(!measA){measA=p}else{ST.meas.push({a:measA,b:p});measA=null;save()}refresh();return}
  const H=host(),L=PTS();
  if(!H||!L[cur])return;
  const pk=L[cur][0],redo=ST.mode==='bolton'&&!!A().pts[pk];
  const h=redo?hitReplace(ev,H,A().pts[pk]):hit(ev,[H]);
  if(!h)return;
  snap();
  const pp=toLocal(H,h.point);
  setPt(pk,pp);
  if(ST.mode==='bolton'&&ST.link){const q=partner(pk);if(q&&!A().pts[q])A().pts[q]=pp.slice()}                 // 接觸點：相鄰那顆牙的對應點一起放
  if(!redo){                                         // 重新調整已經有的點：留在這一點，不跳到下一顆牙
    const nx=L.findIndex(([k],i)=>i>cur&&!SP()[k]);
    cur=nx>=0?nx:Math.min(cur+1,L.length-1);
  }
  save();
  refresh();
}
function insetClick(e,k){                            // 在輔助視角點一下＝微調目前這一點
  const H=host(),h=H&&hitNear(e,H,SP()[k],JUMP.inset);
  if(h){
    snap();
    setPt(k,toLocal(H,h.point));
    save();
  }
  refresh();
  if(!h)notice('這裡點不到看得見的牙面，點留在原位');
}
function bind(){const el=R3.domElement;let down=null,raf=0,hover=0;
  const hoverCursor=e=>{                             // 滑到可以拖的點上面，游標變成手
    if(hover||ST.mode==='view'||e.target!==el)return;
    hover=requestAnimationFrame(()=>{
      hover=0;
      if(!down&&ST.mode!=='view')setCursor(!inIns(e)&&pick(e)?'grab':'');
    });
  };
  el.oncontextmenu=e=>e.preventDefault();
  el.addEventListener('dblclick',e=>{                // 模型外的空白處雙擊＝只看牙位
    const H=host();
    if(ST.mode==='bolton'&&H&&cur>=0&&!inIns(e)&&!pick(e)&&!hit(e,[H]))overview(true);
  });
  el.addEventListener('mousedown',e=>{const H=host();if(H&&e.button===0&&inIns(e)&&curKey()){down={x:e.clientX,y:e.clientY,b:0,k:curKey(),moved:false,inset:true};return}
    const was=curKey(),got=H&&e.button===0?pick(e):null;
    down={x:e.clientX,y:e.clientY,b:e.button,k:got?got.k:null,moved:false};
    if(!got)return;
    down.alt=e.altKey;
    down.off=grabOffset(e,got.k);
    down.place=got.k===was&&got.off>got.seen;       // 點在目前這一點旁邊、沒有拖＝和以前一樣把點放到那裡
    setCursor('grabbing');
    const ix=PTS().findIndex(([k])=>k===got.k);
    if(ix>=0){
      cur=ix;
      refresh();
    }
  });
  window.addEventListener('mousemove',e=>{mouse=e;if(!M||M.style.display==='none')return;if(!down){hoverCursor(e);return}
    const dx=e.clientX-down.x,dy=e.clientY-down.y;if(!down.moved&&Math.hypot(dx,dy)>3){down.moved=true;if(down.k){snap();
      if(ST.mode==='bolton'&&ST.link&&!down.alt&&!/^A/.test(down.k)){const q=partner(down.k),a=A().pts[down.k],b=q&&A().pts[q];if(b&&a&&D3(a,b)<0.8)down.link=q}}}
    if(!down.moved)return;
    if(down.k){
      if(raf)return;
      const {k,link,off}=down,at=off?{clientX:e.clientX+off[0],clientY:e.clientY+off[1]}:e;
      raf=requestAnimationFrame(()=>{
        raf=0;
        if(!down)return;                             // 已經放開滑鼠
        if(k==='ROT')return rotDrag(at);
        if(k==='TILT')return tiltDrag(at);
        const H=host(),point=ST.mode==='bolton'&&!/^A/.test(k);
        if(!H||!!down.inset!==inIns(at))return;      // 拖到另一個視角裡面：兩邊看的方向不同，不跟過去
        const h=point?hitNear(at,H,A().pts[k],JUMP.drag,!down.inset):hit(at,[H]);
        if(!h){
          if(point)notice('滑鼠下面不是這顆牙的表面，點先停在原位');
          return;
        }
        const p=toLocal(H,h.point);
        setPt(k,p);
        if(link)A().pts[link]=p.slice();
        if(!point)return refresh();
        NOPANEL=true;                                // 卡尺、頂線顏色、高低差跟著動；面板其他數字放開滑鼠才更新
        refresh();
        NOPANEL=false;
        showHeight();
      });
      return;
    }
    const ppm=R3.domElement.clientHeight/VS;
    if(down.b===2){rig.position.x+=dx/ppm;rig.position.y-=dy/ppm}
    else{const q1=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),dx*.008),q2=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),dy*.008);rig.quaternion.premultiply(q1).premultiply(q2)}
    down.x=e.clientX;down.y=e.clientY;draw()});
  window.addEventListener('mouseup',e=>{if(!down)return;const d=down;down=null;if(d.k){setCursor('');if(d.place&&!d.moved)return place(e);if(d.inset&&!d.moved){insetClick(e,d.k);return}save();refresh();return}if(ST.mode==='ojob'&&OJS().step==='cut')return;if(!d.moved&&d.b===0&&e.target===el)place(e)});
  el.addEventListener('wheel',e=>{e.preventDefault();const r=el.getBoundingClientRect(),ppm=r.height/VS,mx=e.clientX-r.left-r.width/2,my=e.clientY-r.top-r.height/2;
    const f=Math.exp(Math.max(-60,Math.min(60,e.deltaY))*.002),nv=Math.max(5,Math.min(250,VS*f));                       // 以滑鼠位置為中心縮放
    rig.position.x=mx*nv/r.height-(mx*VS/r.height-rig.position.x);rig.position.y=-my*nv/r.height-(-my*VS/r.height-rig.position.y);VS=nv;cam();draw()},{passive:false});
  window.addEventListener('keyup',e=>{if(M&&M.style.display!=='none'&&e.code==='Space')e.preventDefault()});
  window.addEventListener('keydown',e=>{if(!M||M.style.display==='none'||/INPUT|SELECT|TEXTAREA/.test(e.target.tagName))return;
    if(e.code==='Space'){e.preventDefault();if(e.target.blur)e.target.blur();if(!e.repeat){if(ST.mode==='ojob'&&OJS().step==='cut'){if(SM)ojClick(SM)}else if(mouse)place(mouse)}return}
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();undo()}else if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();delCur()}
    else if((e.key==='['||e.key===']')&&ST.mode==='bolton'){const t=curTooth();if(t){snap();const R=A().rot||(A().rot={});R[t]=(R[t]||0)+(e.key==='['?-2:2);if(!R[t])delete R[t];save();refresh()}}
    else if(e.key==='ArrowLeft')step(-1);else if(e.key==='ArrowRight')step(1);else if(e.key==='Escape')M.style.display='none'})}
// ---------- 相鄰牙接觸點：顯示時各往自己牙齒內側偏一點（量測用原位置）；找相鄰牙的對應點 ----------
function disp(k){const P=A().pts,p=P[k];if(!p||!showAll)return p;const t=parseInt(k),o=P[t+(k.slice(-1)==='m'?'d':'m')];if(!o)return p;
  const near=Object.entries(P).some(([q,x])=>q!==k&&x&&parseInt(q)!==t&&D3(x,p)<0.9);if(!near)return p;                   // 沒有疊在一起 → 顯示在原位置（貼在牙面上）
  const v=[o[0]-p[0],o[1]-p[1],o[2]-p[2]],L=Math.hypot(...v);if(L<.2)return p;const f=Math.min(.4,L*.1)/L;return [p[0]+v[0]*f,p[1]+v[1]*f,p[2]+v[2]*f]}
function partner(k){const T=TEETH[ST.arch],t=parseInt(k),s=k.slice(-1),i=T.indexOf(t);if(i<0)return null;
  const tw=(j,dir)=>j<6?(dir>0?'m':'d'):(dir>0?'d':'m');                      // 第 j 顆牙朝「下一顆／上一顆」那一側是近心還是遠心
  let j=null;if(s===tw(i,1)&&i+1<T.length)j=[i+1,-1];else if(s===tw(i,-1)&&i-1>=0)j=[i-1,1];if(!j)return null;const tt=T[j[0]];if(A().missing[tt])return null;return tt+tw(j[0],j[1])}
// ---------- Space analysis：SR＝5-5 寬度和；SA＝6 近心到對側 6 近心的牙弓線長 ----------
let NOPANEL=false;
const shp=p=>p<1.95?'tapered':p<2.9?'ovoid':'square';
function srOf(arch){let s=0;for(const t of TEETH[arch]){if(t%10>5)continue;const w=width(arch,t);if(w==null)return null;s+=w}return s}
// 牙弓線：三個點（兩側 6 近心、正中門牙之間）先「抬到」牙尖／切緣高度，再用這三點決定一個平面；
// 曲線整條畫在這個平面上（平的、左右對稱），SA＝曲線在這個平面上的長度，換角度看也不會變形
function lift(arch,p,r){const X=MESH[arch];if(!X||!p)return p;const F=X.F;if(!X.HM)X.HM=C.heightmap(X.pos,F);const HM=X.HM,q=C.toC(F,p);let best=null;r=r||1.5;
  for(let dx=-r;dx<=r;dx+=.25)for(let dy=-r;dy<=r;dy+=.25){if(dx*dx+dy*dy>r*r)continue;const z=HM.at(q[0]+dx,q[1]+dy);if(z>-1e8&&(!best||z>best[2]))best=[q[0]+dx,q[1]+dy,z]}
  if(!best)return p.slice();const i=HM.idx(best[0],best[1]);return i>=0?[X.pos[i*3],X.pos[i*3+1],X.pos[i*3+2]]:C.fromC(F,best)}
function arcInit(){const S=A(),T=TEETH[ST.arch],P=S.pts,a=S.arc||(S.arc={on:false,p:2.3});const R=P[T[0]+'m'],L=P[T[11]+'m'],f1=P[T[5]+'m'],f2=P[T[6]+'m'];
  if(!R||!L||!(f1||f2))return false;const f=f1&&f2?[(f1[0]+f2[0])/2,(f1[1]+f2[1])/2,(f1[2]+f2[2])/2]:(f1||f2).slice();
  a.AR=lift(ST.arch,R);a.AL=lift(ST.arch,L);a.AF=lift(ST.arch,f,1.2);a.v=2;return true}
function arcCalc(arch){const S=ST[arch],a=S.arc,X=MESH[arch];if(!a||!a.AR||!a.AL||!a.AF||!X)return null;
  const sb=(p,q)=>[p[0]-q[0],p[1]-q[1],p[2]-q[2]],dt=(p,q)=>p[0]*q[0]+p[1]*q[1]+p[2]*q[2],cr=(p,q)=>[p[1]*q[2]-p[2]*q[1],p[2]*q[0]-p[0]*q[2],p[0]*q[1]-p[1]*q[0]],nm=p=>{const l=Math.hypot(...p)||1;return p.map(x=>x/l)};
  const R=a.AR,L=a.AL,Fp=a.AF,B=[(R[0]+L[0])/2,(R[1]+L[1])/2,(R[2]+L[2])/2],w=Math.hypot(...sb(L,R))/2;if(w<1)return null;
  const u=nm(sb(L,R));let n=nm(cr(u,sb(Fp,B)));if(dt(n,X.F.z)<0)n=n.map(x=>-x);                    // n＝平面法向量（朝咬合面那一側）
  let v=cr(n,u);if(dt(v,sb(Fp,B))<0)v=v.map(x=>-x);const D=dt(sb(Fp,B),v),p=a.p||2.3;            // v＝在平面上往前；前端只取往前的距離 → 左右對稱
  const N=400,P3=[];for(let i=0;i<=N;i++){const t=-1+2*i/N,g=1-Math.pow(Math.abs(t),p);P3.push([0,1,2].map(k=>B[k]+u[k]*t*w+v[k]*D*g))}
  let SA=0;for(let i=1;i<P3.length;i++)SA+=Math.hypot(...sb(P3[i],P3[i-1]));
  const up=q=>[0,1,2].map(k=>q[k]+n[k]*.3),pts3=P3.filter((_,i)=>i%5===0).map(up),front3=up([0,1,2].map(k=>B[k]+v[k]*D));
  a.SA=SA;return {SA,pts3,front3}}
function arcPanel(){const a=A().arc||{},SR=srOf(ST.arch),f=x=>x==null?'–':x.toFixed(1);
  let h=`<h4>Space analysis（SR／SA）</h4><div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center"><button id="btArc" class="${a.on?'on':''}">〰 ${a.on?'隱藏':'產生'}牙弓線</button>${a.on?'<button id="btArcR" title="兩端回到兩側 6 的近心點、前端回到正中門牙之間">重新產生</button>':''}</div>`;
  if(a.on){const p=a.p||2.3,sh=shp(p);h+=`<div style="margin-top:6px">形狀 <button data-ap="1.6" class="${sh==='tapered'?'on':''}">Tapered</button> <button data-ap="2.3" class="${sh==='ovoid'?'on':''}">Ovoid</button> <button data-ap="3.4" class="${sh==='square'?'on':''}">Square</button>
    <input type="range" id="btArcP" min="1.3" max="4.5" step="0.05" value="${p}" style="width:100%;margin-top:4px"><small>← 尖　　　　　微調形狀　　　　　方 →</small></div>
    <div class="tip" style="font-size:12px">綠色牙弓線＝一條平的、左右對稱的曲線，放在「兩側 6 近心＋正中門牙」三點（已抬到牙尖／切緣高度）決定的平面上；前端綠點只能前後拖，Tapered←→Square 調形狀。SA＝這條曲線的全長，換角度看都一樣。</div>`}
  const SA=a.on&&a.SA!=null?a.SA:null,d=SR!=null&&SA!=null?SR-SA:null;
  h+=`<table><tr><td>SR（5-5 寬度和）</td><td class="v">${f(SR)}</td></tr><tr><td>SA（牙弓線全長：6 近心 → 對側 6 近心）</td><td class="v" id="btSAv">${f(SA)}</td></tr>
    <tr><td><b>SR − SA</b></td><td class="v"><span class="big" style="font-size:16px" id="btDv">${d==null?'–':d.toFixed(1)}</span></td></tr></table>
    <small id="btDt">${d==null?(SR==null?'SR：5-5 每顆牙都要有寬度（缺牙請手動填）':'按「產生牙弓線」算 SA'):d>0?'正值＝空間不足（deficient）':d<0?'負值＝空間多（excess）':'剛好'}${d!=null?'・填入時會自動選 deficient／excess 和 Archform':''}</small>`;
  return h}
function arcBind(sc){const b=sc.querySelector('#btArc');if(!b)return;
  b.onclick=()=>{const a=A().arc||(A().arc={on:false,p:2.3});snap();if(!a.on){if((!a.AR||a.v!==2)&&!arcInit())return alert('要先點好兩側 6 的近心點和正中門牙的點');a.on=true}else a.on=false;save();refresh()};
  const rr=sc.querySelector('#btArcR');if(rr)rr.onclick=()=>{snap();if(!arcInit())return alert('要先點好兩側 6 的近心點和正中門牙的點');save();refresh()};
  sc.querySelectorAll('[data-ap]').forEach(x=>x.onclick=()=>{snap();A().arc.p=+x.dataset.ap;save();refresh()});
  const r=sc.querySelector('#btArcP');if(r){r.oninput=()=>{A().arc.p=+r.value;NOPANEL=true;refresh();NOPANEL=false;const SR=srOf(ST.arch),SA=A().arc.SA,d=SR!=null&&SA!=null?SR-SA:null;
      const e1=sc.querySelector('#btSAv'),e2=sc.querySelector('#btDv');if(e1)e1.textContent=SA!=null?SA.toFixed(1):'–';if(e2)e2.textContent=d!=null?d.toFixed(1):'–';
      sc.querySelectorAll('[data-ap]').forEach(x=>x.classList.toggle('on',shp(+x.dataset.ap)===shp(A().arc.p)))};r.onchange=()=>{save();refresh()}}}
function fillSpace(arch,d,p){const hd=arch==='upper'?/^intraoral upper occlusal view/i:/^intraoral lower occlusal view/i;const h=[...document.querySelectorAll('#page-diag .sec-h')].find(x=>hd.test(x.textContent.trim()));if(!h)return false;
  let el=h.nextElementSibling,ok=false;const pick=o=>{if(o&&!o.classList.contains('sel')){if(typeof selOpt==='function')selOpt(o);else o.classList.add('sel')}};
  while(el&&!(el.classList&&el.classList.contains('sec-h'))){const t=el.textContent||'';
    if(/space/i.test(t)){const os=[...el.querySelectorAll('.opt')],b=el.querySelector('.blank'),v=Math.round(d*10)/10;
      if(v===0)os.forEach(o=>o.classList.remove('sel'));else pick(os.find(o=>(v>0?/deficient/i:/excess/i).test(o.textContent)));if(b){b.textContent=Math.abs(v).toFixed(1);ok=true}}
    if(/archform/i.test(t))pick([...el.querySelectorAll('.opt')].find(o=>o.textContent.trim()===shp(p)));
    el=el.nextElementSibling}return ok}
// ---------- OJ／OB ----------
// ① sagittal plane：16、26（近心頰側牙尖）＋11／21 正中點三點＝咬合平面；16-26 中點連到 11／21 點的直線、垂直咬合平面切開＝sagittal plane
// ② 平行 sagittal plane、通過 11（或 21）的切面上：OJ＝沿前後方向的距離、OB＝垂直咬合平面的距離
// 座標 SF：原點＝11／21 點；x＝病人右側、y＝往前、z＝垂直咬合平面往上顎牙齦
let SM=null,SV={s:10,ox:0,oy:0};const OJ={T:null,key:'',cache:{},corr:{},SF:null,top:null,mats:null,inset:null};
const toS=p=>[SV.ox+p[0]*SV.s,SV.oy-p[1]*SV.s],toWp=(x,y)=>[(x-SV.ox)/SV.s,(SV.oy-y)/SV.s];
const V3={sub:(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],dot:(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],cr:(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],n:a=>{const l=Math.hypot(...a)||1;return a.map(v=>v/l)}};
function OJS(){const o=ST.ojob;o.plane=o.plane||{};o.step=o.step||'plane';if(o.op==null)o.op=100;if(o.lines==null)o.lines=true;
  ['R','L'].forEach(sd=>{if(!o[sd]||(o[sd].U&&o[sd].U.length!==3)||(o[sd].L&&o[sd].L.length!==3))o[sd]={}});return o}     // 舊版（2D 點）的資料直接清掉
function sfCalc(){const P=OJS().plane;if(!P.S16||!P.S26||!P.SI||!MESH.upper)return null;const m=P.S16.map((v,i)=>(v+P.S26[i])/2);
  let z=V3.n(V3.cr(V3.sub(P.S26,P.S16),V3.sub(P.SI,P.S16)));if(V3.dot(V3.sub(MESH.upper.F.c,P.SI),z)<0)z=z.map(v=>-v);
  let y=V3.sub(P.SI,m);y=V3.n(V3.sub(y,z.map(v=>v*V3.dot(y,z))));return {c:P.SI.slice(),x:V3.cr(y,z),y,z}}
const toSF=p=>C.toC(OJ.SF,p),fromSF=q=>C.fromC(OJ.SF,q),yz=p=>{const q=toSF(p);return [q[1],q[2]]};
async function ojDefaults(force){const P=OJS().plane;if(!force&&P.S16&&P.S26&&P.SI)return;const S=ST.upper;
  if(!['16m','16d','26m','26d','11m','21m'].every(k=>S.pts[k]))await ai(false,'upper');const X=MESH.upper,F=X.F;if(!X.HM)X.HM=C.heightmap(X.pos,F);const HM=X.HM;
  const cusp=t=>{const m=S.pts[t+'m'],d=S.pts[t+'d'];if(!m||!d)return null;const a=C.toC(F,m),b=C.toC(F,d),c=[a[0]+(b[0]-a[0])*.3,a[1]+(b[1]-a[1])*.3];let best=null;   // 近心 1/3 附近最高的牙尖
    for(let dx=-3.5;dx<=3.5;dx+=.25)for(let dy=-3.5;dy<=3.5;dy+=.25){if(dx*dx+dy*dy>12.3)continue;const z=HM.at(c[0]+dx,c[1]+dy);if(z>-1e8&&(!best||z>best[2]))best=[c[0]+dx,c[1]+dy,z]}
    if(!best)return m.slice();const i=HM.idx(best[0],best[1]);return i>=0?[X.pos[i*3],X.pos[i*3+1],X.pos[i*3+2]]:C.fromC(F,best)};
  const a=S.pts['11m'],b=S.pts['21m'];P.S16=cusp(16);P.S26=cusp(26);P.SI=a&&b?a.map((v,i)=>(v+b[i])/2):((a||b)?(a||b).slice():null);save()}
function ojPrep(){OJ.SF=sfCalc();const key=JSON.stringify(OJS().plane);if(OJ.T&&OJ.key===key)return;OJ.key=key;OJ.cache={};OJ.top=null;
  const tr=pos=>{const o=new Float32Array(pos.length);for(let i=0;i<pos.length;i+=3){const q=toSF([pos[i],pos[i+1],pos[i+2]]);o[i]=q[0];o[i+1]=q[1];o[i+2]=q[2]}return o};
  OJ.T={U:tr(MESH.upper.pos),L:tr(MESH.lower.pos)}}
async function ojLearn(){try{const cs=(await (await fetch('/api/bolton/model?arch=ojob')).json()).cases||[];const acc={U:[],L:[]};
    cs.forEach(c=>{const o=c.ojob||{};['R','L'].forEach(sd=>{const s=o[sd];if(!s||!s.q||!s.q.ai||!s.q.fin||s.manual)return;['U','L'].forEach(k=>{const a=s.q.ai[k],f=s.q.fin[k];if(a&&f)acc[k].push([f[0]-a[0],f[1]-a[1]])})})});
    ['U','L'].forEach(k=>{const a=acc[k];OJ.corr[k]=a.length>=2?[a.reduce((s,v)=>s+v[0],0)/a.length,a.reduce((s,v)=>s+v[1],0)/a.length]:null});OJ.n=cs.length}catch(e){}}
function secAt(A,x0){const out=[];for(let t=0;t<A.length;t+=9){const d0=A[t]-x0,d1=A[t+3]-x0,d2=A[t+6]-x0;if((d0>0&&d1>0&&d2>0)||(d0<=0&&d1<=0&&d2<=0))continue;const P=[];
    const e=(i,j,di,dj)=>{if((di>0)!==(dj>0)){const r=di/(di-dj);P.push(A[t+i+1]+(A[t+j+1]-A[t+i+1])*r,A[t+i+2]+(A[t+j+2]-A[t+i+2])*r)}};e(0,3,d0,d1);e(3,6,d1,d2);e(6,0,d2,d0);if(P.length===4)out.push(...P)}return out}
function ojX0(sd){const P=ST.upper.pts,t=sd==='R'?'11':'21';if(P[t+'m']&&P[t+'d']&&OJ.SF){const m=P[t+'m'],d=P[t+'d'];return toSF([(m[0]+d[0])/2,(m[1]+d[1])/2,(m[2]+d[2])/2])[0]}return (sd==='R'?1:-1)*4.3}
const ojX=sd=>ST.ojob[sd].x!=null?ST.ojob[sd].x:ojX0(sd);
function ojSec(sd){const x=ojX(sd),c=OJ.cache[sd];if(c&&c.x===x)return c;const U=secAt(OJ.T.U,x),L=secAt(OJ.T.L,x);let ym=-1e9;[U,L].forEach(a=>{for(let i=0;i<a.length;i+=2)ym=Math.max(ym,a[i])});
  const cut=a=>{const o=[];for(let i=0;i<a.length;i+=4)if(a[i]>ym-24||a[i+2]>ym-24)o.push(a[i],a[i+1],a[i+2],a[i+3]);return o};return OJ.cache[sd]={x,U:cut(U),L:cut(L)}}
function ojAuto(sd,ask){const O=ST.ojob[sd];if(ask&&(O.U||O.L)&&!confirm('AI 會取代目前的點（可以按「復原」回來）。要繼續嗎？'))return;const S=ojSec(sd),x=ojX(sd);
  let yU=-1e9,yL=-1e9;for(let i=0;i<S.U.length;i+=2)yU=Math.max(yU,S.U[i]);for(let i=0;i<S.L.length;i+=2)yL=Math.max(yL,S.L[i]);
  const pick=(a,yMin,better)=>{let r=null;for(let i=0;i<a.length;i+=2){if(a[i]<yMin)continue;if(!r||better(a[i+1],r[1]))r=[a[i],a[i+1]]}return r};
  let u=pick(S.U,yU-8,(z,b)=>z<b),l=pick(S.L,yL-10,(z,b)=>z>b);                   // 上門牙切端＝前段最低點；下門牙切端＝前段最高點
  if(u&&OJ.corr.U)u=[u[0]+OJ.corr.U[0],u[1]+OJ.corr.U[1]];if(l&&OJ.corr.L)l=[l[0]+OJ.corr.L[0],l[1]+OJ.corr.L[1]];
  if(ask)snap();O.U=u?fromSF([x,u[0],u[1]]):null;O.L=l?fromSF([x,l[0],l[1]]):null;O.aiQ={U:u,L:l};O.manual=false;save()}
function ojRes(sd){const O=ST.ojob[sd];if(!O||!O.U||!O.L||O.U.length!==3)return null;if(!OJ.SF)OJ.SF=sfCalc();if(!OJ.SF)return null;const u=toSF(O.U),l=toSF(O.L);return {oj:u[1]-l[1],ob:l[2]-u[2]}}
function ojPayload(){const o=JSON.parse(JSON.stringify(ST.ojob));['R','L'].forEach(sd=>{const O=ST.ojob[sd];if(O&&O.U&&O.L&&OJ.SF)o[sd].q={ai:O.aiQ||null,fin:{U:yz(O.U),L:yz(O.L)}}});return o}
function ojFit(){const cv=M.querySelector('#btSec');if(!OJ.T)return;const S=ojSec(ST.ojob.side);let y0=1e9,y1=-1e9,z0=1e9,z1=-1e9;const W=cv.clientWidth,H=cv.clientHeight;
  [S.U,S.L].forEach(a=>{for(let i=0;i<a.length;i+=2){y0=Math.min(y0,a[i]);y1=Math.max(y1,a[i]);z0=Math.min(z0,a[i+1]);z1=Math.max(z1,a[i+1])}});
  if(y0>y1){SV={s:10,ox:W/2,oy:H/2};return}const s=Math.min((W-340)/(y1-y0+6),H/(z1-z0+6))*.92;SV={s,ox:(W-340)/2-(y0+y1)/2*s,oy:H/2+(z0+z1)/2*s};secDraw()}
function ojClick(ev){const cv=M.querySelector('#btSec'),r=cv.getBoundingClientRect(),px=ev.clientX-r.left,py=ev.clientY-r.top;if(ojInsetClick(px,py))return;
  const w=toWp(px,py),sd=ST.ojob.side,O=ST.ojob[sd],L=PTS();if(!L[cur])return;
  snap();O[L[cur][0]]=fromSF([ojX(sd),w[0],w[1]]);if(!O.aiQ)O.manual=true;const nx=L.findIndex(([k])=>!O[k]);cur=nx>=0?nx:cur;save();refresh()}
// 3D：上下顎（牙齒外面＝亮色、切開看到的內面＝深色），從病人右側看，切面右邊（靠近鏡頭）那一部分切掉
function ojMeshes(){R3.localClippingEnabled=true;OJ.plane=OJ.plane||new THREE.Plane(new THREE.Vector3(0,0,-1),0);const Mx=frameMatrix(OJ.SF);OJ.mats=[];
  const mk=(X,cf,cb)=>[[cf,THREE.FrontSide],[cb,THREE.BackSide]].forEach(([col,side])=>{const mt=new THREE.MeshPhongMaterial({color:col,specular:0x222222,shininess:25,side,clippingPlanes:[OJ.plane]});OJ.mats.push(mt);
    const m=new THREE.Mesh(X.g,mt);m.matrixAutoUpdate=false;m.matrix.copy(Mx);rig.add(m)});
  mk(MESH.upper,0xeadcc0,0x6b5638);mk(MESH.lower,0xc9d4e3,0x34445e);rig.quaternion.copy(viewQ('right'));ojOpacity()}
function ojOpacity(){const o=OJS().op/100;(OJ.mats||[]).forEach(m=>{m.transparent=o<.99;m.opacity=o;m.depthWrite=o>=.99;m.needsUpdate=true})}
function ojSync(){const cv=M.querySelector('#btSec'),W=cv.clientWidth,H=cv.clientHeight;if(!R3||!H)return;VS=H/SV.s;cam();rig.position.set((SV.ox-W/2)/SV.s,(H/2-SV.oy)/SV.s,0);
  if(OJ.plane)OJ.plane.constant=ojX(ST.ojob.side);R3.render(scene,camera);overlay()}
// 右上角：上顎咬合面（立體陰影圖），白虛線＝正中 sagittal plane、黃線＝現在的切面；點小圖可以直接換切面位置
function ojTop(){if(OJ.top)return OJ.top;const A=OJ.T.U,cell=.2;let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9;
  for(let i=0;i<A.length;i+=3){if(A[i+2]>14)continue;x0=Math.min(x0,A[i]);x1=Math.max(x1,A[i]);y0=Math.min(y0,A[i+1]);y1=Math.max(y1,A[i+1])}
  const W=Math.ceil((x1-x0)/cell)+1,H=Math.ceil((y1-y0)/cell)+1,Z=new Float32Array(W*H).fill(1e9);
  for(let i=0;i<A.length;i+=3){if(A[i+2]>14)continue;const gx=Math.floor((x1-A[i])/cell),gy=Math.floor((y1-A[i+1])/cell),k=gy*W+gx;if(A[i+2]<Z[k])Z[k]=A[i+2]}
  for(let pass=0;pass<2;pass++){const Z2=Z.slice();for(let gy=1;gy<H-1;gy++)for(let gx=1;gx<W-1;gx++){const k=gy*W+gx;if(Z[k]<1e8)continue;let s=0,n=0;[k-1,k+1,k-W,k+W].forEach(j=>{if(Z[j]<1e8){s+=Z[j];n++}});if(n>=2)Z2[k]=s/n}Z.set(Z2)}
  const cv=document.createElement('canvas');cv.width=W;cv.height=H;const g=cv.getContext('2d'),im=g.createImageData(W,H),D=im.data;
  for(let gy=1;gy<H-1;gy++)for(let gx=1;gx<W-1;gx++){const k=gy*W+gx,z=Z[k];if(z>1e8)continue;const nb=j=>Z[j]<1e8?Z[j]:z;
    const sx=-(nb(k+1)-nb(k-1))/(2*cell),sy=-(nb(k+W)-nb(k-W))/(2*cell),b=Math.max(.22,Math.min(1,.62+.32*(sx+sy)-.025*Math.max(0,z)));   // 高度 h＝-z，光從左上來
    D[k*4]=244*b;D[k*4+1]=232*b;D[k*4+2]=210*b;D[k*4+3]=255}
  g.putImageData(im,0,0);return OJ.top={cv,x1,y1,cell,W,H}}
function ojMap(g,W){const T=ojTop(),bw=320,k=Math.min((bw-16)/T.W,240/T.H),iw=T.W*k,ih=T.H*k,bh=ih+40,bx=W-bw-12,by=12,ix=bx+(bw-iw)/2,iy=by+28;
  OJ.inset={bx,by,bw,bh,ix,iy,k};g.fillStyle='rgba(11,18,32,.92)';g.fillRect(bx,by,bw,bh);g.strokeStyle='#4b5563';g.lineWidth=1;g.strokeRect(bx,by,bw,bh);
  g.imageSmoothingEnabled=true;g.imageSmoothingQuality='high';g.drawImage(T.cv,ix,iy,iw,ih);const X=x=>ix+(T.x1-x)/T.cell*k;
  g.strokeStyle='rgba(255,255,255,.75)';g.setLineDash([5,4]);g.beginPath();g.moveTo(X(0),iy-4);g.lineTo(X(0),iy+ih+4);g.stroke();g.setLineDash([]);
  ['R','L'].forEach(sd=>{const xx=X(ojX(sd)),on=sd===ST.ojob.side;g.strokeStyle=on?'#facc15':'rgba(250,204,21,.5)';g.lineWidth=on?2.5:1.2;g.beginPath();g.moveTo(xx,iy-4);g.lineTo(xx,iy+ih+4);g.stroke();
    g.font=(on?'bold ':'')+'12px sans-serif';g.fillStyle=on?'#facc15':'rgba(250,204,21,.7)';g.textAlign='center';g.fillText(sd==='R'?'11':'21',xx,iy+ih+16);g.textAlign='left'});
  g.font='12px sans-serif';g.fillStyle='#e5e7eb';g.fillText('上顎咬合面：白虛線＝sagittal plane、黃線＝切面',bx+8,by+17);g.fillStyle='#9ca3af';g.fillText('R',bx+6,iy+ih/2);g.fillText('L',bx+bw-14,iy+ih/2)}
function ojInsetClick(px,py){const I=OJ.inset,T=OJ.top;if(!I||!T||px<I.bx||px>I.bx+I.bw||py<I.by||py>I.by+I.bh)return false;const sd=ST.ojob.side,O=ST.ojob[sd];
  snap();O.x=Math.round((T.x1-(px-I.ix)/I.k*T.cell)*10)/10;if(!O.manual)ojAuto(sd,false);save();refresh();return true}
function secDraw(){const cv=M&&M.querySelector('#btSec');if(!cv||ST.mode!=='ojob'||OJS().step!=='cut'||!OJ.T)return;const dpr=window.devicePixelRatio||1,W=cv.clientWidth,H=cv.clientHeight;
  if(cv.width!==Math.round(W*dpr)||cv.height!==Math.round(H*dpr)){cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr)}
  const g=cv.getContext('2d'),sd=ST.ojob.side,S=ojSec(sd),O=ST.ojob[sd],s=SV.s;g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,W,H);ojSync();
  const [ya,zb]=toWp(0,0),[yb,za]=toWp(W,H),st=s>6?1:5;g.lineWidth=1;
  for(let y=Math.ceil(ya/st)*st;y<=yb;y+=st){const X=SV.ox+y*s;g.strokeStyle=y%5===0?'rgba(255,255,255,.07)':'rgba(255,255,255,.03)';g.beginPath();g.moveTo(X,0);g.lineTo(X,H);g.stroke()}
  for(let z=Math.ceil(za/st)*st;z<=zb;z+=st){const Y=SV.oy-z*s;g.strokeStyle=z%5===0?'rgba(255,255,255,.07)':'rgba(255,255,255,.03)';g.beginPath();g.moveTo(0,Y);g.lineTo(W,Y);g.stroke()}
  if(ST.ojob.lines){const segs=(a,col)=>{g.strokeStyle=col;g.lineWidth=1.6;g.beginPath();for(let i=0;i<a.length;i+=4){const p=toS([a[i],a[i+1]]),q=toS([a[i+2],a[i+3]]);g.moveTo(...p);g.lineTo(...q)}g.stroke()};segs(S.U,'#fbbf24');segs(S.L,'#38bdf8')}
  const line=(p,q,col,w,dash)=>{g.strokeStyle=col;g.lineWidth=w||1.5;g.setLineDash(dash||[]);g.beginPath();g.moveTo(...toS(p));g.lineTo(...toS(q));g.stroke();g.setLineDash([])};
  const txt=(p,t,col,dx,dy)=>{const q=toS(p);g.font='bold 14px sans-serif';g.lineWidth=3;g.strokeStyle='rgba(0,0,0,.85)';g.strokeText(t,q[0]+(dx||0),q[1]+(dy||0));g.fillStyle=col||'#fff';g.fillText(t,q[0]+(dx||0),q[1]+(dy||0))};
  line([ya,0],[yb,0],'rgba(125,211,252,.9)',1.2,[8,5]);txt([ya,0],'咬合平面（16-26-11/21）','#7dd3fc',14,-6);
  if(O.U&&O.L){const R=ojRes(sd),u=yz(O.U),l=yz(O.L);line(u,[u[0],0],'rgba(255,255,255,.6)',1,[4,4]);line(l,[l[0],0],'rgba(255,255,255,.6)',1,[4,4]);
    line([u[0],0],[l[0],0],'#facc15',3);txt([(u[0]+l[0])/2,0],'OJ '+R.oj.toFixed(1)+' mm','#facc15',-34,22);
    const ah=Math.max(u[0],l[0])+3;line(u,[ah+1,u[1]],'rgba(255,255,255,.4)',1,[3,3]);line(l,[ah+1,l[1]],'rgba(255,255,255,.4)',1,[3,3]);line([ah,u[1]],[ah,l[1]],'#a3e635',3);txt([ah,(u[1]+l[1])/2],'OB '+R.ob.toFixed(1)+' mm','#a3e635',8,5)}
  const L=PTS();[['U','U1'],['L','L1']].forEach(([k,t])=>{if(!O[k])return;const p=yz(O[k]),on=L[cur]&&L[cur][0]===k,q=toS(p);g.fillStyle=on?'#facc15':'#ef4444';g.strokeStyle='#fff';g.lineWidth=1.5;g.beginPath();g.arc(q[0],q[1],on?6:4.5,0,7);g.fill();g.stroke();txt(p,t,'#fff',8,k==='U'?-8:16)});
  g.font='13px sans-serif';g.fillStyle='#e5e7eb';g.fillText(`${sd==='R'?'11':'21'} 切面（平行 sagittal plane；從病人右側看，右邊＝前方）`,12,22);g.fillStyle='#9ca3af';g.fillText('亮色＝牙齒表面、深色＝切開的內面；黃線＝上顎切面、藍線＝下顎切面',12,40);
  ojMap(g,W)}
function secBind(){const cv=M.querySelector('#btSec');let dn=null;const XY=e=>{const r=cv.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top]};cv.oncontextmenu=e=>e.preventDefault();
  cv.addEventListener('mousedown',e=>{const O=ST.ojob[ST.ojob.side],[x,y]=XY(e);let hit=null;['U','L'].forEach(k=>{if(O[k]){const q=toS(yz(O[k]));if(Math.hypot(q[0]-x,q[1]-y)<10)hit=k}});
    dn={x,y,b:e.button,hit:e.button===0?hit:null,ox:SV.ox,oy:SV.oy,moved:false};if(dn.hit){const i=PTS().findIndex(([k])=>k===hit);if(i>=0){cur=i;panel();secDraw()}}});
  window.addEventListener('mousemove',e=>{if(!M||ST.mode!=='ojob')return;SM={clientX:e.clientX,clientY:e.clientY};if(!dn)return;const [x,y]=XY(e);
    if(!dn.moved&&Math.hypot(x-dn.x,y-dn.y)>3){dn.moved=true;if(dn.hit)snap()}if(!dn.moved)return;const sd=ST.ojob.side,O=ST.ojob[sd];
    if(dn.hit){const w=toWp(x,y);O[dn.hit]=fromSF([ojX(sd),w[0],w[1]])}else{SV.ox=dn.ox+x-dn.x;SV.oy=dn.oy+y-dn.y}secDraw()});
  window.addEventListener('mouseup',e=>{if(!dn||ST.mode!=='ojob')return;const d=dn;dn=null;if(d.hit&&d.moved){save();refresh();return}if(!d.moved&&!d.hit&&d.b===0&&e.target===cv)ojClick(e)});
  cv.addEventListener('wheel',e=>{e.preventDefault();const [x,y]=XY(e),w=toWp(x,y),f=Math.exp(-Math.max(-60,Math.min(60,e.deltaY))*.002);SV.s=Math.max(2,Math.min(250,SV.s*f));SV.ox=x-w[0]*SV.s;SV.oy=y+w[1]*SV.s;secDraw()},{passive:false})}
async function ojStep(st){if(st==='cut'&&!sfCalc())return alert('16、26、11／21 三個點都要點好');const o=OJS();if(st==='cut'){const key=JSON.stringify(o.plane);if(o.pk!==key){o.pk=key;['R','L'].forEach(sd=>{const O=o[sd];O.x=null;if(!O.manual){O.U=null;O.L=null}})}}
  o.step=st;cur=0;save();await setMode('ojob')}
function ojPanel(sc,k){const o=OJS();
  if(o.step==='plane'){const ok=!!sfCalc();sc.innerHTML=`<div class="tip"><b>① 定 sagittal plane</b>（上顎咬合面）<br>點 <b>16、26</b>（建議用近心頰側牙尖）和 <b>11／21 正中點</b>。三點＝咬合平面；16-26 中點連到 11／21 點的直線（綠線）、垂直咬合平面切開＝sagittal plane。<br>下一點：<b style="color:#facc15">${k?k[1]:'—'}</b></div>
     <div style="display:flex;gap:6px;flex-wrap:wrap"><button class="p" id="ojDef">🤖 自動找 3 點</button><button id="ojPClr">🧹 清除，自己點</button><button id="btPrev">◀ 上一點</button><button id="btNext">下一點 ▶</button><button id="btUndo">復原</button></div>
     <button class="p" id="ojGo" style="width:100%;margin-top:12px;padding:10px" ${ok?'':'disabled'}>② 下一步：看 11／21 切面，量 OJ／OB ▶</button>
     <div class="tip" style="font-size:12px">點模型＝放點；拖曳點＝調整；空白鍵＝在滑鼠位置放點。自動找點用 Bolton 的牙位：16、26 取近心 1/3 最高的牙尖，11／21 取兩顆正中門牙的接觸點。</div>`;
    sc.querySelector('#ojDef').onclick=async()=>{snap();await ojDefaults(true);refresh()};sc.querySelector('#ojPClr').onclick=()=>{snap();o.plane={};cur=0;save();refresh()};
    sc.querySelector('#btPrev').onclick=()=>{const L=PTS();cur=(cur+L.length-1)%L.length;refresh()};sc.querySelector('#btNext').onclick=()=>{const L=PTS();cur=(cur+1)%L.length;refresh()};
    sc.querySelector('#btUndo').onclick=undo;sc.querySelector('#ojGo').onclick=()=>ojStep('cut');return}
  const sd=o.side,O=o[sd],R=ojRes('R'),L_=ojRes('L'),f=v=>v==null?'–':v.toFixed(1),x0=ojX0(sd),x=ojX(sd);
  sc.innerHTML=`<button id="ojBack" style="width:100%;margin-bottom:6px">◀ 回 ① 調整 sagittal plane（16、26、11／21）</button>
   <div style="display:flex;gap:4px"><button data-sd="R" style="flex:1" class="${sd==='R'?'on':''}">右側 11</button><button data-sd="L" style="flex:1" class="${sd==='L'?'on':''}">左側 21</button></div>
   <div class="tip"><b>② ${sd==='R'?'11':'21'} 切面</b>：平行 sagittal plane、通過 ${sd==='R'?'11':'21'}。藍虛線＝咬合平面。<br>OJ＝上下門牙切端沿前後方向的距離；OB＝垂直咬合平面的距離。<br>下一點：<b style="color:#facc15">${k?k[1]:'—'}</b></div>
   <div>切面位置 <input type="range" id="ojX" min="${(x0-6).toFixed(1)}" max="${(x0+6).toFixed(1)}" step="0.1" value="${x.toFixed(1)}" style="width:50%;vertical-align:middle"> <small id="ojXv">離正中 ${Math.abs(x).toFixed(1)} mm</small></div>
   <div style="margin-top:4px">模型不透明度 <input type="range" id="ojOp" min="10" max="100" value="${o.op}" style="width:40%;vertical-align:middle"> <label><input type="checkbox" id="ojLn" ${o.lines?'checked':''}> 切面線</label></div>
   <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px"><button class="p" id="ojAI">🤖 自動找點</button><button id="ojClr" title="清掉這一側的上下門牙點，自己點">🧹 全部重設（自己點）</button><button id="ojFit">整張</button><button id="btUndo">復原</button></div>
   <table style="margin-top:10px"><tr><td></td><td class="v">OJ</td><td class="v">OB</td></tr><tr class="${sd==='R'?'on':''}"><td>右側 11</td><td class="v">${f(R&&R.oj)}</td><td class="v">${f(R&&R.ob)}</td></tr><tr class="${sd==='L'?'on':''}"><td>左側 21</td><td class="v">${f(L_&&L_.oj)}</td><td class="v">${f(L_&&L_.ob)}</td></tr></table>
   <div class="tip" style="font-size:12px">點圖＝放下一點；拖曳點＝調整；滾輪＝縮放；拖曳空白處＝移動；空白鍵＝在滑鼠位置放點；點右上角小圖＝把切面移到那裡。<br>左右相差不到 0.1 mm 時填一個數字，否則寫成「R / L」。OJ 負值＝反咬；OB 負值＝開咬。${OJ.n?`<br>AI 參考 ${OJ.n} 個你修正過的病例。`:''}</div>`;
  sc.querySelector('#ojBack').onclick=()=>ojStep('plane');
  sc.querySelectorAll('[data-sd]').forEach(b=>b.onclick=()=>{o.side=b.dataset.sd;const O2=o[b.dataset.sd];if(!O2.U&&!O2.L&&!O2.manual)ojAuto(b.dataset.sd,false);cur=Math.max(0,PTS().findIndex(([kk])=>!O2[kk]));save();refresh();ojFit()});
  const xs=sc.querySelector('#ojX');xs.oninput=()=>{O.x=+xs.value;sc.querySelector('#ojXv').textContent='離正中 '+Math.abs(O.x).toFixed(1)+' mm';secDraw()};
  xs.onchange=()=>{snap();O.x=+xs.value;if(!O.manual)ojAuto(sd,false);save();refresh()};
  const op=sc.querySelector('#ojOp');op.oninput=()=>{o.op=+op.value;ojOpacity();secDraw()};op.onchange=save;sc.querySelector('#ojLn').onchange=e=>{o.lines=e.target.checked;save();secDraw()};
  sc.querySelector('#ojAI').onclick=()=>{ojAuto(sd,true);cur=0;refresh()};sc.querySelector('#ojFit').onclick=ojFit;sc.querySelector('#btUndo').onclick=undo;
  sc.querySelector('#ojClr').onclick=()=>{snap();O.U=null;O.L=null;O.aiQ=null;O.manual=true;cur=0;save();refresh()}}

// ---------- 縮圖（給右側預覽區）：上下顎咬合、指定視角、附實際比例尺 ----------
let SN=null;const SNC={};let FILES=null;
async function hasSTL(){if(FILES)return FILES;const key=(typeof WS_P!=='undefined'&&WS_P)||'';if(!key)return null;try{FILES=await (await fetch('/api/bolton/files?key='+encodeURIComponent(key))).json()}catch(e){FILES={}}return FILES}
async function snapshot(v){if(SNC[v])return SNC[v];const L=await loadArch('lower');let U=null;try{U=await loadArch('upper')}catch(e){}
  if(!SN){const r=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});r.setSize(640,440);const sc=new THREE.Scene();sc.background=new THREE.Color(0x111827);
    const cam=new THREE.OrthographicCamera(-1,1,1,-1,-3000,3000);cam.position.set(0,0,1000);sc.add(cam);sc.add(new THREE.AmbientLight(0xffffff,.45));const dl=new THREE.DirectionalLight(0xffffff,.75);dl.position.set(30,40,100);cam.add(dl);SN={r,sc,cam}}
  const g=new THREE.Group(),Mx=frameMatrix(L.F),add=(X,col)=>{const m=new THREE.Mesh(X.g,new THREE.MeshPhongMaterial({color:col,specular:0x333333,shininess:30,side:THREE.DoubleSide}));m.matrixAutoUpdate=false;m.matrix.copy(Mx);g.add(m)};
  if(v!=='uocc')add(L,0xe9e1d3);if(U&&v!=='locc')add(U,0xd9cdb8);g.quaternion.copy(viewQ(v));SN.sc.add(g);g.updateMatrixWorld(true);
  const box=new THREE.Box3().setFromObject(g),c=box.getCenter(new THREE.Vector3()),z=box.getSize(new THREE.Vector3());g.position.set(-c.x,-c.y,0);
  const asp=640/440,vs=Math.max(z.y,z.x/asp)*1.08;Object.assign(SN.cam,{left:-vs*asp/2,right:vs*asp/2,top:vs/2,bottom:-vs/2});SN.cam.updateProjectionMatrix();SN.r.render(SN.sc,SN.cam);SN.sc.remove(g);
  const cv=document.createElement('canvas');cv.width=640;cv.height=440;const x=cv.getContext('2d');x.drawImage(SN.r.domElement,0,0);
  const ppm=440/vs,nice=[1,2,5,10,20].find(n=>n*ppm>=70)||20,Lp=nice*ppm,x0=640-Lp-20,y0=420;x.strokeStyle='#fff';x.lineWidth=3;x.beginPath();x.moveTo(x0,y0);x.lineTo(x0+Lp,y0);x.moveTo(x0,y0-6);x.lineTo(x0,y0+6);x.moveTo(x0+Lp,y0-6);x.lineTo(x0+Lp,y0+6);x.stroke();
  x.fillStyle='#fff';x.font='bold 15px sans-serif';x.textAlign='center';x.fillText(nice+' mm',x0+Lp/2,y0-9);
  const lab={front:'正面',right:'右側',left:'左側',uocc:'上顎咬合面',locc:'下顎咬合面'}[v];x.textAlign='left';x.fillText('口掃 '+lab,12,24);
  return SNC[v]=cv.toDataURL('image/jpeg',.9)}
const SECV={'Intraoral frontal view':'front','Overjet / overbite view':'right',"Intraoral R't buccal view":'right',"Intraoral L't buccal view":'left','Intraoral upper occlusal view':'uocc','Intraoral lower occlusal view':'locc','Bolton / Model':'locc'};
if(typeof renderPanel==='function'){const orp=renderPanel;window.renderPanel=function(t){orp(t);const v=SECV[t];if(!v||!window.THREE)return;const p=document.getElementById('diagPhotoPanel');if(!p||p.querySelector('#btSnap'))return;
  const card=document.createElement('div');card.id='btSnap';card.style.cssText='margin-top:10px';card.innerHTML='<div style="font-size:12px;color:#888">口掃模型讀取中…</div>';p.appendChild(card);
  hasSTL().then(f=>{if(!f||!f.lower){card.remove();return}return snapshot(v).then(u=>{if(!card.isConnected)return;
    card.innerHTML=`<img src="${u}" style="width:100%;border-radius:8px;cursor:zoom-in" title="點一下打開 3D 模型（可旋轉、量距離）"><div style="font-size:12px;color:#666;margin-top:2px">口掃模型（實際比例）・點圖打開 3D</div>`;
    card.querySelector('img').onclick=()=>open('view',v)})}).catch(e=>{card.innerHTML='<div style="font-size:12px;color:#b45309">口掃模型讀不到：'+e.message+'</div>'})}}
// ---------- 填入 Diagnosis＋學習 ----------
function cosBlank(side){const h=[...document.querySelectorAll('#page-diag .sec-h')].find(x=>new RegExp('^intraoral '+side+"'t buccal",'i').test(x.textContent.trim()));if(!h)return null;
  let el=h.nextElementSibling;while(el&&!(el.classList&&el.classList.contains('sec-h'))){if(/curve of spee/i.test(el.textContent))return el.querySelector('.blank');el=el.nextElementSibling}return null}
async function fill(){const U=sums('upper'),L=sums('lower'),set=(id,v)=>{const e=document.getElementById(id);if(e&&v!=null)e.value=v.toFixed(1)};const out=[];
  if([U['33'],L['33'],U['66'],L['66']].some(v=>v!=null)){set('bc_u33',U['33']);set('bc_l33',L['33']);set('bc_u66',U['66']);set('bc_l66',L['66']);try{calcBolton()}catch(e){}out.push('Bolton')}
  if(MESH.lower&&Object.keys(ST.lower.pts).length){recos();if(COS&&COS.left!=null){const b=cosBlank('l');if(b){b.textContent=COS.left.toFixed(1);out.push('左側 Curve of Spee')}}
    if(COS&&COS.right!=null){const b=cosBlank('r');if(b){b.textContent=COS.right.toFixed(1);out.push('右側 Curve of Spee')}}}
  const why=[];
  for(const arch of ['upper','lower']){const S=ST[arch];if(!S.arc||!S.arc.on)continue;
    if(S.arc.SA==null){why.push(NAME[arch]+'：牙弓線還沒算出來（請切到'+NAME[arch]+'看一下）');continue}
    const SR=srOf(arch);if(SR==null){why.push(NAME[arch]+'：5-5 有牙齒沒有寬度（'+TEETH[arch].filter(t=>t%10<=5&&width(arch,t)==null).join('、')+'），缺牙請在「手動」填寬度');continue}
    if(fillSpace(arch,SR-S.arc.SA,S.arc.p))out.push(NAME[arch]+' Space '+(SR-S.arc.SA).toFixed(1)+' mm');else why.push(NAME[arch]+'：Diagnosis 裡找不到 Space 欄位')}
  {const R=ojRes('R'),L_=ojRes('L');if(R||L_){const same=(a,b)=>!a||!b||Math.abs(a-b)<0.05,f1=v=>v.toFixed(1);
    const txt=(kk)=>R&&L_&&!same(R[kk],L_[kk])?`${f1(R[kk])} (R) / ${f1(L_[kk])} (L)`:f1((R||L_)[kk]);
    const a=document.getElementById('d_ov_oj'),b=document.getElementById('d_ov_ob');if(a){a.textContent=txt('oj');out.push('Overjet')}if(b){b.textContent=txt('ob');out.push('Overbite')}}}
  if(!out.length)return alert('還沒有可以填的結果，請先把點點好。'+(why.length?'\n\n'+why.join('\n'):''));
  if(why.length)alert('Space（SR−SA）沒有填：\n'+why.join('\n'));
  if(typeof dxMilestone==='function')dxMilestone({bolton:true});                // 口掃模型處理完、有填進診斷頁：首頁的 Bolton 通知點點熄燈（矯正報告裡沒有這個函式，不會執行）
  const key=(typeof WS_P!=='undefined'&&WS_P)||'';let msg='';
  if(key)for(const arch of ['upper','lower']){const S=ST[arch];if(!TEETH[arch].every(t=>S.missing[t]||(S.pts[t+'m']&&S.pts[t+'d'])))continue;
    try{const r=await (await fetch('/api/bolton/learn?key='+encodeURIComponent(key),{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({arch,arc:S.arc||null,teeth:TEETH[arch].map(t=>({t,w:width(arch,t),missing:!!S.missing[t],manual:!!S.manual[t]})),ai:S.ai,final:S.pts,frame:MESH[arch]&&MESH[arch].F,cos:arch==='lower'&&COS?{pts:COS.pts,left:COS.left,right:COS.right,fix:ST.cos.fix}:null})})).json();
      if(r.ok)msg+=`，${NAME[arch]}已存給 AI（共 ${r.cases} 例）`}catch(e){}}
  if(key&&(ojRes('R')||ojRes('L')))try{const r=await (await fetch('/api/bolton/learn?key='+encodeURIComponent(key),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({arch:'ojob',ojob:ojPayload()})})).json();if(r.ok)msg+=`，OJ／OB 已存給 AI（共 ${r.cases} 例）`}catch(e){}
  try{document.getElementById('page-diag').dispatchEvent(new Event('input',{bubbles:true}))}catch(e){}try{scheduleAutosave()}catch(e){}
  if(typeof toast==='function')toast('已填入 '+out.join('、')+msg);M.style.display='none'}
// ---------- 放進 Diagnosis summary ----------
function bar(id,txt,where,mode){if(document.getElementById(id))return;const h=[...document.querySelectorAll('#page-diag .sec-h')].find(x=>where.test(x.textContent.trim()));if(!h)return;
  const b=document.createElement('div');b.id=id;b.textContent=txt;b.style.cssText='margin:0 0 10px;padding:8px 12px;border-radius:8px;background:#2f6f8f;color:#fff;font-size:13px;font-weight:600;cursor:pointer;text-align:center;';b.onclick=()=>open(mode);h.after(b)}
bar('btToolBar','🦷 口掃模型：模型檢視（實際比例尺）／Bolton／Space（SR－SA）／Curve of Spee／OJ・OB',/^bolton/i,'bolton');
bar('btOjBar','🦷 用口掃模型量 OJ／OB（切面）',/^overjet \/ overbite view/i,'ojob');
{const s=document.createElement('style');s.textContent='body.exporting #btToolBar,body.exporting #btOjBar{display:none !important}';document.head.appendChild(s)}
if(typeof collectState==='function'){const oc=window.collectState;window.collectState=function(){return Object.assign(oc(),{bolton:JSON.parse(JSON.stringify(ST))})}}
window.BoltonTool={open,state:ST,sums,cos:()=>COS,snapshot,_dbg:{axisOf,width,F:a=>MESH[a]&&MESH[a].F}};
})();
