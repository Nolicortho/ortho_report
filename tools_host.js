/* 讓 ortho_suite 的工具「一個字都不用改」就能在聽報告裡執行：
   這裡準備好它們在診斷頁會用到的東西（images、LS_KEY、WS_P、toast、/api/…），再載入 shared/ 裡的模組。
   ・資料來自外層（parent.REPORT.current），只在記憶體裡。
   ・展示模式：點、拖照片只會移動畫面，不會動到分析的點。 */
(function () {
  const R = parent.REPORT, C = R.current;
  if (!C) return;
  const D = C.data, clone = o => JSON.parse(JSON.stringify(o));

  // ---------- 模組需要的全域變數 ----------
  window.images = D.images;
  window.WS_P = 'report';
  window.LS_KEY = 'report';
  window.CephTool = { state: D.ceph || {} };        // 側面照的 mm 換算會用到 Ceph 的點
  window.toast = t => R.notice('訊息', t);
  window.alert = t => { R.notice('訊息', String(t)); };
  document.getElementById('f_age').value = D.inputs.f_age || '';
  document.getElementById('f_sex').value = D.inputs.f_sex || '';

  // ---------- 暫存改放記憶體：診所電腦不留病人資料。只有「比例設定」（沒有病人資料）會存在瀏覽器 ----------
  const KEEP = ['simRatios'], mem = new Map();
  let disk = null;
  try { disk = window.localStorage; } catch (e) { /* 瀏覽器不給存就算了 */ }
  Object.entries({ face: D.face, sim: D.sim, bolton: D.bolton, vto: D.vto }).forEach(([k, v]) => { if (v) mem.set('report::' + k, JSON.stringify(v)); });
  Object.defineProperty(window, 'localStorage', {
    value: {
      getItem: k => (KEEP.includes(k) ? disk && disk.getItem(k) : mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => { if (!KEEP.includes(k)) mem.set(k, String(v)); else if (disk) disk.setItem(k, v); },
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
    if (u.pathname === '/api/face/auto') return json({ error: '聽報告程式沒有 AI 定點，請在 ortho_suite 點好再儲存病例' });
    return json({ error: '聽報告程式沒有這個功能' });
  };

  // ---------- 展示模式 ----------
  const present = () => document.body.classList.contains('present');
  const btn = e => {                                  // 展示模式把左鍵換成中鍵：工具只會移動畫面，不會放點、拖點
    if (!present() || !e.target.closest) return e.button;
    if (e.target.closest('#faceTool .cv')) return 1;
    if (e.target.closest('#btTool .cv') && e.button === 0 && window.BoltonTool.state.mode !== 'view') return 1;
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
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.stopImmediatePropagation(); return; }                       // Esc 會把工具關掉變成空白
    if (present() && !/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) e.stopImmediatePropagation();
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
    s.src = src; s.onload = ok; s.onerror = () => no(new Error('載入失敗：' + src)); document.body.append(s);
  });
  function marks() {                                  // 哪些模型分析已經點好
    const b = D.bolton || {}, full = a => Object.keys((b[a] || {}).pts || {}).length >= 20, oj = b.ojob || {};
    const done = s => s && s.U && s.L;
    document.body.classList.toggle('no-bolton', !(full('upper') && full('lower')));
    document.body.classList.toggle('no-cos', !full('lower'));
    document.body.classList.toggle('no-oj', !(done(oj.R) || done(oj.L)));
  }
  function open(m, edit) {
    setEdit(edit);
    parent.REPORT_MODULES.forEach(x => { const e = x.root && document.querySelector(x.root); if (e) e.style.display = 'none'; });
    const tool = window[m.global];
    if (!tool) return R.notice(m.name, '這個功能沒有載入成功，請重新整理網頁再試一次。');
    m.open(tool, C);
  }
  function setEdit(on) {
    document.body.classList.toggle('present', !on);
    const mode = window.BoltonTool.state.mode, cls = { bolton: 'no-bolton', cos: 'no-cos', ojob: 'no-oj' }[mode], el = document.querySelector('#btTool');
    if (!on && el && el.style.display !== 'none' && document.body.classList.contains(cls)) window.BoltonTool.open('view', 'front');   // 回到展示模式：沒確認過的分析收起來
    window.dispatchEvent(new Event('resize'));
  }

  (async () => {
    for (const x of window.SHARED_MODULES) await script('shared/' + x.file + '?v=' + x.v);
    for (const m of parent.REPORT_MODULES) if (m.file) await script(m.file);
    marks();
    window.addEventListener('mouseup', () => {        // 工具處理完之後：展示模式中口外分析的點一律還原
      if (!facePts) return;
      Object.assign(window.FaceTool.state, facePts); facePts = null; window.dispatchEvent(new Event('resize'));
    });
    R.dropZone(window);
    window.ReportHost = { open, setEdit };
    document.getElementById('wait').remove();
    R.ready();
  })().catch(e => { document.getElementById('wait').textContent = e.message + '，請重新整理網頁。'; });
})();
