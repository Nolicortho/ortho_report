/* 治療計畫的小浮層：右上角「Tx Plan」或 P 鍵開關，Esc 收起。
   內容只來自 ReportPack.extractTxPlan()（pack.js），那裡已經排除費用、生日、簽名和同意書。
   直接拖 JSON 和打開 .nolic 都走同一條路。 */
(function () {
  const box = document.getElementById('txPlan'), button = document.getElementById('btnTx');
  let plan = null;

  const el = (tag, pair, cls) => {
    const e = document.createElement(tag);
    if (pair) I18N.set(e, pair);
    if (cls) e.className = cls;
    return e;
  };
  const list = lines => {
    const ul = el('ul');
    lines.forEach(x => {
      const li = el('li');
      li.textContent = x;
      ul.append(li);
    });
    return ul;
  };
  const chips = o => {
    const row = el('p', '', 'tx-chips');
    ReportPack.LEVELS.filter(x => o.level.includes(x[0])).forEach(x => row.append(el('span', x)));
    ReportPack.METHODS.filter(x => o.method.includes(x[0])).forEach(x => row.append(el('span', x, 'main')));
    return row;
  };
  function finish(f) {                                // 結束時的咬合關係（治療目標）
    const row = (name, r, l) => {
      const tr = el('tr');
      const cell = v => {
        const td = el('td');
        td.textContent = v || '–';
        return td;
      };
      tr.append(el('th', name), cell(r), cell(l));
      return tr;
    };
    const table = el('table'), head = el('tr');
    head.append(el('th'), el('th', ['R', '右']), el('th', ['L', '左']));
    table.append(head);
    if (f.canR || f.canL) table.append(row(['Canine', '犬齒'], f.canR, f.canL));
    if (f.molR || f.molL) table.append(row(['Molar', '臼齒'], f.molR, f.molL));
    return table;
  }
  function draw() {
    const top = el('div', '', 'tx-head'), shut = el('button', '×', 'quiet');
    I18N.set(shut, ['Close (Esc)', '關閉（Esc）'], 'title');
    I18N.set(shut, ['Close (Esc)', '關閉（Esc）'], 'aria-label');
    shut.onclick = close;
    top.append(el('h2', ['Treatment Plan', '治療計畫']), shut);
    box.replaceChildren(top);
    if (!plan) {
      box.append(el('p', ['This file has no treatment plan summary yet.', '此檔案尚未包含治療計畫摘要。'], 'tx-none'));
      return;
    }
    plan.options.forEach((o, i) => {
      const marks = o.level.length + o.method.length, goal = Object.keys(o.finish).length;
      if (!marks && !goal && !o.plan.length && !o.notes.length) return;
      const part = el('section');
      part.append(el('h3', [`Option ${i + 1}`, `選項${'一二'[i]}`]));
      if (marks) part.append(chips(o));
      if (o.plan.length) part.append(list(o.plan));
      if (o.notes.length) part.append(el('h4', ['Clinical notes', '臨床備註']), list(o.notes));
      if (goal) part.append(el('h4', ['Finish position', '治療目標（結束時的咬合）']), finish(o.finish));
      box.append(part);
    });
  }
  function open() {
    if (button.hidden) return;                        // 還沒打開病人
    draw();
    box.hidden = false;
    button.classList.add('on');
    button.setAttribute('aria-expanded', 'true');
    box.scrollTop = 0;
  }
  function close() {
    box.hidden = true;
    box.replaceChildren();
    button.classList.remove('on');
    button.setAttribute('aria-expanded', 'false');
  }
  const toggle = () => (box.hidden ? open() : close());

  function use(data) {                                // 換病人、結束：先收起來、清空，再換成新的計畫
    close();
    plan = data ? ReportPack.extractTxPlan(data) : null;
  }
  function key(e) {                                   // 用掉這個按鍵就回傳 true；分析工具的框也會送按鍵過來
    if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) && e.target.type !== 'range') return false;
    if (document.querySelector('dialog[open]')) return false;
    if (e.key === 'Escape' && !box.hidden) {
      close();
      return true;
    }
    const letter = e.code === 'KeyP' || String(e.key).toLowerCase() === 'p';
    if (!letter || e.repeat || e.ctrlKey || e.metaKey || e.altKey || button.hidden) return false;
    toggle();
    return true;
  }
  window.addEventListener('keydown', e => {
    if (!key(e)) return;
    e.preventDefault();
    e.stopImmediatePropagation();                     // Esc 只收浮層，不會同時離開放大的照片
  }, true);
  button.onclick = toggle;
  window.TxPlan = { use, key, close };
})();
