/* v5：frame() 可以給另一顎的前方方向（hint）避免前後顛倒；predict() 可以直接用指定的方向。
   Bolton 自動預估（不需要 three.js，瀏覽器和 node 都能跑）
   STL → 找出牙弓的方向（咬合面朝哪、前牙在哪）→ 擬合牙弓曲線 → 沿著牙弓看牙齒高度，找牙縫（相鄰兩顆牙的接觸點會是低谷）
   → 用平均牙齒寬度（或醫師之前修正過的病例平均）先排好，再吸到最近的牙縫。全部是 mm。 */
(function(root){
const TEETH={upper:[16,15,14,13,12,11,21,22,23,24,25,26],lower:[46,45,44,43,42,41,31,32,33,34,35,36]};
// 平均近遠心寬度（mm）；學到 2 個以上病例後改用醫師病例的平均
const MEAN={upper:{1:8.6,2:6.8,3:7.8,4:7.2,5:6.7,6:10.4},lower:{1:5.4,2:6.0,3:6.9,4:7.1,5:7.2,6:11.2}};
function parseSTL(buf){const dv=new DataView(buf);let pos;
  const n=dv.byteLength>=84?dv.getUint32(80,true):0;
  if(n>0&&84+n*50===dv.byteLength){pos=new Float32Array(n*9);for(let i=0;i<n;i++){const o=84+i*50+12;for(let j=0;j<9;j++)pos[i*9+j]=dv.getFloat32(o+j*4,true)}}
  else{const t=new TextDecoder().decode(new Uint8Array(buf));const m=t.match(/vertex\s+[-\d.eE+]+\s+[-\d.eE+]+\s+[-\d.eE+]+/g)||[];pos=new Float32Array(m.length*3);
    m.forEach((s,i)=>{const v=s.split(/\s+/);pos[i*3]=+v[1];pos[i*3+1]=+v[2];pos[i*3+2]=+v[3]})}
  return pos}
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const nrm=a=>{const l=Math.hypot(...a)||1;return [a[0]/l,a[1]/l,a[2]/l]};
function eig3(A){let V=[[1,0,0],[0,1,0],[0,0,1]],a=A.map(r=>r.slice());          // Jacobi
  for(let it=0;it<50;it++){let p=0,q=1;for(const [i,j] of [[0,1],[0,2],[1,2]])if(Math.abs(a[i][j])>Math.abs(a[p][q])){p=i;q=j}
    if(Math.abs(a[p][q])<1e-10)break;const th=(a[q][q]-a[p][p])/(2*a[p][q]),t=Math.sign(th||1)/(Math.abs(th)+Math.sqrt(th*th+1)),c=1/Math.sqrt(t*t+1),s=t*c;
    for(let k=0;k<3;k++){const akp=a[k][p],akq=a[k][q];a[k][p]=c*akp-s*akq;a[k][q]=s*akp+c*akq}
    for(let k=0;k<3;k++){const apk=a[p][k],aqk=a[q][k];a[p][k]=c*apk-s*aqk;a[q][k]=s*apk+c*aqk}
    for(let k=0;k<3;k++){const vkp=V[k][p],vkq=V[k][q];V[k][p]=c*vkp-s*vkq;V[k][q]=s*vkp+c*vkq}}
  const vals=[a[0][0],a[1][1],a[2][2]],vecs=[0,1,2].map(i=>[V[0][i],V[1][i],V[2][i]]);const o=[0,1,2].sort((i,j)=>vals[j]-vals[i]);return {vals:o.map(i=>vals[i]),vecs:o.map(i=>vecs[i])}}
// 方向：z＝咬合面朝向（面積加權法向量的總和）、y＝前牙方向（U 形牙弓封閉的那一端）、x＝y×z
// hint：另一顎的「往前」方向（上下顎咬合對齊時，用來確認前後沒有反）
function frame(pos,arch,hint){const nv=pos.length/3,st=Math.max(1,Math.floor(nv/60000));let c=[0,0,0],n=0;
  for(let i=0;i<nv;i+=st){c[0]+=pos[i*3];c[1]+=pos[i*3+1];c[2]+=pos[i*3+2];n++}c=c.map(x=>x/n);
  const C=[[0,0,0],[0,0,0],[0,0,0]];for(let i=0;i<nv;i+=st){const d=[pos[i*3]-c[0],pos[i*3+1]-c[1],pos[i*3+2]-c[2]];for(let a=0;a<3;a++)for(let b=0;b<3;b++)C[a][b]+=d[a]*d[b]/n}
  const E=eig3(C);let z=E.vecs[2];
  let ns=[0,0,0];for(let t=0;t<pos.length;t+=9*Math.max(1,Math.floor(st/3))){const a=[pos[t],pos[t+1],pos[t+2]],b=[pos[t+3],pos[t+4],pos[t+5]],d=[pos[t+6],pos[t+7],pos[t+8]];const cr=cross(sub(b,a),sub(d,a));ns=[ns[0]+cr[0],ns[1]+cr[1],ns[2]+cr[2]]}
  if(dot(ns,z)<0)z=z.map(v=>-v);
  // 在咬合平面上找前牙方向：U 形的「封閉端」中間有牙、「開口端」中間是空的；同時要左右對稱
  const e1=E.vecs[0],e2=nrm(cross(z,e1)),P=[];for(let i=0;i<nv;i+=st){const d=[pos[i*3]-c[0],pos[i*3+1]-c[1],pos[i*3+2]-c[2]];P.push([dot(d,e1),dot(d,e2),dot(d,z)])}
  const zs=P.map(p=>p[2]).sort((a,b)=>a-b),ztop=zs[Math.floor(zs.length*.6)],Q=P.filter(p=>p[2]>ztop);  // 上面 40%（牙冠）
  const G=new Map(),key=(x,y)=>Math.round(x)+','+Math.round(y);Q.forEach(p=>G.set(key(p[0],p[1]),1));
  let best=null;const tryA=th=>{const d=[Math.cos(th),Math.sin(th)],pp=[-d[1],d[0]];let mn=1e9,mx=-1e9;const pr=Q.map(p=>{const a=p[0]*d[0]+p[1]*d[1],b=p[0]*pp[0]+p[1]*pp[1];mn=Math.min(mn,a);mx=Math.max(mx,a);return [a,b]});
    const L=mx-mn;let fc=0,ft=0,bc=0,bt=0;pr.forEach(([a,b])=>{if(a>mx-.2*L){ft++;if(Math.abs(b)<6)fc++}if(a<mn+.2*L){bt++;if(Math.abs(b)<6)bc++}});
    let sym=0,cnt=0;for(let i=0;i<Q.length;i+=4){const [a,b]=pr[i];const mxp=a*d[0]-b*pp[0],myp=a*d[1]-b*pp[1];cnt++;if(G.has(key(mxp,myp)))sym++}
    const sc=(fc/(ft||1))-(bc/(bt||1))+sym/(cnt||1);if(hint){const v3=[e1[0]*d[0]+e2[0]*d[1],e1[1]*d[0]+e2[1]*d[1],e1[2]*d[0]+e2[2]*d[1]];if(dot(v3,hint)<0.5)return}if(!best||sc>best.sc)best={sc,th}};
  for(let a=0;a<360;a+=3)tryA(a*Math.PI/180);const t0=best.th;for(let a=-3;a<=3;a+=.5)tryA(t0+a*Math.PI/180);
  const d2=[Math.cos(best.th),Math.sin(best.th)],y=nrm([e1[0]*d2[0]+e2[0]*d2[1],e1[1]*d2[0]+e2[1]*d2[1],e1[2]*d2[0]+e2[2]*d2[1]]),x=nrm(cross(y,z));
  return {c,x,y,z,sc:best.sc}}
const toC=(F,p)=>{const d=sub(p,F.c);return [dot(d,F.x),dot(d,F.y),dot(d,F.z)]};
const fromC=(F,q)=>[F.c[0]+F.x[0]*q[0]+F.y[0]*q[1]+F.z[0]*q[2],F.c[1]+F.x[1]*q[0]+F.y[1]*q[1]+F.z[1]*q[2],F.c[2]+F.x[2]*q[0]+F.y[2]*q[1]+F.z[2]*q[2]];
// 高度圖：每 0.25 mm 一格，記最高的點（咬合面那一側）
function heightmap(pos,F,cell){cell=cell||0.25;const nv=pos.length/3;let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;const Cq=new Float32Array(nv*3);
  for(let i=0;i<nv;i++){const q=toC(F,[pos[i*3],pos[i*3+1],pos[i*3+2]]);Cq[i*3]=q[0];Cq[i*3+1]=q[1];Cq[i*3+2]=q[2];x0=Math.min(x0,q[0]);x1=Math.max(x1,q[0]);y0=Math.min(y0,q[1]);y1=Math.max(y1,q[1])}
  const W=Math.ceil((x1-x0)/cell)+1,H=Math.ceil((y1-y0)/cell)+1,Z=new Float32Array(W*H).fill(-1e9),I=new Int32Array(W*H).fill(-1);
  for(let i=0;i<nv;i++){const gx=Math.floor((Cq[i*3]-x0)/cell),gy=Math.floor((Cq[i*3+1]-y0)/cell),k=gy*W+gx;if(Cq[i*3+2]>Z[k]){Z[k]=Cq[i*3+2];I[k]=i}}
  return {x0,y0,cell,W,H,Z,I,Cq,at(x,y){const gx=Math.floor((x-x0)/cell),gy=Math.floor((y-y0)/cell);if(gx<0||gy<0||gx>=W||gy>=H)return -1e9;return Z[gy*W+gx]},
    idx(x,y){const gx=Math.floor((x-x0)/cell),gy=Math.floor((y-y0)/cell);if(gx<0||gy<0||gx>=W||gy>=H)return -1;return I[gy*W+gx]}}}
// 牙弓曲線：每 1 mm 的 x，取「牙冠高度前 5 mm」那些點的 y 中位數 → 擬合 y＝a+bx+cx²+dx³+ex⁴
function archCurve(HM){const zt=[];for(let k=0;k<HM.Z.length;k++)if(HM.Z[k]>-1e8)zt.push(HM.Z[k]);zt.sort((a,b)=>a-b);const top=zt[Math.floor(zt.length*.97)],thr=top-5;
  const pts=[];for(let gx=0;gx<HM.W;gx+=4){const ys=[];for(let gy=0;gy<HM.H;gy++){if(HM.Z[gy*HM.W+gx]>thr)ys.push(HM.y0+gy*HM.cell)}if(ys.length>3){ys.sort((a,b)=>a-b);pts.push([HM.x0+gx*HM.cell,ys[Math.floor(ys.length/2)],ys.length])}}
  const A=[],B=[];pts.forEach(([x,y])=>{A.push([1,x,x*x,x**3,x**4]);B.push(y)});const co=lsq(A,B);const f=x=>co[0]+co[1]*x+co[2]*x*x+co[3]*x**3+co[4]*x**4,df=x=>co[1]+2*co[2]*x+3*co[3]*x*x+4*co[4]*x**3;
  let xa=0,bestY=-1e9;for(let x=-15;x<=15;x+=.1){if(f(x)>bestY){bestY=f(x);xa=x}}           // 前牙最前面＝中線
  const xs=pts.map(p=>p[0]),xmin=Math.min(...xs),xmax=Math.max(...xs),S=[];let s=0,px=xa;
  for(let x=xa;x<=xmax+2;x+=.05){s+=Math.hypot(.05,f(x)-f(x-.05)||0);S.push([x,s])}const R=S.slice();s=0;const Ln=[];for(let x=xa;x>=xmin-2;x-=.05){s+=Math.hypot(.05,f(x)-f(x+.05));Ln.push([x,-s])}
  const tab=Ln.reverse().concat([[xa,0]],S);                      // [x, 弧長]
  const xOfS=sv=>{let lo=0,hi=tab.length-1;if(sv<=tab[0][1])return tab[0][0];if(sv>=tab[hi][1])return tab[hi][0];while(hi-lo>1){const m=(lo+hi)>>1;if(tab[m][1]<sv)lo=m;else hi=m}const [x0,s0]=tab[lo],[x1,s1]=tab[hi];return x0+(x1-x0)*(sv-s0)/((s1-s0)||1)};
  return {f,df,xa,xOfS,smin:tab[0][1],smax:tab[tab.length-1][1],top}}
function lsq(A,B){const n=A[0].length,M=[...Array(n)].map(()=>Array(n+1).fill(0));A.forEach((r,i)=>{for(let a=0;a<n;a++){for(let b=0;b<n;b++)M[a][b]+=r[a]*r[b];M[a][n]+=r[a]*B[i]}});
  for(let c=0;c<n;c++){let p=c;for(let r=c+1;r<n;r++)if(Math.abs(M[r][c])>Math.abs(M[p][c]))p=r;[M[c],M[p]]=[M[p],M[c]];for(let r=0;r<n;r++){if(r===c)continue;const f=M[r][c]/(M[c][c]||1e-12);for(let k=c;k<=n;k++)M[r][k]-=f*M[c][k]}}
  return M.map((r,i)=>r[n]/(r[i]||1e-12))}
// 沿著牙弓的「牙冠高度」：每 0.2 mm，往頰舌側 ±3.5 mm 找最高點
function ridge(HM,AC){const out=[];for(let s=AC.smin;s<=AC.smax;s+=.2){const x=AC.xOfS(s),y=AC.f(x),t=[1,AC.df(x)],l=Math.hypot(...t),n=[-t[1]/l,t[0]/l];let best=-1e9,bo=0;
    for(let o=-3.5;o<=3.5;o+=.25){const z=HM.at(x+n[0]*o,y+n[1]*o);if(z>best){best=z;bo=o}}out.push({s,x,y,n,z:best,o:bo})}
  const zs=out.map(r=>r.z);for(let i=0;i<out.length;i++){let a=0,w=0;for(let j=-2;j<=2;j++){const k=i+j;if(k>=0&&k<out.length&&zs[k]>-1e8){a+=zs[k];w++}}out[i].zs=w?a/w:-1e9}
  return out}
function valleys(R){const v=[];for(let i=5;i<R.length-5;i++){const z=R[i].zs;let isMin=true;for(let j=-5;j<=5;j++)if(R[i+j].zs<z){isMin=false;break}if(!isMin)continue;
    let l=-1e9,r=-1e9;for(let j=1;j<=15;j++){if(i-j>=0)l=Math.max(l,R[i-j].zs);if(i+j<R.length)r=Math.max(r,R[i+j].zs)}const prom=Math.min(l,r)-z;if(prom>0.35)v.push({i,s:R[i].s,prom})}return v}
// 預估 24 點（每顆牙近心、遠心各一點）。回傳 {frame, teeth:[{t, m:[x,y,z], d:[x,y,z]}]}（模型原座標）
function predict(pos,arch,learned,flip,F0){const F=F0||frame(pos,arch),HM=heightmap(pos,F),AC=archCurve(HM),R=ridge(HM,AC),V=valleys(R);
  const W={};[1,2,3,4,5,6].forEach(k=>{const xs=[];(learned||[]).forEach(c=>{(c.teeth||[]).forEach(t=>{if(t.t%10===k&&t.w>0&&!t.missing)xs.push(t.w)})});W[k]=xs.length>=2?xs.reduce((a,b)=>a+b)/xs.length:MEAN[arch][k]});
  const snap=(s,tol)=>{let b=null;V.forEach(v=>{const d=Math.abs(v.s-s);if(d<=tol&&(!b||d-v.prom*.5<b.d-b.prom*.5))b={...v,d}});return b?b.s:s};
  // 中線先吸到最近的牙縫，再往兩側排
  const s0=snap(0,2.5),cont={0:s0};let sp=s0,sn=s0;
  for(let k=1;k<=6;k++){sp=snap(sp+W[k],Math.max(1.2,W[k]*.25));sn=snap(sn-W[k],Math.max(1.2,W[k]*.25));cont[k]=sp;cont[-k]=sn}
  const RV=R.filter(r=>r.z>-1e8);const pt=s=>{let b=RV[0];RV.forEach(r=>{if(Math.abs(r.s-s)<Math.abs(b.s-s))b=r});const x=b.x+b.n[0]*b.o,y=b.y+b.n[1]*b.o,i=HM.idx(x,y);
    return i>=0?[pos[i*3],pos[i*3+1],pos[i*3+2]]:fromC(F,[x,y,b.z])};
  // 上顎咬合面朝下：照右手座標，+x 是病人左側；下顎 +x 是病人右側（flip＝true 可以手動對調）
  let rightNeg=arch==='upper';if(flip)rightNeg=!rightNeg;
  const teeth=TEETH[arch].map((t,i)=>{const k=t%10,quadR=(arch==='upper'?[1]:[4]).includes(Math.floor(t/10)),sgn=(quadR===rightNeg)?-1:1;
    return {t,m:pt(cont[sgn*(k-1)]),d:pt(cont[sgn*k])}});
  return {frame:F,teeth,widthsUsed:W,valleys:V.length,arch:{smin:AC.smin,smax:AC.smax}}}
// Curve of Spee：46、36 頰側牙尖最高點＋下顎前牙最高點 → 平面；左右 3、4、5 號牙的頰側牙尖到平面最深的距離
// pts：Bolton 的點（模型座標，'36m'、'36d'…）用來知道每顆牙的位置；fix：醫師手動調過的平面點（模型座標）
function cos(pos,F,HM,pts,fix){fix=fix||{};const c=k=>pts[k]?toC(F,pts[k]):null,all=Object.values(pts).map(p=>toC(F,p));
  if(all.length<4)return null;const cen=[all.reduce((a,p)=>a+p[0],0)/all.length,all.reduce((a,p)=>a+p[1],0)/all.length];
  const region=(t,buccal)=>{const m=c(t+'m'),d=c(t+'d');if(!m||!d)return null;const ax=[d[0]-m[0],d[1]-m[1]],L=Math.hypot(ax[0],ax[1])||1,u=[ax[0]/L,ax[1]/L],mid=[(m[0]+d[0])/2,(m[1]+d[1])/2];
    let n=[-u[1],u[0]];if((mid[0]-cen[0])*n[0]+(mid[1]-cen[1])*n[1]<0)n=[-n[0],-n[1]];               // n＝往頰側
    const r=Math.ceil((L/2+6)/HM.cell),gx0=Math.floor((mid[0]-HM.x0)/HM.cell),gy0=Math.floor((mid[1]-HM.y0)/HM.cell);let best=null;
    for(let gy=Math.max(0,gy0-r);gy<=Math.min(HM.H-1,gy0+r);gy++)for(let gx=Math.max(0,gx0-r);gx<=Math.min(HM.W-1,gx0+r);gx++){const k=gy*HM.W+gx,z=HM.Z[k];if(z<-1e8)continue;
      const x=HM.x0+gx*HM.cell,y=HM.y0+gy*HM.cell,a=((x-m[0])*u[0]+(y-m[1])*u[1])/L,b=(x-mid[0])*n[0]+(y-mid[1])*n[1];
      if(a<.05||a>.95||Math.abs(b)>6||(buccal&&b<.3))continue;if(!best||z>best.q[2])best={q:[x,y,z],i:HM.I[k]}}
    return best};
  const P=b=>b?(b.i>=0?[pos[b.i*3],pos[b.i*3+1],pos[b.i*3+2]]:fromC(F,b.q)):null;
  const inc=[31,32,41,42].map(t=>region(t,false)).filter(x=>x).sort((a,b)=>b.q[2]-a.q[2])[0];
  const out={C46:fix.C46||P(region(46,true)),C36:fix.C36||P(region(36,true)),CInc:fix.CInc||P(inc)};
  if(!out.C46||!out.C36||!out.CInc)return {pts:out};
  const a=toC(F,out.C46),b=toC(F,out.C36),e=toC(F,out.CInc),u1=sub(b,a),u2=sub(e,a);let n=nrm(cross(u1,u2));if(n[2]<0)n=n.map(v=>-v);
  const depth=p=>dot(sub(a,p),n);                                               // 正＝在平面下面（往牙齦方向）
  const deep=ts=>{let best=null;ts.forEach(t=>{const r=region(t,true);if(!r)return;const d=depth(r.q);if(!best||d>best.d)best={d,p:P(r),t}});return best};
  const L=deep([33,34,35]),R=deep([43,44,45]);
  if(fix.CDL)out.CDL=fix.CDL;else if(L)out.CDL=L.p;if(fix.CDR)out.CDR=fix.CDR;else if(R)out.CDR=R.p;
  const dl=out.CDL?depth(toC(F,out.CDL)):null,dr=out.CDR?depth(toC(F,out.CDR)):null;
  return {pts:out,left:dl,right:dr,n,a}}
const API={TEETH,MEAN,parseSTL,frame,heightmap,archCurve,ridge,valleys,predict,cos,toC,fromC};
if(typeof module!=='undefined')module.exports=API;else root.BoltonCore=API;
})(typeof window!=='undefined'?window:globalThis);
