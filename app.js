/* 主程式：讀檔 → 分頁 → 打開各功能。病人資料只放在記憶體裡（變數 current），按「結束」或關掉網頁就清掉。 */
// 版本號：只改這一行。格式 v年.月.日，同一天再更新就在後面加 .1、.2。
// 更新時，index.html 和 tools.html 裡的 ?v= 也要一起改，瀏覽器才不會用舊檔。
window.REPORT_VERSION = 'v2026.12.31.2';

(function () {
  const $ = id => document.getElementById(id);
  const MODS = window.REPORT_MODULES;
  const SECTIONS = ['home', 'photos', 'tool', 'info'];
  let current = null, tab = '', frame = null, loading = 0;

  // 文字都是一對：[英文, 中文]（見 i18n.js）
  const say = t => { I18N.set($('msg'), t || ''); };
  const show = id => SECTIONS.forEach(s => { $(s).hidden = s !== id; });
  const text = (tag, t, cls) => { const e = document.createElement(tag); I18N.set(e, t); if (cls) e.className = cls; return e; };

  // ---------- 對話框 ----------
  function dialog(build) {                          // build(form, done)：done(值) 關閉並回傳
    return new Promise(res => {
      const d = $('dlg'), form = document.createElement('form');
      let out = null;
      const done = v => { out = v; d.close(); };
      form.method = 'dialog';
      build(form, done);
      d.replaceChildren(form);
      d.onclose = () => { d.replaceChildren(); res(out); };
      d.showModal();
    });
  }
  function buttons(okText, done) {
    const row = text('div', '', 'row'), cancel = text('button', ['Cancel', '取消']), ok = text('button', okText, 'primary');
    cancel.type = 'button'; cancel.onclick = () => done(null); ok.type = 'submit';
    row.append(cancel, ok);
    return row;
  }
  const passInput = (id, auto) => { const i = document.createElement('input'); i.type = 'password'; i.id = id; i.autocomplete = auto; return i; };
  const labelFor = (id, t) => { const l = text('label', t); l.htmlFor = id; return l; };
  const notice = (title, body) => dialog((f, done) => {
    const p = text('p', body), row = text('div', '', 'row'), b = text('button', ['OK', '知道了'], 'primary');
    p.style.whiteSpace = 'pre-line'; b.type = 'submit'; f.onsubmit = e => { e.preventDefault(); done(true); };
    row.append(b); f.append(text('h2', title), p, row);
  });

  // 打包檔的密碼：只暫存在這個分頁（sessionStorage），關掉分頁就消失；首頁的「忘記暫存密碼」可以馬上清掉
  const PASS = 'reportPackPass';
  const savedPass = {
    get() { try { return sessionStorage.getItem(PASS) || ''; } catch (e) { return ''; } },
    set(v) {
      try {
        if (v) sessionStorage.setItem(PASS, v);
        else sessionStorage.removeItem(PASS);
      } catch (e) { /* 瀏覽器不給存就每次輸入 */ }
      $('btnForget').hidden = !savedPass.get();
    },
  };
  async function openPack(buf) {
    if (!ReportPack.inspect(buf).encrypted) return ReportPack.unpack(buf);
    const saved = savedPass.get();
    if (saved) {                                      // 先用剛才的密碼試一次，不對才問
      try { return await ReportPack.unpack(buf, saved); } catch (e) { /* 這份的密碼不一樣 */ }
    }
    return dialog((f, done) => {
      const i = passInput('pw', 'off'), err = text('p', '', 'err'), row = buttons(['Open', '打開'], done);
      f.append(text('h2', ['Enter Password', '輸入密碼']), labelFor('pw', ['Password for this patient file', '這位病人檔案的密碼']), i,
        text('p', ['Kept in this tab until you close it.', '密碼會暫存在這個分頁，關掉分頁就消失。'], 'note'), err, row);
      f.onsubmit = async e => {
        e.preventDefault(); I18N.set(err, ['Opening…', '解開中…']); row.lastChild.disabled = true;
        try {
          const pack = await ReportPack.unpack(buf, i.value);
          savedPass.set(i.value);
          done(pack);
        } catch (x) { I18N.set(err, x.message); i.select(); }
        row.lastChild.disabled = false;
      };
    });
  }
  const askArch = name => dialog((f, done) => {
    const s = document.createElement('select'); s.id = 'arch';
    [['upper', ['Upper', '上顎']], ['lower', ['Lower', '下顎']], ['', ['Do not use this file', '不要用這個檔案']]].forEach(([v, t]) => { const o = text('option', t); o.value = v; s.append(o); });
    f.append(text('h2', ['Which arch is this model?', '這個模型是哪一顎？']), labelFor('arch', name), s, buttons(['OK', '確定'], done));
    f.onsubmit = e => { e.preventDefault(); done(s.value); };
  });

  // ---------- 補檔：病人已經打開時，再放進忘記的檔案 ----------
  let closeAdd = null;
  async function addFiles() {
    if (!current) return $('file').click();
    const shown = dialog((f, done) => {
      const list = text('ul', '', 'have'), zone = text('div', '', 'addzone'), pick = text('button', ['Select Files', '選擇檔案'], 'primary'), row = text('div', '', 'row'), shut = text('button', ['Close', '關閉']);
      const has = !!Object.keys(current.data.images).length;
      [[['Diagnosis JSON', '診斷 JSON'], has], [['Upper scan (STL)', '上顎口掃 STL'], current.stl.upper], [['Lower scan (STL)', '下顎口掃 STL'], current.stl.lower]].forEach(([name, ok]) => {
        const li = text('li', '', ok ? 'ok' : 'miss');
        li.append(text('span', name), text('b', ok ? ['Added', '已有'] : ['Missing', '還沒有']));
        list.append(li);
      });
      pick.type = shut.type = 'button';
      pick.onclick = () => $('file').click(); shut.onclick = () => done(null);
      zone.append(text('p', ['Drop files here', '把檔案拖進來']), pick);
      row.append(shut);
      f.append(text('h2', ['Add Files', '補檔']), text('p', ['STL scans are added to this patient. A newer JSON of the same patient updates the photos and analysis and keeps the scans.', '口掃 STL 會加到目前這位病人。同一位病人的新 JSON 會更新照片和分析，口掃會留著。']), list, zone, row);
      closeAdd = () => { done(null); return shown; };
    });
    await shown; closeAdd = null;
  }
  // 補進來的 JSON 是不是同一位病人：姓名一樣，而且病歷號、生日沒有不同
  function samePatient(a, b) {
    const x = a.inputs, y = b.inputs, clash = k => x[k] && y[k] && String(x[k]).trim() !== String(y[k]).trim();
    return !!x.f_name && String(x.f_name).trim() === String(y.f_name || '').trim() && !clash('f_sheet') && !clash('f_birth');
  }

  // ---------- 讀檔 ----------
  async function walk(entry, out, depth) {           // 拖資料夾進來：找出裡面的檔案
    if (entry.isFile) { out.push(await new Promise((r, x) => entry.file(r, x))); return; }
    if (depth > 4) return;
    const reader = entry.createReader();
    for (;;) {
      const part = await new Promise((r, x) => reader.readEntries(r, x));
      if (!part.length) break;
      for (const e of part) if (!/original/i.test(e.name)) await walk(e, out, depth + 1);
    }
  }
  async function dropped(dt) {
    const entries = [...dt.items].map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean), plain = [...dt.files], out = [];
    if (!entries.length) return load(plain);
    try { for (const e of entries) await walk(e, out, 0); } catch (e) { return fail(['Could not read the dropped files. Please use “Select Files”.', '讀不到拖進來的檔案，請改按「選擇檔案」。']); }
    return load(out);
  }
  // 沒開病人時訊息寫在首頁；已經開著病人時跳出來
  const fail = t => { if (ReportCloud.busy) { say(''); return ReportCloud.tell(t, true); } if (current) return notice(['Not opened', '沒有打開'], t); show('home'); say(t); };

  function clean(raw) {                              // 只收圖片格式正確的照片
    if (!raw || typeof raw !== 'object' || !raw.images || typeof raw.images !== 'object') return null;
    const images = {};
    Object.entries(raw.images).forEach(([k, v]) => { if (typeof v === 'string' && /^data:image\/(jpeg|png|webp|bmp|gif);base64,/.test(v)) images[k] = v; });
    return Object.assign({}, raw, { images, inputs: raw.inputs || {} });
  }
  async function readCase(files) {                   // 有多份診斷 JSON 時用最新的
    const js = files.filter(f => /\.json$/i.test(f.name)).sort((a, b) =>
      /diagnosis.*summary/i.test(b.name) - /diagnosis.*summary/i.test(a.name) || b.lastModified - a.lastModified);
    for (const f of js) { try { const d = clean(JSON.parse(await f.text())); if (d) return d; } catch (e) { /* 不是病例檔，看下一個 */ } }
    return null;
  }
  async function readModels(files) {
    const out = {}, unknown = [];
    for (const f of files.filter(x => /\.stl$/i.test(x.name))) {
      const n = f.name.toLowerCase();                // 檔名規則和 ortho_suite 一樣
      if (/bite|咬/.test(n)) continue;
      const arch = /upper|maxill|上/.test(n) ? 'upper' : /lower|mandib|下/.test(n) ? 'lower' : '';
      if (!arch) unknown.push(f); else if (!out[arch]) out[arch] = f;
    }
    for (const f of unknown) { if (out.upper && out.lower) break; const a = await askArch(f.name); if (a) out[a] = f; }
    for (const a of Object.keys(out)) out[a] = { name: out[a].name.replace(/[<>&"']/g, ''), buf: await out[a].arrayBuffer() };
    return out;
  }

  async function load(files) {
    if (!files.length) return;
    if (closeAdd) await closeAdd();
    const turn = ++loading;
    say(['Loading…', '讀取中…']);
    await libs;
    try {
      const packs = files.filter(f => /\.nolic$/i.test(f.name));
      if (packs.length > 1) return fail(['Please open one patient pack at a time.', '一次只能打開一位病人的打包檔。']);
      let data = null, stl = {};
      if (packs.length) {
        const r = await openPack(await packs[0].arrayBuffer());
        if (!r) return say('');
        data = clean(r.data); stl = r.stl;
      } else {
        data = await readCase(files);
        stl = await readModels(files);
      }
      if (turn !== loading) return;
      if (!data && !Object.keys(stl).length) return fail(['No usable files found.\nDrop the “Diagnosis summary_name.json” saved by ortho_suite, STL scans, or a .nolic pack.', '找不到可以用的檔案。\n請拖 ortho_suite 儲存的「Diagnosis summary_姓名.json」、口掃 STL 或 .nolic 打包檔。']);
      say('');
      if (data) {                                    // 換病人：先把上一位完全清掉，照片和模型才不會混在一起
        // 同一位病人（或剛才只放了口掃）：口掃留著，只換照片和分析
        const keep = current && (samePatient(current.data, data) || !Object.keys(current.data.images).length) ? current.stl : {};
        const newcomer = !(current && samePatient(current.data, data));
        end(); current = { data, stl: Object.assign({}, keep, stl) };
        if (newcomer) ReportIntro.play();             // 動畫蓋在上面播，病人的畫面在後面準備好
        start('photos');
      } else if (current) {                          // 只拖 STL：加到目前這位病人
        Object.assign(current.stl, stl); dropFrame(); go('model');
      } else { current = { data: { images: {}, inputs: {} }, stl }; ReportIntro.play(); start('model'); }
      return true;
    } catch (e) { console.error(e); fail(['Could not open this file: ' + e.message, '打不開這個檔案：' + e.message]); }
  }

  // ---------- 分頁 ----------
  function start(first) {
    const i = current.data.inputs;
    const who = age => [i.f_name, i.f_age && i.f_age + age].filter(Boolean).join('　');
    I18N.set($('who'), who('') ? [who(' y/o'), who(' 歲')] : '');
    document.body.classList.add('open');
    ['btnTx', 'btnAdd', 'btnPack', 'btnEnd', 'tabs'].forEach(x => { $(x).hidden = false; });
    PhotoViewer.mount($('photos'), current.data);
    TxPlan.use(current.data);
    go(first);
    ReportCloud.lock();                              // 雲端搜尋的字和結果立刻清掉、收起來
  }
  function go(id) {
    const m = MODS.find(x => x.id === id);
    tab = id;
    document.querySelectorAll('#tabs button').forEach(b => { b.classList.toggle('on', b.dataset.id === id); b.setAttribute('aria-pressed', b.dataset.id === id); });
    if (id === 'photos') return show('photos');
    const miss = m.need ? m.need(current) : '';
    if (miss) {
      const box = document.createElement('div');
      box.append(text('h2', m.name), text('p', miss));
      if (m.addFiles) { const b = text('button', ['Add Files', '補檔'], 'primary'); b.onclick = addFiles; box.append(b); }
      $('info').replaceChildren(box);
      return show('info');
    }
    show('tool');
    if (frame && frame.contentWindow.ReportHost) return frame.contentWindow.ReportHost.open(m);
    if (!frame) {                                    // 分析工具放在獨立的框裡，換病人時整個丟掉重開
      frame = document.createElement('iframe'); I18N.set(frame, ['Analysis tools', '分析工具'], 'title'); frame.src = 'tools.html?v=' + window.REPORT_VERSION;
      $('tool').append(frame);
    }
  }
  function dropFrame() { if (frame) frame.remove(); frame = null; }
  function end() {
    current = null; tab = '';
    TxPlan.use(null);
    dropFrame(); PhotoViewer.unmount(); $('info').replaceChildren(); I18N.set($('who'), '');
    document.body.classList.remove('open');
    ['btnTx', 'btnAdd', 'btnPack', 'btnEnd', 'tabs'].forEach(x => { $(x).hidden = true; });
    $('file').value = ''; say(''); show('home');
    ReportCloud.refresh();
  }
  function clear() {                                 // 登出並清除畫面：病人、暫存密碼都清掉，還在讀的檔案也不要了
    loading++;
    end();
    savedPass.set('');
    if (document.fullscreenElement) document.exitFullscreen();
  }

  // ---------- 打包 ----------
  const mask = n => { const a = [...(n || '')]; return a.length < 2 ? 'Patient' : a.length === 2 ? a[0] + '○' : a[0] + '○'.repeat(a.length - 2) + a[a.length - 1]; };
  async function makePack() {
    const stl = current.stl, c = current, miss = ['upper', 'lower'].filter(a => !stl[a]);
    const missZh = miss.map(a => (a === 'upper' ? '上顎' : '下顎')).join('、');
    await dialog((f, done) => {
      const a = passInput('p1', 'new-password'), b = passInput('p2', 'new-password'), err = text('p', '', 'err'), row = buttons(['Pack & Download', '打包並下載'], done);
      f.append(text('h2', ['Pack Into One File', '打包成一個檔案']),
        text('p', ['Photos, analysis and scan models are saved in one encrypted .nolic file. ' + (miss.length ? `No ${miss.join(' or ')} model yet. To include it, drop the STL file in first.` : 'Both models are included.'),
          '照片、分析和口掃模型會合成一個加密的 .nolic 檔。' + (miss.length ? '目前沒有' + missZh + '模型；要一起放的話，先把 STL 拖進來再打包。' : '上下顎模型都會放進去。')]),
        labelFor('p1', ['Password (at least 8 characters)', '密碼（至少 8 個字）']), a, labelFor('p2', ['Repeat password', '再輸入一次']), b,
        text('p', ['The file cannot be opened without the password, but you can pack again from the original JSON.', '忘記密碼就打不開，但可以用原本的 JSON 重新打包。'], 'note'), err, row);
      f.onsubmit = async e => {
        e.preventDefault();
        if (a.value !== b.value) { I18N.set(err, ['The two passwords are different.', '兩次輸入的密碼不一樣。']); return; }
        if (a.value.length < 8) { I18N.set(err, ['The password needs at least 8 characters.', '密碼至少要 8 個字。']); return; }
        I18N.set(err, ['Packing…', '打包中…']); row.lastChild.disabled = true;
        await new Promise(r => setTimeout(r, 30));
        try {
          if (Object.keys(stl).length && typeof window.BoltonCore === 'undefined') throw new Error(I18N.t(['The model reader is still loading. Please try again in a moment.', '模型解析模組仍在載入中，請稍候再試。']));
          const meshes = {};
          Object.keys(stl).forEach(k => { meshes[k] = BoltonCore.parseSTL(stl[k].buf); });
          const url = URL.createObjectURL(new Blob([await ReportPack.pack(c.data, meshes, a.value)])), link = document.createElement('a');
          const d = new Date(), ymd = d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
          link.href = url; link.download = `${[c.data.inputs.f_sheet, mask(c.data.inputs.f_name)].filter(Boolean).join('_').replace(/[\\/:*?"<>|]/g, '')}_${ymd}.nolic`;
          link.click(); setTimeout(() => URL.revokeObjectURL(url), 60000);
          done(true);
        } catch (x) { I18N.set(err, ['Packing failed: ' + x.message, '打包失敗：' + x.message]); row.lastChild.disabled = false; }
      };
    });
  }

  // ---------- 按鈕、拖放 ----------
  MODS.forEach(m => {
    const b = document.createElement('button');
    b.append(text('span', m.name));
    b.dataset.id = m.id; b.onclick = () => go(m.id);
    if (m.dev) b.append(text('small', ['In Dev', '開發中']));
    $('tabs').append(b);
  });
  $('pick').onclick = () => $('file').click();
  $('file').onchange = () => { const fs = [...$('file').files]; $('file').value = ''; load(fs); };
  $('btnAdd').onclick = addFiles;
  $('btnForget').onclick = () => {
    savedPass.set('');
    say(['Saved password cleared.', '暫存密碼已清除。']);
  };
  savedPass.set(savedPass.get());
  $('btnEnd').onclick = end;
  $('btnPack').onclick = makePack;
  $('btnFull').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {}));
  document.addEventListener('fullscreenchange', () => {
    const on = !!document.fullscreenElement;
    I18N.set($('btnFull'), on ? ['Exit Fullscreen', '退出全螢幕'] : ['Fullscreen', '全螢幕']); $('btnFull').classList.toggle('on', on);
  });
  $('btnLang').onclick = I18N.toggle;
  I18N.onChange(() => { if (frame && frame.contentWindow.ReportHost) frame.contentWindow.ReportHost.relang(); });
  function dropZone(win) {
    win.addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('drag'); });
    win.addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('drag'); });
    win.addEventListener('drop', e => { e.preventDefault(); document.body.classList.remove('drag'); dropped(e.dataTransfer); });
  }
  dropZone(window);

  // 分析工具框（tools_host.js）會來拿這些
  window.REPORT = {
    get current() { return current; }, dropZone, notice, load, clear,
    ready: () => { const m = MODS.find(x => x.id === tab); if (current && frame && m && m.global) frame.contentWindow.ReportHost.open(m); },
  };
  // 版本號：首頁最下面的小字；滑鼠停在左上角的 logo、品牌名稱也看得到
  document.querySelectorAll('.ver').forEach(e => { e.textContent = window.REPORT_VERSION; });
  document.querySelectorAll('.bar-logo, .brand').forEach(e => { e.title = window.REPORT_VERSION; });
  // 照片畫筆用的 draw_overlay，打包時讀 STL 用的 bolton_core，和 X 光頁用的牙位圖、Ceph 公式（都和 ortho_suite 同一個檔案）
  const script = f => new Promise(done => {
    if (!f) return done();
    const e = document.createElement('script');
    e.onload = e.onerror = done; e.src = 'shared/' + f.file + '?v=' + f.v; document.head.append(e);
  });
  const libs = Promise.all([...(window.SHARED_MODULES || []).filter(x => /draw_overlay|bolton_core/.test(x.file)), ...(window.SHARED_XRAY || [])].map(script));
  end();
})();
