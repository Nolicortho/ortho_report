/* 功能清單：上方的分頁就是照這個清單產生。要加新功能，在這裡加一項就好。
   global：模組在 window 上的名字（要有 open()）；root：模組畫面最外層的元素；
   name、need 的文字都是一對：[英文, 中文]。
   need(c)：回傳文字＝這位病人缺什麼、不能打開；dev：顯示「開發中」；addFiles：缺檔案時顯示「補檔」按鈕。
   file：還在這裡開發、尚未放進 ortho_suite 的模組檔案（放在 modules_dev/）。 */
window.REPORT_MODULES = [
  { id: 'photos', name: ['Photos', '照片檢視'] },
  {
    id: 'face', name: ['Facial Analysis', '外觀分析'], global: 'FaceTool', root: '#faceTool',
    need: c => (['front', 'smile', 'side'].some(v => Object.keys(((c.data.face || {})[v] || {}).pts || {}).length)
      ? '' : ['No facial analysis for this patient yet.\nPlease finish it in ortho_suite and save the case again.', '這位病人還沒有做口外照分析。\n請先在 ortho_suite 點好，再重新儲存病例。']),
    open: (tool, c, host) => tool.open(host.faceView()),
  },
  {
    id: 'vto', name: ['VTO', 'VTO'], dev: true, global: 'VtoTool', root: '#vtoTool',
    need: c => {
      const ceph = c.data.ceph || {}, pts = ceph.webceph || ceph.pts || {};
      return Object.keys(pts).length >= 23 ? '' : ['The ceph has no complete landmarks yet.\nPlease finish it in ortho_suite and save the case again.', '側顱 X 光還沒有點完定點。\n請先在 ortho_suite 的「Ceph 測量」點好，再重新儲存病例。'];
    },
    open: tool => tool.open(3),
  },
  {
    id: 'sim', name: ['Soft Tissue Simulation', 'Soft tissue simulation'], dev: true, global: 'SimTool', root: '#simTool',
    need: c => {
      if (!c.data.images.f4) return ['This file has no profile photo, so the simulation is not available.', '這份檔案沒有側面照，不能做側貌模擬。'];
      const pts = ((c.data.face || {}).side || {}).pts || {};
      const ok = ['Pn', 'Sn', 'UL', 'LL', "Pog'", "Me'"].every(k => pts[k]);
      return ok ? '' : ['The profile photo has no landmarks yet.\nPlease finish it in ortho_suite and save the case again.', '側面照還沒有定點。\n請先在 ortho_suite 的「口外照分析 → 側面」點好，再重新儲存病例。'];
    },
    open: tool => tool.open(),
  },
  {
    id: 'model', name: ['3D Models', 'Model viewer'], addFiles: true, global: 'BoltonTool', root: '#btTool',
    need: c => (c.stl.lower ? '' : c.stl.upper
      ? ['The lower STL is missing.\nDrop the lower STL file here, or use “Add Files”.', '還缺下顎的口掃 STL。\n把下顎 STL 拖進來，或按「補檔」。']
      : ['The case file has no scan models.\nDrop the upper and lower STL files here, or use “Add Files”.', '診斷 JSON 裡沒有口掃模型。\n把上顎、下顎的 STL 拖進來，或按「補檔」。']),
    open: tool => tool.open('view', 'front'),
  },
];
