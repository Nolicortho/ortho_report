/* X 光頁右側的資料：環口 X 光＝牙位圖＋診斷，側顱 X 光＝測量數據。
   資料都來自 ortho_suite 存的病例，這裡只顯示、不修改。
   ・牙位圖直接用 ortho_suite 的 pano_chart（shared/）畫，再把圖拿出來。病例裡只有牙位，沒有 X 光片上的座標。
   ・Ceph 用同一套公式和參考值（shared/formula、shared/xray_data.js）。 */
(function () {
  const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids); return e; };
  const say = (tag, pair, cls) => I18N.set(el(tag, cls), pair);

  // ---------- 從病例讀出 Pano、Ceph 的診斷 ----------
  // Diagnosis summary 的選項（病例裡存成「群組|文字」）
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
  const plain = html => new DOMParser().parseFromString(String(html || ''), 'text/html').body.textContent.replace(/\s+/g, ' ').trim();
  function collect(data) {                           // 打包時只存這幾項，不會帶到費用、治療計畫
    if (data.findings) return data.findings;
    const out = { pick: {}, molars: [], text: {} }, form = window.XRAY_DATA && window.XRAY_DATA.edits, edits = data.edits || {};
    (Array.isArray(data.optSel) ? data.optSel : []).forEach(s => {
      const [group, value] = String(s).split('|');
      if (PICK[group] && PICK[group][value]) out.pick[group] = value;
      if (!group && /^#[1-4]8$/.test(value)) out.molars.push(value);
    });
    [['ant_pct', 'd_antb_pct'], ['ant_mm', 'd_antb_mm'], ['ov_pct', 'd_ovb_pct'], ['ov_mm', 'd_ovb_mm']].forEach(([name, id]) => { const v = plain(edits[id]); if (v) out.text[name] = v; });
    // 手寫欄位是用「第幾格」記的：格數和現在的診斷頁不同（很舊的病例）就不讀，免得拿錯格
    if (form && Object.keys(edits).length === form.count) {
      Object.entries(form.keys).forEach(([name, key]) => { const v = plain(edits[key]); if (v) out.text[name] = v; });
    }
    return out;
  }

  let data = null, found = null;
  function use(d) { data = d; found = d && collect(d); }

  // ---------- 環口 X 光 ----------
  const TEETH = /^([1-4][1-8]|[5-8][1-5])$/;
  function panoMarks() {                             // { 牙位: [診斷代號] }
    const out = {};
    Object.entries((data.pano && data.pano.dx) || {}).forEach(([t, list]) => { if (TEETH.test(t) && Array.isArray(list) && list.length) out[t] = list.map(String); });
    return out;
  }
  function chart() {                                 // 請 ortho_suite 的牙位圖畫一次，拿走圖和診斷名稱
    const P = window.PanoChart, marks = panoMarks();
    if (!P || !Object.keys(marks).length) return null;
    const box = document.createElement('div');
    Object.assign(P.state, { dx: marks, primary: !!data.pano.primary || Object.keys(marks).some(t => +t > 50), note: '' });
    P.draw(box);
    const text = P.text(), svg = box.querySelector('svg').cloneNode(true);
    const kinds = [...box.querySelectorAll('[data-dx]')].map(b => ({
      id: b.dataset.dx, name: [b.title, b.firstChild.textContent.trim()], color: b.parentElement.querySelector('i').style.background,
      teeth: Object.keys(marks).filter(t => marks[t].includes(b.dataset.dx)).sort((a, b2) => a - b2),
    })).filter(k => k.teeth.length);
    Object.assign(P.state, { dx: {}, primary: false, note: '' });      // 畫完就清掉，不留病人資料
    svg.querySelectorAll('text:not([data-t])').forEach(t => {
      if (/右側/.test(t.textContent)) I18N.set(t, ['R (patient)', '病人右側 R']);
      if (/左側/.test(t.textContent)) I18N.set(t, ['L (patient)', 'L 病人左側']);
    });
    return { svg, kinds, text };
  }
  function toothIcon(svg, t) {
    const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), g = svg.querySelector(`g[data-t="${t}"]`).cloneNode(true);
    const lower = [3, 4, 7, 8].includes(Math.floor(t / 10));
    g.setAttribute('transform', lower ? 'scale(1,-1) translate(0,-62)' : '');
    s.setAttribute('viewBox', '-3 -5 30 72'); s.append(g);
    return s;
  }
  function panoRest(text) {                          // Others 裡手寫的部分（去掉牙位圖自動產生的那一段）
    let more = found.text.others || '';
    if (text && more.startsWith(text)) more = more.slice(text.length).replace(/^[;\s]+/, '');
    const note = String((data.pano && data.pano.note) || '').trim();
    return more || (found.text.others ? '' : note);
  }
  function panoLines() {
    const p = found.pick, out = [];
    if (p.cond) out.push([['Condyle head', '髁頭'], PICK.cond[p.cond]]);
    if (p.ramus) out.push([['Ramus length', '下顎枝長度'], PICK.ramus[p.ramus]]);
    if (found.molars.length) {
      const list = found.molars.join(', '), s = p.third ? PICK.third[p.third] : ['', ''];
      out.push([['Third molars', '第三大臼齒'], [`${list} ${s[0]}`.trim(), `${list} ${s[1]}`.trim()]]);
    }
    return out;
  }
  function panoPanel() {
    const c = chart(), lines = panoLines(), rest = panoRest(c && c.text), box = el('div', 'xinfo');
    box.append(say('h3', ['Panoramic Findings', '環口 X 光診斷']));
    if (c) {
      c.svg.removeAttribute('style'); c.svg.setAttribute('class', 'tooth chart'); box.append(c.svg);
      box.append(el('ul', 'marks', ...c.kinds.map(k => {
        const icon = toothIcon(c.svg, k.teeth[0]), dot = el('i'); icon.setAttribute('class', 'tooth'); dot.style.background = k.color;
        return el('li', '', icon, el('div', '', el('b', '', k.teeth.map(t => '#' + t).join(', ')), el('span', '', dot, say('span', k.name))));
      })));
    }
    if (lines.length) box.append(el('dl', '', ...lines.flatMap(([a, b]) => [say('dt', a), say('dd', b)])));
    if (rest) box.append(say('h4', ['Notes', '補充']), el('p', '', rest));
    return box;
  }
  const hasPano = () => !!(Object.keys(panoMarks()).length || panoLines().length || panoRest(''));

  // ---------- 側顱 X 光 ----------
  // [英文, 中文, 公式表的儲存格, 單位, 參考值的名稱, Diagnosis summary 的欄位]
  const MAIN = [
    [['Skeletal', '骨骼'], [['SNA', 'O3', '°'], ['SNB', 'O4', '°'], ['ANB', 'O5', '°'], ['AB', 'R3', 'mm', 'AB vector'], ['Mx/Md', 'R16', '%'], ['SN-FH', 'O10', '°'], ['SN-MP', 'O12', '°']]],
    [['Dental', '牙齒'], [['U1-SN', 'U3', '°'], ['U1-L1', 'U4', '°', '∠1'], ['L1-MP', 'U6', '°'], ['AU', 'R5', 'mm', 'AU vector'], ['BL', 'R6', 'mm', 'BL vector']]],
  ];
  const MORE = [
    [['Skeletal', '骨骼'], [['A-Nv', 'O6', 'mm'], ['Pg-Nv', 'O7', 'mm'], ['NAP', 'O8', '°'], ['SN-OP', 'O11', '°'], ['UFH', 'O14', '%'], ['LFH', 'O15', '%'], ['UL', 'R4', 'mm'], ['Wits', 'R20', 'mm']]],
    [['Jaw triangle', '顎骨三角'], [['Ar-A', 'R8', 'mm'], ['Ar-Gn', 'R9', 'mm'], ['A-Gn', 'R10', 'mm'], ['角1', 'R12', '°'], ['角2', 'R13', '°'], ['角3', 'R14', '°']]],
    [['Dental', '牙齒'], [['L1-OP', 'U5', '°'], ['U1-NP', 'U8', 'mm'], ['U1-NA', 'O26', 'mm'], ['L1-NB', 'O28', 'mm'], ['UADH', 'U10', 'mm'], ['UPDH', 'U11', 'mm'], ['LADH', 'U12', 'mm'], ['LPDH', 'U13', 'mm']]],
    [['Facial', '軟組織'], [['E-line (U)', 'O32', 'mm'], ['E-line (L)', 'O33', 'mm']]],
  ];
  // 公式表裡 25 點的順序（第 1 點在 C3、D3）；和 ortho_suite 的 ceph_tool 一樣
  const POINTS = ['S', 'N', 'Po', 'Or', 'Ar', 'ANS', 'PNS', 'A', 'B', 'Pog', 'Gn', 'Me', 'Go', 'U1 edge', 'U1 apical', 'L1 edge', 'L1 apical', 'U6', 'L6',
    '鼻尖', '上唇凸點', '下唇凸點', '下巴凸點', '點1', '點2'];
  function compute() {                               // 點齊才算；回傳 儲存格 → 數值
    const c = data.ceph || {}, web = c.webceph, src = web || c.pts || {}, X = window.XRAY_DATA;
    if (!X || !window.CephSheet || POINTS.slice(0, web ? 23 : 25).some(k => !Array.isArray(src[k]))) return null;
    const s = new window.CephSheet(X.formulas, { exact: true });
    POINTS.forEach((k, i) => { const p = web && i > 22 ? [0, i === 23 ? 0 : 10] : src[k]; s.set('C' + (3 + i), p[0]); s.set('D' + (3 + i), p[1]); });
    s.set('C29', web ? 10 : +c.mm || 0);
    return cell => { const v = s.get(cell); return typeof v === 'number' && isFinite(v) ? Math.round(v * 10) / 10 : null; };
  }
  function norm(key) {                               // 台大參考值，依年齡、性別；規則和 ortho_suite 一樣
    const N = (window.XRAY_DATA || {}).norms, i = data.inputs || {}, age = parseInt(i.f_age, 10);
    if (!N) return '';
    const g = isNaN(age) ? '' : age <= 8 ? '6-8' : age <= 11 ? '9-11' : age <= 14 ? '12-14' : '15-18', sex = i.f_sex === '♂' ? 'M' : i.f_sex === '♀' ? 'F' : '';
    if (key === 'L1-MP' && !sex) return `M ${N['15-18 M'][key]} / F ${N['15-18 F'][key]}`;
    if (/^(Mx\/Md|角.|Ar-A)$/.test(key) && !(g && sex)) return '';
    return (N[`${g || '15-18'} ${sex || 'M'}`] || {})[key] || '';
  }
  function cephRows() {
    const calc = compute(), typed = found.text, num = s => (/^[+-]?\d+(\.\d+)?$/.test(s) ? +s : null);
    const field = r => r[3] || r[0], filled = MAIN.flatMap(g => g[1]).filter(r => typed[field(r)]);
    // 以醫師填進 Diagnosis summary 的數字為準；沒填才用定點算。兩邊不一樣時不顯示算出來的其他項目
    const same = calc && filled.every(r => { const v = num(typed[field(r)]); return v !== null && Math.abs(v - calc(r[1])) < 0.11; });
    const main = r => (filled.length ? typed[field(r)] || null : calc && calc(r[1]));
    const table = (groups, get) => groups.map(([name, rows]) => [name, rows.map(r => ({ name: r[0], unit: r[2], v: get(r), norm: norm(r[0]) })).filter(r => r.v !== null && r.v !== undefined)]).filter(g => g[1].length);
    return { main: table(MAIN, main), more: same ? table(MORE, r => calc(r[1])) : [] };
  }
  function cephTable(groups) {
    const t = el('table'), head = el('tr', '', say('th', ['Measurement', '項目']), say('th', ['Value', '數值']), say('th', ['Norm', '參考值']));
    t.append(el('thead', '', head));
    groups.forEach(([name, rows]) => {
      const th = say('th', name); th.colSpan = 3;
      t.append(el('tbody', '', el('tr', 'grp', th), ...rows.map(r => {
        const m = /^(-?[\d.]+)±([\d.]+)$/.exec(r.norm), v = parseFloat(r.v), isNum = /^[+-]?[\d.]+$/.test(String(r.v));
        const off = m && isNum ? (v > +m[1] + +m[2] ? 'high' : v < m[1] - m[2] ? 'low' : 'ok') : '';
        const label = /^角/.test(r.name) ? say('td', ['Angle ' + r.name[1], r.name]) : el('td', '', r.name);
        return el('tr', '', label, el('td', 'v', el('span', 'val ' + off, (isNum ? `${v} ${r.unit}` : String(r.v)) + (off === 'high' ? ' ↑' : off === 'low' ? ' ↓' : ''))), el('td', 'n', r.norm));
      })));
    });
    return t;
  }
  function cephPanel() {
    const { main, more } = cephRows(), p = found.pick, box = el('div', 'xinfo');
    const tags = ['skclass', 'mpa', 'au', 'bl'].filter(k => p[k]).map(k => say('span', PICK[k][p[k]]));
    box.append(say('h3', ['Ceph Analysis', '側顱測量']));
    if (tags.length) box.append(el('div', 'tags', ...tags));
    if (main.length) box.append(cephTable(main));
    if (more.length) box.append(el('details', '', say('summary', ['More measurements', '其他數值']), cephTable(more)));
    if (found.text.transverse) box.append(say('h4', ['Transverse', '橫向']), el('p', '', found.text.transverse));
    if (main.length) box.append(say('p', ['Norms: NTUH, by age and sex', '參考值：台大，依年齡、性別'], 'foot-note'));
    return box;
  }
  const hasCeph = () => !!(cephRows().main.length || ['skclass', 'mpa', 'au', 'bl'].some(k => found.pick[k]));

  const KIND = {
    xray_pano: { has: hasPano, panel: panoPanel, name: ['Annotations', '診斷標記'] },
    xray_ceph: { has: hasCeph, panel: cephPanel, name: ['Ceph Data', '測顱數據'] },
  };
  window.XrayInfo = {
    use, collect,
    get: key => (data && KIND[key] && KIND[key].has() ? KIND[key] : null),
    badges: key => { const c = key === 'xray_pano' && data ? chart() : null; return c ? c.kinds.map(k => k.name.map(n => `${n} ${k.teeth.length}`)) : []; },
  };
})();
