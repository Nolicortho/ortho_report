/* 讓 ortho_suite 的工具「一個字都不用改」就能在矯正報告裡執行：
   這裡準備好它們在診斷頁會用到的東西（images、LS_KEY、WS_P、toast、/api/…），再載入 shared/ 裡的模組。
   ・資料來自外層（parent.REPORT.current），只在記憶體裡。
   ・只給看，不給改：拖曳只會移動畫面，不會動到分析的點；修改用的按鈕由 tools.css 藏起來。 */
(function () {
  const R = parent.REPORT, I = parent.I18N, C = R.current;
  if (!C) return;
  const D = C.data, clone = o => JSON.parse(JSON.stringify(o));

  // ---------- 模組需要的全域變數 ----------
  window.images = D.images;
  window.WS_P = 'report';
  window.LS_KEY = 'report';
  window.CephTool = { state: D.ceph || {} };        // 側面照的 mm 換算會用到 Ceph 的點
  const tell = t => R.notice(['Message', '訊息'], [ToolsI18N.english(String(t)), String(t)]);
  window.toast = tell;
  window.alert = t => { tell(t); };
  document.getElementById('f_age').value = D.inputs.f_age || '';
  document.getElementById('f_sex').value = D.inputs.f_sex || '';

  // ---------- 暫存改放記憶體：診所電腦不留病人資料。只有「比例設定」和語言（沒有病人資料）會存在瀏覽器 ----------
  const KEEP = ['simRatios', 'reportLang'], mem = new Map();
  let disk = null;
  try { disk = window.localStorage; } catch (e) { /* 瀏覽器不給存就算了 */ }
  const bolton = D.bolton && clone(D.bolton);
  if (bolton) Object.assign(bolton, { caliper: false, inset: false, mode: 'view' });   // 卡尺、輔助視角是調整點位用的
  if (bolton && bolton.ojob) bolton.ojob.step = 'cut';                                  // OJ／OB 直接看切面結果
  mem.set('btShowAllMD', '1');                                                          // 結果要看到每顆牙的寬度線，不是只看一顆牙
  Object.entries({ face: D.face, sim: D.sim, bolton, vto: D.vto }).forEach(([k, v]) => { if (v) mem.set('report::' + k, JSON.stringify(v)); });
  // 外觀分析的旋轉角度：補檔後還在，打包時也會一起放進去；點位不會改
  const keepRot = face => ['front', 'smile', 'side'].forEach(v => {
    if (D.face && D.face[v] && face[v]) D.face[v].rot = face[v].rot || 0;
  });
  Object.defineProperty(window, 'localStorage', {
    value: {
      getItem: k => (KEEP.includes(k) ? disk && disk.getItem(k) : mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => {
        if (KEEP.includes(k)) { if (disk) disk.setItem(k, v); return; }
        mem.set(k, String(v));
        if (k === 'report::face') keepRot(JSON.parse(v));
        if (k === 'report::vto') D.vto = JSON.parse(v);          // VTO 的治療計畫：補檔後還在，打包時也會一起放進去
      },
      removeItem: k => { mem.delete(k); },
    },
  });

  // ---------- 工作站的 /api/ 在這裡的替身 ----------
  const json = o => new Response(JSON.stringify(o), { headers: { 'Content-Type': 'application/json' } });
  const realFetch = window.fetch.bind(window);
  window.fetch = async (url, opt) => {
    const s = String(url && url.url ? url.url : url);
    if (!s.startsWith('/api/')) return realFetch(url, opt);
    const u = new URL(s, location.origin), name = a => (C.stl[a] ? C.stl[a].name : null);
    if (u.pathname === '/api/bolton/files') return json({ upper: name('upper'), lower: name('lower'), all: [] });
    if (u.pathname === '/api/bolton/model') return json({ cases: [] });
    if (u.pathname === '/api/diagnosis/file') {
      const m = Object.values(C.stl).find(x => x.name === u.searchParams.get('rel'));
      return m ? new Response(m.buf) : new Response('', { status: 404 });
    }
    if (u.pathname === '/api/diagnosis/save' && opt && opt.body) {
      const a = document.createElement('a'), href = URL.createObjectURL(opt.body);
      a.href = href; a.download = u.searchParams.get('name') || 'image.png'; a.click(); setTimeout(() => URL.revokeObjectURL(href), 60000);
      return json({ ok: true });
    }
    if (u.pathname === '/api/face/auto') return json({ error: I.t(['AI landmarks are not available here. Please use ortho_suite.', '矯正報告程式沒有 AI 定點，請在 ortho_suite 點好再儲存病例']) });
    return json({ error: I.t(['This function is not available here.', '矯正報告程式沒有這個功能']) });
  };

  // ---------- 只看不改 ----------
  const btn = e => {                                  // 把左鍵換成中鍵：工具只會移動畫面，不會放點、拖點
    if (!e.target.closest) return e.button;
    if (e.target.closest('#faceTool .cv')) return 1;
    if (e.target.closest('#btTool .cv') && e.button === 0 && window.BoltonTool?.state?.mode !== 'view') return 1;
    return e.button;
  };
  const copy = (type, e, button) => new MouseEvent(type, {
    bubbles: true, cancelable: true, view: window, clientX: e.clientX, clientY: e.clientY, button, buttons: 1, shiftKey: !!e.shiftKey, altKey: !!e.altKey,
  });
  let ours = false, facePts = null;
  const send = (target, ev) => { ours = true; try { target.dispatchEvent(ev); } finally { ours = false; } };
  window.addEventListener('mousedown', e => {
    if (ours || e.target.tagName !== 'CANVAS') return;
    const b = btn(e);
    if (b === e.button) return;
    e.stopImmediatePropagation(); e.preventDefault();
    if (e.target.closest('#faceTool')) facePts = clone(window.FaceTool.state);
    send(e.target, copy('mousedown', e, b));
  }, true);
  function pens() {                                     // 現在看得到的工具的畫筆
    const list = [['#simTool', window.SimTool?.pen], ['#btTool', window.ModelShow?.pen]];
    return list.filter(([root, pen]) => pen && document.querySelector(root)?.getClientRects().length).map(([, pen]) => pen);
  }
  window.addEventListener('keydown', e => {
    if (parent.TxPlan.key(e) || parent.ReportCloud.key(e)) {                                 // P、Esc：治療計畫的浮層；「/」：雲端搜尋
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    pens().forEach(pen => pen.key(e));                                                       // 側貌模擬、模型的畫筆：Esc、Ctrl+Z
    if (!/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) e.stopImmediatePropagation();      // 放點、刪點、Esc 關閉工具等快捷鍵都不用
  }, true);

  // ---------- 觸控螢幕：手指換成滑鼠；兩指＝縮放 ----------
  const fingers = new Map();
  let pinch = 0;
  const isTool = t => t && t.tagName === 'CANVAS';
  document.addEventListener('touchstart', e => { if (isTool(e.target)) e.preventDefault(); }, { passive: false });
  window.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'touch' || !isTool(e.target)) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size === 1) e.target.dispatchEvent(copy('mousedown', e, 0));
    else if (fingers.size === 2) {
      const [a] = fingers.values();
      pens().forEach(pen => pen.abort());                                                   // 要縮放，不是畫線
      e.target.dispatchEvent(copy('mousemove', { clientX: a.x + 5, clientY: a.y }, 0));     // 先算成拖曳再放開，才不會多放一個點
      window.dispatchEvent(copy('mouseup', { clientX: a.x + 5, clientY: a.y }, 0));
      pinch = Math.hypot(a.x - e.clientX, a.y - e.clientY);
    }
  }, true);
  window.addEventListener('pointermove', e => {
    if (!fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size === 1 && !pinch) return void e.target.dispatchEvent(copy('mousemove', e, 0));
    if (fingers.size !== 2) return;
    const [a, b] = fingers.values(), d = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinch && Math.abs(d - pinch) > 2) {
      e.target.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: (a.x + b.x) / 2, clientY: (a.y + b.y) / 2, deltaY: -Math.log(d / pinch) / 0.0025 }));
      pinch = d;
    }
  }, true);
  ['pointerup', 'pointercancel'].forEach(t => window.addEventListener(t, e => {
    if (!fingers.delete(e.pointerId)) return;
    if (!fingers.size) { if (!pinch) e.target.dispatchEvent(copy('mouseup', e, 0)); pinch = 0; }
  }, true));

  // ---------- 載入模組、打開 ----------
  const script = src => new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = src; s.onload = ok; s.onerror = () => no(new Error(I.t(['Could not load: ', '載入失敗：']) + src)); document.body.append(s);
  });
  function linesOnly() {                              // 畫面只留線條和數字：不畫定點的圓點、代號
    const P = CanvasRenderingContext2D.prototype, arc = P.arc, fillText = P.fillText;
    const quiet = c => c.canvas.id === 'btSec' || c.canvas.closest('#faceTool');
    P.arc = function (...a) { if (!quiet(this)) arc.apply(this, a); };
    P.fillText = function (...a) { if (!(quiet(this) && this.fillStyle === 'rgba(255, 255, 255, 0.85)')) fillText.apply(this, a); };
    const Ball = THREE.SphereGeometry;
    THREE.SphereGeometry = class extends Ball { constructor() { super(0.0001, 3, 2); } };
  }
  const rows = v => (window.FaceTool?.calc?.(v)?.R?.length || 0) > 0;
  const faceView = () => ['front', 'smile', 'side'].find(rows) || 'front';
  function marks() {                                  // 還沒分析好的項目不顯示分頁，免得把沒確認過的 AI 預估當成結果
    const S = window.BoltonTool?.state || {}, T = window.BoltonCore?.TEETH || { upper: [], lower: [] }, oj = S.ojob || {};
    const full = a => {                               // 舊病例可能缺少某些欄位
      const { missing = {}, manual = {}, pts = {} } = S[a] || {};
      return T[a].length > 0 && T[a].every(t => missing[t] || manual[t] > 0 || (pts[t + 'm'] && pts[t + 'd']));
    };
    const p = oj.plane || {}, plane = p.S16 && p.S26 && p.SI, done = s => s && s.U && s.L;
    const hide = { front: !rows('front'), smile: !rows('smile'), side: !rows('side'),
      bolton: !(full('upper') && full('lower')), cos: !full('lower'), oj: !(plane && (done(oj.R) || done(oj.L))) };
    Object.entries(hide).forEach(([k, v]) => document.body.classList.toggle('no-' + k, v));
  }
  function open(m) {
    parent.REPORT_MODULES.forEach(x => { const e = x.root && document.querySelector(x.root); if (e) e.style.display = 'none'; });
    const tool = window[m.global];
    if (!tool) return R.notice(m.name, ['This part did not load. Please refresh the page and try again.', '這個功能沒有載入成功，請重新整理網頁再試一次。']);
    m.open(tool, C, window.ReportHost);
    setupSide(document.querySelector(m.root));
    spaceBox();
  }

  // ---------- 滑出式側欄：平常收在右邊，滑鼠靠近右緣或點拉耳才滑出來。畫布大小不變 ----------
  const TOOLS = '#faceTool, #vtoTool, #simTool, #btTool', WAIT = 260;
  let pinned = false, inside = false, timer = 0, opened = 0, chosen = null;
  const shownSide = () => [...document.querySelectorAll('.side')].find(s => s.closest(TOOLS)?.style.display !== 'none');
  const typing = side => {                            // 正在輸入數字、選下拉選單：先不要收。拉桿、勾選框不算；選單選好了也不算
    const e = document.activeElement;
    return side.contains(e) && e !== chosen && e.matches('input:not([type=range]):not([type=checkbox]):not([type=radio]), select, textarea');
  };
  function sideText() {                               // 按鈕的字和箭頭（換語言、開關、固定時更新）
    document.querySelectorAll('.side-tab').forEach(tab => {
      const on = tab.parentElement.matches('.open, .pinned'), label = I.t(on ? ['Hide panel', '收起側欄'] : ['Show panel', '打開側欄']);
      tab.textContent = on ? '›' : '‹';
      tab.title = label;
      tab.setAttribute('aria-label', label);
      tab.setAttribute('aria-expanded', on);
    });
    document.querySelectorAll('.side-pin').forEach(pin => {
      pin.textContent = I.t(pinned ? ['Pinned', '已固定'] : ['Pin', '固定']);
      pin.title = I.t(pinned ? ['Hide the panel again when the mouse leaves', '改回滑鼠移開就收起'] : ['Keep the panel open', '讓側欄一直開著']);
      pin.classList.toggle('on', pinned);
      pin.setAttribute('aria-pressed', pinned);
    });
  }
  function keepSide() { clearTimeout(timer); timer = 0; }
  function openSide(side) {
    keepSide();
    if (!side || side.classList.contains('open')) return;
    side.classList.add('open');
    opened = performance.now();
    sideText();
  }
  function closeSide(side) {
    keepSide();
    if (!side) return;
    side.classList.remove('open');
    sideText();
  }
  function leaveSide() {                              // 滑鼠離開：等一下再收，邊緣的按鈕才不會閃
    const side = shownSide();
    if (timer || pinned || !side || !side.classList.contains('open')) return;
    timer = setTimeout(() => {
      timer = 0;
      if (!inside && !pinned && !typing(side)) closeSide(side);
    }, WAIT);
  }
  function setPin(on) {                               // 四個工具一起固定
    pinned = on;
    document.querySelectorAll('.side').forEach(s => s.classList.toggle('pinned', on));
    sideText();
  }
  function setupSide(root) {
    const side = root && root.querySelector('.side');
    if (!side) return;
    if (!side.querySelector('.side-tab')) {
      const tab = document.createElement('button'), bar = document.createElement('div'), pin = document.createElement('button'), edge = document.createElement('div');
      tab.className = 'side-tab';
      bar.className = 'side-bar';
      pin.className = 'side-pin';
      edge.className = 'side-edge';
      tab.onclick = () => {
        if (!side.matches('.open, .pinned')) return openSide(side);
        if (performance.now() - opened < 400) return;             // 滑鼠一靠近就打開了，這一下點擊不要又把它收起來
        setPin(false);
        closeSide(side);
      };
      pin.onclick = () => {
        side.classList.add('open');
        setPin(!pinned);
      };
      bar.append(pin);
      side.prepend(tab, bar);
      root.append(edge);
    }
    inside = false;
    keepSide();
    document.querySelectorAll('.side').forEach(s => s.classList.remove('open'));
    setPin(pinned);
  }
  window.addEventListener('pointermove', e => {
    if (e.pointerType === 'touch' || e.buttons) return;           // 正在拖模型、畫線、拉拉桿：側欄不要動
    const side = shownSide();
    inside = !!(side && e.target.closest && e.target.closest('.side, .side-edge'));
    if (inside) openSide(side);
    else leaveSide();
  }, true);
  document.documentElement.addEventListener('pointerleave', e => {
    if (e.pointerType === 'touch' || e.buttons) return;
    inside = false;
    leaveSide();
  });
  window.addEventListener('pointerdown', e => {       // 點畫布就收起；畫布自己的動作照常
    if (e.target.closest && e.target.closest('.cv') && !pinned) closeSide(shownSide());
  }, true);
  document.addEventListener('focusin', () => { chosen = null; });
  document.addEventListener('focusout', () => { if (!inside) leaveSide(); });
  document.addEventListener('change', e => {
    if (e.target.tagName !== 'SELECT') return;
    chosen = e.target;
    if (!inside) leaveSide();
  });

  let spaceOn = false;
  function spaceBox() {                               // Bolton 面板每次重畫後，把診斷的空間放回最下面
    const tool = window.BoltonTool, sc = document.getElementById('btSc');
    if (!tool || !sc) return;
    const sr = arch => {                              // SR：第二小臼齒到第二小臼齒的寬度和
      const w = window.BoltonCore.TEETH[arch].filter(t => t % 10 <= 5).map(t => tool._dbg.width(arch, t));
      return w.every(x => x != null) ? w.reduce((a, b) => a + b, 0) : null;
    };
    const draw = () => window.ToolsSpace.render(sc, parent.XrayInfo.collect(D), { state: tool.state, sums: tool.sums, sr }, I.t);
    if (!spaceOn) {
      spaceOn = true;
      new MutationObserver(() => { if (!sc.querySelector('.space-box')) draw(); }).observe(sc, { childList: true });
    }
    draw();
  }

  function relang() {                                 // 切換語言：文字換掉、圖重畫，縮放和模擬的數字都不變
    document.documentElement.lang = I.lang === 'en' ? 'en' : 'zh-Hant';
    ToolsI18N.use(I.lang); sideText(); spaceBox(); window.dispatchEvent(new Event('resize'));
  }

  document.getElementById('wait').textContent = I.t(['Loading…', '載入中…']);
  (async () => {
    for (const x of window.SHARED_MODULES) await script('shared/' + x.file + '?v=' + x.v);
    for (const m of parent.REPORT_MODULES) if (m.file) await script(m.file);
    linesOnly(); marks();
    window.addEventListener('mouseup', () => {        // 工具處理完之後，口外分析的點一律還原
      if (!facePts) return;
      Object.assign(window.FaceTool.state, facePts); facePts = null; window.dispatchEvent(new Event('resize'));
    });
    R.dropZone(window);
    window.ReportHost = { open, faceView, relang };
    relang();
    document.getElementById('wait').remove();
    R.ready();
  })().catch(e => { document.getElementById('wait').textContent = e.message + I.t(['. Please refresh the page.', '，請重新整理網頁。']); });
})();
