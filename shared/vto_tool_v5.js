/* VTO 治療模擬
   v5：頦部的移動從 Pog′ 往上遞減，到 B′ 為 0；下唇和 B′ 以上不受影響（和「側貌模擬」一樣）。
   v4：② 疊合照片時也可以用節點調整側貌線；③ 可以暫存好幾個治療計畫（Tx plan），隨時切換。
   v3：唇形改成圓弧；門牙的移動往鼻下、下巴平順遞減；側面輪廓沒到下巴底下時從照片接著抓（都和「側貌模擬」共用同一套算法）。
   v2：牙齒外形重畫；線上點左鍵新增節點、右鍵刪除節點；上唇、下唇是兩條分開的線（各有自己的內側端點），只是有時候會碰在一起。
   ① 輪廓：用 Ceph 測量點好的點，畫出上下顎、門牙、臼齒和側貌線；和片子不合的地方可以拖曳、新增、刪除節點修正。
   ② 疊合照片：把側面照疊到 X 光片上，可以移動、旋轉、縮放。
   ③ 治療模擬：拖動每個部件（或輸入 mm、角度），側貌線依「側貌模擬」的軟硬組織比例跟著移動。
   座標：全部換成 mm，S 點是原點，臉一律朝右，水平線＝FH 平面（Po–Or）。x 往前是正、y 往下是正。
   只是模擬，不代表實際結果。 */
(function () {
  // ---------- 部件 ----------
  // parent：跟著誰一起動；pivot：移動量是量哪一點；color：線的顏色
  const PARTS = {
    Rm: { name: '下顎自轉', parent: null, pivot: 'condyle', color: '#ef4444' },
    Mx: { name: '上顎骨', parent: null, pivot: 'A', color: '#ef4444' },
    UA: { name: '上顎前段', parent: 'Mx', pivot: 'A', color: '#22c55e' },
    U1: { name: '上門牙', parent: 'UA', pivot: 'U1 edge', color: '#e11d48' },
    U6: { name: '上臼齒', parent: 'Mx', pivot: 'U6', color: '#e11d48' },
    Mn: { name: '下顎體', parent: 'Rm', pivot: 'Pog', color: '#ef4444' },
    LA: { name: '下顎前段', parent: 'Mn', pivot: 'B', color: '#22c55e' },
    L1: { name: '下門牙', parent: 'LA', pivot: 'L1 edge', color: '#e11d48' },
    L6: { name: '下臼齒', parent: 'Mn', pivot: 'L6', color: '#e11d48' },
    Chin: { name: '頦部', parent: 'Mn', pivot: 'Pog', color: '#c084fc' },
  };
  const NAMES = Object.keys(PARTS), TEETH = ['U1', 'L1', 'U6', 'L6'];
  const ROWS = ['Mx', 'UA', 'U1', 'U6', 'Mn', 'LA', 'L1', 'L6', 'Chin'];      // 面板上的順序（下顎自轉另外放）
  const NEED = ['S', 'N', 'Po', 'Or', 'Ar', 'ANS', 'PNS', 'A', 'B', 'Pog', 'Gn', 'Me', 'Go', 'U1 edge', 'U1 apical', 'L1 edge', 'L1 apical',
    'U6', 'L6', '鼻尖', '上唇凸點', '下唇凸點', '下巴凸點'];

  // ---------- 要存的資料 ----------
  // mv：每個部件 [往前 mm, 往上 mm, 順時針角度]；photo：照片在自動疊合之後再調整多少
  // softCeph：側貌線不用照片輪廓，改用 Ceph 定點畫（照片抓錯時用）
  // edit：自動畫的節點修正了多少 [x, y] mm；nodes：醫師新增的節點在片子上的位置；order：改過的線由哪些節點組成（順序）
  const blank = () => ({ mv: Object.fromEntries(NAMES.map(n => [n, [0, 0, 0]])), edit: {}, nodes: {}, order: {}, photo: { x: 0, y: 0, r: 0, s: 1 }, aligned: false, side: null, softCeph: false, plans: [], plan: null });
  const clone = o => JSON.parse(JSON.stringify(o));
  const V = blank();
  const LS = () => (typeof LS_KEY !== 'undefined' ? LS_KEY : 'dx') + '::vto';
  function put(d) {
    const b = blank();
    Object.assign(V, b, clone(d || {}));
    V.mv = Object.assign(b.mv, V.mv);
    V.photo = Object.assign(b.photo, V.photo);
    V.plans = (Array.isArray(V.plans) ? V.plans : []).filter(p => p && p.id && p.mv).map(p => ({ id: String(p.id), name: String(p.name || p.id), mv: Object.assign(blank().mv, p.mv) }));
  }
  try { const s = JSON.parse(localStorage.getItem(LS())); if (s) put(s); } catch (e) { /* 沒有暫存 */ }
  const save = () => { try { localStorage.setItem(LS(), JSON.stringify(V)); } catch (e) { /* 空間不夠時不暫存 */ } };

  // ---------- 向量、矩陣（[a,b,c,d,e,f]，和 canvas 一樣） ----------
  const add = (a, b) => [a[0] + b[0], a[1] + b[1]], sub = (a, b) => [a[0] - b[0], a[1] - b[1]], mul = (a, s) => [a[0] * s, a[1] * s];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1], len = a => Math.hypot(a[0], a[1]), dist = (a, b) => len(sub(a, b));
  const unit = a => mul(a, 1 / (len(a) || 1)), lerp = (a, b, t) => add(mul(a, 1 - t), mul(b, t));
  const RAD = Math.PI / 180, I = [1, 0, 0, 1, 0, 0];
  const app = (m, p) => [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]];
  const lin = (m, p) => [m[0] * p[0] + m[2] * p[1], m[1] * p[0] + m[3] * p[1]];
  const mat = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], ...app(m, [n[4], n[5]])];
  function inv(m) {
    const d = m[0] * m[3] - m[1] * m[2], r = [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, 0, 0], t = lin(r, [m[4], m[5]]);
    r[4] = -t[0]; r[5] = -t[1];
    return r;
  }
  function turn(deg, p, scale = 1) {                    // 以 p 為中心旋轉（順時針為正）、縮放
    const c = Math.cos(deg * RAD) * scale, s = Math.sin(deg * RAD) * scale;
    return [c, s, -s, c, p[0] - c * p[0] + s * p[1], p[1] - s * p[0] - c * p[1]];
  }
  const shift = d => [1, 0, 0, 1, d[0], d[1]];
  const angle = (u, v) => Math.acos(Math.max(-1, Math.min(1, dot(u, v) / (len(u) * len(v) || 1)))) / RAD;
  const smooth = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
  function curve(p, closed) {                           // 通過每一點的平滑曲線
    const n = p.length, out = [], at = i => (closed ? p[(i + n) % n] : p[Math.max(0, Math.min(n - 1, i))]);
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
      const k0 = Math.sqrt(dist(a, b)) || 1e-3, k1 = Math.sqrt(dist(b, c)) || 1e-3, k2 = Math.sqrt(dist(c, d)) || 1e-3;
      const tan = (u, v, w, x, y) => mul(add(sub(mul(sub(v, u), 1 / x), mul(sub(w, u), 1 / (x + y))), mul(sub(w, v), 1 / y)), k1);
      const m1 = dist(a, b) < 1e-6 ? sub(c, b) : tan(a, b, c, k0, k1), m2 = dist(c, d) < 1e-6 ? sub(c, b) : tan(b, c, d, k1, k2);
      for (let j = 0; j < 12; j++) {
        const t = j / 12, t2 = t * t, t3 = t2 * t;
        out.push(add(add(mul(b, 2 * t3 - 3 * t2 + 1), mul(m1, t3 - 2 * t2 + t)), add(mul(c, -2 * t3 + 3 * t2), mul(m2, t3 - t2))));
      }
    }
    if (!closed) out.push(p[n - 1]);
    return out;
  }
  function inside(poly, p) {
    let r = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [x, y] = poly[i], [u, v] = poly[j];
      if ((y > p[1]) !== (v > p[1]) && p[0] < (u - x) * (p[1] - y) / (v - y) + x) r = !r;
    }
    return r;
  }

  // ---------- 讀 Ceph 的點，換成 mm ----------
  function landmarks() {
    const C = (window.CephTool && window.CephTool.state) || {}, web = C.webceph, src = web || C.pts || {};
    const miss = NEED.filter(k => !src[k]);
    if (miss.length) return { miss };
    let k = 1, scale = '';
    if (!web) {
      if (src['點1'] && src['點2'] && +C.mm && dist(src['點1'], src['點2'])) k = +C.mm / dist(src['點1'], src['點2']);
      else { k = 68 / dist(src.S, src.N); scale = '片子上沒有比例尺，先假設 S–N 長 68 mm，mm 只能當參考。'; }
    }
    const fx = src.ANS[0] >= src.PNS[0] ? k : -k, fy = src.Me[1] >= src.N[1] ? k : -k;          // 臉朝左的片子左右翻過來
    const flip = [fx, 0, 0, fy, -fx * src.S[0], -fy * src.S[1]], a = app(flip, src.Po), b = app(flip, src.Or);
    const film = mat(turn(-Math.atan2(b[1] - a[1], b[0] - a[0]) / RAD, [0, 0]), flip), P = {};
    NEED.forEach(n => { P[n] = app(film, src[n]); });
    return { P, src: film, back: inv(film), film: web ? null : film, scale };
  }

  // ---------- ① 硬組織輪廓：由 Ceph 的點推算其他控制點 ----------
  // 門牙：[離切端多遠, 往唇側] mm，照平均牙長（切端到根尖）畫；病人的牙長不同時只改長度。cej：唇側、舌側牙頸部是第幾點
  const INCISOR = {
    U1: { long: 23.5, cej: [7, 22], pts: [[0, .1], [.4, .65], [2, 1.35], [4, 2.1], [6, 2.7], [8, 3.05], [9.6, 3.1], [10.8, 2.95], [13, 2.9], [15.5, 2.6], [18, 2.15], [20.2, 1.6], [22, 1], [23.1, .5], [23.5, -.1],
      [23.1, -.75], [22, -1.25], [20.2, -1.85], [18, -2.45], [15.5, -3], [13, -3.45], [11, -3.7], [9.8, -3.75], [8.5, -3.75], [7.2, -3.3], [5.8, -2.4], [4.3, -1.65], [2.7, -1.15], [1.2, -.8], [.3, -.45]] },
    L1: { long: 21.5, cej: [6, 21], pts: [[0, .1], [.4, .55], [2, 1.1], [4, 1.75], [6, 2.25], [7.8, 2.5], [9.2, 2.45], [11.5, 2.55], [13.8, 2.4], [16, 2.05], [18, 1.6], [19.8, 1.05], [21, .5], [21.5, -.1],
      [21.1, -.7], [19.9, -1.25], [18, -1.85], [16, -2.4], [13.8, -2.8], [11.5, -3], [9.8, -2.95], [8.6, -2.95], [7.4, -2.75], [6, -2.1], [4.4, -1.45], [2.8, -1.05], [1.2, -.75], [.3, -.4]] },
  };
  // 臼齒（從頰側看）：[往遠心, 往根尖] mm，原點＝近心頰尖
  const MOLAR = {
    U6: { cej: [6, 30], pts: [[0, 0], [-.9, .4], [-1.9, 1.35], [-2.6, 2.8], [-2.6, 4.3], [-2.1, 6], [-1.6, 7.4], [-1.7, 9.5], [-1.6, 12], [-1.1, 14.8], [-.2, 17.4], [.6, 19.1], [1.25, 19.6], [1.85, 19.1], [2.05, 17.5],
      [2, 15.2], [2.15, 13], [2.55, 11.7], [3.1, 11.3], [3.65, 11.9], [4.1, 13.5], [4.7, 15.6], [5.4, 17.6], [6, 18.6], [6.65, 18.8], [7.1, 18.1], [7.15, 16.4], [7, 14], [6.9, 11.5], [6.85, 9], [6.9, 7.3], [7.5, 5.7],
      [7.9, 4.1], [7.8, 2.6], [7.2, 1.3], [6.3, .5], [5.3, .3], [4.3, .75], [3.4, 1.4], [2.7, 1.6], [2, 1.3], [1, .45]] },
    L6: { cej: [6, 31], pts: [[0, 0], [-1, .4], [-2, 1.35], [-2.6, 2.8], [-2.5, 4.4], [-1.9, 6], [-1.4, 7.3], [-1.6, 9.5], [-1.6, 12], [-1.2, 14.8], [-.3, 17.6], [.9, 19.9], [1.7, 20.6], [2.4, 20.2], [2.6, 18.7], [2.4, 16.4],
      [2.3, 14], [2.6, 11.8], [3.2, 10.5], [3.8, 10.4], [4.4, 11.3], [5, 13.2], [5.7, 15.8], [6.6, 18.2], [7.5, 19.6], [8.25, 19.8], [8.7, 18.9], [8.5, 17], [8, 14.2], [7.7, 11.4], [7.6, 9], [7.7, 7.2], [8.2, 5.7], [8.6, 4.2],
      [8.5, 2.8], [8.05, 1.7], [7.35, 1.05], [6.6, 1.1], [6, 1.45], [5.4, .75], [4.5, .2], [3.6, .5], [2.9, 1.3], [2.35, 1.5], [1.7, 1.15], [.9, .35]] },
  };
  // 線：[控制點, 是否畫成平滑曲線]；相連的部件共用端點，分開移動時才會看到斷開
  const LINES = {
    Mx: [[['A', 'mx1', 'ANS', 'mx2', 'mx3', 'mx4', 'PNS', 'pl1', 'pl2', 'pl3'], true]],
    UA: [[['ucLab', 'A', 'uaTop', 'pl3', 'ucLin'], false]],
    Rm: [[['sig', 'cd0', 'cd1', 'cd2', 'cd3', 'cd4', 'Ar', 'rm1', 'go1', 'Go', 'go2', 'split'], true], [['split', 'tick'], false]],
    Mn: [[['split', 'bd1', 'cnLow'], true], [['B', 'cnLab'], false], [['laLin', 'cnLin'], false], [['split', 'tick'], false]],
    LA: [[['lcLab', 'B', 'laLin', 'lcLin'], false]],
    Chin: [[['cnLab', 'Pog', 'Gn', 'Me', 'cnLow', 'cnIn', 'cnLin'], true], [['cnLab', 'cnLin'], false]],
  };
  // 可以點著拖的範圍
  const AREA = {
    Mx: ['A', 'ANS', 'mx3', 'PNS', 'pl2', 'pl3'], UA: ['ucLab', 'A', 'uaTop', 'pl3', 'ucLin'], Chin: ['cnLab', 'Pog', 'Gn', 'Me', 'cnLow', 'cnIn', 'cnLin'],
    LA: ['lcLab', 'B', 'laLin', 'lcLin'], Mn: ['split', 'tick', 'mnTop', 'laLin', 'cnLin', 'cnLow', 'bd1'],
  };
  const PATHS = Object.entries(LINES).flatMap(([part, list]) => list.map(([keys, round], i) => ({ id: part + i, part, keys, round })));
  const JOINT = new Set(PATHS.flatMap(p => p.keys).filter((k, i, all) => all.indexOf(k) !== i));       // 兩塊骨頭共用的交接點不能刪
  const EDITABLE = [...new Set(Object.values(LINES).flat().flatMap(l => l[0]))].filter(k => k !== 'tick');

  function tooth(P, n) {
    if (MOLAR[n]) {
      const op = unit(sub(lerp(P['U1 edge'], P['L1 edge'], .5), lerp(P.U6, P.L6, .5))), up = n === 'U6' ? 1 : -1;   // 牙軸垂直咬合平面
      const root = [op[1] * up, -op[0] * up], m = turn((V.edit[n + ' r'] || [0])[0], P[n]);
      const at = ([d, h]) => app(m, add(P[n], add(mul(op, -d), mul(root, h))));
      return { pts: MOLAR[n].pts.map(at), cej: MOLAR[n].cej, bow: mul(root, -1), root: at([3, 15.5]) };
    }
    const e = P[n + ' edge'], a = P[n + ' apical'], ax = unit(sub(a, e)), fit = dist(a, e) / INCISOR[n].long;
    let lab = [-ax[1], ax[0]];
    if (lab[0] < 0) lab = mul(lab, -1);
    return { pts: INCISOR[n].pts.map(([u, w]) => add(e, add(mul(ax, u * fit), mul(lab, w)))), cej: INCISOR[n].cej, bow: mul(ax, -1), root: a };
  }
  function skeleton(P) {
    const Q = { ...P }, T = Object.fromEntries(TEETH.map(n => [n, tooth(P, n)]));
    const neck = (n, side) => add(T[n].pts[T[n].cej[side]], add(mul(T[n].bow, -1.5), [side ? -.7 : .7, 0]));   // 齒槽嵴：牙頸部往根尖 1.5 mm
    // 上顎
    const pp = unit(sub(P.ANS, P.PNS)), dn = [-pp[1], pp[0]], pl = (t, d) => add(lerp(P.PNS, P.ANS, t), mul(dn, d)), along = p => dot(sub(p, P.PNS), pp), deep = p => dot(sub(p, P.PNS), dn);
    Q.mx1 = add(lerp(P.A, P.ANS, .55), mul(pp, -1)); Q.mx2 = pl(.84, -2.5); Q.mx3 = pl(.62, -1); Q.mx4 = pl(.3, -1.2); Q.pl1 = pl(.3, 1.2);
    Q.ucLab = neck('U1', 0); Q.ucLin = neck('U1', 1);
    const back = Math.min(along(P.A) - 9, along(P['U1 apical']) - 4), high = Math.min(deep(P.A), deep(P['U1 apical']) - 3);
    Q.uaTop = add(P.PNS, add(mul(pp, back), mul(dn, Math.max(1, high)))); Q.pl3 = add(lerp(Q.uaTop, Q.ucLin, .45), mul(pp, -2.5));
    Q.pl2 = add(lerp(pl(.3, 1.2), Q.pl3, .6), mul(dn, -1));
    // 下顎枝和髁頭
    const rm = unit(sub(P.Ar, P.Go)), rf = [-rm[1], rm[0]], fw = rf[0] < 0 ? mul(rf, -1) : rf, cd = (u, f) => add(P.Ar, add(mul(rm, u), mul(fw, f)));
    Q.cd4 = cd(5, -.6); Q.cd3 = cd(9.5, .8); Q.cd2 = cd(12, 5); Q.cd1 = cd(8.5, 9.8); Q.cd0 = cd(1.5, 11.5); Q.sig = cd(-3, 19); Q.condyle = cd(8, 4.8);
    // 下顎下緣
    const bd = unit(sub(P.Me, P.Go)), up = [bd[1], -bd[0]], low = (t, u) => add(lerp(P.Go, P.Me, t), mul(up, u));
    Q.rm1 = add(lerp(P.Ar, P.Go, .5), mul(fw, 2)); Q.go1 = add(lerp(P.Ar, P.Go, .8), mul(fw, .3)); Q.go2 = low(.14, .2);
    Q.split = low(.4, 1.8); Q.tick = add(Q.split, mul(up, 5)); Q.bd1 = low(.7, .8);
    // 下顎前段、頦部
    Q.lcLab = neck('L1', 0); Q.lcLin = neck('L1', 1);
    const sy = unit(sub(P.Me, lerp(Q.lcLab, Q.lcLin, .5))), in_ = [-sy[1], sy[0]], bk = in_[0] > 0 ? mul(in_, -1) : in_;
    Q.laLin = add(P.B, mul(bk, Math.max(8.5, dot(sub(P['L1 apical'], P.B), bk) + 3.5)));
    Q.cnLab = add(lerp(P.B, P.Pog, .45), mul(bk, .4)); Q.cnLin = add(Q.cnLab, mul(bk, 12.5)); Q.cnLow = low(1 - 8 / Math.max(20, dist(P.Go, P.Me)), 1.4);
    Q.cnIn = add(lerp(Q.cnLin, Q.cnLow, .55), mul(bk, 1.2)); Q.mnTop = add(P.L6, add(mul(bd, -8), mul(up, -8)));
    EDITABLE.forEach(k => { if (V.edit[k]) Q[k] = add(Q[k], V.edit[k]); });                       // 醫師自己修過的地方
    if (V.edit.split) Q.tick = add(Q.tick, V.edit.split);
    return { Q, T };
  }

  // ---------- 側面照、側貌線 ----------
  const tidy = raw => { const S = window.SimTool.fullSide(raw, photo); return { ...S, pts: window.SimTool.sidePts(S) }; };      // 順序不對的軟組織點，用輪廓線重新找
  function sideData() {
    if (V.side && V.side.first) return tidy(V.side);          // 在 VTO 按過「重抓側面輪廓」
    const F = window.FaceTool && window.FaceTool.state && window.FaceTool.state.side;
    return tidy(F && F.pts && F.pts.Pn ? F : V.side || { pts: {}, profile: [] });
  }
  const PAIR = [['Pn', '鼻尖'], ['UL', '上唇凸點'], ['LL', '下唇凸點'], ["Pog'", '下巴凸點']];
  function photoFit(P) {                                // 用鼻尖、上下唇、頦部四點，把照片疊到 X 光片上
    const S = sideData(), D = S.pts;
    if (!PAIR.every(([k]) => D[k])) return null;
    const m = S.face === 'left' ? -1 : 1, A = PAIR.map(([k]) => [D[k][0] * m, D[k][1]]), B = PAIR.map(([, k]) => P[k]);
    const mid = L => mul(L.reduce(add, [0, 0]), 1 / L.length), ca = mid(A), cb = mid(B);
    let re = 0, im = 0, q = 0;
    A.forEach((p, i) => { const a = sub(p, ca), b = sub(B[i], cb); re += dot(a, b); im += a[0] * b[1] - a[1] * b[0]; q += dot(a, a); });
    re /= q; im /= q;
    const R = [re, im, -im, re, 0, 0], o = sub(cb, lin(R, ca)), M = mat([re, im, -im, re, o[0], o[1]], [m, 0, 0, 1, 0, 0]);
    return { M, center: cb, off: Math.max(...PAIR.map(([k, c]) => dist(app(M, D[k]), P[c]))) };
  }
  function photoMatrix(g) {                             // 自動疊合（或置中）＋醫師的調整
    if (!photo || !photo.naturalWidth) return null;
    let M = g.fit && g.fit.M, c = g.fit ? g.fit.center : g.P['上唇凸點'];
    if (!M) { const s = 230 / photo.naturalHeight; M = [s, 0, 0, s, c[0] - photo.naturalWidth * s * .65, c[1] - photo.naturalHeight * s * .6]; }
    return mat(shift([V.photo.x, V.photo.y]), mat(turn(V.photo.r, c, V.photo.s), M));
  }
  const nearest = (line, p) => { let k = 0, best = Infinity; line.forEach((q, i) => { const d = dist(p, q); if (d < best) { best = d; k = i; } }); return k; };
  function resample(raw, step) {
    const out = [raw[0].slice()];
    let left = step;
    for (let i = 1; i < raw.length; i++) {
      let a = raw[i - 1], d = dist(a, raw[i]);
      while (d >= left) { a = lerp(a, raw[i], left / d); out.push(a); d = dist(a, raw[i]); left = step; }
      left -= d;
    }
    return out;
  }
  const spread = (knots, n) => window.SimTool.spread(knots, 0, n - 1);       // 控制點的移動量 → 線上每一點的移動量（中間平順過渡）
  const STEP = .7;                                      // 側貌線每 0.7 mm 一點
  function simplify(p, tol) {                           // 很密的輪廓 → 保留形狀需要的節點就好
    if (p.length < 3) return p;
    const a = p[0], b = p[p.length - 1], d = unit(sub(b, a));
    let k = 0, far = 0;
    p.forEach((q, i) => { const v = dist(a, b) < 1e-6 ? dist(q, a) : Math.abs(dot(sub(q, a), [d[1], -d[0]])); if (v > far) { far = v; k = i; } });
    return far <= tol ? [a, b] : [...simplify(p.slice(0, k + 1), tol).slice(0, -1), ...simplify(p.slice(k), tol)];
  }
  const between = (line, a, b, score) => {              // a～b 之間分數最高的點
    let k = Math.round((a + b) / 2), best = -Infinity;
    for (let i = a + 1; i < b; i++) { const v = score(line[i]); if (v > best) { best = v; k = i; } }
    return k;
  };
  const behind = (line, a, b) => { const d = unit(sub(line[b], line[a])); return between(line, a, b, p => -dot(sub(p, line[a]), [d[1], -d[0]])); };   // 離連線最凹
  const from = (line, i, p) => Math.min(line.length - 1, i + nearest(line.slice(i), p));               // 從第 i 點往下找最近的
  const chinSoft = P => add(P.Me, [1, 7]);              // 軟組織頦下點：骨頭的 Me 往下約 7 mm
  // 上唇（鼻子到上唇內側）、下唇（下唇內側到脖子）是兩條分開的線
  // 有照片輪廓就用照片的；沒有、不能用、或醫師選了 Ceph（softCeph），就用 Ceph 定點畫
  const autoSoft = (P, fit) => (!V.softCeph && photoSoft(P, fit)) || cephSoft(P);
  const softBase = P => ({ C: Object.fromEntries(PAIR.map(([k, c]) => [k, P[c]])), me: chinSoft(P), neckAt: t => lerp(chinSoft(P), add(P.Go, [8, 26]), t) });
  function photoSoft(P, fit) {                          // 照片的側面輪廓；不能用時回傳 null
    const S = sideData(), { C, me, neckAt } = softBase(P);
    if (fit && (S.profile || []).length > 20) {         // 形狀用照片的輪廓，位置修到 Ceph 片上的四點
      const all = S.profile.map(p => app(fit.M, p));
      if (all[0][1] > all[all.length - 1][1]) all.reverse();
      const line = resample(all.filter(p => p[1] > P.N[1] - 14), STEP), at = PAIR.map(([k]) => nearest(line, app(fit.M, S.pts[k])));
      if (at.every((k, i) => !i || k > at[i - 1] + 2)) {
        const gap = PAIR.map(([k], i) => sub(C[k], line[at[i]])), seam = between(line, at[1], at[2], p => -p[0]);
        const move = (list, d) => list.map((p, i) => add(p, d[i]));
        const up = move(line.slice(0, seam + 1), spread([[at[0], gap[0]], [at[1], gap[1]]], seam + 1));
        let lo = move(line.slice(seam), spread([[at[2] - seam, gap[2]], [at[3] - seam, gap[3]]], line.length - seam));
        const pg = at[3] - seam, end = from(lo, pg, me), short = end >= lo.length - 3 && dist(lo[end], me) > 6;
        lo = lo.slice(0, short ? pg + 1 + Math.max(0, lo.slice(pg).filter(p => p[1] < me[1] - 5).length - 1) : end + Math.round(38 / STEP));
        const tail = short ? [me, neckAt(.3), neckAt(.6)] : [];
        const long = dist(C.Pn, me), curl = (l, isUp) => window.SimTool.lipCurl(l, 1, long, isUp).pts;          // 嘴唇捲進嘴巴裡的弧度，和「側貌模擬」一樣
        return { up: simplify(curl(up, true), .3), lo: [...simplify(curl(lo.slice().reverse(), false).reverse(), .3), ...tail], short };
      }
    }
    return null;
  }
  function cephSoft(P) {                                // 用 Ceph 的四個軟組織點，其他用平均厚度估計
    const { C, me, neckAt } = softBase(P);
    const nose = C.Pn, ul = C.UL, ll = C.LL, pg = C["Pog'"], na = add(P.N, [6.5, 2]), sn = [Math.min(ul[0] - 2, nose[0] - 12), lerp(nose, ul, .46)[1]], mid = lerp(ul, ll, .5)[1], deep = Math.min(ul[0], ll[0]) - 6;
    return { up: [add(P.N, [9, -14]), na, lerp(na, nose, .55), nose, add(lerp(nose, sn, .5), [0, 1.5]), sn, add(lerp(sn, ul, .5), [-1, 0]), ul, [ul[0] - 1.5, lerp(ul, ll, .32)[1]], [deep, mid - .3], [deep - 3.5, mid - .7]],
      lo: [[deep - 3.5, mid + .7], [deep, mid + .3], [ll[0] - 1.5, lerp(ul, ll, .7)[1]], ll, [Math.min(ll[0], pg[0]) - 3.5, lerp(ll, pg, .48)[1]], pg, me, neckAt(.3), neckAt(.6)] };
  }
  const SOFT = ['up', 'lo'];
  function softLine(P, fit, src) {
    const auto = V.order.up && V.order.lo ? null : autoSoft(P, fit), out = { short: auto && auto.short };
    SOFT.forEach(w => {
      const ids = auto ? auto[w].map((p, i) => w + i) : V.order[w], pts = auto ? auto[w] : ids.map(id => app(src, V.nodes[id]));
      out[w] = { ids, pts, line: resample(curve(pts), STEP) };
    });
    // 軟組織點在線上的位置：依順序一個一個找，前後不會顛倒
    const C = Object.fromEntries(PAIR.map(([k, c]) => [k, P[c]])), u = out.up.line, l = out.lo.line;
    const Pn = nearest(u, C.Pn), UL = from(u, Pn + 1, C.UL), Sn = behind(u, Pn, UL), LL = nearest(l, C.LL), Pog = from(l, LL + 1, C["Pog'"]), Me = from(l, Pog, chinSoft(P));
    out.up.at = { Pn, Cm: Math.round((Pn + Sn) / 2), Sn, "A'": Math.round((Sn + UL) / 2), UL };
    out.lo.at = { LL, "B'": behind(l, LL, Pog), "Pog'": Pog, "Me'": Me };
    return out;
  }
  function takeSoft() {                                 // 第一次修改側貌線：把自動畫的節點記下來，之後就以醫師的為準
    if (V.order.up && V.order.lo) return;
    SOFT.forEach(w => { const { ids, pts } = G.soft[w]; V.order[w] = ids.slice(); ids.forEach((id, i) => { V.nodes[id] = app(G.back, pts[i]); }); });
  }

  function clearSoft() {                                // 丟掉醫師改過的側貌線，回到自動畫的基準線
    SOFT.forEach(w => {
      (V.order[w] || []).forEach(id => delete V.nodes[id]);
      delete V.order[w];
    });
  }

  let G = null;                                         // 目前病人的輪廓（治療前）
  function build() {
    const L = landmarks();
    if (L.miss) { G = { miss: L.miss }; return; }
    const { Q, T } = skeleton(L.P), fit = photoFit(L.P), lines = {};
    Object.entries(V.nodes).forEach(([id, p]) => { Q[id] = app(L.src, p); });
    PATHS.forEach(p => { lines[p.id] = V.order[p.id] || p.keys; });
    G = { ...L, Q, T, fit, lines, soft: softLine(L.P, fit, L.src) };
  }

  // ---------- ③ 移動 ----------
  // t：0＝治療前、1＝治療後
  function transforms(t) {
    const out = {};
    NAMES.forEach(n => {
      const [x, y, r] = V.mv[n], p = G.Q[PARTS[n].pivot], own = mat(shift([x * t, -y * t]), turn(r * t, p));
      out[n] = PARTS[n].parent ? mat(out[PARTS[n].parent], own) : own;
    });
    return out;
  }
  const RATIO = () => window.SimTool.ratios();          // 比例和「側貌模擬」共用一份，在那邊改這裡也會變
  const byRatio = (d, r) => (Array.isArray(r) ? [d[0] * r[0], d[1] * r[1]] : mul(d, r));
  function softMoves(M) {
    const R = RATIO(), lip = (window.SimTool.state && window.SimTool.state.lip) || 'normal', Q = G.Q;
    const move = (n, k, base) => sub(app(M[n], Q[k]), base ? app(M[base], Q[k]) : Q[k]);        // 比 base 多動了多少
    const mx = move('Mx', 'A'), ua = move('UA', 'A', 'Mx'), mn = move('Mn', 'Pog', 'Rm')[0] >= 0 ? R.mnAdv : R.mnSet, ch = move('Chin', 'Pog', 'Mn'), cr = ch[0] >= 0 ? R.chinAdv : R.chinSet;
    const u1 = byRatio(move('U1', 'U1 edge', 'Mx'), R.u1.Ls[lip] || R.u1.Ls.normal), l1 = byRatio(move('L1', 'L1 edge', 'Mn'), R.l1.Li);
    const sum = (...v) => v.reduce(add, [0, 0]);
    const d = {
      Pn: byRatio(mx, R.mx.Pn), Sn: byRatio(mx, R.mx.Sn), "A'": sum(byRatio(mx, R.mx["A'"]), byRatio(ua, R.mx["A'"])),
      UL: sum(byRatio(move('Mx', 'U1 edge'), R.mx.Ls), u1),
      LL: sum(move('Rm', 'L1 edge'), byRatio(move('Mn', 'L1 edge', 'Rm'), mn.Li), l1),
      "B'": sum(move('Rm', 'B'), byRatio(move('Mn', 'B', 'Rm'), mn["B'"]), byRatio(move('LA', 'B', 'Mn'), mn["B'"])),
      "Pog'": sum(move('Rm', 'Pog'), byRatio(move('Mn', 'Pog', 'Rm'), mn["Pog'"])),
      "Me'": sum(move('Rm', 'Me'), byRatio(move('Mn', 'Me', 'Rm'), mn["Me'"])),
    };
    const low = G.soft.lo, gap = low.line[low.at["Pog'"]][1] - low.line[low.at["B'"]][1], pog = byRatio(ch, cr["Pog'"]);
    const chin = { "Pog'": [pog[0], -window.SimTool.chinUp(-pog[1], gap)], "Me'": byRatio(move('Chin', 'Me', 'Mn'), cr["Me'"]) };      // 頦部只帶動 Pog′、Me′，不影響 B′ 以上
    // 門牙的移動也帶動 A′、B′，往鼻下點和 Pog′ 平順遞減（和「側貌模擬」一樣）
    const { up, lo } = G.soft, part = (w, k, zero, full) => window.SimTool.smooth((w.at[k] - w.at[zero]) / ((w.at[full] - w.at[zero]) || 1));
    d["A'"] = add(d["A'"], mul(u1, part(up, "A'", 'Sn', 'UL')));
    d["B'"] = add(d["B'"], mul(l1, part(lo, "B'", "Pog'", 'LL')));
    d.Cm = lerp(d.Pn, d.Sn, .5);
    const base = { ...d };
    Object.keys(chin).forEach(k => { d[k] = add(base[k], chin[k]); });
    return { all: d, base, chin };
  }
  const TOP = 14;                                       // 鼻尖上方這麼多 mm 就不動
  function softAfter(M) {                               // → { up, lo }：兩條線各動各的
    const { up, lo } = G.soft, { base, chin } = softMoves(M), z = [0, 0], knots = w => Object.entries(w.at).map(([k, i]) => [i, base[k]]);
    const move = (w, ks) => { const v = spread(ks, w.line.length); return w.line.map((p, i) => add(p, v[i])); }, me = lo.at["Me'"], left = lo.line.length - 1 - me;
    const neck = left > 8 ? [[me + Math.min(left, Math.round(36 / STEP)), z]] : [];
    const chinMove = spread([[lo.at["B'"], z], [lo.at["Pog'"], chin["Pog'"]], [me, chin["Me'"]], ...neck], lo.line.length);     // 頦部另外算一份再加上去
    return {
      up: move(up, [[Math.max(0, up.at.Pn - Math.round(TOP / STEP)), z], ...knots(up)]),
      lo: move(lo, [...knots(lo), ...neck]).map((p, i) => add(p, chinMove[i])),
    };
  }
  function numbers(t) {                                 // 主要數值；角度定義和「Ceph 測量」的台大公式一樣
    const M = transforms(t), Q = G.Q, at = (n, k) => app(M[n], Q[k]), S = Q.S, N = Q.N, A = at('UA', 'A'), B = at('LA', 'B');
    const ue = at('U1', 'U1 edge'), ua = at('U1', 'U1 apical'), le = at('L1', 'L1 edge'), la = at('L1', 'L1 apical'), mp = sub(at('Chin', 'Gn'), at('Rm', 'Go'));
    const op = unit(sub(lerp(ue, le, .5), lerp(at('U6', 'U6'), at('L6', 'L6'), .5))), over = sub(ue, le);
    const d = softMoves(M).all, s = n => { const w = n in G.soft.up.at ? G.soft.up : G.soft.lo; return add(w.line[w.at[n]], d[n]); }, pn = s('Pn'), e = unit(sub(s("Pog'"), pn)), eline = p => dot(sub(p, pn), [e[1], -e[0]]);
    const sna = angle(sub(S, N), sub(A, N)), snb = angle(sub(S, N), sub(B, N));
    return [['SNA', sna, '°'], ['SNB', snb, '°'], ['ANB', sna - snb, '°'], ['SN-MP', angle(sub(N, S), mp), '°'], ['U1-SN', angle(sub(ua, ue), sub(N, S)), '°'], ['L1-MP', angle(sub(la, le), mp), '°'],
      ['U1-L1', angle(sub(ua, ue), sub(la, le)), '°'], ['Overjet', dot(over, op), 'mm'], ['Overbite', dot(over, [-op[1], op[0]]), 'mm'], ['E-line (U)', eline(s('UL')), 'mm'], ['E-line (L)', eline(s('LL')), 'mm']];
  }

  // ---------- 復原 ----------
  const undoList = [], redoList = [];
  const state = () => JSON.stringify({ mv: V.mv, edit: V.edit, nodes: V.nodes, order: V.order, photo: V.photo, softCeph: !!V.softCeph });
  function remember(before = state()) { undoList.push(before); if (undoList.length > 100) undoList.shift(); redoList.length = 0; }
  function travel(from, to) { if (!from.length) return; to.push(state()); Object.assign(V, JSON.parse(from.pop())); changed(true); }
  function changed(rebuild) { if (rebuild) build(); save(); panel(); draw(); }

  // ---------- 畫面 ----------
  const C_SOFT = '#ffa51f', C_OLD = '#4d8dff', C_TURN = '#22d3ee', C_DOT = '#facc15';
  let root = null, cv, cx, ro, film = null, photo = null, step = 1, sel = 'U1', T = 1, view = { s: 4, x: 0, y: 0 }, drag = null, ghost = null, dpr = 1, tune = false;     // tune：② 裡正在調側貌線（照片不會動）
  const show = { film: 100, photo: 50, grid: true, old: true };
  const $ = s => root.querySelector(s);
  const CSS = `#vtoTool{position:fixed;inset:0;z-index:310;background:#111827;display:flex;color:#e5e7eb;font-size:13px}
    #vtoTool .cv{flex:1;position:relative;overflow:hidden;cursor:grab;min-width:0}#vtoTool .cv canvas{position:absolute;inset:0;width:100%;height:100%}
    #vtoTool .bar{position:absolute;left:10px;top:10px;right:10px;display:flex;gap:6px;align-items:center;flex-wrap:wrap;pointer-events:none}#vtoTool .bar>*{pointer-events:auto}
    #vtoTool .bar label,#vtoTool .legend{background:rgba(0,0,0,.6);padding:5px 8px;border-radius:6px;display:flex;align-items:center;gap:5px}#vtoTool .bar input[type=range]{width:90px}
    #vtoTool .legend{position:absolute;left:10px;bottom:10px;font-size:12px;gap:12px;flex-wrap:wrap}#vtoTool .legend i{display:inline-block;width:16px;height:3px;margin-right:4px;vertical-align:middle}
    #vtoTool .say{display:none;position:absolute;left:50%;top:60px;transform:translateX(-50%);background:#111;color:#fff;padding:8px 14px;border-radius:8px}
    #vtoTool .side{width:400px;background:#1f2933;display:flex;flex-direction:column;border-left:1px solid #374151}
    #vtoTool .hd{padding:10px 14px;display:flex;gap:6px;align-items:center;border-bottom:1px solid #374151}#vtoTool .hd b{font-size:16px;flex:1}
    #vtoTool button{background:#3b4a57;color:#fff;border:0;border-radius:6px;padding:6px 10px;cursor:pointer;font-family:inherit;font-size:13px}#vtoTool button.on{background:#c8a24a;color:#111}#vtoTool button:disabled{opacity:.4;cursor:default}
    #vtoTool .steps{display:flex;gap:6px;padding:10px 14px 0}#vtoTool .steps button{flex:1}#vtoTool .sc{overflow:auto;flex:1;padding:8px 14px}
    #vtoTool .row{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin:8px 0}#vtoTool .row span{min-width:44px}
    #vtoTool .tip{background:#0b1220;border-radius:6px;padding:8px 10px;margin:8px 0;color:#d1d5db;line-height:1.6}#vtoTool .warn{color:#fde68a}#vtoTool h4{margin:14px 0 2px;color:#93c5fd;font-size:13px}
    #vtoTool table{width:100%;border-collapse:collapse}#vtoTool td{padding:4px;border-bottom:1px solid #374151}#vtoTool td.v{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
    #vtoTool tr[data-n]{cursor:pointer}#vtoTool tr.on td{background:rgba(200,162,74,.22)}#vtoTool td input{width:62px;font-family:inherit;text-align:right}#vtoTool small{color:#9ca3af}`;
  const HTML = `<div class="cv"><canvas></canvas>
      <div class="bar"><button data-z="1.3">＋</button><button data-z="0.77">－</button><button data-z="0">整張</button>
        <label>X 光片 <input type="range" id="vtFilm" min="0" max="100"></label><label>照片 <input type="range" id="vtPhoto" min="0" max="100"></label>
        <label><input type="checkbox" id="vtGrid">格線</label><label><input type="checkbox" id="vtOld">原本的線</label><button id="vtUndo">復原</button><button id="vtRedo">重做</button></div>
      <div class="say"></div><div class="legend"><span><i style="background:${C_OLD}"></i>治療前</span><span><i style="background:${C_SOFT}"></i>側貌線</span><span><i style="background:#ef4444"></i>上下顎</span><span><i style="background:#22c55e"></i>前段骨塊</span><span><i style="background:#c084fc"></i>頦部</span></div></div>
    <div class="side"><div class="hd"><b>VTO 治療模擬</b><button id="vtClose">關閉</button></div>
      <div class="steps"><button data-step="1">① 輪廓</button><button data-step="2">② 疊合照片</button><button data-step="3">③ 治療模擬</button></div><div class="sc"></div></div>`;

  function mount() {
    const st = document.createElement('style');
    st.textContent = CSS; document.head.append(st);
    root = document.createElement('div'); root.id = 'vtoTool'; root.innerHTML = HTML; document.body.append(root);
    cv = $('canvas'); cx = cv.getContext('2d');
    root.querySelectorAll('[data-z]').forEach(b => { b.onclick = () => (+b.dataset.z ? zoom(cv.clientWidth / 2, cv.clientHeight / 2, +b.dataset.z) : (fitView(), draw())); });
    root.querySelectorAll('[data-step]').forEach(b => { b.onclick = () => go(+b.dataset.step); });
    [['#vtFilm', 'film'], ['#vtPhoto', 'photo']].forEach(([id, k]) => { $(id).value = show[k]; $(id).oninput = e => { show[k] = +e.target.value; draw(); }; });
    [['#vtGrid', 'grid'], ['#vtOld', 'old']].forEach(([id, k]) => { $(id).checked = show[k]; $(id).onchange = e => { show[k] = e.target.checked; draw(); }; });
    $('#vtUndo').onclick = () => travel(undoList, redoList); $('#vtRedo').onclick = () => travel(redoList, undoList);
    $('#vtClose').onclick = () => { root.style.display = 'none'; };
    bind();
    ro = new ResizeObserver(() => { if (visible()) { size(); draw(); } }); ro.observe(cv.parentNode);
    window.addEventListener('resize', () => { if (visible()) { size(); draw(); } });
  }
  const visible = () => root && root.style.display !== 'none';
  const picture = src => new Promise(ok => { if (!src) return ok(null); const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });

  let opening = 0;
  async function open(start) {                          // start：直接打開第幾步（不給就自動決定）
    if (!root) mount();
    root.style.display = 'flex'; undoList.length = redoList.length = 0; T = 1;
    const mine = ++opening, pics = typeof images !== 'undefined' ? images : {};
    const [a, b] = await Promise.all([picture(pics.xray_ceph), picture(pics.f4)]);
    if (mine !== opening) return;
    film = a; photo = b; build(); size(); fitView(); go(typeof start === 'number' ? start : !G.miss && V.aligned ? 3 : 1);
    if (photo && !G.miss && !G.fit) await findProfile(pics.f4, mine);
  }
  async function findProfile(src, mine, again) {               // 側面照還沒有定點：請工作站的 AI 抓輪廓（只在這台電腦處理）
    try {
      const r = await (await fetch('/api/face/auto?view=side', { method: 'POST', body: await (await fetch(src)).blob() })).json();
      if (mine !== opening || r.error) return false;
      if (again) { remember(); V.softCeph = false; clearSoft(); }       // 重抓成功：恢復用照片的輪廓
      V.side = { pts: r.pts, profile: r.profile || [], face: r.face || 'right', first: !!again };
      changed(true);
      return true;
    } catch (e) { return false; /* 抓不到就用 Ceph 的點畫，照片請醫師自己疊 */ }
  }
  function go(n) { step = n; tune = false; ghost = null; if (n === 3 && !V.aligned && !G.miss) { V.aligned = true; save(); } panel(); draw(); }

  function size() { dpr = window.devicePixelRatio || 1; const r = cv.parentNode.getBoundingClientRect(); cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr); }
  function fitView() {
    if (!G || G.miss) return;
    const pts = [...G.soft.up.line, ...G.soft.lo.line, ...EDITABLE.map(k => G.Q[k])], xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    const x0 = Math.min(...xs) - 12, x1 = Math.max(...xs) + 12, y0 = Math.min(...ys) - 8, y1 = Math.max(...ys) + 8, w = cv.clientWidth, h = cv.clientHeight - 50;
    const s = Math.min(w / (x1 - x0), h / (y1 - y0));
    view = { s, x: (w - (x0 + x1) * s) / 2, y: 50 + (h - (y0 + y1) * s) / 2 };
  }
  const toMm = (x, y) => [(x - view.x) / view.s, (y - view.y) / view.s];
  function zoom(x, y, f) { const [a, b] = toMm(x, y); view.s = Math.max(1, Math.min(40, view.s * f)); view.x = x - a * view.s; view.y = y - b * view.s; draw(); }

  // ---------- 畫圖 ----------
  function stroke(pts, color, width, closed, fill, dash) {
    cx.beginPath(); pts.forEach((p, i) => (i ? cx.lineTo(...p) : cx.moveTo(...p)));
    if (closed) cx.closePath();
    if (fill) { cx.fillStyle = fill; cx.fill(); }
    cx.strokeStyle = color; cx.lineWidth = width / view.s; cx.setLineDash(dash ? [6 / view.s, 5 / view.s] : []); cx.stroke(); cx.setLineDash([]);
  }
  function circle(p, r, color, hollow) {
    cx.beginPath(); cx.arc(p[0], p[1], r / view.s, 0, 7); cx.lineWidth = 1.5 / view.s;
    if (hollow) { cx.strokeStyle = color; cx.stroke(); } else { cx.fillStyle = color; cx.fill(); cx.strokeStyle = '#111'; cx.stroke(); }
  }
  function bones(M, old) {
    PATHS.forEach(({ id, part: n, round }) => {
      const p = G.lines[id].map(k => app(M[n], G.Q[k]));
      stroke(round ? curve(p) : p, old ? C_OLD : PARTS[n].color, old ? 1.2 : n === sel && step === 3 ? 3 : 2);
    });
    TEETH.forEach(n => stroke(curve(G.T[n].pts.map(p => app(M[n], p)), true), old ? C_OLD : PARTS[n].color, old ? 1.2 : 1.8, true, old ? '' : n === sel && step === 3 ? 'rgba(255,255,255,.75)' : 'rgba(222,200,110,.6)'));
    if (!old) TEETH.forEach(n => {                      // 牙頸線
      const { pts, cej, bow } = G.T[n], a = pts[cej[0]], b = pts[cej[1]];
      stroke(curve([a, add(lerp(a, b, .5), mul(bow, MOLAR[n] ? -.5 : 1.3)), b]).map(p => app(M[n], p)), 'rgba(120,70,40,.75)', 1);
    });
  }
  function grid() {
    const [x0, y0] = toMm(0, 0), [x1, y1] = toMm(cv.clientWidth, cv.clientHeight);
    [[1, .16], [10, .4]].forEach(([d, a]) => {
      if (d * view.s < 4) return;
      cx.beginPath();
      for (let x = Math.ceil(x0 / d) * d; x <= x1; x += d) { cx.moveTo(x, y0); cx.lineTo(x, y1); }
      for (let y = Math.ceil(y0 / d) * d; y <= y1; y += d) { cx.moveTo(x0, y); cx.lineTo(x1, y); }
      cx.strokeStyle = `rgba(150,160,170,${a})`; cx.lineWidth = 1 / view.s; cx.stroke();
    });
  }
  function image(pic, M, alpha) { if (!pic || !M || alpha <= 0) return; cx.save(); cx.globalAlpha = alpha / 100; cx.transform(...M); cx.drawImage(pic, 0, 0); cx.restore(); }
  function draw() {
    if (!cx) return;
    cx.setTransform(1, 0, 0, 1, 0, 0); cx.fillStyle = '#000'; cx.fillRect(0, 0, cv.width, cv.height);
    if (!G || G.miss) return;
    cx.setTransform(dpr * view.s, 0, 0, dpr * view.s, dpr * view.x, dpr * view.y); cx.lineJoin = cx.lineCap = 'round';
    image(film, G.film, show.film); image(photo, photoMatrix(G), show.photo);
    if (show.grid) grid();
    const t = step === 3 ? T : 0, M = transforms(t), rest = transforms(0), moved = t > 0 && NAMES.some(n => V.mv[n].some(v => v));
    if (moved && show.old) { bones(rest, true); SOFT.forEach(w => stroke(G.soft[w].line, C_OLD, 1.6)); }
    bones(M, false);
    Object.values(softAfter(M)).forEach(l => stroke(l, C_SOFT, 2.4));
    if (step !== 2 || tune) handles().forEach(h => {
      if (h.arc) stroke(h.arc, 'rgba(255,255,255,.7)', 1.2, false, '', true);
      circle(h.p, h.r || 5.5, h.color, h.hollow);
    });
    if (editing() && ghost && !drag) circle(ghost, 5, '#fff', true);
  }

  // ---------- 可以拖的點 ----------
  const center = p => mul(p.reduce(add, [0, 0]), 1 / p.length);
  const editing = () => step === 1 || (step === 2 && tune);
  function outlines() {                                 // 可以修的線：① 骨頭和側貌線、② 只有側貌線
    const soft = SOFT.map(w => ({ id: w, ids: G.soft[w].ids, pts: G.soft[w].pts, round: true, soft: true }));
    return step === 2 ? soft : [...soft,
      ...PATHS.filter(p => !p.keys.includes('tick')).map(p => ({ id: p.id, ids: G.lines[p.id], pts: G.lines[p.id].map(k => G.Q[k]), round: p.round }))];
  }
  function onLine(p) {                                  // 滑鼠靠近哪一條線（7 px 內）→ { path, after：插在第幾個節點後面, p }
    let best = null;
    outlines().forEach(({ id, pts, round }) => {
      const line = round ? curve(pts) : pts, per = round ? 12 : 1;
      for (let i = 1; i < line.length; i++) {
        const a = line[i - 1], d = sub(line[i], a), t = Math.max(0, Math.min(1, dot(sub(p, a), d) / (dot(d, d) || 1))), q = add(a, mul(d, t)), far = dist(p, q) * view.s;
        if (far < 7 && (!best || far < best.far)) best = { path: id, after: Math.floor((i - 1) / per), p: q, far };
      }
    });
    return best;
  }
  const isSoft = path => SOFT.includes(path);
  function orderOf(path) {                              // 要改的那條線的節點順序（第一次改時先記下來）
    if (isSoft(path)) takeSoft();
    if (!V.order[path]) V.order[path] = G.lines[path].slice();
    return V.order[path];
  }
  function addNode(at) {
    const list = orderOf(at.path), id = 'n' + (1 + Math.max(0, ...Object.keys(V.nodes).map(k => +(/^n(\d+)$/.exec(k) || [0, 0])[1])));
    V.nodes[id] = app(G.back, at.p); list.splice(at.after + 1, 0, id); build();
    return id;
  }
  function removeNode(h) {
    if (h.joint) return say('這是兩塊骨頭的交接點，不能刪除，可以拖曳。');
    const list = orderOf(h.path);
    if (list.length <= (isSoft(h.path) ? 4 : 2)) return say('這條線的節點太少，不能再刪。');
    remember(drag.before); V.order[h.path] = list.filter(k => k !== h.node); delete V.nodes[h.node]; changed(true);
  }
  function moveNode(h, p) {                             // 自動畫的骨頭節點記「修正多少」，其他記片子上的位置
    if (isSoft(h.path)) takeSoft();
    if (V.nodes[h.node]) V.nodes[h.node] = app(G.back, p); else V.edit[h.node] = add(drag.edit, sub(p, h.p));
    build();
  }
  let sayT;
  function say(t) { const e = $('.say'); e.textContent = t; e.style.display = 'block'; clearTimeout(sayT); sayT = setTimeout(() => { e.style.display = 'none'; }, 2500); }
  function handles() {
    const Q = G.Q, out = [];
    if (editing()) {
      const seen = new Set();
      outlines().forEach(({ id, ids, pts, soft }) => ids.forEach((k, i) => {
        if (k === 'tick' || seen.has(k)) return;
        seen.add(k); out.push({ p: pts[i], r: 4, color: soft ? C_SOFT : C_DOT, node: k, path: id, joint: JOINT.has(k) });
      }));
      if (step === 1) ['U6', 'L6'].forEach(n => out.push({ p: G.T[n].root, r: 4.5, color: C_TURN, tilt: n }));
      return out;
    }
    if (T < 1) return out;                              // 看中間過程時不能拖
    const M = transforms(1), at = (n, p) => app(M[n], p), area = n => center(AREA[n].map(k => Q[k]));
    const dots = { Mx: lerp(Q.mx3, Q.pl2, .5), UA: lerp(lerp(Q.A, Q.uaTop, .6), Q.pl3, .25), Mn: lerp(Q.split, Q.laLin, .4), LA: lerp(Q.laLin, Q.lcLin, .3), Chin: area('Chin') };
    Object.entries(dots).forEach(([n, p]) => out.push({ p: at(n, p), color: C_DOT, part: n }));
    out.push({ p: at('Mx', Q.ANS), color: C_TURN, part: 'Mx', about: Q.PNS });
    const c = Q.condyle, me = at('Chin', Q.Me), a0 = Math.atan2(me[1] - c[1], me[0] - c[0]), r = dist(me, c);
    out.push({ p: me, color: C_TURN, part: 'Rm', about: c, arc: Array.from({ length: 25 }, (_, i) => { const a = a0 + (i / 24 - .5) * .7; return add(c, [r * Math.cos(a), r * Math.sin(a)]); }) });
    circleOf(TEETH.includes(sel) ? sel : null);
    return out;
    function circleOf(n) {                              // 選到牙齒：根尖的點＝以切端為中心轉；切端的圈＝以根尖為中心轉
      if (!n) return;
      const crown = Q[PARTS[n].pivot];
      out.push({ p: at(n, G.T[n].root), color: C_TURN, part: n, about: crown }, { p: at(n, crown), r: 6.5, color: C_TURN, hollow: true, part: n, about: G.T[n].root });
    }
  }
  function hit(p) {
    if (step === 2 && !tune) return null;
    const near = handles().map(h => ({ h, d: dist(h.p, p) * view.s })).filter(x => x.d < 12).sort((a, b) => a.d - b.d)[0];
    if (near) return near.h;
    if (editing()) { const at = onLine(p); return at ? { line: at } : null; }
    if (step !== 3 || T < 1) return null;
    const M = transforms(1), n = [...TEETH, 'Chin', 'UA', 'LA', 'Mx', 'Mn'].find(k => inside((G.T[k] ? G.T[k].pts : AREA[k].map(x => G.Q[x])).map(q => app(M[k], q)), p));
    return n ? { part: n } : null;
  }
  // 部件繞著 q（未移動前的座標）再轉 deg 度
  function rotatePart(n, start, q, deg) {
    const p0 = G.Q[PARTS[n].pivot], own = mat(shift([start[0], -start[1]]), turn(start[2], p0)), p = app(mat(turn(deg, app(own, q)), own), p0);
    V.mv[n] = [p[0] - p0[0], p0[1] - p[1], start[2] + deg];
  }
  function bind() {
    const pos = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    cv.addEventListener('wheel', e => { e.preventDefault(); const d = Math.max(-60, Math.min(60, e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY)); zoom(...pos(e), Math.exp(-d * .0025)); }, { passive: false });
    cv.addEventListener('contextmenu', e => e.preventDefault());
    cv.addEventListener('mousedown', e => {
      if (!G || G.miss) return;
      e.preventDefault(); if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      const px = pos(e), p = toMm(...px), pan = e.button !== 0 || e.shiftKey, over = hit(p);
      let h = pan ? null : over;
      ghost = null;
      drag = { px, p, view: { ...view }, before: state(), remove: e.button === 2 && editing() && over && over.node ? over : null, photo: !pan && step === 2 && !tune && photo ? { ...V.photo } : null };
      if (h && h.line) { const id = addNode(h.line); drag.added = true; h = handles().find(x => x.node === id); }      // 線上點一下＝新增節點，可以接著拖
      drag.h = h;
      if (h && h.part && h.part !== 'Rm') sel = h.part;
      if (h && h.part) { drag.mv = V.mv[h.part].slice(); drag.parent = PARTS[h.part].parent ? transforms(1)[PARTS[h.part].parent] : I; }
      if (h && h.node) drag.edit = V.edit[h.node] || [0, 0];
      if (h && h.tilt) drag.edit = V.edit[h.tilt + ' r'] || [0];
      if (h) { panel(); draw(); }
      cv.style.cursor = 'grabbing';
    });
    window.addEventListener('mousemove', e => {
      if (!visible()) return;
      const px = pos(e), p = toMm(...px);
      if (!drag) {
        if (e.target !== cv || !G || G.miss) return;
        const h = hit(p), old = ghost;
        ghost = h && h.line ? h.line.p : null; cv.style.cursor = ghost ? 'copy' : h || (step === 2 && !tune) ? 'move' : 'grab';
        if (ghost || old) draw();
        return;
      }
      if (!drag.moved && dist(px, drag.px) < 2) return;
      drag.moved = true;
      const h = drag.h, spin = (c, q, now) => { const a = sub(q, c), b = sub(now, c); let d = (Math.atan2(b[1], b[0]) - Math.atan2(a[1], a[0])) / RAD; if (d > 180) d -= 360; if (d < -180) d += 360; return d; };
      if (drag.photo) { V.photo = { ...drag.photo, x: drag.photo.x + p[0] - drag.p[0], y: drag.photo.y + p[1] - drag.p[1] }; draw(); return; }
      if (!h) { view.x = drag.view.x + px[0] - drag.px[0]; view.y = drag.view.y + px[1] - drag.px[1]; draw(); return; }
      if (h.node) { moveNode(h, add(h.p, sub(p, drag.p))); draw(); return; }
      if (h.tilt) { V.edit[h.tilt + ' r'] = [drag.edit[0] + spin(G.Q[h.tilt], drag.p, p)]; build(); draw(); return; }
      const back = inv(drag.parent);
      if (h.about) {
        const p0 = G.Q[PARTS[h.part].pivot], own = mat(shift([drag.mv[0], -drag.mv[1]]), turn(drag.mv[2], p0));
        rotatePart(h.part, drag.mv, h.about, spin(app(own, h.about), app(back, drag.p), app(back, p)));
      } else { const d = lin(back, sub(p, drag.p)); V.mv[h.part] = [drag.mv[0] + d[0], drag.mv[1] - d[1], drag.mv[2]]; }
      draw(); refresh();
    });
    window.addEventListener('mouseup', () => {
      if (!drag) return;
      const d = drag;
      cv.style.cursor = 'grab';
      if (d.remove && !d.moved) { removeNode(d.remove); drag = null; draw(); return; }
      drag = null;
      if ((d.moved || d.added) && state() !== d.before) { remember(d.before); changed(); }
    });
    window.addEventListener('keydown', e => {
      if (!visible() || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
      const key = e.key.toLowerCase(), dir = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, 1], arrowdown: [0, -1] }[key];
      if ((e.ctrlKey || e.metaKey) && key === 'z') { e.preventDefault(); if (e.shiftKey) travel(redoList, undoList); else travel(undoList, redoList); }
      else if (dir && (step === 3 || (step === 2 && !tune)) && G && !G.miss) { e.preventDefault(); nudge(dir[0], dir[1], 0); }
      else if (key === 'escape') root.style.display = 'none';
    });
  }
  function nudge(x, y, r, s = 0) {                      // 方向鈕、方向鍵：每次 0.5 mm、0.5°、照片縮放 0.5%
    remember();
    if (step === 2) V.photo = { x: V.photo.x + x * .5, y: V.photo.y - y * .5, r: V.photo.r + r * .5, s: V.photo.s * (1 + s * .005) };
    else { const m = V.mv[sel]; V.mv[sel] = [m[0] + x * .5, m[1] + y * .5, m[2] + r * .5]; }
    changed();
  }

  // ---------- 右側面板 ----------
  const f1 = v => { const r = Math.round(v * 10) / 10; return (r === 0 ? 0 : r).toFixed(1); };
  const pad = extra => `<div class="row"><span>移動</span><button data-go="-1,0,0">←</button><button data-go="1,0,0">→</button><button data-go="0,1,0">↑</button><button data-go="0,-1,0">↓</button></div>
    <div class="row"><span>旋轉</span><button data-go="0,0,-1">↺</button><button data-go="0,0,1">↻</button></div>${extra}`;
  function panel() {
    if (!root) return;
    const sc = $('.sc');
    root.querySelectorAll('[data-step]').forEach(b => { b.classList.toggle('on', +b.dataset.step === step); b.disabled = !!G.miss; });
    $('#vtUndo').disabled = !undoList.length; $('#vtRedo').disabled = !redoList.length;
    if (G.miss) {
      sc.innerHTML = `<div class="tip warn">要先點好側顱 X 光的 Ceph 定點，才能畫輪廓。<br>還缺 ${G.miss.length} 點：${G.miss.join('、')}</div>`;
      return;
    }
    if (step === 1) {
      sc.innerHTML = `<div class="tip">線是用 Ceph 測量的定點自動畫的。和片子不合的地方：<br>・拖曳節點＝調整（黃點是骨頭、橘點是側貌線）<br>・在線上點左鍵＝新增節點，按著可以直接拖<br>・在節點上點右鍵＝刪除節點<br>・藍點＝轉臼齒的角度<br>上唇和下唇是兩條分開的線，可以各自調整。<br>滾輪＝縮放；拖曳空白處＝移動畫面。</div>
        ${G.scale ? `<div class="tip warn">${G.scale}</div>` : ''}${film ? '' : '<div class="tip warn">沒有側顱 X 光片，只畫線。</div>'}
        ${G.fit ? '' : '<div class="tip warn">側面照還沒有定點，側貌線先用 Ceph 的軟組織點估計。</div>'}
        ${G.soft.short ? '<div class="tip warn">照片的側面輪廓只抓到下巴，後面先用 Ceph 估計。可以按「重抓側面輪廓」。</div>' : ''}
        <div class="row"><button id="vtSide">重抓側面輪廓</button><button id="vtEdit0">還原成自動畫的輪廓</button><button data-next="2">下一步 ▶</button></div>`;
      $('#vtEdit0').onclick = () => { remember(); V.edit = {}; V.nodes = {}; V.order = {}; V.softCeph = false; changed(true); };
      $('#vtSide').disabled = !photo;
      $('#vtSide').onclick = async () => { say('正在抓側面輪廓…'); say(await findProfile(images.f4, opening, true) ? '已重新抓好側面輪廓。' : '抓不到側面輪廓，照片背景要是素色。'); };
    } else if (step === 2) {
      const pick = '<div class="row"><button data-tune="0">移動照片</button><button data-tune="1">調整側貌線</button></div>';
      if (tune) {
        const hasPhoto = !!photoSoft(G.P, G.fit);                 // 有沒有能用的照片輪廓
        sc.innerHTML = pick + '<div class="tip">只調整橘色的側貌線，照片不會動：<br>・拖曳橘點＝調整<br>・在線上點左鍵＝新增節點，按著可以直接拖<br>・在節點上點右鍵＝刪除節點<br>・拖曳空白處＝移動畫面</div><div class="row"><button id="vtSoftCeph">改用 Ceph 重設側貌線</button>' + (hasPhoto ? '<button id="vtSoft0">還原成自動畫的側貌線</button>' : '') + '<button data-next="3">下一步 ▶</button></div>';
        const edited = SOFT.some(w => V.order[w]);                // 醫師有沒有改過側貌線
        const usePhoto = hasPhoto && !V.softCeph;                 // 現在的基準線：照片輪廓，或 Ceph 定點
        const resetTo = (ceph, message) => {
          remember();
          V.softCeph = ceph;
          clearSoft();
          changed(true);
          say(message);
        };
        const toCeph = $('#vtSoftCeph');
        toCeph.disabled = !usePhoto && !edited;
        toCeph.title = toCeph.disabled ? '目前已經是 Ceph 基準側貌線' : '';
        toCeph.onclick = () => resetTo(true, '已改用 Ceph 定點重設側貌線，可拖曳橘點微調。');
        const toPhoto = $('#vtSoft0');
        if (toPhoto) {
          toPhoto.disabled = usePhoto && !edited;
          toPhoto.title = toPhoto.disabled ? '目前已經是照片自動側貌線' : '';
          toPhoto.onclick = () => resetTo(false, '已還原成照片自動側貌線。');
        }
      } else sc.innerHTML = pick + (photo ? `<div class="tip">照片已經依鼻尖、上下唇、頦部自動疊好。直接拖曳照片，或用下面的按鈕微調（每次 0.5 mm、0.5°、0.5%）。<br>按住 Shift 或滑鼠右鍵拖曳＝移動畫面。</div>
        ${G.fit ? (G.fit.off > 4 ? `<div class="tip warn">有一點差了 ${f1(G.fit.off)} mm，可能是拍照和照 X 光時嘴唇的姿勢不同，請確認。</div>` : '') : '<div class="tip warn">側面照沒有定點，不能自動疊合，請自己移動和縮放。</div>'}
        ${pad('<div class="row"><span>大小</span><button data-go="0,0,0,-1">－</button><button data-go="0,0,0,1">＋</button></div>')}`
        : '<div class="tip warn">沒有側面照，可以直接做下一步。</div>') + '<div class="row"><button id="vtPhoto0">重新自動疊合</button><button data-next="3">下一步 ▶</button></div>';
      if (!tune) $('#vtPhoto0').onclick = () => { remember(); V.photo = blank().photo; changed(); };
      sc.querySelectorAll('[data-tune]').forEach(b => { b.classList.toggle('on', !!+b.dataset.tune === tune); b.onclick = () => { tune = !!+b.dataset.tune; ghost = null; panel(); draw(); }; });
    } else treatment(sc);
    sc.querySelectorAll('[data-go]').forEach(b => { b.onclick = () => nudge(...b.dataset.go.split(',').map(Number)); });
    sc.querySelectorAll('[data-next]').forEach(b => { b.onclick = () => go(+b.dataset.next); });
  }
  // ---------- 暫存治療計畫 ----------
  // V.plans：[{ id, name, mv }]，跟病例一起存；V.plan：現在用的是哪一個
  const same = (a, b) => NAMES.every(n => a[n].every((v, i) => Math.abs(v - ((b[n] || [])[i] || 0)) < .005));
  const planNow = () => V.plans.find(p => p.id === V.plan);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function plansHTML() {
    const now = planNow();
    return `<h4>治療計畫</h4><div class="row" id="vtPlans">${V.plans.map(p => `<button data-plan="${esc(p.id)}" class="${p === now ? 'on' : ''}">${esc(p.name)}</button>`).join('')}<button id="vtPlanAdd">＋ 暫存目前的計畫</button></div>
      ${now ? `<div class="row"><input id="vtPlanName" maxlength="24" value="${esc(now.name)}" title="計畫名稱" style="width:110px;font-family:inherit"><button id="vtPlanSave">更新</button><button id="vtPlanDel">刪除</button><small id="vtPlanTip"></small></div>` : ''}`;
  }
  function plansState() {                               // 數字改過、還沒更新到計畫裡：提醒一下
    const now = planNow(), tip = root && root.querySelector('#vtPlanTip');
    if (!now || !tip) return;
    const kept = same(V.mv, now.mv);
    tip.textContent = kept ? '' : '有修改，還沒更新'; $('#vtPlanSave').disabled = kept;
  }
  function plansBind(sc) {
    const redo = () => { save(); panel(); draw(); };
    sc.querySelectorAll('[data-plan]').forEach(b => { b.onclick = () => { const p = V.plans.find(x => x.id === b.dataset.plan); remember(); V.mv = { ...blank().mv, ...clone(p.mv) }; V.plan = p.id; redo(); }; });
    $('#vtPlanAdd').onclick = () => {
      const no = 1 + Math.max(0, ...V.plans.map(p => +(/^p(\d+)$/.exec(p.id) || [0, 0])[1])), p = { id: 'p' + no, name: 'Plan ' + no, mv: clone(V.mv) };
      V.plans.push(p); V.plan = p.id; redo();
    };
    const now = planNow();
    if (!now) return;
    $('#vtPlanName').onchange = e => { now.name = e.target.value.trim() || now.name; redo(); };
    $('#vtPlanSave').onclick = () => { now.mv = clone(V.mv); redo(); };
    $('#vtPlanDel').onclick = () => { V.plans = V.plans.filter(p => p !== now); V.plan = null; redo(); };        // 只刪暫存的計畫，畫面上的數字不變
    plansState();
  }
  function treatment(sc) {
    const cell = (n, i) => `<td class="v"><input type="number" step="0.5" data-n="${n}" data-i="${i}"></td>`, top = sc.scrollTop;
    sc.innerHTML = `${plansHTML()}<div class="row">治療前 <input type="range" id="vtT" min="0" max="100" value="${T * 100}" style="flex:1"> 治療後</div>
      <div class="tip">直接拖曳牙齒、骨塊或黃點＝移動；藍點＝旋轉。<br>牙齒：拖藍圈＝以根尖為中心轉；拖根尖的藍點＝以切端為中心轉。<br>下巴的藍點＝整個下顎以髁頭為中心轉。</div>
      <table><tr><td></td><td class="v"><small>前後 mm</small></td><td class="v"><small>上下 mm</small></td><td class="v"><small>角度 °</small></td></tr>
      ${ROWS.map(n => `<tr data-n="${n}" class="${n === sel ? 'on' : ''}"><td>${PARTS[n].name}</td>${cell(n, 0)}${cell(n, 1)}${cell(n, 2)}</tr>`).join('')}
      <tr><td>${PARTS.Rm.name}</td><td></td><td></td>${cell('Rm', 2)}</tr></table>
      <small>＋＝往前、往上、順時針。骨塊會帶著上面的牙齒一起動，牙齒的數字是額外的移動量。</small>
      <h4>微調：<span id="vtSel">${PARTS[sel].name}</span>（每次 0.5）</h4>${pad('')}
      <div class="row"><button id="vtOne0">這個部件歸零</button><button id="vtAll0">全部歸零</button></div>
      <h4>治療前 → 治療後</h4><table id="vtNum"></table>
      <div class="tip">側貌線用「側貌模擬」的比例計算，上唇厚度也用那邊選的。前段骨塊和下顎自轉沒有找文獻比例，先暫用相近的數字。<br>只是初步模擬，個體差異很大。</div>`;
    sc.scrollTop = top;
    plansBind(sc);
    $('#vtT').oninput = e => { T = +e.target.value / 100; draw(); };
    sc.querySelectorAll('tr[data-n]').forEach(r => { r.onclick = e => { if (sel === r.dataset.n || e.target.tagName === 'INPUT') return; sel = r.dataset.n; panel(); draw(); }; });
    sc.querySelectorAll('td input').forEach(x => {
      x.onfocus = () => { if (x.dataset.n !== 'Rm') { sel = x.dataset.n; sc.querySelectorAll('tr[data-n]').forEach(r => r.classList.toggle('on', r.dataset.n === sel)); $('#vtSel').textContent = PARTS[sel].name; draw(); } };
      x.onchange = () => { remember(); V.mv[x.dataset.n][+x.dataset.i] = parseFloat(x.value) || 0; save(); $('#vtUndo').disabled = false; $('#vtRedo').disabled = true; refresh(); draw(); };
    });
    $('#vtOne0').onclick = () => { remember(); V.mv[sel] = [0, 0, 0]; changed(); };
    $('#vtAll0').onclick = () => { remember(); V.mv = blank().mv; changed(); };
    refresh();
  }
  function refresh() {                                  // 拖曳時只更新數字
    const sc = $('.sc'), tab = $('#vtNum');
    if (!tab) return;
    sc.querySelectorAll('td input').forEach(x => { x.value = f1(V.mv[x.dataset.n][+x.dataset.i]); });
    const a = numbers(0), b = numbers(1);
    plansState();
    tab.innerHTML = a.map(([l, v, u], i) => `<tr><td>${l}</td><td class="v">${f1(v)}</td><td class="v">${f1(b[i][1])} ${u}</td></tr>`).join('');
  }

  // ---------- 放進 Diagnosis summary（Cephalometric findings 的 Ceph 測量下面）----------
  function insertBar() {
    const ceph = document.getElementById('cephToolBar');
    if (!ceph || document.getElementById('vtoToolBar')) return;
    const b = document.createElement('div'), s = document.createElement('style');
    b.id = 'vtoToolBar'; b.textContent = '🦷 VTO 治療模擬：Ceph 輪廓疊合側面照 → 拖動牙齒、上下顎 → 看側貌線怎麼變';
    b.style.cssText = 'margin:0 0 10px;padding:8px 12px;border-radius:8px;background:#4b5f73;color:#fff;font-size:13px;font-weight:600;cursor:pointer;text-align:center;';
    b.onclick = open; ceph.after(b);
    s.textContent = 'body.exporting #vtoToolBar{display:none !important}'; document.head.append(s);
  }
  insertBar();
  // 跟病例一起存、讀
  if (typeof collectState === 'function') { const old = window.collectState; window.collectState = function () { return Object.assign(old(), { vto: clone(V) }); }; }
  if (typeof loadCase === 'function') {
    const old = window.loadCase;
    window.loadCase = function (e) {
      const f = e && e.target && e.target.files && e.target.files[0];
      if (f && f.text) f.text().then(t => { const d = JSON.parse(t); if (d.vto) { put(d.vto); save(); } }).catch(() => { /* 格式錯誤由診斷頁提示 */ });
      return old(e);
    };
  }
  window.VtoTool = { open, state: V, numbers: t => { build(); return G.miss ? null : numbers(t); } };
})();
