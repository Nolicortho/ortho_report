/* 照片檢視：分成口外、口內、X 光三類，一次看一類；點照片放大，可以縮放、兩張並排、調亮度、用筆畫重點。 */
(function () {
  // [分類, 排版, [照片, 名稱, 在口內排版裡的位置]]；名稱都是 [英文, 中文]
  const GROUPS = [
    [['Extraoral', '口外'], 'face', [['f1', ['Frontal', '正面']], ['f2', ['Smile', '微笑']], ['f3', ['Oblique 45°', '斜側 45°']], ['f4', ['Profile', '側面']]]],
    [['Intraoral', '口內'], 'oral', [['u_occ', ['Upper Occlusal', '上顎咬合面'], 'u'], ['b_r', ['Right Buccal', '右側咬合'], 'r'], ['io_f', ['Frontal Occlusion', '正面咬合'], 'f'],
      ['b_l', ['Left Buccal', '左側咬合'], 'l'], ['l_occ', ['Lower Occlusal', '下顎咬合面'], 'd']]],
    [['Radiographs', 'X 光'], 'xray', [['xray_pano', ['Panoramic', '環口 X 光']], ['xray_ceph', ['Lateral Ceph', '側顱 X 光']], ['xray_hand', ['Hand-Wrist', '手腕 X 光']]]],
  ];
  const LABEL = Object.fromEntries(GROUPS.flatMap(g => g[2]));
  let pen = null;                                    // 目前的筆 { mode, color, width }；並排時兩張共用。畫筆本身在 shared/draw_overlay.js
  const el = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props || {}); e.append(...kids); return e; };
  // 有中英文的元素：name＝顯示的字，tip＝滑鼠停留的說明
  const two = (tag, props, name, tip) => { const e = el(tag, props); if (name) I18N.set(e, name); if (tip) { I18N.set(e, tip, 'title'); if (!name) I18N.set(e, tip, 'aria-label'); } return e; };

  // 一個可以縮放的畫面
  class Pane {
    constructor(onActive) {
      this.cv = el('canvas'); this.cap = el('span', { className: 'cap' });
      this.box = el('div', { className: 'pane' }, this.cv, this.cap);
      this.img = null; this.key = ''; this.v = { s: 1, x: 0, y: 0 }; this.fitScale = 1;
      this.bri = 100; this.con = 100; this.strokes = {}; this.touch = new Map(); this.pen = false;
      this.ink = DrawOverlay.create({
        style: pen,
        toImage: (x, y) => [(x - this.v.x) / this.v.s, (y - this.v.y) / this.v.s],
        scale: () => this.v.s,
        redraw: () => this.draw(),
      });
      this.box.addEventListener('pointerdown', () => onActive(this), true);
      this.cv.addEventListener('pointerdown', e => this.down(e));
      this.cv.addEventListener('pointermove', e => this.move(e));
      ['pointerup', 'pointercancel'].forEach(t => this.cv.addEventListener(t, e => this.up(e)));
      this.cv.addEventListener('wheel', e => {
        e.preventDefault();
        const d = Math.max(-60, Math.min(60, e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY));
        this.zoom(e.offsetX, e.offsetY, Math.exp(-d * 0.0025));
      }, { passive: false });
      this.cv.addEventListener('contextmenu', e => { if (this.pen) e.preventDefault(); });
      this.cv.addEventListener('dblclick', () => { if (!this.pen) this.fit(); });
      this.ro = new ResizeObserver(() => this.resize());
      this.ro.observe(this.box);
    }
    show(key, src) {
      this.key = key; I18N.set(this.cap, LABEL[key]);
      this.strokes[key] = this.strokes[key] || [];
      this.ink.strokes = this.strokes[key];            // 每張照片有自己的筆畫
      this.cv.setAttribute('role', 'img'); I18N.set(this.cv, LABEL[key], 'aria-label');
      const im = new Image();
      im.onload = () => { if (this.key === key) { this.img = im; this.fit(); } };
      im.src = src;
    }
    resize() {                                       // 畫面大小變了（例如右側資料打開）：放大中就保持放大，沒放大就重新放滿
      const w = this.w, h = this.h, v = this.v, zoomed = this.img && w && Math.abs(v.s - this.fitScale) > this.fitScale * 0.01;
      this.fit();
      if (zoomed && this.w) { this.v = { s: v.s, x: v.x + (this.w - w) / 2, y: v.y + (this.h - h) / 2 }; this.draw(); }
    }
    fit() {
      const r = this.box.getBoundingClientRect(), k = window.devicePixelRatio || 1;
      if (!r.width) return;
      this.w = r.width; this.h = r.height;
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
    down(e) {
      if (!this.img) return;
      this.cv.setPointerCapture(e.pointerId);
      this.touch.set(e.pointerId, [e.offsetX, e.offsetY]);
      if (this.pen && this.touch.size === 1) this.ink.down(e.offsetX, e.offsetY, e.button);
      else if (this.pen) {                             // 第二根手指＝要縮放，不是畫線
        this.ink.abort();
        this.pinched = true;
      }
    }
    move(e) {
      const old = this.touch.get(e.pointerId), now = [e.offsetX, e.offsetY];
      if (this.pen && this.touch.size < 2 && !this.pinched) {
        if (old) this.touch.set(e.pointerId, now);
        this.ink.move(...now);                         // 沒按著也要送：角度會跟著滑鼠預覽
        return;
      }
      if (!old) return;
      if (this.touch.size === 2) {
        this.pinched = true;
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
    up(e) {
      if (!this.touch.delete(e.pointerId)) return;
      if (this.pen && !this.pinched) {
        if (e.type === 'pointercancel') this.ink.abort();
        else this.ink.up(e.offsetX, e.offsetY);
      }
      if (!this.touch.size) this.pinched = false;
    }
    draw() {
      const c = this.cv.getContext('2d'), k = window.devicePixelRatio || 1;
      c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#000'; c.fillRect(0, 0, this.cv.width, this.cv.height);
      if (!this.img) return;
      c.setTransform(this.v.s * k, 0, 0, this.v.s * k, this.v.x * k, this.v.y * k);
      c.filter = `brightness(${this.bri}%) contrast(${this.con}%)`; c.drawImage(this.img, 0, 0); c.filter = 'none';
      this.ink.draw(c);
    }
    undo() { this.ink.undo(); }
    wipe() { this.ink.clear(); }
    destroy() { this.ro.disconnect(); this.img = null; }
  }

  let host, images = {}, cat = 0, cats, view, panes = [], act = null, stage = null, ui = {}, infoOn = true;
  const inCat = i => GROUPS[i][2].filter(([k]) => images[k]);

  function mount(node, data) {
    unmount(); host = node; images = data.images; XrayInfo.use(data);
    const have = GROUPS.map((g, i) => i).filter(i => inCat(i).length);
    view = el('div', { id: 'view' });
    if (!have.length) { host.append(two('p', { style: 'margin:auto' }, ['This file has no photos.', '這份檔案沒有照片。'])); return; }
    cats = el('nav', { id: 'cats' }, ...have.map(i => { const b = two('button', { onclick: () => pick(i) }, GROUPS[i][0]); b.dataset.i = i; return b; }));
    host.append(cats, view);
    pick(have[0]);
  }
  function unmount() { closeStage(); if (host) host.replaceChildren(); images = {}; XrayInfo.use(null); }

  function markCat() { cats.querySelectorAll('button').forEach(b => { b.classList.toggle('on', +b.dataset.i === cat); b.setAttribute('aria-pressed', +b.dataset.i === cat); }); }
  function pick(i) {                                 // 換分類：放大中就換下面那排縮圖，並排時才能比不同類的照片
    cat = i; markCat();
    if (stage) { strip(); show(inCat(cat)[0][0]); } else sheet();
  }
  function sheet() {
    const items = inCat(cat), cls = GROUPS[cat][1];
    view.replaceChildren(el('div', { className: `sheet ${cls} n${items.length}` }, ...items.map(([k, name, area]) => {
      const b = two('button', { onclick: () => open(k) }, null, ['Enlarge', '放大']), img = el('img', { src: images[k], alt: '' });
      b.removeAttribute('aria-label');
      b.append(cls === 'oral' ? el('span', { className: 'ph' }, img) : img, two('span', {}, name));
      const tags = XrayInfo.badges(k);
      if (tags.length) b.append(el('span', { className: 'badges' }, ...tags.map(t => two('span', {}, t))));
      if (area) b.style.gridArea = area;
      return b;
    })));
  }

  function open(key) {
    pen = pen || DrawOverlay.defaults();
    const light = el('div', { className: 'light', hidden: true }), button = (name, onclick, tip) => two('button', { onclick }, name, tip);
    const range = (max, prop) => el('input', { type: 'range', min: 40, max, value: 100, oninput: e => { act[prop] = +e.target.value; act.draw(); } });
    ui = {
      strip: el('div', { className: 'strip' }), panes: el('div', { className: 'panes' }), side: el('aside', { hidden: true }), penbar: penBar(),
      info: button(['Annotations', '診斷標記'], () => { infoOn = !infoOn; sync(); }),
      two: button(['Compare', '並排'], toggleTwo, ['Compare two photos', '兩張並排比較']),
      pen: button(['Draw', '畫筆'], () => setPen(!act.pen)),
      more: button(['Adjust', '亮度'], () => { light.hidden = !light.hidden; ui.more.classList.toggle('on', !light.hidden); }, ['Brightness and contrast', '亮度和對比']),
      bri: range(200, 'bri'), con: range(250, 'con'),
    };
    light.append(el('label', {}, two('span', {}, ['Brightness', '亮度']), ui.bri), el('label', {}, two('span', {}, ['Contrast', '對比']), ui.con),
      button(['Reset', '還原'], () => { act.bri = act.con = 100; sync(); act.draw(); }));
    const turn = (cls, t, name, d) => { const b = two('button', { className: 'turn ' + cls, onclick: () => step(d) }, null, name); b.textContent = t; return b; };
    ui.panes.append(turn('prev', '‹', ['Previous', '上一張'], -1), turn('next', '›', ['Next', '下一張'], 1), ui.penbar, light);
    stage = el('div', { id: 'stage' }, el('div', { className: 'body' }, ui.panes, ui.side), el('div', { className: 'foot' },
      button(['Back', '回總覽'], () => { closeStage(); sheet(); }), ui.strip, ui.info, ui.two, ui.pen, ui.more));
    view.replaceChildren(stage);
    addPane(); strip(); show(key);
  }
  function penBar() {                                // 模式｜顏色｜粗細｜復原、清除（共用工具列）
    const bar = DrawOverlay.toolbar({
      style: pen,
      change: prop => {
        if (prop === 'mode') panes.forEach(p => p.ink.cancel());
      },
      undo: () => act.undo(),
      clear: () => act.wipe(),
      label: (b, name) => {
        I18N.set(b, name, 'title');
        I18N.set(b, name, 'aria-label');
      },
    });
    bar.hidden = true;
    return bar;
  }
  function strip() {
    ui.strip.replaceChildren(...inCat(cat).map(([k, name]) => {
      const b = two('button', { onclick: () => show(k) }, null, name);
      b.append(el('img', { src: images[k], alt: '' })); b.dataset.k = k; return b;
    }));
  }
  function addPane() { const p = new Pane(setAct); panes.push(p); ui.panes.append(p.box); act = p; return p; }
  function setAct(p) {
    if (act === p) return;
    act = p;
    const i = GROUPS.findIndex(g => g[2].some(([k]) => k === p.key));   // 點另一張時，分類和縮圖跟著換
    if (i >= 0 && i !== cat) { cat = i; markCat(); strip(); }
    sync();
  }
  function sync() {
    panes.forEach(p => p.box.classList.toggle('act', panes.length > 1 && p === act));
    ui.bri.value = act.bri; ui.con.value = act.con;
    ui.penbar.hidden = !act.pen; ui.panes.classList.toggle('drawing', act.pen);
    ui.two.classList.toggle('on', panes.length > 1); ui.pen.classList.toggle('on', act.pen);
    ui.strip.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.k === act.key));
    const cur = ui.strip.querySelector('button.on');
    if (cur) cur.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    const info = XrayInfo.get(act.key);              // X 光有診斷資料才有側欄和切換鈕
    ui.info.hidden = !info; ui.side.hidden = !(info && infoOn); ui.info.classList.toggle('on', infoOn);
    if (info) I18N.set(ui.info, info.name);
    if (info && ui.side.dataset.k !== act.key) { ui.side.dataset.k = act.key; ui.side.replaceChildren(info.panel()); ui.side.scrollTop = 0; }
  }
  function show(k) { act.show(k, images[k]); sync(); }
  function step(d) { const a = inCat(cat).map(x => x[0]); if (!a.length) return; show(a[(a.indexOf(act.key) + d + a.length) % a.length]); }
  function setPen(on) {
    panes.forEach(p => {
      p.pen = on;
      p.ink.cancel();
      p.box.classList.toggle('pen', on);
    });
    sync();
  }
  function toggleTwo() {
    if (panes.length > 1) { const p = panes.find(x => x !== act); p.destroy(); p.box.remove(); panes = [act]; sync(); return; }
    const a = inCat(cat).map(x => x[0]), on = act.pen;
    if (!a.length) return;
    const k = a[(a.indexOf(act.key) + 1) % a.length];
    addPane(); setPen(on); show(k);
  }
  function closeStage() { panes.forEach(p => p.destroy()); panes = []; act = null; if (stage) stage.remove(); stage = null; }

  window.addEventListener('keydown', e => {
    if (!stage || host.hidden || /INPUT|SELECT/.test(e.target.tagName) || document.querySelector('dialog[open]')) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { if (act.pen) { e.preventDefault(); act.undo(); } return; }
    if (e.key === 'Escape' && panes.filter(p => p.ink.cancel()).length) return;      // 角度點到一半：先放棄這個角度
    if (e.key === 'ArrowLeft') step(-1); else if (e.key === 'ArrowRight') step(1); else if (e.key === 'Escape') { closeStage(); sheet(); }
  });
  window.PhotoViewer = { mount, unmount, open };
})();
