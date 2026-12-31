/* 分析工具的英文版：工具本身（shared/）是中文、不能改，所以在它畫出文字的時候換成英文。
   ・網頁上的字：工具一更新畫面就檢查一次，把中文換掉；切回中文時還原。
   ・畫在圖上的字：畫之前先換。
   工具裡出現沒有翻到的中文，就在 WORDS 加一行。長的詞會先比對。 */
(function () {
  const WORDS = {
    // 共用
    '亮度': 'Brightness', '對比': 'Contrast', '還原': 'Reset', '整張': 'Fit', '放大': 'Zoom in', '縮小': 'Zoom out', '正面': 'Frontal', '微笑': 'Smile', '側面': 'Profile', '側貌': 'Profile',
    '往左': 'to L', '往右': 'to R', '偏左': 'to L', '偏右': 'to R', '右高': 'R higher', '右低': 'R lower', '左高': 'L higher', '左低': 'L lower', '→ 左': '→ L', '← 右': '← R',
    '局部放大：滑鼠移到圖上': 'Magnifier',
    // 外觀分析
    '不對稱': 'Asymmetry', '垂直比例': 'Vertical', '橫向五等分': 'Facial fifths', '原圖': 'Original', '角度': 'Angles',
    '下巴偏移': 'Chin deviation', '下巴正中 0.0 mm': 'Chin centered 0.0 mm', '下顎偏斜角': 'Mandibular deviation angle', '瞳孔線傾斜（跟照片水平比）': 'Pupil line cant (vs. photo horizontal)',
    '嘴角線傾斜（跟瞳孔線比）': 'Lip commissure cant (vs. pupil line)', '下顎下緣長 右÷左': 'Mandibular border length R÷L', '下顎角寬÷顴骨寬': 'Bigonial ÷ bizygomatic width',
    '下顎角 右': 'Gonial angle R', '下顎角 左': 'Gonial angle L', 'mm 換算：': 'mm scale: ', '假設瞳距': 'assumed pupil distance', '（依年齡、性別估計）': ' (by age and sex)', '（手動）': ' (manual)',
    '（中 1/3＝1）': ' (middle third = 1)', '上 1/3': 'Upper third', '中 1/3': 'Middle third', '下 1/3': 'Lower third', '下臉 上唇＝1：下唇＋頦': 'Lower face, upper lip = 1 : lower lip + chin',
    '嘴唇': 'Lips', '上下唇間隙': 'Interlabial gap', '（中間＝1）': ' (middle = 1)', '右外 1/5': 'R outer fifth', '左外 1/5': 'L outer fifth', '右眼': 'R eye', '左眼': 'L eye', '中間': 'Middle',
    '臉型比例': 'Facial form', '臉高÷臉寬（Tr–Me′÷顴骨寬）': 'Face height ÷ width (Tr–Me′ ÷ bizygomatic)', '原圖：不顯示任何標記。上方可以切換其他分析。': 'Original photo without marks. Choose an analysis above.',
    '中線（對臉部中線）': 'Midline (vs. facial midline)', '上門牙中線': 'Upper dental midline', '下門牙中線': 'Lower dental midline', '咬合平面（對瞳孔線）': 'Occlusal plane (vs. pupil line)', '傾斜': 'Cant',
    '笑齦': 'Gummy smile', '露出牙齦': 'Gingival display', '（鼻尖–頦部）': ' (nose tip–chin)', '（鼻小柱–頦部）': ' (columella–chin)', '上唇': 'Upper lip', '下唇': 'Lower lip',
    '用 Ceph 片上的鼻尖–頦部長度換算': 'from nose tip–chin length on the ceph', '估計：借用正面照的比例（同一台相機、同樣大小）': 'estimated from the frontal photo', '粗估：假設鼻尖–頦部約 62 mm（Ceph 點好鼻尖、下巴凸點後會自動改用 Ceph 換算）': 'rough estimate, nose tip–chin about 62 mm',
    '需要兩眼瞳孔': 'needs both pupils', '需要鼻尖和頦部': 'needs nose tip and chin', '鼻唇角': 'Nasolabial angle', '頦唇角': 'Mentolabial angle', '頦唇溝': 'Mentolabial fold', '鼻額角': 'Nasofrontal angle', '臉部凸度': 'Facial convexity',
    '實線 E-line／虛線 S-line': 'Solid: E-line / Dashed: S-line', '這個角度還沒有照片（請先在「① 病例入口」放入）': 'No photo for this view', '閉唇': 'closed', '順 ': 'CW ', '逆 ': 'CCW ',
    // 側貌模擬
    '照片變形': 'Morph', '輪廓線': 'Outline', '治療前': 'Before', '模擬': 'After', '剪影': 'Silhouette', '把臉調成黑色剪影，比較不會被眼睛、五官干擾': 'Show the face as a black silhouette',
    '橘線＝治療前輪廓　藍線＝模擬後輪廓　黃點＝可拖曳的硬組織把手（空心圈＝原位置）': 'Orange: before   Blue: simulated   Yellow dots: drag to move (open circle: original position)',
    '拖曳圖上的黃點，或在下面輸入 mm（前後：＋往前／－往後；上下：＋往上／－往下）。': 'Drag the yellow dots, or enter mm below (A-P: + forward / − back; vertical: + up / − down).',
    'Mx 會帶著 U1 一起動；Mn 會帶著 L1 和 Chin 一起動。U1、L1、Chin 輸入的是「額外」的移動量。': 'Mx carries U1; Mn carries L1 and Chin. Values for U1, L1 and Chin are extra movement.',
    '角度：U1、L1 ＋唇傾／－舌傾；Mn 繞著髁頭轉，＋張開（下巴往後下）／－閉合（下巴往前上）。': 'Angle: U1, L1 + labial / − lingual tipping; Mn turns about the condyle, + opening (chin down and back) / − closing (chin up and forward).',
    '＋唇傾／－舌傾': '+ labial / − lingual', '＋張開（下巴往後下）／－閉合（下巴往前上）': '+ opening (chin down and back) / − closing (chin up and forward)',
    '只是依文獻平均比例的模擬，個體差異很大。': 'Simulated from average published ratios. Individual results vary.', '前後 mm': 'A-P mm', '上下 mm': 'Vert. mm', '前後': 'A-P', '上下': 'Vertical',
    '上顎（Le Fort I）': 'Maxilla (Le Fort I)', '下顎（BSSO／IVRO）': 'Mandible (BSSO/IVRO)', '上門牙（矯正）': 'Upper incisor (ortho)', '下門牙（矯正）': 'Lower incisor (ortho)', '頦部（頦成形）': 'Chin (genioplasty)',
    '上唇厚度': 'Upper lip thickness', '薄': 'Thin', '一般': 'Average', '厚': 'Thick', '全部歸零': 'Reset all', '軟組織移動（模擬）': 'Soft tissue movement (simulated)', '鼻尖': 'Nose tip', '鼻下點 Sn': 'Subnasale Sn', '口裂': 'Stomion',
    '治療前 → 模擬': 'Before → Simulated', '上唇 對 E-line': 'Upper lip to E-line', '下唇 對 E-line': 'Lower lip to E-line', '下顎、頦部依移動方向自動用「前移」或「後退」的比例。': 'Mandible and chin use advancement or setback ratios by direction.', '沒有移動': 'No movement',
    '照片的側面輪廓只抓到下巴前面，下巴底下的線是估計的。': 'The photo outline stops at the front of the chin. The line under the chin is an estimate.',
    // VTO：調整側貌線、治療計畫
    '移動照片': 'Move photo', '調整側貌線': 'Edit soft tissue line',
    '只調整橘色的側貌線，照片不會動：': 'Only the orange line changes. The photo stays in place:',
    '・拖曳橘點＝調整': '・Drag an orange dot to adjust', '・在線上點左鍵＝新增節點，按著可以直接拖': '・Left-click on the line to add a dot; hold to drag it',
    '・在節點上點右鍵＝刪除節點': '・Right-click a dot to delete it', '・拖曳空白處＝移動畫面': '・Drag empty space to move the view',
    '還原成自動畫的側貌線': 'Reset soft tissue line',
    '改用 Ceph 重設側貌線': 'Reset line from Ceph',
    '已改用 Ceph 定點重設側貌線，可拖曳橘點微調。': 'Soft tissue line rebuilt from Ceph landmarks. Drag orange dots to adjust.',
    '已還原成照片自動側貌線。': 'Soft tissue line reset to photo outline.',
    '目前已經是 Ceph 基準側貌線': 'Already using the Ceph-based soft tissue line',
    '目前已經是照片自動側貌線': 'Already using the automatic photo outline',
    '這條線的節點太少，不能再刪。': 'Too few dots left on this line.',
    '治療計畫': 'Treatment plans', '＋ 暫存目前的計畫': '+ Save current plan', '計畫名稱': 'Plan name', '有修改，還沒更新': 'Changed, not updated yet',
    '更新': 'Update',
    // 模型：畫筆、裝置圖示
    '上顎的 STL 檔案不完整，讀不到模型': 'The upper STL file is incomplete and cannot be read', '下顎的 STL 檔案不完整，讀不到模型': 'The lower STL file is incomplete and cannot be read',
    '只看上顎': 'Upper only', '只看下顎': 'Lower only', '上下顎都看': 'Both arches', '畫筆': 'Draw', '裝置圖示': 'Appliances', '全部清除': 'Clear all',
    '在模型上拖曳＝畫線，在空白處拖曳＝轉動模型': 'Drag on the model to draw, on empty space to rotate', '把圖示拖到模型上': 'Drag an icon onto the model', '要放在模型上面': 'Drop it on the model',
    '骨釘露在外面的頭部': 'The visible head of the miniscrew', '骨釘': 'Miniscrew', '貼在牙面上的矯正器': 'Bracket bonded on the tooth', '隱形牙套的附件（attachment）': 'Clear aligner attachment', '附件': 'Attachment',
    '勾橡皮筋用的小扣子（button）': 'Small button for elastics', '舌側扣': 'Button', '墊高咬合的樹脂（bite turbo）': 'Resin that raises the bite (bite turbo)', '咬合墊': 'Bite turbo',
    'Open coil spring：套在弓線上的彈簧，把兩邊的牙推開': 'Open coil spring: a spring on the archwire that pushes the teeth on both sides apart',
    '這裡找不到兩顆牙，請換一個位置': 'Two teeth are needed here. Try another spot', '箭頭': 'Arrow', '兩端都可以拖；靠近骨釘、矯正器、扣子時會自動勾上': 'Drag either end; it hooks onto a nearby miniscrew, bracket or button', '橡皮筋': 'Elastic', '矯正器': 'Bracket',
    'Transpalatal arch：橫過上顎、連接左右大臼齒的鐵線': 'Transpalatal arch: a wire across the palate joining the molars',
    'Nance button：頂在上顎前方黏膜的樹脂，固定大臼齒': 'Nance button: resin resting on the front of the palate, holds the molars',
    'Maxillary skeletal expander：四支骨釘固定在上顎的骨性擴張器': 'Maxillary skeletal expander: fixed to the palate with four miniscrews',
    'Lingual holding arch：下顎舌側弧線，保持大臼齒的位置': 'Lingual holding arch: a wire behind the lower teeth, holds the molars',
    'Forsus：上顎大臼齒到下顎犬齒的彈簧推桿，把下顎往前推': 'Forsus: a spring and push rod from the upper molar to the lower canine, guides the lower jaw forward',
    '門牙': 'Incisor', '犬齒': 'Canine', '小臼齒': 'Premolar', '大臼齒': 'Molar',
    '半透明門牙：示範牙齒要移到哪裡': 'See-through incisor: shows where the tooth will move', '半透明犬齒：示範牙齒要移到哪裡': 'See-through canine: shows where the tooth will move',
    '乳門齒': 'Primary incisor',
    '乳犬齒': 'Primary canine',
    '乳臼齒': 'Primary molar',
    '半透明乳門齒：乳牙比恆牙小、短、圓': 'See-through primary incisor: smaller, shorter and rounder than the permanent tooth',
    '半透明乳犬齒：乳牙比恆牙小、短、圓': 'See-through primary canine: smaller, shorter and rounder than the permanent tooth',
    '半透明乳臼齒：牙頸收縮、牙根張開，中間留位置給恆牙': 'See-through primary molar: narrow neck and spread roots, leaving room for the permanent tooth',
    '半透明小臼齒：示範牙齒要移到哪裡': 'See-through premolar: shows where the tooth will move', '半透明大臼齒：示範牙齒要移到哪裡': 'See-through molar: shows where the tooth will move',
    '拖曳＝沿著畫面移動，可以移到模型外面': 'Drag to move it across the screen, even off the model',
    '遠心傾': 'Tip distal', '近心傾': 'Tip mesial', '翻轉': 'Flip', '牙冠往遠心倒 10 度': 'Tip the crown 10° distally', '牙冠往近心倒 10 度': 'Tip the crown 10° mesially', '牙冠上下翻轉，換到另一顎': 'Turn the crown over, for the other arch',
    '拖兩端可以換接在哪一顆牙': 'Drag either end to attach it to another tooth', '這個裝置連接上下顎，請先按「上下顎都看」': 'This connects both arches. Press "Both arches" first',
    '拖 band 或中間可以調整位置': 'Drag a band or the middle part to adjust', '這個裝置要裝在上顎，請先顯示上顎': 'This goes on the upper arch. Show the upper arch first', '這個裝置要裝在下顎，請先顯示下顎': 'This goes on the lower arch. Show the lower arch first',
    '看的角度': 'View', '看哪一顎': 'Arches',
    '逆時針轉': 'Turn left', '順時針轉': 'Turn right', '紅色': 'Red', '白色': 'White', '橘色': 'Orange', '細筆': 'Fine', '中筆': 'Medium', '粗筆': 'Thick', '刪除': 'Delete',
    // VTO
    'X 光片': 'X-ray',
    '照片': 'Photo',
    '格線': 'Grid', '固定在畫面上的水平、垂直格線': 'Level horizontal and vertical lines, fixed to the screen',
    // 外觀分析的旋轉、側貌模擬的畫筆
    '歸零': 'Zero',
    '照片旋轉角度（−15～＋15）': 'Photo rotation in degrees (−15 to +15)',
    '轉照片，點和線會一起轉；數值和存檔的點位不變': 'Rotate the photo with its points and lines. The saved landmarks do not change',
    '在照片上畫重點。打開時把手和照片會固定，不會被拖動': 'Draw on the photo. While on, the handles and the photo stay in place',
    '手繪': 'Freehand',
    '直線': 'Straight line',
    '角度：依序點第一邊、頂點、第二邊': 'Angle: click side, corner, side',
    '香檳金': 'Champagne gold',
    '青綠色': 'Teal',
    '原本的線': 'Original lines',
    '復原': 'Undo',
    '重做': 'Redo',
    '側貌線': 'Soft tissue',
    '上下顎': 'Jaws',
    '前段骨塊': 'Anterior segments',
    '頦部': 'Chin',
    '② 疊合照片': '② Photo alignment',
    '③ 治療模擬': '③ Treatment simulation',
    '治療後': 'After',
    '下一步 ▶': 'Next ▶',
    '照片已經依鼻尖、上下唇、頦部自動疊好。直接拖曳照片，或用下面的按鈕微調（每次 0.5 mm、0.5°、0.5%）。': 'The photo is aligned by nose tip, lips and chin. Drag the photo, or use the buttons below (steps of 0.5 mm, 0.5°, 0.5%).',
    '按住 Shift 或滑鼠右鍵拖曳＝移動畫面。': 'Shift or right-button drag moves the view.',
    '可能是拍照和照 X 光時嘴唇的姿勢不同，請確認。': 'the lip posture may differ between photo and X-ray. Please check.',
    '有一點差了 ': 'One point is off by ',
    '側面照沒有定點，不能自動疊合，請自己移動和縮放。': 'The photo has no landmarks. Please move and scale it by hand.',
    '沒有側面照，可以直接做下一步。': 'No profile photo. You can go to the next step.',
    '重新自動疊合': 'Align again',
    '移動': 'Move',
    '旋轉': 'Rotate',
    '大小': 'Scale',
    '直接拖曳牙齒、骨塊或黃點＝移動；藍點＝旋轉。': 'Drag teeth, bones or yellow dots to move; cyan dots to rotate.',
    '牙齒：拖藍圈＝以根尖為中心轉；拖根尖的藍點＝以切端為中心轉。': 'Teeth: cyan ring tips the crown around the apex; the dot at the apex moves the root around the crown.',
    '下巴的藍點＝整個下顎以髁頭為中心轉。': 'The cyan dot at the chin rotates the mandible around the condyle.',
    '角度 °': 'Angle °',
    '上顎骨': 'Maxilla', '上顎前段': 'Upper segment',
    '上門牙': 'Upper incisor',
    '上臼齒': 'Upper molar',
    '下顎體': 'Mandible',
    '下顎前段': 'Lower segment',
    '下門牙': 'Lower incisor',
    '下臼齒': 'Lower molar',
    '下顎自轉': 'Autorotation',
    '＋＝往前、往上、順時針。骨塊會帶著上面的牙齒一起動，牙齒的數字是額外的移動量。': '+ = forward, up, clockwise. Bones carry their teeth; tooth values are extra movement.',
    '微調：': 'Fine adjust: ',
    '（每次 0.5）': ' (0.5 steps)',
    '這個部件歸零': 'Reset this part',
    '治療前 → 治療後': 'Before → After',
    '側貌線用「側貌模擬」的比例計算，上唇厚度也用那邊選的。前段骨塊和下顎自轉沒有找文獻比例，先暫用相近的數字。': 'The soft tissue line uses the ratios and lip thickness set in Soft Tissue Simulation. Ratios for anterior segments and autorotation are provisional.',
    '只是初步模擬，個體差異很大。': 'Rough simulation only. Individual results vary.',
    '要先點好側顱 X 光的 Ceph 定點，才能畫輪廓。': 'Ceph landmarks are needed first.',
    '還缺 ': 'Missing ',
    ' 點：': ' points: ',
    // 模型
    '模型檢視': 'Models', '病人右側 R': 'Patient R', '病人左側 L': 'Patient L', '右側': 'Right', '左側': 'Left', '上顎咬合面': 'Upper occlusal', '下顎咬合面': 'Lower occlusal', '咬合面': 'Occlusal',
    '◀ 側面': '◀ Side', '側面 ▶': 'Side ▶', '上顎': 'Upper', '下顎': 'Lower', '牙位': 'Tooth', '寬度 mm': 'Width mm', '總寬': 'Total width', '近心': 'mesial', '遠心': 'distal', '前牙': 'Anterior',
    'SR（5-5 寬度和）': 'SR (sum of 5-5 widths)', 'SA（牙弓線全長：6 近心 → 對側 6 近心）': 'SA (arch length, mesial 6 to mesial 6)', '正值＝空間不足（deficient）': 'Positive = space deficient', '負值＝空間多（excess）': 'Negative = space excess', '剛好': 'Balanced',
    '左側 Curve of Spee': 'Left Curve of Spee', '右側 Curve of Spee': 'Right Curve of Spee', '右側 11': 'Right 11', '左側 21': 'Left 21', '左 ': 'L ', '右 ': 'R ',
    '（實際大小）': ' (actual size)', '咬合平面': 'Occlusal plane', '切面（平行 sagittal plane；從病人右側看，右邊＝前方）': 'section (parallel to sagittal plane; seen from patient’s right, front is on the right)', '，前面擋住的已切開': ', front part cut away',
    '亮色＝牙齒表面、深色＝切開的內面；黃線＝上顎切面、藍線＝下顎切面': 'Light: tooth surface, dark: cut face; yellow line: upper section, blue line: lower section',
    '上顎咬合面：白虛線＝sagittal plane、黃線＝切面': 'Upper occlusal (yellow = section)', '口掃模型讀取中…': 'Loading models…', '讀取 ': 'Loading ', '口掃模型讀不到：': 'Could not read the models: ', '3D 元件沒有載入（web/vendor/three.min.js）': '3D viewer did not load',
  };
  const MARKS = { '（': ' (', '）': ')', '：': ': ', '、': ', ', '；': '; ', '，': ', ', '。': '.', '／': '/', '＋': '+', '－': '−', '＝': ' = ', '～': '–', '・': ' · ', '　': '  ' };
  const list = Object.keys(WORDS).sort((a, b) => b.length - a.length);
  const find = new RegExp(list.map(w => w.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')).join('|'), 'g');
  const wide = /[\u3000-\u9fff\uff00-\uffef]/, cache = new Map();
  let on = false;

  function english(s) {
    if (!wide.test(s)) return s;
    let r = cache.get(s);
    if (r === undefined) {
      r = s.replace(find, w => WORDS[w]).replace(/[（）：、；，。／＋－＝～・　]/g, c => MARKS[c]);
      if (cache.size > 3000) cache.clear();
      cache.set(s, r);
    }
    return r;
  }
  const tr = s => (on ? english(String(s)) : s);

  // ---------- 網頁上的字 ----------
  const texts = new Map(), tips = new Map();          // 換過的地方 → [中文, 英文]
  function node(n) {
    if (n.nodeType === 3) {
      const p = n.parentElement;
      if (!wide.test(n.data) || !p || /^(SCRIPT|STYLE)$/.test(p.tagName)) return;
      const zh = n.data, en = english(zh);
      if (en !== zh) { texts.set(n, [zh, en]); n.data = en; }
    } else if (n.nodeType === 1) {
      if (n.title && wide.test(n.title)) { const zh = n.title; n.title = english(zh); tips.set(n, [zh, n.title]); }
      n.childNodes.forEach(node);
    }
  }
  const watch = new MutationObserver(list2 => {
    list2.forEach(m => (m.type === 'childList' ? m.addedNodes.forEach(node) : node(m.target)));
    if (texts.size > 2000) { texts.forEach((v, n) => { if (!n.isConnected) texts.delete(n); }); tips.forEach((v, n) => { if (!n.isConnected) tips.delete(n); }); }
  });
  function use(lang) {
    const want = lang === 'en';
    if (want === on) return;
    on = want;
    if (on) { node(document.body); watch.observe(document.body, { childList: true, subtree: true, characterData: true }); return; }
    watch.disconnect();
    texts.forEach(([zh, en], n) => { if (n.data === en) n.data = zh; }); tips.forEach(([zh, en], n) => { if (n.title === en) n.title = zh; });
    texts.clear(); tips.clear();
  }

  // ---------- 畫在圖上的字 ----------
  const P = CanvasRenderingContext2D.prototype;
  ['fillText', 'strokeText', 'measureText'].forEach(k => { const f = P[k]; P[k] = function (s, ...a) { return f.call(this, tr(s), ...a); }; });

  window.ToolsI18N = { use, english };
})();
