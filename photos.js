/* 照片檢視：分成口外、口內、X 光三類，一次看一類；點照片放大，可以縮放、兩張並排、調亮度、用筆畫重點。 */
(function () {
  // [分類, 排版, [照片, 名稱, 在口內排版裡的位置]]
  const GROUPS = [
    ['口外', 'face', [['f1', '正面'], ['f2', '微笑'], ['f3', '斜側 45°'], ['f4', '側面']]],
    ['口內', 'oral', [['u_occ', '上顎咬合面', 'u'], ['b_r', '右側咬合', 'r'], ['io_f', '正面咬合', 'f'], ['b_l', '左側咬合', 'l'], ['l_occ', '下顎咬合面', 'd']]],
    ['X 光', 'xray', [['xray_pano', '環口 X 光'], ['xray_ceph', '側顱 X 光'], ['xray_hand', '手腕 X 光']]],
  ];
  const LABEL = Object.fromEntries(GROUPS.flatMap(g => g[2]));
  const el = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props || {}); e.append(...kids); return e; };

  // 一個可以縮放的畫面
  class Pane {
    constructor(onActive) {
      this.cv = el('canvas'); this.cap = el('span', { className: 'cap' });
      this.box = el('div', { className: 'pane' }, this.cv, this.cap);
      this.img = null; this.key = ''; this.v = { s: 1, x: 0, y: 0 }; this.fitScale = 1;
      this.bri = 100; this.con = 100; this.strokes = {}; this.touch = new Map(); this.pen = false;
      this.box.addEventListener('pointerdown', () => onActive(this), true);
      this.cv.addEventListener('pointerdown', e => this.down(e));
      this.cv.addEventListener('pointermove', e => this.move(e));
      ['pointerup', 'pointercancel'].forEach(t => this.cv.addEventListener(t, e => this.up(e)));
      this.cv.addEventListener('wheel', e => {
        e.preventDefault();
        const d = Math.max(-60, Math.min(60, e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY));
        this.zoom(e.offsetX, e.offsetY, Math.exp(-d * 0.0025));
      }, { passive: false });
      this.cv.addEventListener('dblclick', () => { if (!this.pen) this.fit(); });
      this.ro = new ResizeObserver(() => this.fit());
      this.ro.observe(this.box);
    }
    show(key, src) {
      this.key = key; this.cap.textContent = LABEL[key] || key;
      this.cv.setAttribute('role', 'img'); this.cv.setAttribute('aria-label', LABEL[key] || key);
      const im = new Image();
      im.onload = () => { if (this.key === key) { this.img = im; this.fit(); } };
      im.src = src;
    }
    fit() {
      const r = this.box.getBoundingClientRect(), k = window.devicePixelRatio || 1;
      if (!r.width) return;
      this.cv.width = Math.round(r.width * k); this.cv.height = Math.round(r.height * k);
      if (this.img) {
        const s = Math.min(r.width / this.img.naturalWidth, r.height / this.img.naturalHeight);
        this.fitScale = s;
        this.v = { s, x: (r.width - this.img.naturalWidth * s) / 2, y: (r.height - this.img.naturalHeight * s) / 2 };
      }
      this.draw();
    }
    zoom(px, py, f) {
      const s = Math.max(this.fitScale * 0.8, Math.min(this.fitScale * 20, this.v.s * f)), k = s / this.v.s;
      this.v = { s, x: px - (px - this.v.x) * k, y: py - (py - this.v.y) * k };
      this.draw();
    }
    at(e) { return [(e.offsetX - this.v.x) / this.v.s, (e.offsetY - this.v.y) / this.v.s]; }
    down(e) {
      if (!this.img) return;
      this.cv.setPointerCapture(e.pointerId);
      this.touch.set(e.pointerId, [e.offsetX, e.offsetY]);
      if (this.pen && this.touch.size === 1) {
        this.line = { w: 4 / this.v.s, p: [this.at(e)] };
        (this.strokes[this.key] = this.strokes[this.key] || []).push(this.line);
      } else if (this.line) { this.strokes[this.key].pop(); this.line = null; this.draw(); }   // 第二根手指＝要縮放，不是畫線
    }
    move(e) {
      const old = this.touch.get(e.pointerId);
      if (!old) return;
      const now = [e.offsetX, e.offsetY];
      if (this.line) { this.line.p.push(this.at(e)); this.touch.set(e.pointerId, now); this.draw(); return; }
      if (this.touch.size === 2) {
        const other = [...this.touch].find(([id]) => id !== e.pointerId)[1];
        const d0 = Math.hypot(old[0] - other[0], old[1] - other[1]), d1 = Math.hypot(now[0] - other[0], now[1] - other[1]);
        this.touch.set(e.pointerId, now);
        this.v.x += (now[0] - old[0]) / 2; this.v.y += (now[1] - old[1]) / 2;
        if (d0 > 5) this.zoom((now[0] + other[0]) / 2, (now[1] + other[1]) / 2, d1 / d0);
        return;
      }
      this.v.x += now[0] - old[0]; this.v.y += now[1] - old[1];
      this.touch.set(e.pointerId, now); this.draw();
    }
    up(e) { this.touch.delete(e.pointerId); this.line = null; }
    draw() {
      const c = this.cv.getContext('2d'), k = window.devicePixelRatio || 1;
      c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#000'; c.fillRect(0, 0, this.cv.width, this.cv.height);
      if (!this.img) return;
      c.setTransform(this.v.s * k, 0, 0, this.v.s * k, this.v.x * k, this.v.y * k);
      c.filter = `brightness(${this.bri}%) contrast(${this.con}%)`; c.drawImage(this.img, 0, 0); c.filter = 'none';
      c.lineCap = c.lineJoin = 'round'; c.strokeStyle = '#ffd400';
      (this.strokes[this.key] || []).forEach(l => {
        c.lineWidth = l.w; c.beginPath(); c.moveTo(...l.p[0]);
        l.p.forEach(p => c.lineTo(...p)); c.stroke();
      });
    }
    destroy() { this.ro.disconnect(); this.img = null; }
  }

  let host, images = {}, cat = 0, cats, view, panes = [], act = null, stage = null, ui = {};
  const inCat = i => GROUPS[i][2].filter(([k]) => images[k]);

  function mount(node, imgs) {
    unmount(); host = node; images = imgs;
    const have = GROUPS.map((g, i) => i).filter(i => inCat(i).length);
    view = el('div', { id: 'view' });
    if (!have.length) { host.append(el('p', { textContent: '這份檔案沒有照片。', style: 'margin:auto' })); return; }
    cats = el('nav', { id: 'cats' }, ...have.map(i => { const b = el('button', { textContent: GROUPS[i][0], onclick: () => pick(i) }); b.dataset.i = i; return b; }));
    host.append(cats, view);
    pick(have[0]);
  }
  function unmount() { closeStage(); if (host) host.replaceChildren(); images = {}; }

  function pick(i) {                                 // 換分類：放大中就換下面那排縮圖，並排時才能比不同類的照片
    cat = i;
    cats.querySelectorAll('button').forEach(b => { b.classList.toggle('on', +b.dataset.i === i); b.setAttribute('aria-pressed', +b.dataset.i === i); });
    if (stage) { strip(); show(inCat(cat)[0][0]); } else sheet();
  }
  function sheet() {
    const items = inCat(cat), cls = GROUPS[cat][1];
    view.replaceChildren(el('div', { className: `sheet ${cls} n${items.length}` }, ...items.map(([k, name, area]) => {
      const b = el('button', { title: '放大', onclick: () => open(k) }, el('img', { src: images[k], alt: '' }), el('span', { textContent: name }));
      if (area) b.style.gridArea = area;
      return b;
    })));
  }

  function open(key) {
    const light = el('div', { className: 'light', hidden: true });
    ui = {
      strip: el('div', { className: 'strip' }), panes: el('div', { className: 'panes' }),
      two: el('button', { textContent: '並排', title: '兩張並排比較', onclick: toggleTwo }),
      pen: el('button', { textContent: '畫筆', onclick: () => setPen(!act.pen) }),
      wipe: el('button', { textContent: '擦掉', title: '擦掉這張照片上畫的線', onclick: () => { delete act.strokes[act.key]; act.draw(); } }),
      more: el('button', { textContent: '亮度', onclick: () => { light.hidden = !light.hidden; ui.more.classList.toggle('on', !light.hidden); } }),
      bri: el('input', { type: 'range', min: 40, max: 200, value: 100, oninput: () => { act.bri = +ui.bri.value; act.draw(); } }),
      con: el('input', { type: 'range', min: 40, max: 250, value: 100, oninput: () => { act.con = +ui.con.value; act.draw(); } }),
    };
    light.append(el('label', {}, '亮度', ui.bri), el('label', {}, '對比', ui.con),
      el('button', { textContent: '還原', onclick: () => { act.bri = act.con = 100; sync(); act.draw(); } }));
    const turn = (cls, t, name, d) => { const b = el('button', { className: 'turn ' + cls, textContent: t, title: name, onclick: () => step(d) }); b.setAttribute('aria-label', name); return b; };
    ui.panes.append(turn('prev', '‹', '上一張', -1), turn('next', '›', '下一張', 1), light);
    stage = el('div', { id: 'stage' }, ui.panes, el('div', { className: 'foot' },
      el('button', { textContent: '回總覽', onclick: () => { closeStage(); sheet(); } }), ui.strip, ui.two, ui.pen, ui.wipe, ui.more));
    view.replaceChildren(stage);
    addPane(); strip(); show(key);
  }
  function strip() {
    ui.strip.replaceChildren(...inCat(cat).map(([k, name]) => {
      const b = el('button', { title: name, onclick: () => show(k) }, el('img', { src: images[k], alt: name }));
      b.dataset.k = k; return b;
    }));
  }
  function addPane() { const p = new Pane(setAct); panes.push(p); ui.panes.append(p.box); act = p; return p; }
  function setAct(p) {
    if (act === p) return;
    act = p;
    const i = GROUPS.findIndex(g => g[2].some(([k]) => k === p.key));   // 點另一張時，分類和縮圖跟著換
    if (i !== cat) { cat = i; cats.querySelectorAll('button').forEach(b => b.classList.toggle('on', +b.dataset.i === i)); strip(); }
    sync();
  }
  function sync() {
    panes.forEach(p => p.box.classList.toggle('act', panes.length > 1 && p === act));
    ui.bri.value = act.bri; ui.con.value = act.con; ui.wipe.hidden = !act.pen;
    ui.two.classList.toggle('on', panes.length > 1); ui.pen.classList.toggle('on', act.pen);
    ui.strip.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.k === act.key));
  }
  function show(k) { act.show(k, images[k]); sync(); }
  function step(d) { const a = inCat(cat).map(x => x[0]); show(a[(a.indexOf(act.key) + d + a.length) % a.length]); }
  function setPen(on) { panes.forEach(p => { p.pen = on; p.box.classList.toggle('pen', on); }); sync(); }
  function toggleTwo() {
    if (panes.length > 1) { const p = panes.find(x => x !== act); p.destroy(); p.box.remove(); panes = [act]; sync(); return; }
    const a = inCat(cat).map(x => x[0]), k = a[(a.indexOf(act.key) + 1) % a.length], pen = act.pen;
    addPane(); setPen(pen); show(k);
  }
  function closeStage() { panes.forEach(p => p.destroy()); panes = []; act = null; if (stage) stage.remove(); stage = null; }

  window.addEventListener('keydown', e => {
    if (!stage || host.hidden || /INPUT|SELECT/.test(e.target.tagName) || document.querySelector('dialog[open]')) return;
    if (e.key === 'ArrowLeft') step(-1); else if (e.key === 'ArrowRight') step(1); else if (e.key === 'Escape') { closeStage(); sheet(); }
  });
  window.PhotoViewer = { mount, unmount, open };
})();
