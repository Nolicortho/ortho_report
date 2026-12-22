/* 主程式：讀檔 → 分頁 → 打開各功能。病人資料只放在記憶體裡（變數 current），按「結束」或關掉網頁就清掉。 */
(function () {
  const $ = id => document.getElementById(id);
  const MODS = window.REPORT_MODULES;
  const SECTIONS = ['home', 'photos', 'tool', 'info'];
  let current = null, tab = '', edit = false, frame = null, loading = 0;

  const say = t => { $('msg').textContent = t || ''; };
  const show = id => SECTIONS.forEach(s => { $(s).hidden = s !== id; });
  const text = (tag, t, cls) => { const e = document.createElement(tag); e.textContent = t; if (cls) e.className = cls; return e; };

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
    const row = text('div', '', 'row'), cancel = text('button', '取消'), ok = text('button', okText, 'primary');
    cancel.type = 'button'; cancel.onclick = () => done(null); ok.type = 'submit';
    row.append(cancel, ok);
    return row;
  }
  const passInput = (id, auto) => { const i = document.createElement('input'); i.type = 'password'; i.id = id; i.autocomplete = auto; return i; };
  const labelFor = (id, t) => { const l = text('label', t); l.htmlFor = id; return l; };
  const notice = (title, body) => dialog((f, done) => {
    const p = text('p', body), row = text('div', '', 'row'), b = text('button', '知道了', 'primary');
    p.style.whiteSpace = 'pre-line'; b.type = 'submit'; f.onsubmit = e => { e.preventDefault(); done(true); };
    row.append(b); f.append(text('h2', title), p, row);
  });

  async function openPack(buf) {
    if (!ReportPack.inspect(buf).encrypted) return ReportPack.unpack(buf);
    return dialog((f, done) => {
      const i = passInput('pw', 'off'), err = text('p', '', 'err'), row = buttons('打開', done);
      f.append(text('h2', '輸入密碼'), labelFor('pw', '這位病人檔案的密碼'), i, err, row);
      f.onsubmit = async e => {
        e.preventDefault(); err.textContent = '解開中…'; row.lastChild.disabled = true;
        try { done(await ReportPack.unpack(buf, i.value)); } catch (x) { err.textContent = x.message; i.select(); }
        row.lastChild.disabled = false;
      };
    });
  }
  const askArch = name => dialog((f, done) => {
    const s = document.createElement('select'); s.id = 'arch';
    [['upper', '上顎'], ['lower', '下顎'], ['', '不要用這個檔案']].forEach(([v, t]) => { const o = text('option', t); o.value = v; s.append(o); });
    f.append(text('h2', '這個模型是哪一顎？'), labelFor('arch', name), s, buttons('確定', done));
    f.onsubmit = e => { e.preventDefault(); done(s.value); };
  });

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
    try { for (const e of entries) await walk(e, out, 0); } catch (e) { return fail('讀不到拖進來的檔案，請改按「選擇檔案」。'); }
    return load(out);
  }
  // 沒開病人時訊息寫在首頁；已經開著病人時跳出來
  const fail = t => { if (current) return notice('沒有打開', t); show('home'); say(t); };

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
    const turn = ++loading;
    say('讀取中…');
    try {
      const packs = files.filter(f => /\.nolic$/i.test(f.name));
      if (packs.length > 1) return fail('一次只能打開一位病人的打包檔。');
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
      if (!data && !Object.keys(stl).length) return fail('找不到可以用的檔案。\n請拖 ortho_suite 儲存的「Diagnosis summary_姓名.json」、口掃 STL 或 .nolic 打包檔。');
      say('');
      if (data) {                                    // 換病人：先把上一位完全清掉，照片和模型才不會混在一起
        end(); current = { data, stl };
        start('photos');
      } else if (current) {                          // 只拖 STL：加到目前這位病人
        Object.assign(current.stl, stl); dropFrame(); go('model');
      } else { current = { data: { images: {}, inputs: {} }, stl }; start('model'); }
    } catch (e) { console.error(e); fail('打不開這個檔案：' + e.message); }
  }

  // ---------- 分頁 ----------
  function start(first) {
    const i = current.data.inputs;
    $('who').textContent = [i.f_name, i.f_age && i.f_age + ' 歲'].filter(Boolean).join('　');
    document.body.classList.add('open');
    ['btnEdit', 'btnPack', 'btnEnd', 'tabs'].forEach(x => { $(x).hidden = false; });
    PhotoViewer.mount($('photos'), current.data.images);
    go(first);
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
      $('info').replaceChildren(box);
      return show('info');
    }
    show('tool');
    if (frame && frame.contentWindow.ReportHost) return frame.contentWindow.ReportHost.open(m, edit);
    if (!frame) {                                    // 分析工具放在獨立的框裡，換病人時整個丟掉重開
      frame = document.createElement('iframe'); frame.title = '分析工具'; frame.src = 'tools.html';
      $('tool').append(frame);
    }
  }
  function dropFrame() { if (frame) frame.remove(); frame = null; }
  function end() {
    current = null; tab = ''; edit = false; $('btnEdit').classList.remove('on');
    dropFrame(); PhotoViewer.unmount(); $('info').replaceChildren(); $('who').textContent = '';
    document.body.classList.remove('open');
    ['btnEdit', 'btnPack', 'btnEnd', 'tabs'].forEach(x => { $(x).hidden = true; });
    $('file').value = ''; say(''); show('home');
  }

  // ---------- 打包 ----------
  const mask = n => { const a = [...(n || '')]; return a.length < 2 ? '病人' : a.length === 2 ? a[0] + '○' : a[0] + '○'.repeat(a.length - 2) + a[a.length - 1]; };
  async function makePack() {
    const stl = current.stl, c = current, miss = ['upper', 'lower'].filter(a => !stl[a]).map(a => (a === 'upper' ? '上顎' : '下顎'));
    await dialog((f, done) => {
      const a = passInput('p1', 'new-password'), b = passInput('p2', 'new-password'), err = text('p', '', 'err'), row = buttons('打包並下載', done);
      f.append(text('h2', '打包成一個檔案'),
        text('p', '照片、分析和口掃模型會合成一個加密的 .nolic 檔。' + (miss.length ? '目前沒有' + miss.join('、') + '模型；要一起放的話，先把 STL 拖進來再打包。' : '上下顎模型都會放進去。')),
        labelFor('p1', '密碼（至少 8 個字）'), a, labelFor('p2', '再輸入一次'), b,
        text('p', '忘記密碼就打不開，但可以用原本的 JSON 重新打包。', 'note'), err, row);
      f.onsubmit = async e => {
        e.preventDefault();
        if (a.value !== b.value) { err.textContent = '兩次輸入的密碼不一樣。'; return; }
        if (a.value.length < 8) { err.textContent = '密碼至少要 8 個字。'; return; }
        err.textContent = '打包中…'; row.lastChild.disabled = true;
        await new Promise(r => setTimeout(r, 30));
        try {
          const meshes = {};
          Object.keys(stl).forEach(k => { meshes[k] = BoltonCore.parseSTL(stl[k].buf); });
          const url = URL.createObjectURL(new Blob([await ReportPack.pack(c.data, meshes, a.value)])), link = document.createElement('a');
          const d = new Date(), ymd = d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
          link.href = url; link.download = `${[c.data.inputs.f_sheet, mask(c.data.inputs.f_name)].filter(Boolean).join('_').replace(/[\\/:*?"<>|]/g, '')}_${ymd}.nolic`;
          link.click(); setTimeout(() => URL.revokeObjectURL(url), 60000);
          done(true);
        } catch (x) { err.textContent = '打包失敗：' + x.message; row.lastChild.disabled = false; }
      };
    });
  }

  // ---------- 按鈕、拖放 ----------
  MODS.forEach(m => {
    const b = text('button', m.name);
    b.dataset.id = m.id; b.onclick = () => go(m.id);
    if (m.dev) b.append(text('small', '開發中'));
    $('tabs').append(b);
  });
  $('pick').onclick = () => $('file').click();
  $('file').onchange = () => { const fs = [...$('file').files]; $('file').value = ''; load(fs); };
  $('btnEnd').onclick = end;
  $('btnPack').onclick = makePack;
  $('btnFull').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {}));
  $('btnEdit').onclick = () => {
    edit = !edit; $('btnEdit').classList.toggle('on', edit);
    if (frame && frame.contentWindow.ReportHost) frame.contentWindow.ReportHost.setEdit(edit);
  };
  function dropZone(win) {
    win.addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('drag'); });
    win.addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('drag'); });
    win.addEventListener('drop', e => { e.preventDefault(); document.body.classList.remove('drag'); dropped(e.dataTransfer); });
  }
  dropZone(window);

  // 分析工具框（tools_host.js）會來拿這些
  window.REPORT = {
    get current() { return current; }, dropZone, notice,
    ready: () => { const m = MODS.find(x => x.id === tab); if (current && frame && m && m.global) frame.contentWindow.ReportHost.open(m, edit); },
  };
  const core = document.createElement('script');      // 打包時讀 STL 用（和模型工具同一個檔案）
  const cf = window.SHARED_MODULES.find(x => /bolton_core/.test(x.file));
  core.src = 'shared/' + cf.file + '?v=' + cf.v; document.head.append(core);
  end();
})();
