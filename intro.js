/* 載入動畫：放進病人檔案、讀好之後播放。黑底，金線把 LOGO 一筆一筆畫出來，光掃過之後淡出，露出病人的畫面。
   約 4 秒，點一下或按任意鍵可以跳過。由 app.js 呼叫 ReportIntro.play()。
   做法：LOGO 圖片上蓋一張遮罩，遮罩的粗線沿著 LOGO 的線條長出來，圖片就跟著露出來。 */
(function () {
  // LOGO 線條的中心線（座標＝圖片的像素 904×755）、開始時間、長度（秒）
  const LINES = [
    [[[650, 420], [688, 335], [693, 245], [660, 155], [590, 82], [500, 44], [410, 46], [330, 80], [283, 130], [276, 175], [298, 206], [350, 221], [420, 211], [490, 175], [545, 157], [590, 185], [604, 240], [585, 305], [550, 370], [534, 438]], .3, 1.5],
    [[[234, 180], [220, 260], [238, 360], [300, 450], [390, 503], [480, 512], [560, 488], [595, 435], [585, 395], [540, 374], [490, 385], [462, 420], [435, 460], [395, 462], [355, 425], [332, 355]], .5, 1.5],
    [[[455, 188], [420, 155], [370, 148], [318, 178], [296, 230], [305, 280], [345, 310], [400, 310], [460, 295], [510, 260], [533, 216]], .9, 1.1],
    [[[402, 272], [450, 260], [474, 278], [478, 312], [455, 330], [425, 335], [402, 312], [402, 272]], 1.5, .7],
  ];
  const NS = 'http://www.w3.org/2000/svg';
  const node = (tag, attrs, ...kids) => { const e = document.createElementNS(NS, tag); Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v)); e.append(...kids); return e; };
  function smooth(p) {                                // 通過每一點的平滑曲線
    let d = `M${p[0]}`;
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i - 1] || p[i], b = p[i], c = p[i + 1], e = p[i + 2] || c;
      d += `C${b[0] + (c[0] - a[0]) / 6},${b[1] + (c[1] - a[1]) / 6} ${c[0] - (e[0] - b[0]) / 6},${c[1] - (e[1] - b[1]) / 6} ${c}`;
    }
    return d;
  }

  const box = document.getElementById('intro');
  const mask = node('mask', { id: 'draw', maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: 904, height: 755 });
  LINES.forEach(([p, at, time]) => {
    const path = node('path', { d: smooth(p), pathLength: 1, class: 'line' });
    path.style.animationDelay = at + 's'; path.style.animationDuration = time + 's';
    mask.append(path);
  });
  const ramp = node('linearGradient', { id: 'ramp' }, node('stop', { offset: .85, 'stop-color': '#fff' }), node('stop', { offset: 1, 'stop-color': '#fff', 'stop-opacity': 0 }));
  mask.append(node('rect', { class: 'word', x: 0, y: 545, width: 1080, height: 210, fill: 'url(#ramp)' }));   // 簽名字：由左往右寫出來
  const size = { href: 'assets/logo.webp', width: 904, height: 755 };
  const shine = node('linearGradient', { id: 'shine' }, ...[[0, 0], [.5, .85], [1, 0]].map(([o, a]) => node('stop', { offset: o, 'stop-color': '#fffaf0', 'stop-opacity': a })));
  box.prepend(node('svg', { viewBox: '0 0 904 755', role: 'img', 'aria-label': 'Nolic orthodontics' },
    node('defs', {}, ramp, shine, mask, node('mask', { id: 'shape', style: 'mask-type:alpha' }, node('image', size))),
    node('g', { mask: 'url(#draw)' }, node('image', size)),
    node('image', Object.assign({ class: 'whole' }, size)),
    node('g', { mask: 'url(#shape)' }, node('rect', { class: 'shine', x: -320, y: -100, width: 260, height: 960, fill: 'url(#shine)' }))));

  const SKIP = ['pointerdown', 'keydown'];
  let timer = 0;
  function skip(e) { e.preventDefault(); e.stopPropagation(); leave(); }          // 只跳過動畫，不要點到後面的按鈕
  function leave() {
    clearTimeout(timer);
    SKIP.forEach(t => window.removeEventListener(t, skip, true));
    box.classList.add('out');
    timer = setTimeout(() => { box.hidden = true; box.classList.remove('play', 'out'); }, 700);
  }
  function play() {
    clearTimeout(timer);
    box.classList.remove('play', 'out'); box.hidden = false;
    void box.offsetWidth;                             // 讓瀏覽器先把動畫歸零，換病人時才會從頭播
    box.classList.add('play');
    SKIP.forEach(t => window.addEventListener(t, skip, true));
    timer = setTimeout(leave, matchMedia('(prefers-reduced-motion: reduce)').matches ? 1200 : 4100);
  }
  window.ReportIntro = { play };
})();
