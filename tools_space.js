/* 模型檢視 → Bolton 最下面的「診斷：需要多少空間」。
   先用醫師填在 Diagnosis summary 的數字；沒填的才用模型量到的牙齒寬度、牙弓線算（會註明）。
   公式和 ortho_suite 的 calcBolton() 一樣：理想比例 Anterior 77.2%、Overall 91.3%。 */
(function () {
  const ARCH = { upper: ['Upper', '上顎'], lower: ['Lower', '下顎'] };
  const RATIO = [['ant', 0.772, '33', ['Anterior Bolton', 'Anterior Bolton']], ['ov', 0.913, '66', ['Overall Bolton', 'Overall Bolton']]];
  const num = v => { const m = /[-+−]?\d+(\.\d+)?/.exec(String(v == null ? '' : v)); return m ? parseFloat(m[0].replace('−', '-')) : null; };
  const mm = v => Math.abs(v).toFixed(1) + ' mm';
  const zero = v => Math.abs(v) < 0.05;

  function space(arch, found, tool) {                 // 正＝空間不足，負＝空間有多
    const pick = found.pick[arch === 'upper' ? 'usp' : 'lsp'], typed = num(found.text['space ' + arch]);
    if (typed !== null && (pick || typed === 0)) return { v: pick === 'excess' ? -Math.abs(typed) : Math.abs(typed) };
    const sasr = num(found.text['SA-SR ' + arch]);     // S.A.−S.R.：負的才是不足，和上面相反
    if (sasr !== null) return { v: -sasr };
    const arc = (tool.state[arch] || {}).arc || {}, sr = tool.sr(arch);
    return arc.on && arc.SA != null && sr != null ? { v: sr - arc.SA, measured: true } : null;
  }
  function bolton(key, ideal, teeth, found, tool) {    // 回傳哪一顎的牙齒偏大（side）、多出多少（excess）、另一顎需要多少（need）
    const side = found.pick[key === 'ant' ? 'ab' : 'ob'], pct = num(found.text[key + '_pct']), typed = num(found.text[key + '_mm']);
    if (side && typed !== null) return { pct, side, excess: Math.abs(typed), need: side === 'lower' ? Math.abs(typed) / ideal : Math.abs(typed) * ideal };
    const u = (tool.sums('upper') || {})[teeth], l = (tool.sums('lower') || {})[teeth];
    if (!u || !l) return null;
    const lower = l / u > ideal;
    return { pct: l / u * 100, side: lower ? 'lower' : 'upper', excess: lower ? l - ideal * u : u - l / ideal, need: lower ? l / ideal - u : ideal * u - l, measured: true };
  }

  function rows(found, tool) {                         // [項目, 結果的文字們, 顏色, 是不是模型算的]
    const out = [];
    Object.keys(ARCH).forEach(a => {
      const s = space(a, found, tool), name = [ARCH[a][0] + ' arch space', ARCH[a][1] + '空間'];
      if (!s) return;
      out.push([name, [zero(s.v) ? ['Balanced', '剛好'] : s.v > 0 ? ['Deficient ' + mm(s.v), '不足 ' + mm(s.v)] : ['Excess ' + mm(s.v), '多出 ' + mm(s.v)]], zero(s.v) ? '' : s.v > 0 ? 'short' : 'extra', s.measured]);
    });
    RATIO.forEach(([key, ideal, teeth, name]) => {
      const b = bolton(key, ideal, teeth, found, tool);
      if (!b) return;
      const p = b.pct ? '　' + b.pct.toFixed(1) + '%' : '', other = ARCH[b.side === 'lower' ? 'upper' : 'lower'], big = ARCH[b.side];
      out.push([name.map(n => n + p), zero(b.excess) ? [['Balanced', '剛好']]
        : [[`${other[0]} needs ${mm(b.need)}`, `${other[1]}需要 ${mm(b.need)}`], [`(or ${big[0].toLowerCase()} excess ${mm(b.excess)})`, `（或${big[1]}多出 ${mm(b.excess)}）`]], zero(b.excess) ? '' : 'short', b.measured]);
    });
    return out;
  }
  const el = (tag, cls, t) => { const e = document.createElement(tag); if (cls) e.className = cls; if (t) e.textContent = t; return e; };

  function render(sc, found, tool, t) {
    const old = sc.querySelector('.space-box');
    if (old) old.remove();
    if (tool.state.mode !== 'bolton') return;
    const list = rows(found, tool), box = el('div', 'space-box'), table = el('table');
    box.append(el('h4', '', t(['Space Needed (Diagnosis)', '診斷：需要多少空間'])));
    list.forEach(([name, lines, color, measured]) => {
      const tr = el('tr'), a = el('td', '', t(name)), b = el('td', 'v ' + color);
      if (measured) a.append(el('small', '', t(['From models', '由模型計算'])));
      lines.forEach((x, i) => b.append(el(i ? 'small' : 'b', '', t(x))));
      tr.append(a, b); table.append(tr);
    });
    if (list.length) box.append(table);
    if (!list.some((r, i) => i < 2 && /space$/.test(r[0][0]))) box.append(el('p', '', t(['Arch space (SA / SR) is not in the diagnosis yet. Fill it in ortho_suite and save the case again.', '診斷裡還沒有牙弓空間（SA／SR）。請在 ortho_suite 填好，再重新儲存病例。'])));
    sc.append(box);
  }
  window.ToolsSpace = { render, rows };
})();
