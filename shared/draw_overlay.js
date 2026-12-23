/* 共用畫筆：手繪、直線、箭頭、角度。
   正本在 ortho_suite/suite/web/shared/，用 update_modules.bat 帶到矯正報告的 shared/。
   現在用在：側貌模擬（sim_tool）、模型檢視（model_show）、矯正報告的照片檢視（photos.js）。

   ・每一筆都存成向量資料，用「照片上的位置」記錄，縮放、平移、匯出時都會跟著照片。
     strokes = [{ type, color, width, px, pts }]
       type   free｜line｜arrow｜angle
       width  線的粗細（照片上的長度）
       px     畫的時候，畫面上 1 像素等於照片上多長（角度的字、弧線用它決定大小）
       pts    [[x, y], …]；angle 是 [第一邊, 頂點, 第二邊]
   ・用法：
       const pen = DrawOverlay.create({ toImage, scale, redraw });
       const bar = DrawOverlay.toolbar({ style: pen.style, change, undo, clear });
       滑鼠事件交給 pen.down／move／up，畫面重畫時呼叫 pen.draw(ctx, 1 / 縮放)。 */
(function () {
  // 名稱都是 [English, 中文]，預設顯示中文；矯正報告用 label 換成雙語
  const MODES = [
    [
      'free',
      ['Freehand', '手繪'],
      '<path d="M3.5 17.5c3-8 6-11 7.5-9.5s-3 7-1 8 4-5 6-4.5 0 4 4.5 3"/>',
    ],
    [
      'line',
      ['Straight line', '直線'],
      '<path d="M5 19 19 5"/><circle cx="5" cy="19" r="1.6"/><circle cx="19" cy="5" r="1.6"/>',
    ],
    [
      'arrow',
      ['Arrow', '箭頭'],
      '<path d="M4.5 19.5 15 9"/><path class="fill" d="M20 4 17.6 12.4 11.6 6.4Z"/>',
    ],
    [
      'angle',
      ['Angle: click side, corner, side', '角度：依序點第一邊、頂點、第二邊'],
      '<path d="M18 5 5 19h15"/><path d="M10.2 13.4a8 8 0 0 1 2.7 5.6"/>',
    ],
  ];
  const COLORS = [
    ['#d9bd7c', ['Champagne gold', '香檳金']],
    ['#ffffff', ['White', '白色']],
    ['#ff5252', ['Red', '紅色']],
    ['#2dd4bf', ['Teal', '青綠色']],
    ['#fb923c', ['Orange', '橘色']],
  ];
  const WIDTHS = [
    [2, ['Fine', '細筆']],
    [4, ['Medium', '中筆']],
    [8, ['Thick', '粗筆']],
  ];
  const UNDO = '<path d="M8.5 5 4 9.5 8.5 14"/><path d="M4.5 9.5H14a5.5 5.5 0 0 1 0 11h-3"/>';
  const CLEAR = '<path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13"/><path d="M10.2 11v5.5M13.8 11v5.5"/>';
  const EDGE = 'rgba(12,11,10,.45)';                  // 每條線下面的深色細邊：在皮膚、牙齒上也看得清楚

  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const defaults = () => ({ mode: MODES[0][0], color: COLORS[0][0], width: WIDTHS[1][0] });

  function degrees(pts) {                             // 頂點的夾角，0～180
    const [a, v, b] = pts;
    const p = Math.atan2(a[1] - v[1], a[0] - v[0]);
    const q = Math.atan2(b[1] - v[1], b[0] - v[0]);
    let turn = q - p;
    while (turn > Math.PI) turn -= 2 * Math.PI;
    while (turn < -Math.PI) turn += 2 * Math.PI;
    return { from: p, turn, value: Math.abs(turn) * 180 / Math.PI };
  }

  // ---------- 畫一筆 ----------
  function trace(c, pts) {                            // 手繪：經過每兩點的中間，線會比較圓
    c.beginPath();
    c.moveTo(...pts[0]);
    for (let i = 1; i < pts.length - 1; i++) {
      const next = [(pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2];
      c.quadraticCurveTo(...pts[i], ...next);
    }
    c.lineTo(...pts[pts.length - 1]);
  }
  function segment(c, a, b) {
    c.beginPath();
    c.moveTo(...a);
    c.lineTo(...b);
  }
  function ink(c, s, path) {                          // 先畫深色細邊，再畫線
    c.strokeStyle = EDGE;
    c.lineWidth = s.width + 1.6 * s.px;
    path();
    c.stroke();
    c.strokeStyle = s.color;
    c.lineWidth = s.width;
    path();
    c.stroke();
  }
  function arrow(c, s) {
    const [a, b] = s.pts;
    const length = dist(a, b);
    if (!length) return;
    const head = Math.min(Math.max(s.width * 4, 14 * s.px), length * .6);
    const half = head * .42;
    const u = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
    const neck = [b[0] - u[0] * head, b[1] - u[1] * head];
    const end = [b[0] - u[0] * head * .8, b[1] - u[1] * head * .8];
    const tip = () => {
      c.beginPath();
      c.moveTo(...b);
      c.lineTo(neck[0] - u[1] * half, neck[1] + u[0] * half);
      c.lineTo(neck[0] + u[1] * half, neck[1] - u[0] * half);
      c.closePath();
    };
    c.lineJoin = 'miter';
    c.strokeStyle = EDGE;
    c.lineWidth = 1.6 * s.px;
    tip();
    c.stroke();
    ink(c, s, () => segment(c, a, end));
    c.fillStyle = s.color;
    tip();
    c.fill();
    c.lineJoin = 'round';
  }
  function tag(c, s, center, words) {                 // 深色底、白字的小標籤
    const size = 16 * s.px;
    c.font = `600 ${size}px "Segoe UI", "Microsoft JhengHei", sans-serif`;
    const w = c.measureText(words).width + size * .9;
    const h = size * 1.55;
    const x = center[0] - w / 2;
    const y = center[1] - h / 2;
    c.beginPath();
    if (c.roundRect) c.roundRect(x, y, w, h, size * .4);
    else c.rect(x, y, w, h);
    c.fillStyle = 'rgba(12,11,10,.86)';
    c.fill();
    c.strokeStyle = s.color;
    c.lineWidth = 1.2 * s.px;
    c.stroke();
    c.fillStyle = '#ffffff';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(words, center[0], center[1] + size * .04);
    c.textAlign = 'start';
    c.textBaseline = 'alphabetic';
  }
  function angle(c, s, live) {                        // live：最後一點還跟著滑鼠走
    const [a, v, b] = s.pts;
    if (live) c.setLineDash([7 * s.px, 6 * s.px]);
    ink(c, s, () => segment(c, v, b));
    c.setLineDash([]);
    ink(c, s, () => segment(c, a, v));
    const { from, turn, value } = degrees(s.pts);
    const r = Math.min(34 * s.px, dist(a, v) * .5, dist(b, v) * .5);
    const thin = Object.assign({}, s, { width: Math.max(1.5 * s.px, s.width * .6) });
    if (r > 0) {
      ink(c, thin, () => {
        c.beginPath();
        c.arc(v[0], v[1], r, from, from + turn, turn < 0);
      });
    }
    const mid = from + turn / 2;
    const far = r + 34 * s.px;
    tag(c, s, [v[0] + Math.cos(mid) * far, v[1] + Math.sin(mid) * far], value.toFixed(1) + '°');
  }
  function paint(c, s) {
    c.save();
    c.setLineDash([]);
    c.lineCap = 'round';
    c.lineJoin = 'round';
    if (s.type === 'free') ink(c, s, () => trace(c, s.pts));
    else if (s.type === 'line') ink(c, s, () => segment(c, ...s.pts));
    else if (s.type === 'arrow') arrow(c, s);
    else if (s.type === 'angle') angle(c, s, false);
    c.restore();
  }

  // ---------- 一張圖上的畫筆 ----------
  // toImage(x, y)：畫面位置 → 照片位置；scale()：現在的縮放；redraw()：請畫面重畫
  function create({ toImage, scale, redraw, style = defaults() }) {
    let strokes = [];
    let current = null;                               // 正在拖的那一筆
    let corner = [];                                  // 角度：已經點好的點（照片位置）
    let hover = null;                                 // 角度：滑鼠現在的位置
    let pressed = null;                               // 角度：按下去的位置

    const begin = pts => ({ type: style.mode, color: style.color, width: style.width / scale(), px: 1 / scale(), pts });

    function abort() {                                // 手指變兩根（要縮放）：放棄正在拖的這一筆，角度點好的點留著
      const had = !!(current || pressed);
      current = null;
      pressed = null;
      if (!corner.length) hover = null;
      if (had) redraw();
      return had;
    }
    function cancel() {                               // Esc、右鍵、換模式：放棄還沒完成的
      const had = !!(current || pressed || corner.length);
      current = null;
      pressed = null;
      corner = [];
      hover = null;
      if (had) redraw();
      return had;
    }
    function down(x, y, button = 0) {
      if (button === 2) cancel();
      if (button !== 0) return;
      const p = toImage(x, y);
      if (style.mode === 'angle') {
        pressed = p;
        hover = p;
        redraw();
        return;
      }
      current = begin(style.mode === 'free' ? [p] : [p, p]);
      redraw();
    }
    function move(x, y) {
      const p = toImage(x, y);
      if (style.mode === 'angle') {
        if (pressed || corner.length) {
          hover = p;
          redraw();
        }
        return;
      }
      if (!current) return;
      if (current.type === 'free') {
        const last = current.pts[current.pts.length - 1];
        if (dist(last, p) * scale() < 1.5) return;
        current.pts.push(p);
      } else current.pts[1] = p;
      redraw();
    }
    function up(x, y) {
      if (style.mode === 'angle') {
        if (!pressed) return;
        const p = toImage(x, y);
        const last = corner[corner.length - 1];
        pressed = null;
        hover = p;
        if (!last || dist(last, p) * scale() > 4) corner.push(p);     // 連點兩下不會多一點
        if (corner.length === 3) {
          strokes.push(begin(corner));
          corner = [];
          hover = null;
        }
        redraw();
        return;
      }
      if (!current) return;
      move(x, y);
      const short = current.type !== 'free' && dist(...current.pts) * scale() < 4;   // 只點一下，沒有拉出長度
      if (!short) strokes.push(current);
      current = null;
      redraw();
    }
    function undo() {
      if (corner.length) {
        corner.pop();
        if (!corner.length) hover = null;
      } else if (current || !strokes.length) return false;
      else strokes.pop();
      redraw();
      return true;
    }
    function clear() {
      cancel();
      strokes.length = 0;
      redraw();
    }
    function preview(c) {                             // 角度還沒完成時的樣子
      const list = corner.slice();
      if (hover) list.push(hover);
      if (!list.length) return;
      const s = begin(list);
      c.save();
      c.lineCap = 'round';
      c.lineJoin = 'round';
      if (list.length === 2) {
        c.setLineDash([7 * s.px, 6 * s.px]);
        ink(c, s, () => segment(c, ...list));
        c.setLineDash([]);
      } else if (list.length === 3) angle(c, s, true);
      list.forEach(p => {
        c.beginPath();
        c.arc(p[0], p[1], Math.max(4 * s.px, s.width * .8), 0, 7);
        c.fillStyle = s.color;
        c.fill();
        c.strokeStyle = EDGE;
        c.lineWidth = 1.2 * s.px;
        c.stroke();
      });
      c.restore();
    }
    function draw(c, finishedOnly) {                  // c 已經換成照片座標；finishedOnly：匯出時不畫還沒完成的
      strokes.forEach(s => paint(c, s));
      if (finishedOnly) return;
      if (current) paint(c, current);
      if (style.mode === 'angle') preview(c);
    }
    function key(e) {                                 // 用掉這個按鍵就回傳 true
      if (e.key === 'Escape') return cancel();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        undo();
        return true;
      }
      return false;
    }
    return {
      style, down, move, up, abort, cancel, undo, clear, draw, key,
      get strokes() { return strokes; },
      set strokes(list) {                             // 換一張照片：換成那張照片自己的筆畫
        current = null;
        pressed = null;
        corner = [];
        hover = null;
        strokes = list;
      },
      get busy() { return !!(current || pressed || corner.length); },
    };
  }

  // ---------- 工具列 ----------
  // 選擇器裡的 #draw-bar 只是用來加強優先順序，蓋過各工具自己的按鈕顏色，畫面上沒有這個 id
  const CSS = `
.draw-bar {
  position: absolute;
  left: 50%;
  bottom: 12px;
  z-index: 3;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 4px;
  width: max-content;
  max-width: calc(100% - 16px);
  padding: 7px 12px;
  box-sizing: border-box;
  transform: translateX(-50%);
  border: 1px solid rgba(217, 189, 124, .22);
  border-radius: 12px;
  background: rgba(21, 19, 16, .82);
  -webkit-backdrop-filter: blur(12px);
  backdrop-filter: blur(12px);
  box-shadow: inset 0 1px 0 rgba(255, 244, 214, .08), 0 12px 32px rgba(0, 0, 0, .55);
}
.draw-bar[hidden] {
  display: none;
}
.draw-bar i {
  width: 1px;
  height: 24px;
  margin: 0 6px;
  background: rgba(217, 189, 124, .22);
}
:is(.draw-bar, #draw-bar #draw-bar) button {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  min-width: 0;
  padding: 0;
  border: 1px solid transparent;
  border-radius: 9px;
  background: none;
  box-shadow: none;
  color: #cfc4b0;
  cursor: pointer;
}
:is(.draw-bar, #draw-bar #draw-bar) button:hover {
  border-color: rgba(217, 189, 124, .45);
  color: #f6e7c1;
}
:is(.draw-bar, #draw-bar #draw-bar) button.on {
  border-color: #d9bd7c;
  background: rgba(217, 189, 124, .16);
  box-shadow: none;
  color: #f0d99c;
}
:is(.draw-bar, #draw-bar #draw-bar) button.dot {
  border-radius: 50%;
}
.draw-bar svg {
  width: 21px;
  height: 21px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.draw-bar svg .fill {
  fill: currentColor;
}
.draw-bar .dot span {
  display: block;
  border-radius: 50%;
}
`;
  function css() {
    if (document.getElementById('drawBarCss')) return;
    const st = document.createElement('style');
    st.id = 'drawBarCss';
    st.textContent = CSS;
    document.head.appendChild(st);
  }
  function chinese(button, name) {
    button.title = name[1];
  }
  // style：和 create() 共用的 { mode, color, width }；change(哪一項)：選了別的；label(按鈕, [英, 中])：怎麼標名稱
  function toolbar({ style, change, undo, clear, label = chinese }) {
    css();
    const bar = document.createElement('div');
    const picks = [];
    bar.className = 'draw-bar';
    bar.setAttribute('role', 'toolbar');
    const button = (name, act, cls) => {
      const b = document.createElement('button');
      b.type = 'button';
      if (cls) b.className = cls;
      b.onclick = act;
      label(b, name);
      bar.append(b);
      return b;
    };
    const icon = (b, inner) => { b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${inner}</svg>`; };
    const mark = () => picks.forEach(([b, prop, value]) => {
      const on = style[prop] === value;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on);
    });
    const pick = (name, prop, value, cls) => {
      const b = button(name, () => {
        style[prop] = value;
        mark();
        if (change) change(prop);
      }, cls);
      b.dataset[prop] = value;
      picks.push([b, prop, value]);
      return b;
    };
    const spot = (b, size, color) => {
      const s = document.createElement('span');
      s.style.width = size + 'px';
      s.style.height = size + 'px';
      s.style.background = color;
      b.append(s);
    };
    const line = () => bar.append(document.createElement('i'));

    MODES.forEach(([id, name, svg]) => icon(pick(name, 'mode', id), svg));
    line();
    COLORS.forEach(([color, name]) => spot(pick(name, 'color', color, 'dot'), 18, color));
    line();
    WIDTHS.forEach(([width, name]) => spot(pick(name, 'width', width, 'dot'), width + 4, 'currentColor'));
    line();
    const back = button(['Undo (Ctrl+Z)', '復原（Ctrl+Z）'], undo);
    icon(back, UNDO);
    back.dataset.act = 'undo';
    const wipe = button(['Clear all lines', '全部清除'], clear);
    icon(wipe, CLEAR);
    wipe.dataset.act = 'clear';
    mark();
    return bar;
  }

  window.DrawOverlay = { create, toolbar, defaults, degrees, tag, MODES, COLORS, WIDTHS };
})();
