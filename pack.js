/* 打包檔（.nolic）：把矯正報告用得到的資料和口掃模型合成一個檔案，可以加密碼。
   格式：'NOLIC1'（6）＋是否加密（1）＋保留（1）＋鹽（16）＋IV（12）＋內容
   內容（壓縮後，再視需要加密）：檔頭長度（4）＋檔頭 JSON ＋ 病例 JSON ＋ 模型
   加密：PBKDF2-SHA256 600,000 次 → AES-256-GCM，都是瀏覽器內建功能。
   正本在 ortho_suite/suite/web/shared/pack.js，用 update_modules.bat 帶到矯正報告。兩個程式用同一份，格式才會一樣。
   放進檔案的內容只有 slim() 列出來的項目；手寫的文字還會經過 cleanLines()，有費用或個資的那一行整行不放。 */
(function (root) {
  const MAGIC = 'NOLIC1', HEAD = 36, ITER = 600000;
  const enc = new TextEncoder(), dec = new TextDecoder();
  const say = pair => (root.I18N ? root.I18N.t(pair) : pair[1]);

  async function pipe(bytes, stream) {
    return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
  }
  async function keyOf(password, salt) {
    const base = await crypto.subtle.importKey('raw', enc.encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITER }, base,
      { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  function concat(parts) {
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    parts.forEach(p => { out.set(p, at); at += p.length; });
    return out;
  }

  // ---- 模型：座標取到 0.005 mm，重複的頂點只存一次（約剩原本的五分之一） ----
  function encodeMesh(pos) {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < pos.length; i++) {
      const a = i % 3;
      if (pos[i] < min[a]) min[a] = pos[i];
      if (pos[i] > max[a]) max[a] = pos[i];
    }
    const step = Math.max(0.005, ...[0, 1, 2].map(a => (max[a] - min[a]) / 65535));
    const n = pos.length / 3, index = new Int32Array(n), verts = [], seen = new Map();
    for (let i = 0; i < n; i++) {
      const q = [0, 1, 2].map(a => Math.round((pos[i * 3 + a] - min[a]) / step));
      const key = q[0] + q[1] * 65536 + q[2] * 4294967296;
      let id = seen.get(key);
      if (id === undefined) { id = seen.size; seen.set(key, id); verts.push(q[0], q[1], q[2]); }
      index[i] = id;
    }
    const nv = seen.size, v = new Uint16Array(nv * 3), d = new Int32Array(n);
    for (let a = 0; a < 3; a++) for (let i = 0; i < nv; i++) v[a * nv + i] = verts[i * 3 + a] - (i ? verts[(i - 1) * 3 + a] : 0);
    for (let i = 0; i < n; i++) d[i] = index[i] - (i ? index[i - 1] : 0);
    return { meta: { min, step, nv, n }, bytes: concat([new Uint8Array(v.buffer), new Uint8Array(d.buffer)]) };
  }
  function decodeMesh(meta, bytes) {               // → 標準的二進位 STL，模型工具可以直接讀
    const { min, step, nv, n } = meta, copy = bytes.slice().buffer;
    const v = new Uint16Array(copy.slice(0, nv * 6)), d = new Int32Array(copy.slice(nv * 6));
    for (let a = 0; a < 3; a++) for (let i = 1; i < nv; i++) v[a * nv + i] += v[a * nv + i - 1];
    const tris = n / 3, out = new DataView(new ArrayBuffer(84 + tris * 50));
    out.setUint32(80, tris, true);
    let id = 0;
    for (let i = 0; i < n; i++) {
      id += d[i];
      const at = 84 + Math.floor(i / 3) * 50 + 12 + (i % 3) * 12;
      for (let a = 0; a < 3; a++) out.setFloat32(at + a * 4, min[a] + v[a * nv + id] * step, true);
    }
    return out.buffer;
  }

  // ---------- 手寫文字：只要有費用或個資，那一行就整行不要 ----------
  const PRIVATE = [
    /費|價|金額|元整|\d\s*元|[$€¥]|TWD|[\d一二三四五六七八九十百]\s*萬|萬元|分期|頭期|訂金|定金|尾款|付款|付清|繳|匯款|刷卡|現金|折扣|優惠/i,
    /\bNTD?\b/,
    /\bfees?\b|\bcosts?\b|\bprices?\b|\bpay(ment|ing)?s?\b|\bdeposit|\binstal+ments?\b|\bdiscount|\bdollars?\b/i,
    /\d{1,3}(,\d{3})+|\d{5,}|\d\s*k\b|\d{2,}\s*w\b/i,                               // 160,000、160000、160k、16w
    /(^|[^\d.])(?!19\d\d|20\d\d)\d{4}(?![\d.])/,                                    // 四位數（年份除外），例如 5000
    /生日|出生|\bbirth|\bDOB\b|身分證|身份證|電話|手機|地址|信箱|簽名|簽署|同意書|\bphone\b|\bconsent\b|\bsignature\b/i,
    /[A-Z][12]\d{8}/i,                                                              // 身分證字號
    /(^|\D)0\d{1,3}[-\s]?\d{3,4}[-\s]?\d{3,4}/,                                     // 電話
    /(19|20)\d\d\s*[./年-]\s*\d{1,2}\s*[./月-]\s*\d{1,2}/,                          // 完整日期（可能是生日）
    /(^|\D)(49|[5-9]\d|1[01]\d)\s*[./年-]\s*(0?[1-9]|1[0-2])\s*[./月-]\s*([12]\d|3[01]|0?[1-9])(\D|$)/,   // 民國日期；不會誤刪 14.24.34.44 這種牙位
    /[\w.+-]+@[\w-]+\.\w+/,
  ];
  const isPrivate = line => {
    const t = String(line).normalize('NFKC');         // 全形數字、符號先換成半形再檢查
    return PRIVATE.some(rule => rule.test(t));
  };
  const plain = html => new DOMParser().parseFromString(String(html || ''), 'text/html').body.textContent;
  function linesOf(html) {                            // 診斷頁的手寫欄位（HTML）→ 一行一行的純文字
    const text = String(html || '').replace(/<br\b[^>]*>|<\/?(div|p|li|tr)\b[^>]*>/gi, '\n');
    return plain(text).split(/\n/).map(x => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
  }
  const cleanLines = lines => lines.filter(x => !isPrivate(x));
  const cleanText = html => cleanLines(linesOf(html)).join(' ');

  // ---------- 治療計畫：只挑臨床內容 ----------
  // 白名單。費用（opt_fee、fee_…、c_fee_…）、生日、簽名、同意書的欄位都不在裡面，不會讀
  const LEVELS = [['Simple', '簡單'], ['Moderate', '中等'], ['Difficult', '困難'], ['Special', '特殊']];
  const METHODS = [['Extraction', '拔牙'], ['Non-extraction', '不拔牙'], ['TADs', '骨釘'], ['Orthognathic surgery', '正顎手術']];
  const CLASSES = ['I', 'II', 'III', 'X'];
  const TICKS = { total: 57, first: 33 };             // 計畫書的 ☐ 在病例裡只記「第幾個」：全部 57 個，選項一從第 33 個開始
  const BLANKS = [                                    // 計畫書原本就印好、還沒改過的句子＝沒有填
    '兒童青少年第一階段矯正 or 局部矯正 or 全口矯正',
    '矯正裝置：功能矯正裝置 or 固定式矯正裝置 or 隱形矯正裝置',
    '前置作業：', '矯正需求：',
    '※可能需要右上/右下/左上/左下骨釘',
    '※療程中須配合配戴橡皮筋，若配合程度不佳會影響矯正成果。',
    '※前牙區牙齦較薄，若有牙齦萎縮現象則須牙周手術補肉。',
    '※需要調整上顎or下顎前牙牙齒大小、外型。',
    '※其他區域咬合維持不動。',
    '※治療結束後沒有維持器。',
  ];
  const HOLDERS = BLANKS.slice(0, 5).concat(BLANKS[7]);        // 這幾句還沒選好就是空的，單獨留著沒有意思
  function planLines(html) {
    const lines = linesOf(html);
    if (lines.every(x => BLANKS.includes(x))) return [];
    return lines.filter(x => !HOLDERS.includes(x));
  }
  function checkedPlan(plan) {                        // 打包檔裡已經整理好的計畫：再檢查一次，只留認得的項目
    const strings = (list, allowed) => (Array.isArray(list) ? list : []).filter(x => typeof x === 'string' && (!allowed || allowed.includes(x)));
    const names = list => list.map(x => x[0]);
    const options = (plan && Array.isArray(plan.options) ? plan.options : []).slice(0, 2).map(o => {
      const f = (o && o.finish) || {}, finish = {};
      ['canR', 'canL', 'molR', 'molL'].forEach(k => {
        if (CLASSES.includes(f[k])) finish[k] = f[k];
      });
      return {
        level: strings(o && o.level, names(LEVELS)),
        method: strings(o && o.method, names(METHODS)),
        plan: cleanLines(strings(o && o.plan)),
        notes: cleanLines(strings(o && o.notes)),
        finish,
      };
    });
    const filled = o => o.level.length || o.method.length || o.plan.length || o.notes.length || Object.keys(o.finish).length;
    return options.some(filled) ? { options } : null;
  }
  function extractTxPlan(data) {                      // 沒有填治療計畫就回傳 null
    if (!data) return null;
    if (data.txPlan) return checkedPlan(data.txPlan);
    const edits = data.edits || {}, inputs = data.inputs || {}, chk = Array.isArray(data.chk) ? data.chk : [];
    const ticked = (option, from, list) => list.map(x => x[0]).filter((name, i) =>
      chk.length === TICKS.total && chk[TICKS.first + option * 8 + from + i] === '☑');
    return checkedPlan({
      options: [0, 1].map(i => {
        const n = i + 1;
        return {
          level: ticked(i, 0, LEVELS),
          method: ticked(i, 4, METHODS),
          plan: planLines(edits['plan_opt' + n]),
          notes: linesOf(edits['tx_opt' + n]),
          finish: { canR: inputs[`fp${n}_can_r`], canL: inputs[`fp${n}_can_l`], molR: inputs[`fp${n}_mol_r`], molL: inputs[`fp${n}_mol_l`] },
        };
      }),
    });
  }
  function hiddenLines(data) {                        // 治療計畫裡有幾行因為費用或個資沒有放進去
    const edits = (data && data.edits) || {};
    return [1, 2].flatMap(n => [...planLines(edits['plan_opt' + n]), ...linesOf(edits['tx_opt' + n])]).filter(isPrivate).length;
  }

  // ---------- 環口、側顱 X 光和空間分析的診斷 ----------
  // 選項在病例裡存成「群組|文字」。只有這裡列出來的才會放進打包檔
  const PICK = {
    cond: { Intact: ['Intact', '完整'], erosive: ['Erosive', '侵蝕'], discontinuation: ['Discontinuation', '不連續'] },
    ramus: { Symmetric: ['Symmetric', '對稱'], asymmetric: ['Asymmetric', '不對稱'] },
    third: { present: ['present', '存在'], missing: ['missing', '缺少'] },
    skclass: { I: ['Skeletal Class I', '骨性一級'], II: ['Skeletal Class II', '骨性二級'], III: ['Skeletal Class III', '骨性三級'] },
    mpa: { Low: ['Low MPA', '低下顎平面角'], Average: ['Average MPA', '正常下顎平面角'], High: ['High MPA', '高下顎平面角'] },
    au: { pro: ['U1 protrusive', '上門牙前突'], retro: ['U1 retrusive', '上門牙後縮'] },
    bl: { pro: ['L1 protrusive', '下門牙前突'], retro: ['L1 retrusive', '下門牙後縮'] },
    // 下面四個給模型檢視的 Bolton 用（tools_space.js）：上下牙弓空間、Bolton 哪一顎偏大
    usp: { deficient: ['Deficient', '不足'], excess: ['Excess', '多出'] }, lsp: { deficient: ['Deficient', '不足'], excess: ['Excess', '多出'] },
    ab: { upper: ['Upper', '上顎'], lower: ['Lower', '下顎'] }, ob: { upper: ['Upper', '上顎'], lower: ['Lower', '下顎'] },
  };
  function findings(data) {
    const got = data.findings;
    if (got) {                                        // 打包檔裡已經整理好的
      const text = {};
      Object.entries(got.text || {}).forEach(([k, v]) => {
        if (typeof v === 'string' && !isPrivate(v)) text[k] = v;
      });
      return { pick: got.pick || {}, molars: got.molars || [], text };
    }
    const out = { pick: {}, molars: [], text: {} }, edits = data.edits || {};
    const form = root.XRAY_DATA && root.XRAY_DATA.edits;          // 手寫欄位是第幾格：矯正報告由 sync_modules.py 產生，工作站由 report_export.js 算
    (Array.isArray(data.optSel) ? data.optSel : []).forEach(s => {
      const [group, value] = String(s).split('|');
      if (PICK[group] && PICK[group][value]) out.pick[group] = value;
      if (!group && /^#[1-4]8$/.test(value)) out.molars.push(value);
    });
    const put = (name, html) => {
      const v = cleanText(html);
      if (v) out.text[name] = v;
    };
    put('ant_pct', edits.d_antb_pct);
    put('ant_mm', edits.d_antb_mm);
    put('ov_pct', edits.d_ovb_pct);
    put('ov_mm', edits.d_ovb_mm);
    // 格數和現在的診斷頁不同（很舊的病例）就不讀，免得拿錯格
    if (form && Object.keys(edits).length === form.count) Object.entries(form.keys).forEach(([name, key]) => put(name, edits[key]));
    return out;
  }

  // 只留矯正報告用得到的資料：生日、費用、簽名、同意書內容都不放進去
  function slim(data) {
    const i = data.inputs || {}, pano = data.pano && Object.assign({}, data.pano, { note: cleanText(data.pano.note) });
    return {
      images: data.images, face: data.face, sim: data.sim, ceph: data.ceph, bolton: data.bolton, vto: safeNames(data.vto),
      pano, findings: findings(data),                 // 環口、側顱 X 光的診斷和數據（只挑需要的幾項，不會放整份診斷）
      txPlan: extractTxPlan(data),                    // 治療計畫：只有臨床內容
      inputs: { f_name: i.f_name, f_age: i.f_age, f_sex: i.f_sex, f_sheet: i.f_sheet },
    };
  }
  function safeNames(vto) {                           // VTO 計畫的名稱是自己打的，也要檢查
    if (!vto || !Array.isArray(vto.plans)) return vto;
    const plans = vto.plans.map((p, i) => (p && isPrivate(p.name || '') ? Object.assign({}, p, { name: 'Plan ' + (i + 1) }) : p));
    return Object.assign({}, vto, { plans });
  }

  async function pack(data, meshes, password) {    // meshes：{ upper: Float32Array, lower: Float32Array }
    const json = enc.encode(JSON.stringify(slim(data))), parts = [json], head = { json: json.length, meshes: [] };
    for (const arch of ['upper', 'lower']) {
      if (!meshes[arch]) continue;
      const m = encodeMesh(meshes[arch]);
      head.meshes.push({ arch, len: m.bytes.length, meta: m.meta });
      parts.push(m.bytes);
    }
    const h = enc.encode(JSON.stringify(head)), len = new Uint8Array(4);
    new DataView(len.buffer).setUint32(0, h.length, true);
    let body = await pipe(concat([len, h, ...parts]), new CompressionStream('gzip'));
    const top = new Uint8Array(HEAD);
    top.set(enc.encode(MAGIC));
    if (password) {
      const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
      top[6] = 1; top.set(salt, 8); top.set(iv, 24);
      body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: top }, await keyOf(password, salt), body));
    }
    return concat([top, body]);
  }

  function inspect(buf) {
    const b = new Uint8Array(buf);
    if (b.length < HEAD || dec.decode(b.slice(0, 6)) !== MAGIC) throw new Error(say(['This is not an Orthodontic Report pack.', '這不是矯正報告的打包檔。']));
    return { encrypted: b[6] === 1 };
  }

  async function unpack(buf, password) {
    const { encrypted } = inspect(buf), b = new Uint8Array(buf), top = b.slice(0, HEAD);
    let body = b.slice(HEAD);
    if (encrypted) {
      const key = await keyOf(password || '', top.slice(8, 24));
      try {
        body = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: top.slice(24, 36), additionalData: top }, key, body));
      } catch (e) { throw new Error(say(['Wrong password, or the file is damaged.', '密碼不對，或檔案損壞。'])); }
    }
    const raw = await pipe(body, new DecompressionStream('gzip'));
    const hl = new DataView(raw.buffer).getUint32(0, true), head = JSON.parse(dec.decode(raw.slice(4, 4 + hl)));
    let at = 4 + hl;
    const data = JSON.parse(dec.decode(raw.slice(at, at + head.json))), stl = {};
    at += head.json;
    head.meshes.forEach(m => {
      stl[m.arch] = { name: m.arch + '.stl', buf: decodeMesh(m.meta, raw.slice(at, at + m.len)) };
      at += m.len;
    });
    return { data, stl };
  }

  root.ReportPack = { pack, unpack, inspect, slim, findings, extractTxPlan, hiddenLines, isPrivate, PICK, LEVELS, METHODS };
})(typeof window !== 'undefined' ? window : globalThis);
