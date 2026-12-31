/* v4：畫圖工具改用共用畫筆（shared/draw_overlay.js）：手繪、直線、箭頭、角度，和照片、側貌模擬一樣；
       裝置圖示拿掉箭頭、加上 open coil spring，同類型的排在一起。
       2026-12-26：加上半透明牙齒（示範牙齒要移到哪裡）；修正復原、全部清除後裝置還留在畫面上；Delete、Ctrl+Z。
   v3：加上 Forsus（左右兩側，上顎大臼齒到下顎弓線）。
   v2：加上 TPA、Nance、MSE、LHA（Lingual holding arch），會照模型的形狀自動裝在大臼齒上。
   模型檢視的說明工具：畫筆、裝置圖示（骨釘、矯正器、橡皮筋、TPA…）。給病人說明用，不存進病例。
   ・線和裝置都貼在模型表面，轉動模型時會跟著走；那一顎藏起來時也一起藏。
   ・由 bolton_tool 呼叫：mount(環境) 一次、每次重畫前 update(是不是模型檢視)。
   ・環境裡的 teeth(哪一顎) 給每顆牙的近心點、遠心點，TPA 這類裝置用它找大臼齒。
   座標：全部用模型框（rig）的座標，單位 mm。 */
(function () {
  const STEEL = 0xc9d1da, GOLD = 0xe0b04a;
  let X = null, bar = null, group = null, live = false, mode = '', sel = null, drag = null, map = null;
  let pen = null, board = null;                         // 共用畫筆，和它畫到一半時用的透明畫布
  const items = [];                                     // 畫上去的東西，依先後順序：{ kind: 'line' | 'part' | 'band' | 'span' | 'forsus' | 'coil' | 'tooth', node, … }

  const isLine = it => it.kind === 'line';
  const V = a => new THREE.Vector3(a[0], a[1], a[2]);
  const $ = s => bar.querySelector(s);

  // ---------- 裝置的形狀 ----------
  // 原點在牙面（牙齦）表面，z 往外，y 往咬合面；單位 mm，畫得比真的大一點比較好認
  const lathe = points => { const g = new THREE.LatheGeometry(points.map(p => new THREE.Vector2(p[0], p[1])), 28); g.rotateX(Math.PI / 2); return g; };
  const block = (w, h, d, x = 0, y = 0, z = 0) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return g; };
  function rounded(w, h, d, r) {                        // 圓角方塊
    const s = new THREE.Shape(), a = w / 2, b = h / 2;
    s.moveTo(-a + r, -b); s.lineTo(a - r, -b); s.quadraticCurveTo(a, -b, a, -b + r); s.lineTo(a, b - r); s.quadraticCurveTo(a, b, a - r, b);
    s.lineTo(-a + r, b); s.quadraticCurveTo(-a, b, -a, b - r); s.lineTo(-a, -b + r); s.quadraticCurveTo(-a, -b, -a + r, -b);
    return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelSize: .2, bevelThickness: .25, bevelSegments: 3, curveSegments: 6 });
  }
  const PARTS = {
    tad: {
      name: '骨釘', tip: '骨釘露在外面的頭部',
      icon: '<path d="M4 19h16" stroke="#e58f8f" stroke-width="3"/><path d="M7 17h10l-1.5-3h-7z"/><path d="M10 14h4v-3h-4z"/><path d="M8 11h8V6.5Q16 4 12 4T8 6.5z"/>',
      make: () => [
        [lathe([[0, 0], [1.9, 0], [1.9, .35], [1.45, .8], [.85, 1.05], [.85, 1.9], [1.5, 2.15], [1.6, 2.6], [1.5, 3.4], [1.1, 3.8], [0, 3.9]]), STEEL],
        [block(2.5, .5, .3, 0, 0, 3.85), 0x5c6773], [block(.5, 2.5, .3, 0, 0, 3.85), 0x5c6773],
      ],
    },
    bracket: {
      name: '矯正器', tip: '貼在牙面上的矯正器',
      icon: '<path d="M4 5h6v14H4zM14 5h6v14h-6z"/><path d="M3 10.5h18v3H3z" fill="#5c6773"/>',
      make: () => [
        [rounded(3.4, 3.4, .5, .5), STEEL],
        ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, y]) => [block(1.15, 1.2, 1.3, x * .95, y * 1.05, 1.2), STEEL]),
        [block(3.1, .9, .35, 0, 0, .9), 0x5c6773],
      ],
    },
    attach: {
      name: '附件', tip: '隱形牙套的附件（attachment）',
      icon: '<rect x="7.5" y="4" width="9" height="16" rx="2" fill="#f4e3bd"/>',
      make: () => [[rounded(1.9, 3.6, .9, .4), 0xf2d38f]],
    },
    button: {
      name: '舌側扣', tip: '勾橡皮筋用的小扣子（button）',
      icon: '<path d="M5 19h14v-2.5H5z"/><path d="M10 16h4v-5h-4z"/><path d="M5.5 11h13Q17 5 12 5T5.5 11z"/>',
      make: () => [[lathe([[0, 0], [1.7, 0], [1.7, .4], [.7, .6], [.7, 1.3], [1.4, 1.45], [1.45, 1.8], [1, 2.25], [0, 2.4]]), GOLD]],
    },
    turbo: {
      name: '咬合墊', tip: '墊高咬合的樹脂（bite turbo）',
      icon: '<path d="M4 18Q4 8 12 8t8 10z" fill="#7cc4f5"/>',
      make: () => [[lathe([[0, 0], [2.1, 0], [2, .7], [1.5, 1.3], [.8, 1.6], [0, 1.7]]).scale(1.25, .9, 1), 0x4fa9e6]],
    },
  };
  const BAND = { name: '橡皮筋', tip: '兩端都可以拖；靠近骨釘、矯正器、扣子時會自動勾上', icon: '<ellipse cx="12" cy="12" rx="9" ry="5" fill="none" stroke="#fb923c" stroke-width="2.6" transform="rotate(-30 12 12)"/>' };
  const HOOK = { tad: 1.5, bracket: 1.2, button: 1 };  // 可以勾橡皮筋的裝置，和勾的高度 mm

  function solid(list) {                                // 每一塊加一層黑邊，看起來像卡通圖
    const g = new THREE.Group();
    list.forEach(([geo, c, shine = 0x666666]) => {
      if (!geo.attributes.normal) geo.computeVertexNormals();
      g.add(new THREE.Mesh(geo, new THREE.MeshPhongMaterial({ color: c, specular: shine, shininess: 60 })));
      g.add(rim(geo, .13));
    });
    return g;
  }
  function rim(geo, grow) {                             // 比原本胖 grow mm 的深色外殼，看起來就是黑邊
    const shell = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x20262d, side: THREE.BackSide }));
    shell.material.onBeforeCompile = s => {
      s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = position + normal * ${grow.toFixed(3)};`);
    };
    shell.material.customProgramCacheKey = () => 'rim' + grow.toFixed(3);
    shell.userData.rim = true;
    return shell;
  }
  function free(node) {
    node.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      if (o.material && o.material.map) o.material.map.dispose();
      if (o.material) o.material.dispose();
    });
    if (node.parent) node.parent.remove(node);
  }

  // ---------- 滑鼠下面是模型的哪一點 ----------
  // 把「每個像素對應的模型座標」一次畫進一張看不到的圖，之後查表就好；比逐點計算快很多，畫線才會順
  const seen = a => { const m = X.VIEW[a]; return !!(m && m.visible && m.parent && m.material.opacity > .05); };
  function snapshot() {
    const el = X.gl.domElement, w = el.clientWidth, h = el.clientHeight, c = X.camera, q = X.rig.quaternion, p = X.rig.position;
    const solidUpper = X.VIEW.upper && X.VIEW.upper.material.opacity > .45;                   // 上顎調得很透明時，點到的是後面的下顎
    const key = [w, h, c.left, c.top, q.x, q.y, q.z, q.w, p.x, p.y, seen('upper') && solidUpper, seen('lower')].join();
    if (map && map.key === key) return map;
    const scene = new THREE.Scene(), rig = new THREE.Group(), made = [];
    rig.position.copy(p); rig.quaternion.copy(q); scene.add(rig);
    ['upper', 'lower'].forEach((a, i) => {
      if (!seen(a) || (a === 'upper' && !solidUpper && seen('lower'))) return;
      const m = new THREE.Mesh(X.VIEW[a].geometry, new THREE.ShaderMaterial({
        side: THREE.DoubleSide, uniforms: { place: { value: X.VIEW[a].matrix }, id: { value: i + 1 } },
        vertexShader: 'uniform mat4 place; varying vec3 at; void main(){ at = (place * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: 'uniform float id; varying vec3 at; void main(){ gl_FragColor = vec4(at, id); }',
      }));
      m.matrixAutoUpdate = false; m.matrix.copy(X.VIEW[a].matrix); rig.add(m); made.push(m);
    });
    const target = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    const data = new Float32Array(w * h * 4), old = X.gl.getClearColor(new THREE.Color()), alpha = X.gl.getClearAlpha();
    X.gl.setRenderTarget(target); X.gl.setClearColor(0, 0); X.gl.clear(); X.gl.render(scene, c);
    X.gl.readRenderTargetPixels(target, 0, 0, w, h, data);
    X.gl.setRenderTarget(null); X.gl.setClearColor(old, alpha); target.dispose(); made.forEach(m => m.material.dispose());
    map = { key, w, h, data };
    return map;
  }
  function raw(m, x, y) {
    x = Math.round(x); y = Math.round(m.h - 1 - y);
    if (x < 0 || y < 0 || x >= m.w || y >= m.h) return null;
    const i = (y * m.w + x) * 4, id = Math.round(m.data[i + 3]);
    return id ? { p: [m.data[i], m.data[i + 1], m.data[i + 2]], arch: id === 1 ? 'upper' : 'lower' } : null;
  }
  const spot = e => { const r = X.gl.domElement.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const eye = () => new THREE.Vector3(0, 0, 1).applyQuaternion(X.rig.quaternion.clone().invert());         // 從模型看，鏡頭在哪個方向
  function pick([x, y]) {                               // → { p, n：表面方向, arch }；沒點到模型＝null
    const m = snapshot(), c = raw(m, x, y);
    if (!c) return null;
    const n = new THREE.Vector3(), cam = eye(), px = m.h / (X.camera.top - X.camera.bottom);
    [.6, 1.1, 1.7].forEach(mm => {                      // 附近幾圈的平均，才不會被小凹凸影響
      const d = Math.max(2, mm * px), ring = [];
      for (let i = 0; i < 8; i++) { const q = raw(m, x + d * Math.cos(i * Math.PI / 4), y + d * Math.sin(i * Math.PI / 4)); ring.push(q && q.arch === c.arch && V(q.p).distanceTo(V(c.p)) < mm * 4 ? V(q.p).sub(V(c.p)) : null); }
      ring.forEach((a, i) => { const b = ring[(i + 2) % 8]; if (a && b) { const k = a.clone().cross(b); if (k.dot(cam) < 0) k.negate(); n.add(k.normalize()); } });
    });
    if (n.length() < 1e-6) n.copy(cam);
    return { p: c.p, n: n.normalize(), arch: c.arch };
  }

  // ---------- 畫筆 ----------
  // 畫的時候用共用畫筆（畫面座標，畫在透明畫布上）；放開後換成貼在模型上的立體線條，轉動模型時跟著走
  const perMm = () => X.gl.domElement.clientHeight / (X.camera.top - X.camera.bottom);        // 畫面上 1 mm 有幾個像素
  const EDGE = .07;                                     // 線的深色細邊 mm
  function flat(geo, color) {                           // 單色、有深色細邊的形狀
    const g = new THREE.Group();
    g.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color })), rim(geo, EDGE));
    return g;
  }
  function tube(list, radius, color) {
    const pts = list.map(V);
    if (pts.length === 1) pts.push(pts[0].clone().add(new THREE.Vector3(.01, 0, 0)));
    const path = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    const g = flat(new THREE.TubeGeometry(path, Math.min(1500, pts.length * 2), radius, 10), color);
    [pts[0], pts[pts.length - 1]].forEach(p => {        // 兩端補圓
      g.add(flat(new THREE.IcosahedronGeometry(radius, 3).translate(p.x, p.y, p.z), color));
    });
    return g;
  }
  function addPoint(it, at) {
    const run = it.runs[it.runs.length - 1], last = run && run[run.length - 1];
    if (!at) { if (last) it.runs.push([]); return; }
    if (!it.arch) it.arch = at.arch;
    if (at.arch !== it.arch) { if (last) it.runs.push([]); return; }                          // 一筆只畫在同一顎
    if (last) {
      const d = V(last).distanceTo(V(at.p));
      if (d < .2) return;
      if (d > 3) { it.runs.push([at.p]); return; }      // 從前面的牙跳到後面：斷開，不要拉一條直線
    }
    if (run) run.push(at.p); else it.runs.push([at.p]);
  }
  function between(a, b, step) {                        // 兩點中間每隔 step 像素一點（包含兩端）
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    return Array.from({ length: n + 1 }, (_, i) => mix(a, b, i / n));
  }
  function handLine(it, pts) {                          // 手繪：每一點都貼在模型表面
    const m = snapshot();
    it.runs = [];
    addPoint(it, raw(m, ...pts[0]));
    for (let i = 1; i < pts.length; i++) between(pts[i - 1], pts[i], 2).slice(1).forEach(q => addPoint(it, raw(m, ...q)));
    const g = new THREE.Group();
    it.runs.filter(r => r.length > 1 || (it.runs.length === 1 && r.length)).forEach(r => g.add(tube(r, it.radius, it.color)));
    return g;
  }
  // 直線、箭頭、角度：畫在模型前面，不會被牙齒擋住，也可以畫到模型外面
  const depth = q => (q ? V(q.p).applyMatrix4(X.rig.matrixWorld).z : null);                   // 離鏡頭多近（越大越近）
  function lift([x, y], z) {                            // 畫面位置＋深度 → 模型座標
    const el = X.gl.domElement, c = X.camera;
    const p = new THREE.Vector3(c.left + x / el.clientWidth * (c.right - c.left), c.top - y / el.clientHeight * (c.top - c.bottom), z);
    return X.rig.worldToLocal(p).toArray();
  }
  function inFront(a, b, wide) {                        // 直線兩端的深度：各自靠近下面的牙面，整條線都在模型前面 wide mm
    const m = snapshot(), px = perMm(), long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const side = [-(b[1] - a[1]) / long * wide * px, (b[0] - a[0]) / long * wide * px];
    const list = between(a, b, 2).map(p => {
      const all = [-1, 0, 1].map(k => depth(raw(m, p[0] + side[0] * k, p[1] + side[1] * k))).filter(z => z !== null);
      return all.length ? Math.max(...all) : null;
    });
    const known = list.filter(z => z !== null);
    if (!known.length) return [0, 0];
    const from = known[0], to = known[known.length - 1], n = list.length - 1;
    const more = Math.max(...list.map((z, i) => (z === null ? 0 : z - from - (to - from) * i / n))) + wide + .2;
    return [from + more, to + more];
  }
  function straight(it, [a, b], arrow) {
    const px = perMm(), long = Math.hypot(b[0] - a[0], b[1] - a[1]) / px;
    const head = arrow ? Math.min(Math.max(it.radius * 8, 14 / px), long * .6) : 0;           // 比例和共用畫筆的箭頭一樣
    const [za, zb] = inFront(a, b, arrow ? head * .42 : it.radius), from = lift(a, za), to = lift(b, zb);
    if (!arrow) return tube([from, to], it.radius, it.color);
    const full = V(from).distanceTo(V(to)), neck = mix(to, from, head / full), g = tube([from, mix(to, from, head * .8 / full)], it.radius, it.color);
    g.add(flat(along(new THREE.ConeGeometry(head * .42, head, 28), neck, to), it.color));
    return g;
  }
  function corner(it, pts) {                            // 角度：和畫面平行的一個平面，數字是畫的時候看到的角度
    const [a, v, b] = pts, px = perMm(), z = Math.max(...inFront(a, v, it.radius), ...inFront(v, b, it.radius));
    const g = new THREE.Group(), { from, turn, value } = DrawOverlay.degrees(pts);
    [[a, v], [v, b]].forEach(([p, q]) => g.add(tube([lift(p, z), lift(q, z)], it.radius, it.color)));
    const far = p => Math.hypot(p[0] - v[0], p[1] - v[1]), r = Math.min(34, far(a) * .5, far(b) * .5);
    const on = (t, d) => [v[0] + Math.cos(from + turn * t) * d, v[1] + Math.sin(from + turn * t) * d];
    const arc = Array.from({ length: 25 }, (_, i) => lift(on(i / 24, r), z));
    if (r > 0 && value > .5) g.add(tube(arc, it.radius * .6, it.color));
    g.add(sign(value.toFixed(1) + '°', it.color, lift(on(.5, r + 34), z + 1), px));
    return g;
  }
  function sign(words, color, at, px) {                 // 角度的數字：永遠正對畫面
    const c = document.createElement('canvas'), sharp = 4;
    c.width = 110 * sharp; c.height = 34 * sharp;
    const pic = c.getContext('2d');
    pic.scale(sharp, sharp);
    DrawOverlay.tag(pic, { px: 1, color }, [55, 17], words);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false }));
    s.position.copy(V(at)); s.scale.set(110 / px, 34 / px, 1); s.renderOrder = 9;
    s.userData.face = eye();                            // 畫的時候鏡頭的方向：轉到背面時不要顯示
    return s;
  }
  function addStroke(s) {                               // 共用畫筆畫完的一筆 → 模型上的線
    X.scene.updateMatrixWorld(true);
    const m = snapshot(), it = { kind: 'line', type: s.type, color: s.color, radius: s.width / 2 / perMm(), arch: null, node: null };
    const first = s.pts.flatMap((p, i) => (i ? between(s.pts[i - 1], p, 2) : [p])).map(p => raw(m, ...p)).find(Boolean);
    if (!first) return;                                 // 整筆都在空白處
    it.arch = first.arch;
    it.node = s.type === 'free' ? handLine(it, s.pts) : s.type === 'angle' ? corner(it, s.pts) : straight(it, s.pts, s.type === 'arrow');
    group.add(it.node); items.push(it);
  }
  function paintInk() {                                 // 畫到一半的樣子
    const el = X.gl.domElement, dpr = window.devicePixelRatio || 1, w = Math.round(el.clientWidth * dpr), h = Math.round(el.clientHeight * dpr), c = board.getContext('2d');
    if (board.width !== w || board.height !== h) { board.width = w; board.height = h; }
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, w, h);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (live && mode === 'pen') pen.draw(c);
  }
  const viewKey = () => { const c = X.camera, q = X.rig.quaternion, p = X.rig.position; return [c.left, c.top, q.x, q.y, q.z, q.w, p.x, p.y].join(); };
  let penView = '';                                     // 角度點到一半時，模型的位置
  function finishPen() {
    if (!pen.strokes.length) return;
    pen.strokes.splice(0).forEach(addStroke);
    paintInk(); sync(); X.draw();
  }

  // ---------- 裝置 ----------
  function place(it, at) {                              // 貼在表面：z＝表面方向、y＝往咬合面
    it.at = at; it.arch = at.arch;
    const z = at.n.clone(), up = new THREE.Vector3(0, 0, it.arch === 'upper' ? -1 : 1);
    if (Math.abs(z.dot(up)) > .85) up.set(0, 1, 0);     // 放在咬合面上：y＝往前
    const x = up.clone().cross(z).normalize(), y = z.clone().cross(x);
    it.node.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), it.turn * Math.PI / 180));
    it.node.position.copy(V(at.p)); it.node.scale.setScalar(it.size);
    items.filter(b => b.kind === 'band').forEach(drawBand);
  }
  function addPart(type, at) {
    const it = { kind: 'part', type, turn: 0, size: 1, node: solid(PARTS[type].make()) };
    group.add(it.node); items.push(it); place(it, at);
    return it;
  }
  function endPoint(end) {                              // 橡皮筋的一端：勾在裝置上，或浮在表面上方一點
    if (end.on && items.includes(end.on)) { const o = end.on; return new THREE.Vector3(0, 0, HOOK[o.type] * o.size).applyQuaternion(o.node.quaternion).add(o.node.position); }
    end.on = null;
    return V(end.at.p).addScaledVector(end.at.n, .7);
  }
  const archOf = end => (end.on ? end.on.arch : end.at.arch);
  function drawBand(it) {
    if (it.node) free(it.node);
    const [a, b] = it.ends.map(endPoint), dir = b.clone().sub(a), long = Math.max(.1, dir.length()), g = new THREE.Group();
    const s = new THREE.Vector3(0, 0, 1).cross(dir); if (s.length() < 1e-3) s.set(1, 0, 0);
    const r = 1.25, side = s.normalize(), u = dir.clone().normalize(), pts = [];
    for (let i = 0; i < 12; i++) { const t = Math.PI / 2 + i / 11 * Math.PI; pts.push(a.clone().addScaledVector(u, r * Math.cos(t)).addScaledVector(side, r * Math.sin(t))); }
    for (let i = 0; i < 12; i++) { const t = -Math.PI / 2 + i / 11 * Math.PI; pts.push(b.clone().addScaledVector(u, r * Math.cos(t)).addScaledVector(side, r * Math.sin(t))); }
    const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true, 'centripetal'), 160, .32 * it.size, 8, true);
    g.add(new THREE.Mesh(geo, new THREE.MeshPhongMaterial({ color: 0xfb923c, specular: 0x333333, shininess: 30 })));
    const ghost = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xfb923c, transparent: true, opacity: .3, depthTest: false }));   // 被牙齒擋住的地方，淡淡地看得到
    g.add(ghost);
    it.ends.forEach((end, i) => { const k = new THREE.Mesh(new THREE.IcosahedronGeometry(1.9, 1), new THREE.MeshBasicMaterial({ visible: false })); k.position.copy(i ? b : a); k.userData.end = i; g.add(k); });
    it.long = long; it.node = g; group.add(g);
  }
  function snap(at) {                                   // 附近有可以勾的裝置嗎
    let best = null, far = 3.2;
    items.forEach(it => { if (it.kind !== 'part' || !HOOK[it.type] || !it.node.visible) return; const d = it.node.position.distanceTo(V(at.p)); if (d < far) { far = d; best = it; } });
    return best;
  }
  function moveEnd(it, i, at) { it.ends[i] = { at, on: snap(at) }; drawBand(it); }
  function addBand(at, xy) {                            // 先給 12 mm 長，另一端再自己拖
    const px = map.h / (X.camera.top - X.camera.bottom), near = [[-12, 0], [12, 0], [0, 12], [0, -12], [-6, 0], [6, 0]].map(d => pick([xy[0] + d[0] * px, xy[1] + d[1] * px])).find(Boolean) || at;
    const it = { kind: 'band', size: 1, ends: [{ at, on: snap(at) }, { at: near, on: snap(near) }] };
    items.push(it); drawBand(it);
    return it;
  }

  // ---------- 橫跨左右的裝置（TPA、Nance、MSE、Lingual holding arch）：照模型的形狀自動產生 ----------
  // 做法：先把那一顎做成高度圖（從咬合面看，每 0.5 mm 一格），再找第一大臼齒的牙冠做 band，鐵線沿著黏膜或舌側走。
  // 高度 h：往咬合面為正；上顎的 h＝-z、下顎的 h＝z
  const CELL = .5, PINK = 0xdb7f8e, METAL = 0x66717c;
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const minus = (a, b) => a.map((v, i) => v - b[i]);
  const long2 = a => Math.hypot(a[0], a[1]), unit2 = a => { const l = long2(a) || 1; return [a[0] / l, a[1] / l]; };
  const ground = {};                                    // 每一顎的高度圖，換病人（換模型）才重算
  function surface(arch) {
    const mesh = X.VIEW[arch], old = ground[arch];
    if (old && old.mesh === mesh) return old;
    const pos = mesh.geometry.attributes.position, m = mesh.matrix, up = arch === 'upper' ? -1 : 1, v = new THREE.Vector3(), at = new Float32Array(pos.count * 3);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m); at.set([v.x, v.y, v.z * up], i * 3);
      x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y);
    }
    const W = Math.ceil((x1 - x0) / CELL) + 2, H = Math.ceil((y1 - y0) / CELL) + 2, h = new Float32Array(W * H).fill(-Infinity);
    const put = (x, y, z) => { const k = Math.round((y - y0) / CELL) * W + Math.round((x - x0) / CELL); if (z > h[k]) h[k] = z; };
    for (let i = 0; i < at.length; i += 9) {            // 三角形比格子大時，中間也要補點
      const p = [0, 3, 6].map(k => [at[i + k], at[i + k + 1], at[i + k + 2]]);
      const n = Math.max(1, Math.ceil(Math.max(long2(minus(p[1], p[0])), long2(minus(p[2], p[0])), long2(minus(p[2], p[1]))) / CELL * 1.5));
      for (let a = 0; a <= n; a++) for (let b = 0; b <= n - a; b++) { const c = n - a - b; put(...[0, 1, 2].map(k => (p[0][k] * a + p[1][k] * b + p[2][k] * c) / n)); }
    }
    for (let y = 0; y < H; y++) {                       // 沒掃到的地方（例如上顎中間）：左右連起來
      let last = -1;
      for (let x = 0; x < W; x++) {
        if (h[y * W + x] === -Infinity) continue;
        if (last >= 0) for (let k = last + 1; k < x; k++) h[y * W + k] = mix([h[y * W + last]], [h[y * W + x]], (k - last) / (x - last))[0];
        last = x;
      }
    }
    const get = (x, y) => { const a = Math.round((x - x0) / CELL), b = Math.round((y - y0) / CELL); return a < 0 || b < 0 || a >= W || b >= H ? -Infinity : h[b * W + a]; };
    ground[arch] = { mesh, up, get, teeth: X.teeth(arch) };
    return ground[arch];
  }
  const near = (S, x, y, r) => { let best = -Infinity; for (let a = -r; a <= r; a += CELL) for (let b = -r; b <= r; b += CELL) best = Math.max(best, S.get(x + a, y + b)); return best; };

  // 牙冠的外形：從中心往外走，高度掉下去的地方就是牙面；近遠心最多到接觸點
  function crown(S, center, along, width) {
    const top = near(S, center[0], center[1], 2.5), ring = [];
    for (let i = 0; i < 48; i++) {
      const t = i / 48 * Math.PI * 2, d = [Math.cos(t), Math.sin(t)], side = Math.abs(d[0] * along[0] + d[1] * along[1]);
      const most = Math.min(7.5, side > .05 ? width * .48 / side : Infinity);
      let r = 2.5;
      while (r < most && S.get(center[0] + d[0] * r, center[1] + d[1] * r) > top - 3.4) r += .25;
      ring.push(Math.min(r, most));
    }
    const even = ring.map((_, i) => { let s = 0; for (let k = -3; k <= 3; k++) s += ring[(i + k + 48) % 48]; return s / 7; });
    return { top, ring: even.map((r, i) => { const t = i / 48 * Math.PI * 2; return [center[0] + Math.cos(t) * r, center[1] + Math.sin(t) * r]; }) };
  }
  // 牙弓自己的座標。口掃檔的 x、y 軸常常和牙弓差 30～50 度，所以裝置都用這裡的 ax、ay 來畫，不直接用模型的 x、y。
  // ax：右側臼齒 → 左側臼齒；ay：和 ax 垂直，永遠朝門牙；yaw：牙弓轉了幾度（弧度）
  function archFrame(S, right, left) {
    let ax = unit2(minus(left.slice(0, 2), right.slice(0, 2))), ay = [-ax[1], ax[0]];
    const back = mix(right, left, .5), found = [[11, 21], [12, 22], [13, 23], [31, 41], [32, 42], [33, 43]].map(p => p.map(n => center(S, n))).find(p => p[0] && p[1]);
    const front = found ? mix(found[0], found[1], .5) : S.heart;                             // 沒有門牙時，用所有牙齒的中心
    if ((front[0] - back[0]) * ay[0] + (front[1] - back[1]) * ay[1] < 0) {
      ax = [-ax[0], -ax[1]];
      ay = [-ay[0], -ay[1]];
    }
    return {
      ax, ay, back,
      yaw: Math.atan2(ax[1], ax[0]),
      pt: (o, u, v) => [o[0] + ax[0] * u + ay[0] * v, o[1] + ax[1] * u + ay[1] * v],         // 從 o 往旁邊 u mm、往前 v mm
      side: p => ((p[0] - back[0]) * ax[0] + (p[1] - back[1]) * ax[1] < 0 ? -1 : 1),         // 這一點在 ax 的哪一邊
      forward: d => (d[0] * ay[0] + d[1] * ay[1] < 0 ? [-d[0], -d[1]] : d),                  // 讓方向 d 朝前
    };
  }
  // 病人的一顆臼齒 → band 的位置。at 是牙冠中心附近的點；方向和寬度參考最近的牙
  function molar(S, at) {
    const list = Object.values(S.teeth).map(t => ({ c: mix(t.m, t.d, .5), along: unit2(minus(t.d, t.m)), width: long2(minus(t.d, t.m)) }));
    const t = list.sort((a, b) => long2(minus(a.c, at)) - long2(minus(b.c, at)))[0] || { along: [0, 1], width: 10 };
    const c = crown(S, at, t.along, Math.max(6, Math.min(12, t.width))), inward = minus(S.heart, at);
    const across = unit2([-t.along[1], t.along[0]]), lingual = across[0] * inward[0] + across[1] * inward[1] < 0 ? [-across[0], -across[1]] : across;
    // 舌側面的中央
    const wall = c.ring.reduce((a, b) => ((b[0] - at[0]) * lingual[0] + (b[1] - at[1]) * lingual[1] > (a[0] - at[0]) * lingual[0] + (a[1] - at[1]) * lingual[1] ? b : a));
    const r = (wall[0] - at[0]) * lingual[0] + (wall[1] - at[1]) * lingual[1];
    return { ...c, lingual, hook: [at[0] + lingual[0] * (r + .3), at[1] + lingual[1] * (r + .3), c.top - 3.4], front: t.along[0] * inward[0] + t.along[1] * inward[1] < 0 ? [-t.along[0], -t.along[1]] : t.along };
  }
  const center = (S, n) => { const t = S.teeth[n]; return t && mix(t.m, t.d, .5); };
  // 牙冠中心：接觸點連線的中點，再往頰舌方向移到牙冠中央
  function middle(S, n) {
    const t = S.teeth[n], c = center(S, n);
    if (!c) return null;
    const a = unit2(minus(t.d, t.m)), across = [-a[1], a[0]], top = near(S, c[0], c[1], 3), reach = s => { let r = 0; while (r < 7 && S.get(c[0] + across[0] * s * r, c[1] + across[1] * s * r) > top - 4) r += .25; return r; };
    const k = (reach(1) - reach(-1)) / 2;
    return [c[0] + across[0] * k, c[1] + across[1] * k];
  }

  // 形狀都用 [x, y, h]，最後才換回模型座標
  function pipe(S, list, radius) {                       // 不鏽鋼線 → [形狀, 顏色] 的清單
    const pts = list.map(p => new THREE.Vector3(p[0], p[1], p[2] * S.up));
    const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'centripetal'), Math.min(400, pts.length * 8), radius, 10);
    const ends = [pts[0], pts[pts.length - 1]].map(p => new THREE.IcosahedronGeometry(radius * 1.05, 2).translate(p.x, p.y, p.z));        // 兩端補圓
    return [tube, ...ends].map(g => [g, STEEL]);
  }
  function sheet(S, rows, closeRows) {                  // 一圈一圈的點（逆時針）→ 曲面；rows[圈][點]，closeRows：最後一圈接回第一圈
    const n = rows[0].length, g = new THREE.BufferGeometry(), index = [], R = rows.length;
    g.setAttribute('position', new THREE.Float32BufferAttribute(rows.flat().flatMap(p => [p[0], p[1], p[2] * S.up]), 3));
    for (let i = 0; i < (closeRows ? R : R - 1); i++) for (let k = 0; k < n; k++) {
      const a = i * n + k, b = i * n + (k + 1) % n, c = ((i + 1) % R) * n + k, d = ((i + 1) % R) * n + (k + 1) % n;
      index.push(...((S.up > 0) === !!closeRows ? [a, b, c, b, d, c] : [a, c, b, b, c, d]));
    }
    g.setIndex(index); g.computeVertexNormals();
    return g;
  }
  function bandOn(S, m, size) {                         // 大臼齒 band：貼著牙冠的一圈不鏽鋼
    const c = m.ring.reduce((s, p) => [s[0] + p[0] / m.ring.length, s[1] + p[1] / m.ring.length], [0, 0]);
    const loop = (out, h) => m.ring.map(p => { const d = unit2(minus(p, c)); return [p[0] + d[0] * out, p[1] + d[1] * out, h]; });
    const a = m.top - 1.6, b = m.top - 5, t = .25 + .25 * size;
    return sheet(S, [loop(.1, a), loop(.1, b), loop(t, b), loop(t + .1, (a + b) / 2), loop(t, a)], true);
  }
  // 沿著黏膜走的鐵線：離表面 gap mm，太細的起伏（皺襞）不跟
  function follow(S, a, b, gap, bow = [0, 0]) {
    const n = Math.max(6, Math.round(long2(minus(b, a)) / 1)), list = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, p = mix(a, b, t), k = 4 * t * (1 - t), x = p[0] + bow[0] * k, y = p[1] + bow[1] * k;
      const h = near(S, x, y, 1) + gap;
      list.push([x, y, Math.min(isFinite(h) ? h : p[2], Math.max(a[2], b[2]))]);
    }
    list[0] = a; list[n] = b;
    for (let r = 0; r < 6; r++) for (let i = 1; i < n; i++) list[i][2] = (list[i - 1][2] + 2 * list[i][2] + list[i + 1][2]) / 4;
    return list;
  }
  const floor = (S, x, y, gap, r = 2) => { const h = near(S, x, y, r); return isFinite(h) ? h + gap : 0; };

  // 每一種：arch、start（中間那個把手一開始的位置）、make（band 的左右、中間 → 形狀）
  const SPANS = {
    tpa: {
      name: 'TPA', tip: 'Transpalatal arch：橫過上顎、連接左右大臼齒的鐵線', arch: 'upper',
      icon: '<path d="M2 7h5v9H2zM17 7h5v9h-5z"/><path d="M7 12Q9 7 11 8Q8 16 12 16T13 8Q15 7 17 12" fill="none" stroke="#20262d" stroke-width="3.4"/><path d="M7 12Q9 7 11 8Q8 16 12 16T13 8Q15 7 17 12" fill="none" stroke="#d5dbe2" stroke-width="1.8"/>',
      start: (S, a, b) => mix(a, b, .5),
      make(S, R, L, mid, size) {
        const F = archFrame(S, R.hook, L.hook), x = F.side(L.hook), h = floor(S, ...mid, 1.6), gap = 1.6;
        // 中間的 omega loop：往前彎
        const loop = [[-1.5, 0], [-1.9, 1.6], [-3, 3.6], [-2.6, 5.8], [0, 6.9], [2.6, 5.8], [3, 3.6], [1.9, 1.6], [1.5, 0]].map(([u, v]) => F.pt(mid, u * x, v));
        const bend = loop.map(p => [...p, Math.max(h, floor(S, ...p, 1.2, 1))]);
        const list = [...follow(S, R.hook, bend[0], gap), ...bend.slice(1, -1), ...follow(S, bend[8], L.hook, gap)];
        return pipe(S, list, .62 * size);
      },
    },
    nance: {
      name: 'Nance', tip: 'Nance button：頂在上顎前方黏膜的樹脂，固定大臼齒', arch: 'upper',
      icon: '<path d="M2 13h5v8H2zM17 13h5v8h-5z"/><path d="M5 14Q6 8 11 7M19 14Q18 8 13 7" fill="none" stroke="#20262d" stroke-width="3.2"/><path d="M5 14Q6 8 11 7M19 14Q18 8 13 7" fill="none" stroke="#d5dbe2" stroke-width="1.7"/><ellipse cx="12" cy="6.5" rx="5.5" ry="3.8" fill="#e88f9c"/>',
      start(S, a, b) {
        const c = [13, 23].map(n => S.teeth[n] && S.teeth[n].d);
        return c[0] && c[1] ? mix(c[0], c[1], .5) : archFrame(S, a, b).pt(mix(a, b, .5), 0, 17);
      },
      make(S, R, L, mid, size) {
        const F = archFrame(S, R.hook, L.hook), rx = 7.5 * size, ry = 5 * size, thick = 2.2, N = 36, rows = [];
        const lay = (r, up) => {
          const list = Array.from({ length: N }, (_, i) => { const t = i / N * Math.PI * 2, [x, y] = F.pt(mid, Math.cos(t) * rx * r, Math.sin(t) * ry * r); return [x, y, floor(S, x, y, up, 1)]; });
          return list.map((p, i) => { let h = 0; for (let k = -3; k <= 3; k++) h += list[(i + k + N) % N][2] / 7; return [p[0], p[1], h]; });      // 皺襞的小起伏磨平
        };
        [.35, .65, .85, .97].forEach(r => rows.push(lay(r, .4 + thick * Math.sqrt(1 - r * r))));
        const peak = rows[0].reduce((s, p) => s + p[2] / N, 0) + .15;
        rows.unshift(...[.01, .18].map((r, i) => rows[0].map(p => [mid[0] + (p[0] - mid[0]) * r / .35, mid[1] + (p[1] - mid[1]) * r / .35, i ? (peak + p[2]) / 2 : peak])));
        rows.push(lay(1, .3), lay(.9, -.3));
        const wire = m => {
          const s = F.side(m.hook), end = F.pt(mid, s * rx * .55, -ry * .3), bow = F.pt([0, 0], s * 1.5, 1.5);
          return pipe(S, follow(S, m.hook, [...end, floor(S, ...end, 1.2)], 1.4, bow), .55 * size);
        };
        return [...wire(R), ...wire(L), [sheet(S, rows), PINK, 0x222222]];
      },
    },
    mse: {
      name: 'MSE', tip: 'Maxillary skeletal expander：四支骨釘固定在上顎的骨性擴張器', arch: 'upper',
      icon: '<path d="M1 8h4v9H1zM19 8h4v9h-4z"/><path d="M4 10h16M4 15h16" stroke="#20262d" stroke-width="3"/><path d="M4 10h16M4 15h16" stroke="#d5dbe2" stroke-width="1.5"/><path d="M7.5 6h3.6v13H7.5zM12.9 6h3.6v13h-3.6z"/><path d="M10 11h4v3h-4z" fill="#8b96a3"/><g fill="#e0b04a"><circle cx="9.3" cy="8" r="1.5"/><circle cx="14.7" cy="8" r="1.5"/><circle cx="9.3" cy="17" r="1.5"/><circle cx="14.7" cy="17" r="1.5"/></g>',
      start: (S, a, b) => mix(a, b, .5),
      make(S, R, L, mid, size) {
        // 主體是平的：前後各量一次黏膜高度，決定傾斜和離黏膜多高
        const F = archFrame(S, R.hook, L.hook), w = 5.2 * size, d = 5.6 * size, spots = [[-w, d], [w, d], [-w, -d], [w, -d], [0, 0], [0, d], [0, -d]];
        const under = spots.map(([x, y]) => floor(S, ...F.pt(mid, x, y), 0, 1)), fore = Math.max(under[0], under[1], under[5]), back = Math.max(under[2], under[3], under[6]);
        const tilt = Math.max(-.5, Math.min(.5, (fore - back) / (2 * d))), base = Math.max(...spots.map(([, y], i) => under[i] - tilt * y)) + 1;
        const to = (x, y, z = 0) => [...F.pt(mid, x, y), base + tilt * y + z], turn = Math.atan(tilt), out = [];
        const put = (g, c, x, y, z) => {                // z：離主體底面多高
          if (S.up < 0) g.rotateY(Math.PI);
          g.rotateX(turn * S.up);
          g.rotateZ(F.yaw);                             // 跟著牙弓轉
          const p = to(x, y, z);
          g.translate(p[0], p[1], p[2] * S.up);
          out.push([g, c, 0x0c0c0c]);
        };
        const k = size;
        [-1, 1].forEach(s => put(block(4 * k, 11 * k, 3 * k), METAL, s * 2.5 * k, 0, 1.5 * k));                             // 左右兩半
        [-1, 1].forEach(s => put(new THREE.CylinderGeometry(.6 * k, .6 * k, 9 * k, 14).rotateZ(Math.PI / 2), METAL, 0, s * 3.7 * k, 1.5 * k));       // 導桿
        put(new THREE.CylinderGeometry(1.35 * k, 1.35 * k, 2.4 * k, 6).rotateZ(Math.PI / 2), 0x47515b, 0, 0, 1.9 * k);        // 轉的地方
        [[-1, 1], [1, 1], [-1, -1], [1, -1]].forEach(([sx, sy]) => {
          const x = sx * w, y = sy * d;
          put(new THREE.CylinderGeometry(1.75 * k, 1.75 * k, 1.8 * k, 24).rotateX(Math.PI / 2), METAL, x, y, 1.1 * k);
          put(new THREE.CylinderGeometry(1.15 * k, 1.15 * k, 1.2 * k, 20).rotateX(Math.PI / 2), 0xa87414, x, y, 2.4 * k);        // 骨釘頭
          put(block(1.3 * k, .35 * k, .2), 0x5c6773, x, y, 3.05 * k);
        });
        [R, L].forEach(m => {                           // 每側兩支臂連到 band
          const s = F.side(m.hook), fore = F.forward(m.front);
          [1, -1].forEach(f => {                        // 1：前臂接 band 的近心，-1：後臂接 band 的遠心
            const a = to(s * 4.3 * k, f * 2.6 * k, 1.5 * k), goal = [m.hook[0] + fore[0] * f * 2.4, m.hook[1] + fore[1] * f * 2.4];
            const e = [...m.ring.reduce((p, q) => (long2(minus(q, goal)) < long2(minus(p, goal)) ? q : p)), m.hook[2]];       // 接在 band 上最近的地方
            out.push(...pipe(S, follow(S, a, e, 1.4), .75 * k));
          });
        });
        return out;
      },
    },
    lha: {
      name: 'LHA', tip: 'Lingual holding arch：下顎舌側弧線，保持大臼齒的位置', arch: 'lower',
      icon: '<path d="M2 13h5v8H2zM17 13h5v8h-5z"/><path d="M6 16Q5 4 12 4t6 12" fill="none" stroke="#20262d" stroke-width="3.6"/><path d="M6 16Q5 4 12 4t6 12" fill="none" stroke="#d5dbe2" stroke-width="2"/>',
      start(S, a, b) { const c = [31, 41].map(n => lingualOf(S, n, .5)); return c[0] && c[1] ? mix(c[0], c[1], .5).slice(0, 2) : archFrame(S, a, b).pt(mix(a, b, .5), 0, 26); },
      make(S, R, L, mid, size) {
        const auto = SPANS.lha.start(S, R.hook, L.hook), move = minus(mid, auto);                                          // 醫師把前面拖了多少
        const side = list => list.map(([n, out, share]) => { const p = lingualOf(S, n, out); return p && [p[0] + move[0] * share, p[1] + move[1] * share, p[2]]; });
        const right = side([[45, 1.3, .1], [44, 1.1, .35], [43, .8, .7], [42, .6, .95], [41, .6, 1]]), left = side([[31, .6, 1], [32, .6, .95], [33, .8, .7], [34, 1.1, .35], [35, 1.3, .1]]);
        let list = [R.hook, ...right, ...left, L.hook].filter(Boolean);
        if (list.length < 5) list = [R.hook, [mid[0], mid[1], floor(S, ...mid, 0)], L.hook];
        list = list.filter((p, i) => !i || i === list.length - 1 || (long2(minus(p, L.hook)) > 5 && long2(minus(p, R.hook)) > 5));
        for (let r = 0; r < 2; r++) list = list.map((p, i) => (i && i < list.length - 1 ? mix(p, mix(list[i - 1], list[i + 1], .5), .3) : p));    // 弧線要順，不跟著每顆牙彎
        const end = m => [m.hook[0] - m.front[0] * 2.5, m.hook[1] - m.front[1] * 2.5, m.hook[2]];
        return pipe(S, [end(R), ...list, end(L)], .55 * size);
      },
    },
  };
  function lingualOf(S, n, out) {                       // 牙齒舌側面、離切緣約 5 mm 的點，再往舌側退 out mm
    const t = S.teeth[n];
    if (!t) return null;
    const c = mix(t.m, t.d, .5), a = unit2(minus(t.d, t.m)), v = [-a[1], a[0]], back = (S.heart[0] - c[0]) * v[0] + (S.heart[1] - c[1]) * v[1] < 0 ? [-v[0], -v[1]] : v;
    const top = near(S, c[0], c[1], 1.5);
    let r = 0;
    while (r < 8 && S.get(c[0] + back[0] * r, c[1] + back[1] * r) > top - 4.5) r += .25;
    return [c[0] + back[0] * (r + out), c[1] + back[1] * (r + out), top - 4.5];
  }
  function readArch(arch) {                             // 高度圖＋所有牙齒的中心
    const S = surface(arch), list = Object.keys(S.teeth).map(n => center(S, n));
    S.heart = list.length ? list.reduce((s, p) => [s[0] + p[0] / list.length, s[1] + p[1] / list.length], [0, 0]) : [0, 0];
    return S;
  }
  function addSpan(type) {                              // 自動放在那一顎；沒有找到大臼齒就回傳 null
    const { arch, start } = SPANS[type];
    if (!seen(arch)) return null;
    const S = readArch(arch), ends = (arch === 'upper' ? [16, 26] : [46, 36]).map(n => middle(S, n));
    if (!ends[0] || !ends[1]) return null;
    const it = { kind: 'span', type, arch, size: 1, ends: [...ends, null], node: null };
    it.ends[2] = start(S, ...ends);
    items.push(it); drawSpan(it);
    return it;
  }
  function drawSpan(it) {
    const S = readArch(it.arch), [R, L] = it.ends.slice(0, 2).map(p => molar(S, p));
    if (it.node) free(it.node);
    it.node = solid([[bandOn(S, R, it.size), STEEL], [bandOn(S, L, it.size), STEEL], ...SPANS[it.type].make(S, R, L, it.ends[2], it.size)]);
    group.add(it.node);
  }
  const spanEnd = (it, p) => { let k = 0; it.ends.forEach((e, i) => { if (long2(minus(e, p)) < long2(minus(it.ends[k], p))) k = i; }); return k; };     // 點到的地方離哪一個把手最近

  // ---------- Forsus：上顎大臼齒 → 彈簧 → 推桿 → 下顎弓線（犬齒矯正器遠心），左右各一組 ----------
  // ends：[右上, 左上, 右下, 左下] 接在哪一顆牙；這裡直接用模型座標 [x, y, z]
  const FORSUS = {
    name: 'Forsus', tip: 'Forsus：上顎大臼齒到下顎犬齒的彈簧推桿，把下顎往前推',
    icon: '<path d="M2 3h6v6H2z"/><path d="M6 7l13 11" stroke="#20262d" stroke-width="3.4"/><path d="M6 7l13 11" stroke="#d5dbe2" stroke-width="1.7"/><path d="M6.6 10.4l3.4-4M9.1 12.5l3.4-4M11.6 14.6l3.4-4" stroke="#20262d" stroke-width="2.2"/><path d="M17 16h5v5h-5z"/>',
  };
  const add3 = (a, d, k) => [a[0] + d[0] * k, a[1] + d[1] * k, a[2] + (d[2] || 0) * k];
  function outside(S, c, out, drop) {                   // 從牙冠中心往頰側走，到牙面為止；drop：量離咬合面多少 mm 的高度
    const top = near(S, c[0], c[1], 2);
    let r = 1;
    while (r < 6.5 && S.get(c[0] + out[0] * r, c[1] + out[1] * r) > top - drop) r += .25;
    return [c[0] + out[0] * r, c[1] + out[1] * r, (top - drop) * S.up];
  }
  function buccal(S, n, drop) {                         // 一顆牙的頰側面：位置 p、往外的方向 out、往近心的方向 mesial
    const t = S.teeth[n], a = unit2(minus(t.m, t.d)), c = middle(S, n), v = [-a[1], a[0]];
    const out = (c[0] - S.heart[0]) * v[0] + (c[1] - S.heart[1]) * v[1] < 0 ? [-v[0], -v[1]] : v;
    return { p: outside(S, c, out, drop), out, mesial: a };
  }
  function along(geo, a, b) {                           // 沿 y 軸畫的形狀 → 放到 a、b 之間
    const u = V(a), d = V(b).sub(u);
    geo.applyMatrix4(new THREE.Matrix4().compose(u.addScaledVector(d, .5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1)));
    return geo;
  }
  function onFace(geo, f, S) {                          // 貼在牙面上：z＝往外、y＝往咬合面
    const z = new THREE.Vector3(f.out[0], f.out[1], 0), y = new THREE.Vector3(0, 0, S.up), x = y.clone().cross(z);
    return geo.applyMatrix4(new THREE.Matrix4().makeBasis(x, y, z).setPosition(V(add3(f.p, f.out, -.2))));
  }
  function spring(length, radius, wire) {
    const turns = Math.round(length / 1.25), pts = [];
    for (let i = 0; i <= turns * 12; i++) { const t = i / 12 * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(t) * radius, (i / (turns * 12) - .5) * length, Math.sin(t) * radius)); }
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), turns * 14, wire, 6);
  }
  function clearance(U, D, a, b, out) {                 // 要往頰側退多少 mm，直的彈簧才不會碰到牙齒
    for (let push = 1.5; push < 6; push += .5) {
      let hit = false;
      for (let t = .1; t <= .85; t += .05) {
        const p = add3(mix(a, b, t), out, push);
        if (near(U, p[0], p[1], 1.5) > -p[2] || near(D, p[0], p[1], 1.5) > p[2]) { hit = true; break; }
      }
      if (!hit) return push;
    }
    return 6;
  }
  function forsusSide(U, D, up, low, size) {
    const S1 = { up: 1 }, m = molar(U, middle(U, up)), tube = buccal(U, up, 3.4), arch = Math.floor(low / 10) * 10, out = [];
    // 下顎：犬齒附近的矯正器和一段弓線
    const teeth = [2, 3, 4, 5, 6].filter(k => D.teeth[arch + k]).map(k => ({ k, ...buccal(D, arch + k, k < 4 ? 4.5 : 3.6) }));
    teeth.filter(f => f.k > 2 && f.k < 6).forEach(f => PARTS.bracket.make().forEach(([g, c]) => out.push([onFace(g, f, D), c])));
    out.push(...pipe(S1, teeth.map(f => add3(f.p, f.out, .9)), .3));
    // 上顎：大臼齒 band 和頰側管
    out.push([bandOn(U, m, size), STEEL], [onFace(block(4.2, 2, 1.9, 0, 0, 1.1), tube, U), METAL, 0x1c1c1c]);
    const i = teeth.findIndex(f => arch + f.k === low), here = teeth[i], next = teeth[i + 1] || here;
    const hook = add3(mix(here.p, next.p, .5), here.out, .9), start = add3([...add3(tube.p, tube.mesial, 2.6).slice(0, 2), tube.p[2]], tube.out, .9);
    const side = unit2([tube.out[0] + here.out[0], tube.out[1] + here.out[1]]), push = clearance(U, D, start, hook, side);
    const a = add3(start, side, push), b = add3(hook, side, push), long = V(a).distanceTo(V(b)), at = mm => mix(a, b, mm / long), body = long * .62, k = size;
    out.push(...pipe(S1, [start, add3(start, side, push * .6), a], .6 * k));                                                  // 接到頰側管
    out.push([along(new THREE.CylinderGeometry(1.5 * k, 1.5 * k, 1.6, 20), at(-.2), at(1.4)), METAL, 0x1c1c1c]);
    out.push([along(new THREE.CylinderGeometry(.95 * k, .95 * k, body, 16), at(1), at(1 + body)), METAL, 0x1c1c1c]);         // 裡面的套管
    out.push([along(spring(body - 1.6, 1.45 * k, .38 * k), at(1.8), at(body + .2)), STEEL]);
    out.push([along(new THREE.CylinderGeometry(1.75 * k, 1.75 * k, .7, 20), at(body + .4), at(body + 1.1)), METAL, 0x1c1c1c]);     // 推桿上的擋片
    out.push([along(new THREE.CylinderGeometry(.6 * k, .6 * k, long - body, 14), at(body), at(long)), STEEL]);
    out.push(...pipe(S1, [at(long - .6), b, add3(hook, side, push * .4), hook], .55 * k));                                    // 勾在弓線上
    out.push([new THREE.IcosahedronGeometry(.95 * k, 2).translate(...hook), STEEL]);
    return { shapes: out, grips: [tube.p, hook] };
  }
  function addForsus() {                                // 上下顎都要看得到；找不到牙齒就回傳 null
    if (!seen('upper') || !seen('lower')) return null;
    const it = { kind: 'forsus', type: 'forsus', size: 1, ends: [16, 26, 43, 33], node: null }, U = readArch('upper'), D = readArch('lower');
    if (!it.ends.every((n, i) => (i < 2 ? U : D).teeth[n])) return null;
    items.push(it); drawForsus(it);
    return it;
  }
  function drawForsus(it) {
    const U = readArch('upper'), D = readArch('lower'), R = forsusSide(U, D, it.ends[0], it.ends[2], it.size), L = forsusSide(U, D, it.ends[1], it.ends[3], it.size);
    if (it.node) free(it.node);
    it.grips = [R.grips[0], L.grips[0], R.grips[1], L.grips[1]];
    it.node = solid([...R.shapes, ...L.shapes]);
    group.add(it.node);
  }
  function moveForsus(it, end, at) {                    // 拖到哪顆牙，就接在哪顆牙（上顎 4～6、下顎 3～5，同一側）
    const arch = end < 2 ? 'upper' : 'lower', S = readArch(arch), side = Math.floor(it.ends[end] / 10), [from, to] = end < 2 ? [4, 6] : [3, 5];
    if (at.arch !== arch) return;
    const list = Object.keys(S.teeth).map(Number).filter(n => Math.floor(n / 10) === side && n % 10 >= from && n % 10 <= to);
    const n = list.sort((a, b) => long2(minus(center(S, a), at.p)) - long2(minus(center(S, b), at.p)))[0];
    if (n && n !== it.ends[end]) { it.ends[end] = n; drawForsus(it); }
  }
  const gripEnd = (it, p) => { const far = it.grips.map(g => V(g).distanceTo(p)); return far.indexOf(Math.min(...far)); };

  // ---------- Open coil spring：兩顆牙的矯正器中間，套在弓線上的推力彈簧 ----------
  // ends：兩端接在哪一顆牙（同一顎）
  const COIL = {
    name: 'Open coil', tip: 'Open coil spring：套在弓線上的彈簧，把兩邊的牙推開',
    icon: '<path d="M1 12h22" stroke="#20262d" stroke-width="2.6"/><path d="M1 12h22" stroke="#d5dbe2" stroke-width="1.2"/><path d="M6 16l2.5-8M9.2 16l2.5-8M12.4 16l2.5-8M15.6 16l2.5-8" stroke="#20262d" stroke-width="3.2" stroke-linecap="round"/><path d="M6 16l2.5-8M9.2 16l2.5-8M12.4 16l2.5-8M15.6 16l2.5-8" stroke="#d5dbe2" stroke-width="1.7" stroke-linecap="round"/><path d="M1 8h3.4v8H1zM19.6 8H23v8h-3.4z"/>',
  };
  const order = n => (Math.floor(n / 10) % 4 < 2 ? -1 : 1) * (n % 10);                        // 從病人右邊排到左邊：17 → -7、27 → 7
  const row = S => Object.keys(S.teeth).map(Number).sort((a, b) => order(a) - order(b));
  const nearest = (S, p) => row(S).sort((a, b) => long2(minus(center(S, a), p)) - long2(minus(center(S, b), p)))[0];
  function coilEnds(S, p) {                             // 放在牙上：推開它的左右鄰牙；放在兩顆牙中間：推開這兩顆
    const list = row(S), n = nearest(S, p), i = list.indexOf(n);
    if (list.length < 2) return null;
    const t = S.teeth[n], next = order(n) < 0 ? minus(t.m, t.d) : minus(t.d, t.m), off = minus(p, center(S, n)), u = unit2(next);
    const rel = (off[0] * u[0] + off[1] * u[1]) / (long2(next) || 1);
    const pair = rel > .3 ? [i, i + 1] : rel < -.3 ? [i - 1, i] : [i - 1, i + 1];
    const a = Math.max(0, pair[0]), b = Math.min(list.length - 1, pair[1]);
    return a < b ? [list[a], list[b]] : null;
  }
  function coilPath(S, A, B, thick) {                   // 從 A 到 B 的弓線：從牙齒外側繞過去，不穿過中間的牙
    const n = Math.max(8, Math.round(long2(minus(B.p, A.p)))), push = [];
    const base = i => mix(A.p, B.p, i / n), out = i => unit2(mix(A.out, B.out, i / n));
    for (let i = 0; i <= n; i++) {
      const p = base(i), d = out(i), room = Math.min(1, 4 * Math.min(i, n - i) / n) * thick;
      let k = 10;
      while (k > 0 && near(S, p[0] + d[0] * k, p[1] + d[1] * k, room) < p[2] * S.up) k -= .25;
      push.push(i && i < n ? Math.max(0, k) : 0);
    }
    const wide = push.map((_, i) => (i && i < n ? Math.max(push[i - 1], push[i], push[i + 1]) : 0));
    for (let r = 0; r < 3; r++) for (let i = 1; i < n; i++) wide[i] = Math.max(push[i], (wide[i - 1] + wide[i + 1]) / 2);
    return wide.map((k, i) => add3(base(i), out(i), k));
  }
  function coilOn(path, from, to, radius, wire) {       // 繞著弓線的螺旋
    const long = path.getLength(), turns = Math.max(3, Math.round((to - from) / 1.05)), pts = [], up = new THREE.Vector3(0, 0, 1);
    for (let i = 0; i <= turns * 14; i++) {
      const s = (from + (to - from) * i / (turns * 14)) / long, a = i / 14 * Math.PI * 2;
      const side = up.clone().cross(path.getTangentAt(s)).normalize(), top = path.getTangentAt(s).cross(side);
      pts.push(path.getPointAt(s).addScaledVector(side, Math.cos(a) * radius).addScaledVector(top, Math.sin(a) * radius));
    }
    const helix = new THREE.CatmullRomCurve3(pts);
    helix.arcLengthDivisions = pts.length * 2;
    return new THREE.TubeGeometry(helix, turns * 16, wire, 7);
  }
  function drawCoil(it) {
    const S = readArch(it.arch), S1 = { up: 1 }, k = it.size, shapes = [];
    const [A, B] = it.ends.map(n => buccal(S, n, n % 10 < 4 ? 4.5 : 3.6));
    [A, B].forEach(f => PARTS.bracket.make().forEach(([g, c]) => shapes.push([onFace(g, f, S), c])));
    const slot = [A, B].map(f => ({ p: add3(f.p, f.out, .9), out: f.out })), list = coilPath(S, ...slot, 1.2 * k);
    const path = new THREE.CatmullRomCurve3(list.map(V), false, 'centripetal'), long = path.getLength(), gap = Math.min(2.1, long * .28);
    const tail = (f, away) => { const s = f.mesial[0] * away[0] + f.mesial[1] * away[1] < 0 ? -3 : 3; return add3(add3(f.p, f.out, .9), f.mesial, s); };
    const apart = minus(slot[0].p, slot[1].p);
    shapes.push(...pipe(S1, [tail(A, apart), ...list, tail(B, [-apart[0], -apart[1]])], .3));
    shapes.push([coilOn(path, gap, long - gap, 1.05 * k, .24 * k), STEEL]);
    if (it.node) free(it.node);
    it.grips = slot.map(f => f.p);
    it.node = solid(shapes);
    group.add(it.node);
  }
  function addCoil(at) {
    const S = readArch(at.arch), ends = coilEnds(S, at.p);
    if (!ends) return null;
    const it = { kind: 'coil', type: 'coil', arch: at.arch, size: 1, ends, node: null };
    items.push(it); drawCoil(it);
    return it;
  }
  function moveCoil(it, end, at) {                      // 拖到哪顆牙，就接在哪顆牙
    if (at.arch !== it.arch) return;
    const n = nearest(readArch(it.arch), at.p);
    if (n && !it.ends.includes(n)) { it.ends[end] = n; drawCoil(it); }
  }

  // ---------- 半透明牙齒：示範牙齒要移到哪裡 ----------
  // 形狀的座標：x＝近心（＋）遠心（－）、y＝往咬合面、z＝往頰側（唇側）；y＝0 是牙冠和牙根的交界；單位 mm
  const ADULT = { color: 0x38bdf8, glow: 0x0c4a6e, edge: 0x0369a1, solid: .48, buried: .2 };                         // 恆牙：清透的藍
  const MILK = { color: 0xf4c98e, glow: 0xd9822b, edge: 0xb45309, solid: .68, buried: .32 };                          // 乳牙：蜂蜜色
  // solid：在模型前面時多不透明；buried：埋在模型裡時。模型是米白色，乳牙要濃一點才看得清楚
  const CHOSEN = 0xffd34d;
  const THROUGH = 12;                                   // 埋在模型裡 12 mm 以內還看得到、點得到
  const ROUND = 56;                                     // 一圈幾個點
  const hill = (x, wide) => Math.exp(-(x * x) / (wide * wide));                              // 一維的圓丘
  const bump = (x, z, cx, cz, wide) => hill(x - cx, wide) * hill(z - cz, wide);
  const toothIcon = (fill, line) => d => `<g fill="${fill}" stroke="${line}" stroke-width="1.4">${d}</g>`;
  const ghostIcon = toothIcon('rgba(56,189,248,.35)', '#7dd3fc'), milkIcon = toothIcon('rgba(244,201,142,.5)', '#f0a94e');
  // crown：由牙頸到切緣／咬合面，每一排是 [高度, 近遠心半寬, 唇頰面的 z, 舌顎面的 z, 往近心偏多少（可省略）]
  // carve(x, y, k)：唇舌面的起伏；k 由唇側 1 到舌側 -1，回傳 z 要加多少
  // top(x, z)：咬合面的起伏；square：越大越方；middle：牙冠中央的高度
  // slope：從邊緣往中間升高的範圍（0～1），犬齒大一點才會是一個尖
  // roots：[x, z, 半寬, 半厚, 長度, 往外斜, 根尖往內彎]
  const TEETH = {
    tooth_inc: {
      name: '門牙', tip: '半透明門牙：示範牙齒要移到哪裡', middle: 5.2, square: 2.5, look: ADULT,
      icon: ghostIcon('<path d="M8.4 11Q9.2 3 12 1.8 14.8 3 15.6 11z"/><path d="M8.4 11Q12 9.2 15.6 11 16 15 17.6 21.2H6.4Q8 15 8.4 11z"/>'),
      // 唇面微凸；舌面下方是舌隆突，中間往內凹；切緣薄而平直
      crown: [[0, 3.05, 3.2, -3.2], [1.4, 3.35, 3.55, -3.45], [2.8, 3.6, 3.6, -2.7], [4.5, 3.85, 3.45, -1.2], [6.5, 4.1, 3.05, .1], [8.5, 4.28, 2.5, .85], [9.9, 4.25, 2.05, 1.1], [10.4, 4.1, 1.85, 1.2]],
      carve: (x, y, k) => (k < 0 ? 1.0 * hill(x, 2.3) * hill(y - 5.6, 2.4) : -.14 * hill(Math.abs(x) - 1.35, .55) * Math.min(1, Math.max(0, (y - 5) / 3))),
      top: x => .12 - .45 * Math.max(0, (-x - 2.6) / 1.5) ** 2,                              // 遠心的切角比較圓
      roots: () => [[0, 0, 3.05, 3.2, 13, 0, .5]],
    },
    tooth_can: {
      name: '犬齒', tip: '半透明犬齒：示範牙齒要移到哪裡', middle: 5, square: 2.15, slope: .8, look: ADULT,
      icon: ghostIcon('<path d="M8.2 10.5Q9 2.5 12 1 15 2.5 15.8 10.5z"/><path d="M8.2 10.5Q12 8.8 15.8 10.5 16 13 17.6 16.6L12.6 23 6.4 17.4Q8 13 8.2 10.5z"/>'),
      // 唇面中央一條縱向的脊；近心斜邊短、遠心斜邊長
      crown: [[0, 2.8, 3.7, -3.7, 0], [1.4, 3.15, 4.1, -4, 0], [3, 3.5, 4.15, -3.2, 0], [5, 3.8, 3.8, -1.9, 0], [6.7, 3.8, 3.2, -.7, 0], [8, 2.7, 2.6, .1, .2], [9.3, 1.35, 1.95, .55, .45]],
      carve: (x, y, k) => (k < 0 ? -.35 * hill(x, .9) + .75 * (hill(x - 1.7, 1) + hill(x + 1.7, 1)) * hill(y - 4.6, 2) : .5 * hill(x, 1.1) * Math.min(1, y / 2) - .2),
      top: () => .75,
      roots: () => [[0, 0, 2.8, 3.7, 16.5, 0, .9]],
    },
    tooth_pre: {
      name: '小臼齒', tip: '半透明小臼齒：示範牙齒要移到哪裡', middle: 4.2, square: 2.3, look: ADULT,
      icon: ghostIcon('<path d="M8 11.5Q9 3 12 2 15 3 16 11.5z"/><path d="M8 11.5Q12 10 16 11.5 18.4 14.5 17.6 18.6L15.2 21.4 12 18.8 8.9 20.6 6.4 18.4Q5.6 14.5 8 11.5z"/>'),
      // 頰尖高、舌尖低，中間一條近遠心方向的溝
      crown: [[0, 2.45, 3.7, -3.7], [1.3, 2.85, 4.25, -4.05], [3, 3.35, 4.5, -4.35], [4.8, 3.55, 4.2, -4.2], [6.2, 3.35, 3.7, -3.75], [6.8, 3.1, 3.35, -3.4]],
      carve: (x, y, k) => (k > 0 ? .3 * hill(x, 1.1) * Math.min(1, y / 2) : 0),
      top: (x, z) => 2.5 * hill(x, 2.3) * hill(z - 2, 1.45) + 1.7 * hill(x + .3, 2.1) * hill(z + 2, 1.4) + .55 * hill(Math.abs(x) - 2.5, .6) * hill(z, 1.8) - .55 * hill(z + .15, .42) * hill(x, 2),
      roots: () => [[0, 0, 2.45, 3.7, 13, 0, .8]],
    },
    tooth_mol: {
      name: '大臼齒', tip: '半透明大臼齒：示範牙齒要移到哪裡', middle: 3.9, square: 3, look: ADULT,
      icon: ghostIcon('<path d="M4.6 11.5Q3.6 5 5.6 1.8 9 4.5 10.6 9.5 12 10.4 13.4 9.5 15 4.5 18.4 1.8 20.4 5 19.4 11.5z"/><path d="M4.6 11.5Q12 9.8 19.4 11.5 22 15 20.6 19.4L17.2 21.8 12 19.2 6.8 21.8 3.4 19.4Q2 15 4.6 11.5z"/>'),
      crown: [[-4.2, 1.6, 1.8, -1.8], [-3, 3.3, 3.3, -3.3], [-1.2, 4.25, 4.45, -4.45], [0, 4.5, 4.75, -4.7], [1.4, 4.9, 5.4, -5.1], [3.2, 5.35, 5.5, -5.45], [4.8, 5.35, 5.05, -5.2], [6, 5, 4.5, -4.65], [6.4, 4.8, 4.25, -4.4]],
      // 頰面、舌面中間各有一條淺溝
      carve: (x, y, k) => -k * .45 * hill(x - .2, .8) * Math.min(1, Math.max(0, (y - 1.5) / 3)) * (Math.abs(k) > .5 ? 1 : 0),
      // 四個牙尖，中間是窩，十字形的溝把牙尖分開
      top: (x, z) => 2.3 * bump(x, z, 2.5, 2.55, 1.6) + 2.1 * bump(x, z, -2.5, 2.5, 1.55) + 2.1 * bump(x, z, 2.4, -2.6, 1.7) + 1.8 * bump(x, z, -2.5, -2.6, 1.5)
        + .5 * hill(Math.abs(x) - 4.2, .7) * hill(z, 2.4) - .55 * hill(z, .45) * hill(x, 3) - .5 * hill(x - .1, .45) * hill(z, 3.6),
      // 上顎三根（頰側兩根、顎側一根），下顎兩根（近心、遠心）
      roots: upper => (upper
        ? [[2.4, 2.2, 1.75, 2, 12, .14, 1.5], [-2.4, 2.2, 1.65, 1.8, 11.5, .16, 1.2], [0, -2.1, 2.3, 2, 13, .22, 1.4]]
        : [[2.35, 0, 1.75, 3.6, 13, .12, 1.6], [-2.35, 0, 1.75, 3.4, 12.5, .12, .6]]),
    },
    tooth_p_inc: {
      name: '乳門齒', tip: '半透明乳門齒：乳牙比恆牙小、短、圓', middle: 3, square: 2.4, look: MILK,
      icon: milkIcon('<path d="M9.4 12Q10 6 12 5 14 6 14.6 12z"/><path d="M9.4 12Q12 11.2 14.6 12 17 14.5 16.6 19.6 12 20.8 7.4 19.6 7 14.5 9.4 12z"/>'),
      crown: [[0, 2.05, 2.05, -2.05], [.9, 2.75, 2.75, -2.65], [2.2, 3.1, 2.75, -2.2], [3.6, 3.25, 2.4, -1], [5, 3.2, 1.9, -.15], [5.8, 2.95, 1.55, .15]],
      carve: (x, y, k) => (k < 0 ? .45 * hill(x, 1.7) * hill(y - 3.3, 1.4) : 0),
      top: x => .25 - .05 * x * x,
      roots: () => [[0, 0, 2.05, 2.05, 8.5, 0, .4]],
    },
    tooth_p_can: {
      name: '乳犬齒', tip: '半透明乳犬齒：乳牙比恆牙小、短、圓', middle: 3.4, square: 2.1, slope: .8, look: MILK,
      icon: milkIcon('<path d="M9.2 11Q10 4.5 12 3.4 14 4.5 14.8 11z"/><path d="M9.2 11Q12 10.2 14.8 11 17.4 13.6 16.8 17L12.4 21 7.2 17.4Q6.6 13.6 9.2 11z"/>'),
      crown: [[0, 2.15, 2.35, -2.35, 0], [1, 2.95, 3.05, -2.95, 0], [2.4, 3.35, 3.05, -2.5, 0], [3.9, 3.4, 2.6, -1.4, 0], [5, 2.55, 2.05, -.5, .15], [6, 1.3, 1.5, 0, .3]],
      carve: (x, y, k) => (k > 0 ? .3 * hill(x, 1) * Math.min(1, y / 2) : 0),
      top: () => .55,
      roots: () => [[0, 0, 2.15, 2.35, 10.5, 0, .5]],
    },
    tooth_p_mol: {
      name: '乳臼齒', tip: '半透明乳臼齒：牙頸收縮、牙根張開，中間留位置給恆牙', middle: 2.7, square: 2.7, look: MILK,
      icon: milkIcon('<path d="M6.6 12.4Q3 8 3.8 3.6 8 6 10.4 10.6H13.6Q16 6 20.2 3.6 21 8 17.4 12.4z"/><path d="M6.6 12.4Q12 11.2 17.4 12.4 20.6 14.6 19.4 18.4L16.4 20.4 12 18.6 7.6 20.4 4.6 18.4Q3.4 14.6 6.6 12.4z"/>'),
      // 牙頸收縮得很明顯，頰側牙頸上方特別鼓
      crown: [[-2.2, 1.2, 1.3, -1.3], [-1.4, 2.6, 2.5, -2.5], [-.4, 3.25, 3, -3], [.2, 3.3, 3.15, -3.05], [1.1, 4, 4.2, -3.75], [2.3, 4.4, 4.2, -3.9], [3.6, 4.3, 3.6, -3.6], [4.5, 3.85, 2.95, -3.1]],
      carve: (x, y, k) => -k * .25 * hill(x, .7) * Math.min(1, Math.max(0, (y - 1.2) / 2)) * (Math.abs(k) > .5 ? 1 : 0),
      top: (x, z) => 1.35 * bump(x, z, 2, 1.7, 1.25) + 1.2 * bump(x, z, -1.9, 1.7, 1.2) + 1.25 * bump(x, z, 1.9, -1.8, 1.3) + 1.05 * bump(x, z, -1.9, -1.8, 1.2) - .35 * hill(z, .4) * hill(x, 2.4) - .3 * hill(x, .4) * hill(z, 2.6),
      roots: upper => (upper
        ? [[1.8, 1.4, 1.15, 1.35, 9, .34, 1.5], [-1.8, 1.4, 1.1, 1.3, 8.5, .34, 1.4], [0, -1.4, 1.5, 1.3, 9.5, .4, 1.6]]
        : [[1.85, 0, 1.15, 2.4, 9.5, .36, 1.6], [-1.85, 0, 1.15, 2.3, 9, .36, 1.5]]),
    },
  };
  function ring(w, d, square, cx, cz, height) {         // 一圈外形：square＝2 是橢圓，越大越方
    return Array.from({ length: ROUND }, (_, i) => {
      const t = i / ROUND * Math.PI * 2, c = Math.cos(t), k = Math.sin(t);
      const x = Math.sign(c) * Math.abs(c) ** (2 / square) * w, z = Math.sign(k) * Math.abs(k) ** (2 / square) * d;
      return [x + cx, typeof height === 'function' ? height(x, z) : height, z + cz];
    });
  }
  function loft(rows) {                                 // 由下往上一圈一圈 → 曲面
    const g = new THREE.BufferGeometry(), index = [];
    for (let i = 0; i < rows.length - 1; i++) {
      for (let k = 0; k < ROUND; k++) {
        const a = i * ROUND + k, b = i * ROUND + (k + 1) % ROUND;
        index.push(a, a + ROUND, b, b, a + ROUND, b + ROUND);
      }
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(rows.flat(2), 3));
    g.setIndex(index);
    g.computeVertexNormals();
    return g;
  }
  function smoothSteps(list, n) {                       // 幾個高度的尺寸 → 中間補成平順的曲線
    const at = (i, k) => list[Math.max(0, Math.min(list.length - 1, i))][k];
    return Array.from({ length: n + 1 }, (_, j) => {
      const t = j / n * (list.length - 1), i = Math.min(list.length - 2, Math.floor(t)), f = t - i;
      return list[0].map((_, k) => {
        const [a, b, c, d] = [at(i - 1, k), at(i, k), at(i + 1, k), at(i + 2, k)];
        return b + .5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
      });
    });
  }
  function toothShapes(type, upper, side) {             // side：近心在 x 的正（1）或負（-1）那一邊
    const { crown, carve, top, square, roots, slope } = TEETH[type], list = roots(upper), steps = smoothSteps(crown, 26), end = steps[steps.length - 1];
    const face = side < 0 ? rows => loft(rows.map(r => r.map(([x, y, z]) => [-x, y, z]).reverse())) : loft;          // 左右相反：點的順序也要反過來，面才不會翻面
    const slice = ([y, w, front, back, dx = 0]) => ring(w, (front - back) / 2, square, dx, (front + back) / 2, y);
    const carved = row => {                             // 唇舌面的脊和凹陷
      const [y, , front, back] = row, half = (front - back) / 2, soft = Math.max(0, Math.min(1, y));
      return slice(row).map(([x, h, z]) => [x, h, z + soft * carve(x, y, (z - (front + back) / 2) / half)]);
    };
    const body = steps.map(carved), rim = body[body.length - 1], core = (end[2] + end[3]) / 2, tip = end[4] || 0;
    [.96, .9, .82, .73, .64, .55, .46, .37, .28, .19, .1, .001].forEach(k => {                // 咬合面：往中間收，邊緣是圓的
      const soft = Math.min(1, (1 - k) / (slope || .2)), ease = soft * soft * (3 - 2 * soft);
      body.push(rim.map(([x, , z]) => {
        const a = tip + (x - tip) * k, b = (z - core) * k;
        return [a, end[0] + ease * top(a, b), core + b];
      }));
    });
    const rootRows = ([x, z, w, d, long, lean, bend], from) => Array.from({ length: 19 }, (_, i) => {
      const t = 1 - (i / 18) ** 1.8, k = Math.sqrt(Math.max(0, 1 - t ** 2.6)) * (1 - .42 * t) + .001;                        // 往根尖變細，根尖是圓的
      const out = lean * long * t, back = bend * t * t;
      // 單根：根尖略偏遠心；多根：先張開，根尖再往內彎
      const cx = list.length === 1 ? -back : x + Math.sign(x) * (out - back), cz = z + Math.sign(z) * (out - back);
      return ring(w * k, d * k, 2.1, cx, cz, from - long * t);
    });
    if (list.length === 1) return [face([...rootRows(list[0], 0).slice(0, -1), ...body])];
    body.unshift(ring(.01, .01, square, 0, 0, crown[0][0]));
    return [face(body), ...list.map(q => face(rootRows(q, -.8)))];
  }
  // 清透的材質：輪廓邊緣比較深；closer：當作離鏡頭近一點，埋在模型裡的部分才看得到
  function ghostSkin(look, opacity, closer, edge) {
    const m = new THREE.MeshPhongMaterial({ color: look.color, emissive: look.glow, emissiveIntensity: .25, transparent: true, opacity, shininess: 80, depthWrite: false });
    m.onBeforeCompile = s => {
      s.uniforms.edge = edge;
      s.uniforms.closer = { value: closer };
      s.vertexShader = 'uniform float closer;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n gl_Position.z += projectionMatrix[2][2] * closer;');
      s.fragmentShader = 'uniform vec3 edge;\n' + s.fragmentShader.replace('#include <output_fragment>', `#include <output_fragment>
        float side = pow(1. - abs(normal.z), 2.);
        gl_FragColor = vec4(mix(gl_FragColor.rgb, edge, side), gl_FragColor.a * (1. + side));`);
    };
    return m;
  }
  function drawTooth(it) {
    if (it.node) free(it.node);
    it.node = new THREE.Group();
    const { look } = TEETH[it.type], right = new THREE.Vector3(0, 0, it.up).cross(new THREE.Vector3(it.out[0], it.out[1], 0));
    const { mesial } = facing(readArch(it.arch), it.pos.toArray()), side = right.x * mesial[0] + right.y * mesial[1] < 0 ? -1 : 1;
    it.edge = { value: new THREE.Color(look.edge) };
    const shapes = toothShapes(it.type, it.up < 0, side);
    // 先畫在模型前面的部分，再淡淡地畫埋在模型裡的部分。每次都先記下深度，才不會看到牙齒內部的面
    [[look.solid, 0, 1], [look.buried, THROUGH, 3]].forEach(([opacity, closer, turn]) => shapes.forEach(geo => {
      const depthOnly = new THREE.Mesh(geo, ghostSkin(look, opacity, closer, it.edge)), skin = new THREE.Mesh(geo, ghostSkin(look, opacity, closer, it.edge));
      depthOnly.material.colorWrite = false;
      depthOnly.material.depthWrite = true;
      depthOnly.renderOrder = turn;
      skin.renderOrder = turn + 1;
      it.node.add(depthOnly, skin);
    }));
    group.add(it.node);
    placeTooth(it);
  }
  function placeTooth(it) {                             // pos＝牙冠中央；up＝牙冠朝上（1）或朝下（-1）；out＝頰側
    const y = new THREE.Vector3(0, 0, it.up), z = new THREE.Vector3(it.out[0], it.out[1], 0), x = y.clone().cross(z);
    const spin = (axis, deg) => new THREE.Quaternion().setFromAxisAngle(axis, deg * Math.PI / 180);
    it.node.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
    it.node.quaternion.multiply(spin(new THREE.Vector3(0, 0, 1), it.tilt)).multiply(spin(new THREE.Vector3(0, 1, 0), it.turn));
    it.node.scale.setScalar(it.size);
    it.node.position.copy(it.pos).add(new THREE.Vector3(0, -TEETH[it.type].middle * it.size, 0).applyQuaternion(it.node.quaternion));
  }
  function facing(S, p) {                               // 這個位置的牙弓：頰側、近心的方向
    const n = nearest(S, p);
    if (!n) return { out: unit2(minus(p, S.heart)), mesial: [0, 1] };
    const t = S.teeth[n], mesial = unit2(minus(t.m, t.d)), c = center(S, n), v = [-mesial[1], mesial[0]];
    const inward = (c[0] - S.heart[0]) * v[0] + (c[1] - S.heart[1]) * v[1] < 0;
    return { out: inward ? [-v[0], -v[1]] : v, mesial };
  }
  function addTooth(type, at) {
    const S = readArch(at.arch), up = S.up, pos = V(at.p);
    if (at.n.z * up > .5) pos.z -= up * TEETH[type].middle;                                  // 放在咬合面上：讓咬合面對齊，不要整顆浮起來
    const it = { kind: 'tooth', type, arch: at.arch, up, out: facing(S, at.p).out, pos, turn: 0, tilt: 0, size: 1, node: null };
    items.push(it); drawTooth(it);
    return it;
  }
  function moveTooth(it, dx, dy) {                      // 沿著畫面移動 dx、dy 像素，不管下面有沒有模型
    const k = 1 / perMm();
    it.pos.add(new THREE.Vector3(dx * k, -dy * k, 0).applyQuaternion(X.rig.quaternion.clone().invert()));
    placeTooth(it);
  }
  function tiltTooth(it, deg) {                         // 正的＝牙冠往近心倒
    const { mesial } = facing(readArch(it.arch), it.pos.toArray()), right = new THREE.Vector3(0, 0, it.up).cross(new THREE.Vector3(it.out[0], it.out[1], 0));
    it.tilt += right.x * mesial[0] + right.y * mesial[1] > 0 ? -deg : deg;
  }
  function flipTooth(it) {                              // 牙冠換一個方向，也換到另一顎（那一顎藏起來時不換，才不會消失）
    const other = it.arch === 'upper' ? 'lower' : 'upper';
    it.up = -it.up;
    it.tilt = -it.tilt;
    if (seen(other)) it.arch = other;
    drawTooth(it);
  }

  const REACH = { span: 2.5, tooth: THROUGH };          // 埋在模型表面下多少 mm 還點得到；其他裝置 1.5
  const over = e => {                                   // 滑鼠下面是哪個裝置
    const [x, y] = spot(e), el = X.gl.domElement, ray = new THREE.Raycaster();
    X.scene.updateMatrixWorld(true);
    ray.setFromCamera(new THREE.Vector2(x / el.clientWidth * 2 - 1, 1 - y / el.clientHeight * 2), X.camera);
    const list = items.filter(it => it.kind !== 'line' && it.node.visible), hits = ray.intersectObjects(list.map(it => it.node), true), at = raw(snapshot(), x, y);
    const wall = at ? V(at.p).applyMatrix4(X.rig.matrixWorld).z : -Infinity;
    const owner = o => { while (o.parent !== group) o = o.parent; return list.find(k => k.node === o); };
    const h = hits.find(k => k.point.z > wall - (REACH[owner(k.object).kind] || 1.5));        // 被模型擋住的不算
    if (!h) return null;
    const it = owner(h.object);
    if (it.kind === 'span') { const p = X.rig.worldToLocal(h.point.clone()); return { it, end: spanEnd(it, [p.x, p.y]) }; }
    if (it.kind === 'forsus' || it.kind === 'coil') return { it, end: gripEnd(it, X.rig.worldToLocal(h.point.clone())) };
    if (it.kind !== 'band') return { it };
    let end = h.object.userData.end;
    if (end === undefined) end = null;
    return { it, end };
  };

  // ---------- 畫面 ----------
  const CSS = `#msBar{position:absolute;left:50%;bottom:44px;transform:translateX(-50%);z-index:7;display:flex;flex-direction:column;align-items:center;gap:8px;width:max-content;max-width:calc(100% - 160px);user-select:none}
    #msBar.busy{opacity:.25;pointer-events:none}
    #msBar[hidden],#msBar [hidden]{display:none!important}
    #msBar .ms-row{display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:5px;padding:7px 10px;border-radius:12px;background:rgba(12,11,10,.82);border:1px solid rgba(217,189,124,.25)}
    #msInk{position:absolute;left:0;top:0;width:100%;height:100%;z-index:5;pointer-events:none}
    #msBar .draw-bar{position:static;transform:none;max-width:100%}
    #msBar .ms-group{display:flex;flex-wrap:wrap;justify-content:center;gap:4px;padding:3px;border-radius:10px;background:rgba(255,255,255,.045)}
    #btTool #msBar .ms-part{display:flex;flex-direction:column;align-items:center;gap:2px;width:60px;padding:5px 0;font-size:11.5px;line-height:1.2;white-space:normal;cursor:grab;touch-action:none}
    #msBar .ms-part svg,#msGhost svg{width:28px;height:28px;fill:#d5dbe2;stroke:#20262d;stroke-width:1;stroke-linejoin:round;pointer-events:none}
    #msBar .ms-sep{width:1px;height:22px;background:rgba(255,255,255,.2);margin:0 4px}#msBar .ms-tip{color:#cfc6b6;font-size:12px}
    #msGhost{position:fixed;z-index:9999;pointer-events:none;transform:translate(-50%,-50%) scale(1.5);opacity:.9}`;
  const svg = s => `<svg viewBox="0 0 24 24">${s}</svg>`;
  const all = { ...PARTS, band: BAND, ...SPANS, forsus: FORSUS, coil: COIL, ...TEETH };
  const GROUPS = [                                      // 圖示列的順序：同類型的放在一起
    ['bracket', 'coil', 'band', 'button', 'tad'],       // 矯正器、推拉牙齒的力量
    ['attach', 'turbo'],                                // 黏在牙齒上的樹脂
    ['tpa', 'nance', 'lha'],                            // 固定大臼齒
    ['mse', 'forsus'],                                  // 擴張上顎、下顎往前
    ['tooth_inc', 'tooth_can', 'tooth_pre', 'tooth_mol'],                                    // 半透明恆牙
    ['tooth_p_inc', 'tooth_p_can', 'tooth_p_mol'],      // 半透明乳牙
  ];
  const partButton = k => `<button class="ms-part" data-part="${k}" title="${all[k].tip}">${svg(all[k].icon)}<span>${all[k].name}</span></button>`;
  function mount(env) {
    X = env; group = new THREE.Group();
    const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
    bar = document.createElement('div'); bar.id = 'msBar';
    bar.innerHTML = `
      <div class="ms-row" data-for="part-sel"><span class="ms-tip" id="msName"></span><button data-do="left" title="逆時針轉">⟲</button><button data-do="right" title="順時針轉">⟳</button><button data-do="distal" title="牙冠往遠心倒 10 度">遠心傾</button><button data-do="mesial" title="牙冠往近心倒 10 度">近心傾</button><button data-do="flip" title="牙冠上下翻轉，換到另一顎">翻轉</button><button data-do="small" title="縮小">－</button><button data-do="big" title="放大">＋</button><button data-do="del">刪除</button></div>
      <div data-for="pen"></div>
      <div class="ms-row" data-for="part">${GROUPS.map(g => `<div class="ms-group">${g.map(partButton).join('')}</div>`).join('')}</div>
      <div class="ms-row"><button data-panel="pen">畫筆</button><button data-panel="part">裝置圖示</button><span class="ms-sep" data-for="part"></span><button data-do="undo" data-for="part">復原</button><button data-do="clear" data-for="part">全部清除</button><span class="ms-tip" id="msTip"></span></div>`;
    X.box.insertBefore(bar, X.box.lastElementChild);
    board = document.createElement('canvas'); board.id = 'msInk';
    X.box.insertBefore(board, bar);
    pen = DrawOverlay.create({ toImage: (x, y) => [x, y], scale: () => 1, redraw: paintInk });
    pen.style.color = '#ff5252';                        // 模型是米白色，一開始用紅色比較清楚
    $('[data-for=pen]').append(DrawOverlay.toolbar({
      style: pen.style,
      change: prop => { if (prop === 'mode') pen.cancel(); sync(); },
      undo: undoLine,
      clear: () => { pen.clear(); wipe(isLine); },
    }));
    bar.querySelectorAll('[data-panel]').forEach(b => { b.onclick = () => { pen.cancel(); mode = mode === b.dataset.panel ? '' : b.dataset.panel; if (mode !== 'part') sel = null; sync(); X.draw(); }; });
    bar.querySelectorAll('[data-do]').forEach(b => { b.onclick = () => act(b.dataset.do); });
    bar.querySelectorAll('[data-part]').forEach(b => b.addEventListener('pointerdown', e => fromPalette(e, b.dataset.part)));
    X.box.addEventListener('mousedown', down, true);    // 比模型工具先收到：畫線、拖裝置時模型不要跟著轉
    window.addEventListener('mousemove', move, true);
    window.addEventListener('mouseup', up, true);
    window.addEventListener('keydown', key, true);
    sync();
  }
  function sync() {
    if (sel && !items.includes(sel)) sel = null;
    bar.querySelectorAll('[data-panel]').forEach(b => b.classList.toggle('on', b.dataset.panel === mode));
    bar.querySelectorAll('[data-for=pen],[data-for=part]').forEach(b => { b.hidden = b.dataset.for !== mode; }); $('[data-for=part-sel]').hidden = !sel;
    const some = items.some(it => !isLine(it));
    bar.querySelectorAll('[data-do=undo],[data-do=clear]').forEach(b => { b.disabled = !some; b.style.opacity = some ? 1 : .45; });
    $('#msName').textContent = sel ? all[sel.type || 'band'].name : '';
    bar.querySelectorAll('[data-do=left],[data-do=right]').forEach(b => { b.hidden = !sel || !['part', 'tooth'].includes(sel.kind); });
    bar.querySelectorAll('[data-do=mesial],[data-do=distal],[data-do=flip]').forEach(b => { b.hidden = !sel || sel.kind !== 'tooth'; });
    $('#msTip').textContent = mode === 'pen' ? (pen.style.mode === 'angle' ? '角度：依序點第一邊、頂點、第二邊' : '在模型上拖曳＝畫線，在空白處拖曳＝轉動模型') : sel && sel.kind === 'span' ? '拖 band 或中間可以調整位置' : sel && (sel.kind === 'forsus' || sel.kind === 'coil') ? '拖兩端可以換接在哪一顆牙' : sel && sel.kind === 'tooth' ? '拖曳＝沿著畫面移動，可以移到模型外面' : mode === 'part' ? '把圖示拖到模型上' : '';
    X.gl.domElement.style.cursor = mode === 'pen' ? 'crosshair' : '';
  }
  // 畫筆和裝置各自復原、清除，不會互相影響
  const isPart = it => !isLine(it);
  function drop(it) {                                   // 從清單和畫面上一起拿掉
    const i = items.indexOf(it);
    if (i >= 0) items.splice(i, 1);
    if (sel === it) sel = null;
    if (drag && drag.it === it) drag = null;            // 正在拖的時候刪掉：不要再畫回來
    if (it.node) free(it.node);
    it.node = null;
  }
  function wipe(which) { items.filter(which).forEach(drop); sync(); X.draw(); }
  function undoLine() {
    if (pen.busy) { pen.undo(); return; }
    const last = items.filter(isLine).pop();
    if (last) { drop(last); sync(); X.draw(); }
  }
  function key(e) {                                     // 用掉這個按鍵就不讓模型工具再收到
    if (!live || !bar.getClientRects().length || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    if (!shortcut(e)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }
  function shortcut(e) {                                // 畫筆：Esc 放棄畫到一半的、Ctrl+Z；裝置：Delete、Ctrl+Z
    const undo = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z';
    if (mode === 'pen') {
      if (undo) undoLine();
      return undo || (e.key === 'Escape' && pen.cancel());
    }
    if (sel && (e.key === 'Delete' || e.key === 'Backspace')) {
      act('del');
      return true;
    }
    if (undo && mode === 'part') {
      act('undo');
      return true;
    }
    return false;
  }
  function redraw(it) {
    if (it.kind === 'part') place(it, it.at);
    if (it.kind === 'span') drawSpan(it);
    if (it.kind === 'forsus') drawForsus(it);
    if (it.kind === 'coil') drawCoil(it);
    if (it.kind === 'tooth') placeTooth(it);
  }
  const CHANGE = {                                      // 選取的裝置要怎麼變
    left: it => { it.turn += 15; },
    right: it => { it.turn -= 15; },
    mesial: it => tiltTooth(it, 10),
    distal: it => tiltTooth(it, -10),
    flip: flipTooth,
    big: it => { it.size = Math.min(3, it.size * 1.15); },
    small: it => { it.size = Math.max(.5, it.size / 1.15); },
  };
  function act(what) {
    if (what === 'undo') {
      const last = items.filter(isPart).pop();
      if (last) drop(last);
    } else if (what === 'clear') items.filter(isPart).forEach(drop);
    else if (what === 'del') {
      if (sel) drop(sel);
    } else if (sel && items.includes(sel)) {            // 只有變形才重畫；刪掉的不可以再畫，不然會留在畫面上
      CHANGE[what](sel);
      redraw(sel);
    }
    items.filter(b => b.kind === 'band').forEach(drawBand);
    sync(); X.draw();
  }
  function takeKeys() {                                 // 之後按的鍵（Delete、Ctrl+Z）要送到這裡，不是剛才點的輸入框或外面的分頁
    window.focus();
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  }
  function fromPalette(e, type) {                       // 從圖示列拖到模型上
    if (e.button) return;
    e.preventDefault(); e.stopPropagation();
    takeKeys();
    const ghost = document.createElement('div'), b = e.currentTarget;
    ghost.id = 'msGhost'; ghost.innerHTML = svg(all[type].icon); document.body.append(ghost);
    const follow = ev => { ghost.style.left = ev.clientX + 'px'; ghost.style.top = ev.clientY + 'px'; };
    const land = ev => {
      b.removeEventListener('pointermove', follow); b.removeEventListener('pointerup', land); b.removeEventListener('pointercancel', land); ghost.remove();
      if (ev.type === 'pointercancel' || document.elementFromPoint(ev.clientX, ev.clientY) !== X.gl.domElement) return;
      if (SPANS[type]) {                                // 會自動裝到大臼齒上，放在畫面哪裡都可以
        const it = addSpan(type);
        if (!it) { $('#msTip').textContent = SPANS[type].arch === 'upper' ? '這個裝置要裝在上顎，請先顯示上顎' : '這個裝置要裝在下顎，請先顯示下顎'; return; }
        sel = it; sync(); X.draw(); return;
      }
      if (type === 'forsus') {
        const it = addForsus();
        if (!it) { $('#msTip').textContent = '這個裝置連接上下顎，請先按「上下顎都看」'; return; }
        sel = it; sync(); X.draw(); return;
      }
      const xy = spot(ev), at = pick(xy);
      if (!at) { $('#msTip').textContent = '要放在模型上面'; return; }
      if (type === 'coil') {
        const it = addCoil(at);
        if (!it) { $('#msTip').textContent = '這裡找不到兩顆牙，請換一個位置'; return; }
        sel = it; sync(); X.draw(); return;
      }
      sel = type === 'band' ? addBand(at, xy) : TEETH[type] ? addTooth(type, at) : addPart(type, at);
      sync(); X.draw();
    };
    b.setPointerCapture(e.pointerId); follow(e);
    b.addEventListener('pointermove', follow); b.addEventListener('pointerup', land); b.addEventListener('pointercancel', land);
  }
  function down(e) {
    if (!live || e.target !== X.gl.domElement) return;
    if (mode === 'pen' && e.button === 2) pen.down(...spot(e), 2);                             // 右鍵：放棄畫到一半的
    if (e.button) return;
    const xy = spot(e);
    if (mode === 'pen') {
      if (!pen.busy && !pick(xy)) return;               // 空白處：照原本的方式轉動模型
      e.stopPropagation(); e.preventDefault();
      takeKeys();
      drag = { pen: true }; penView = viewKey(); pen.down(...xy);
      return;
    }
    const h = over(e), old = sel;
    sel = h ? h.it : null;
    if (h) {
      e.stopPropagation(); e.preventDefault();
      takeKeys();
      drag = { it: h.it, end: h.end, xy };
      if (mode !== 'part') mode = 'part';
    }
    if (h || old) { sync(); X.draw(); }
  }
  function move(e) {
    if (live && mode === 'pen' && pen.busy) pen.move(...spot(e));                              // 角度還沒點完時，線跟著滑鼠走
    if (!drag) return;
    e.stopPropagation();
    if (drag.pen) return;
    const xy = spot(e), d = Math.hypot(xy[0] - drag.xy[0], xy[1] - drag.xy[1]);
    if (!drag.moved && d < 3) return;
    drag.moved = true;
    bar.classList.add('busy');                          // 拖曳時工具列變淡，後面的模型才看得到
    if (drag.it.kind === 'tooth') {                     // 不貼著牙面，移到模型外面也可以
      moveTooth(drag.it, xy[0] - drag.xy[0], xy[1] - drag.xy[1]);
      drag.xy = xy;
      soon();
      return;
    }
    const at = pick(xy);
    if (!at) return;
    if (drag.it.kind === 'part') place(drag.it, at);
    else if (drag.it.kind === 'span') { if (at.arch === drag.it.arch) { drag.it.ends[drag.end] = at.p.slice(0, 2); drawSpan(drag.it); } }
    else if (drag.it.kind === 'forsus') moveForsus(drag.it, drag.end, at);
    else if (drag.it.kind === 'coil') moveCoil(drag.it, drag.end, at);
    else if (drag.end !== null) moveEnd(drag.it, drag.end, at);
    soon();
  }
  let wait = 0;
  function soon() { if (!wait) wait = requestAnimationFrame(() => { wait = 0; X.draw(); }); }
  function up(e) {
    bar.classList.remove('busy');
    if (!drag) return;
    e.stopPropagation();
    const d = drag; drag = null;
    if (d.pen) { pen.up(...spot(e)); finishPen(); return; }
    sync(); X.draw();
  }
  function update(on) {                                 // 每次重畫前：換到別的功能時收起來；藏起來的那一顎，上面的東西也藏起來
    if (!bar) return;
    live = on; bar.hidden = !on;
    if (!on) pen.cancel();
    if (!on) { if (group.parent) group.parent.remove(group); X.gl.domElement.style.cursor = ''; return; }
    if (group.parent !== X.rig) X.rig.add(group);
    if (mode === 'pen') X.gl.domElement.style.cursor = 'crosshair';
    if (pen.busy && penView !== viewKey()) pen.cancel();                                       // 畫到一半轉了模型或縮放：重新點
    paintInk();
    const cam = eye();
    items.forEach(it => {
      if (!it.node) return;
      if (it.edge) it.edge.value.setHex(it === sel ? CHOSEN : TEETH[it.type].look.edge);
      it.node.visible = it.kind === 'band' ? it.ends.every(x => seen(archOf(x))) : it.kind === 'forsus' ? seen('upper') && seen('lower') : seen(it.arch);
      it.node.traverse(o => {
        if (o.userData.rim) o.material.color.setHex(it === sel ? 0xffd34d : 0x20262d);
        if (o.userData.face) o.visible = o.userData.face.dot(cam) > .1;
      });
    });
  }
  function reset() {                                    // 換成另一組模型：畫筆、裝置全部清掉（model_view 用）
    pen.clear();
    sel = null;
    drag = null;
    items.slice().forEach(drop);
    ['upper', 'lower'].forEach(a => { delete ground[a]; });
    map = null;
    sync();
  }
  // pen：矯正報告的 tools_host.js 用（那裡會先攔下按鍵和觸控）
  window.ModelShow = { mount, update, items, reset, pen: { key, abort: () => pen && pen.abort() } };
})();
