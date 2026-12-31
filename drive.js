/* 從 Google Drive 開報告（.nolic）。

   隱私規則（改程式時要保留）：
   ・權限只要 drive.readonly，不能新增、修改、刪除任何檔案。
   ・通行碼只放在變數 token。不可以寫進 localStorage、sessionStorage、IndexedDB、Cookie。
   ・只找最外層 reports 資料夾裡的檔案；找不到這個資料夾就停，不可以改成找整個雲端硬碟。
   ・打開時只有空白的搜尋框。不列檔案、最近紀錄、總數，也不可以邊打字邊找。
   ・報告打開後、收起面板時，搜尋的字和結果都要清掉。
   ・檔案只在記憶體裡，不下載到電腦；cache: 'no-store' 讓瀏覽器也不要留快取。

   給 app.js 用：ReportCloud.lock()（報告打開了）、tell()（顯示訊息）、busy（正在開檔）、key()（「/」鍵） */
(function () {
  const CONFIG = window.ORTHO_REPORT_CONFIG;
  const SCOPE = 'https://www.googleapis.com/auth/drive.readonly';
  const API = 'https://www.googleapis.com/drive/v3/files';
  const GIS = 'https://accounts.google.com/gsi/client';
  const FOLDER = 'application/vnd.google-apps.folder';
  const MIN = 2;                                       // 至少打幾個字才找
  const MAX = 10;                                      // 超過就一筆都不顯示，請醫師打完整一點
  const $ = id => document.getElementById(id);
  const panel = $('cloud'), box = $('cloudQ'), list = $('cloudList');

  let token = '';
  let folders = null;                                  // reports 資料夾的 ID
  let life = new AbortController();                    // 收起、登出時，還沒做完的都取消
  let busy = false;                                    // 正在下載、解密報告

  class CloudError extends Error {
    constructor(pair) {
      super(pair[0]);
      this.pair = pair;
    }
  }
  const EXPIRED = ['Your sign-in has expired. Please sign in again.', '登入已逾時，請重新登入。'];
  const quote = s => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
  const plain = s => s.normalize('NFC').toLowerCase();

  // ---------- 畫面 ----------
  function tell(pair, bad) {
    I18N.set($('cloudMsg'), pair || '');
    $('cloudMsg').classList.toggle('err', !!bad);
  }
  // 進度條。value：0～100；'flow'＝不知道檔案多大，只流動；null＝收起來、歸零
  function progress(value, words) {
    const bar = $('cloudBar'), fill = $('cloudFill'), flow = value === 'flow', known = typeof value === 'number';
    bar.hidden = value === null;
    bar.classList.toggle('flow', flow);
    fill.style.width = known ? value + '%' : '';
    $('cloudPct').textContent = words || (known ? Math.round(value) + '%' : '');
  }
  const wait = ms => new Promise(done => { setTimeout(done, ms); });
  function refresh() {                                 // 有沒有登入，看到的不一樣
    const on = !!token;
    $('cloudLogin').hidden = on;
    $('cloudForm').hidden = !on;
    $('cloudOut').hidden = !on;
    $('btnOut').hidden = !on;
    $('btnFind').hidden = !on || !window.REPORT || !window.REPORT.current;
  }
  function wipe() {                                    // 搜尋的字、結果、還沒做完的查詢全部清掉
    life.abort();
    life = new AbortController();
    box.value = '';
    list.replaceChildren();
    tell('');
    progress(null);
  }
  function open() {
    if (panel.open) return;
    wipe();
    refresh();
    panel.showModal();
    if (token) box.focus();
    else loadGoogle().catch(show);
  }
  function close() {
    wipe();
    if (panel.open) panel.close();
  }
  panel.onclose = () => { if (!panel.open) wipe(); };  // 按 Esc 收起時。這個事件會晚一點才到，可能已經又打開了
  function show(e) {
    if (e.name === 'AbortError') return;
    if (!e.pair) console.error(e);
    tell(e.pair || ['Something went wrong. Please try again.', '發生問題，請再試一次。'], true);
  }

  // ---------- 登入 ----------
  let google_ = null;
  function loadGoogle() {                              // 打開面板才載入 Google 的登入元件；只用本機檔案時不會連到 Google
    if (!google_) {
      google_ = new Promise((ok, fail) => {
        const s = document.createElement('script');
        s.src = GIS;
        s.onload = ok;
        s.onerror = () => {
          google_ = null;
          s.remove();
          fail(new CloudError(['Google sign-in could not load. Check the internet connection, then open this panel again.', 'Google 登入元件沒有載入。請檢查網路，再重新打開這個面板。']));
        };
        document.head.append(s);
      });
    }
    return google_;
  }
  function askGoogle() {
    return new Promise((ok, fail) => {
      if (!window.google || !google.accounts || !google.accounts.oauth2) {
        loadGoogle().catch(() => {});
        return fail(new CloudError(['Google sign-in is still loading. Please try again in a moment.', 'Google 登入元件還在載入，請稍等一下再按。']));
      }
      google.accounts.oauth2.initTokenClient({
        client_id: CONFIG.GOOGLE_CLIENT_ID,
        scope: SCOPE,
        include_granted_scopes: false,
        prompt: 'select_account',                      // 每次都選帳號，不會誤用診所電腦上別人的帳號
        callback: r => {
          if (r.error || !r.access_token) return fail(new CloudError(['Google did not complete the sign-in.', 'Google 沒有完成登入。']));
          if (!google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE)) {
            return fail(new CloudError(['Permission to read Google Drive was not given. Please sign in again and tick the box.', '沒有同意讀取雲端硬碟。請再登入一次，並勾選同意。']));
          }
          ok(r.access_token);
        },
        error_callback: e => fail(new CloudError(e.type === 'popup_failed_to_open'
          ? ['The browser blocked the sign-in window. Please allow pop-ups for this site.', '登入視窗被瀏覽器擋住了，請允許這個網站開啟彈出式視窗。']
          : ['The sign-in window was closed.', '登入視窗已關閉，還沒有登入。'])),
      }).requestAccessToken();
    });
  }
  $('cloudIn').onclick = async () => {
    tell('');
    try {
      token = await askGoogle();                       // 一定要在按鈕的 click 裡直接呼叫，不然瀏覽器會擋視窗
      folders = null;
      refresh();
      box.focus();
      await findFolder();
    } catch (e) {
      show(e);
    }
  };
  function drop() {                                    // 丟掉通行碼
    const old = token;
    token = '';
    folders = null;
    refresh();
    return old;
  }

  // ---------- 讀 Google Drive ----------
  async function request(url) {
    if (!token) throw new CloudError(EXPIRED);
    const signal = life.signal;
    for (let turn = 0; ; turn += 1) {
      let r;
      try {
        r = await fetch(url, { headers: { Authorization: 'Bearer ' + token }, cache: 'no-store', signal });
      } catch (e) {
        if (e.name === 'AbortError') throw e;
        throw new CloudError(['Could not reach Google Drive. Check the internet connection.', '連不到 Google Drive，請檢查網路。']);
      }
      if (r.ok) return r;
      if (r.status === 401) {
        drop();
        list.replaceChildren();
        throw new CloudError(EXPIRED);
      }
      if ((r.status === 429 || r.status >= 500) && turn < 3) {
        await wait(500 * 2 ** turn);
        if (signal.aborted) throw new DOMException('', 'AbortError');
        continue;
      }
      if (r.status === 404) throw new CloudError(['This report is no longer in Google Drive. Please search again.', '雲端已經沒有這份報告，請重新搜尋。']);
      throw new CloudError([`Google Drive did not respond (${r.status}). Please try again later.`, `Google Drive 沒有回應（代碼 ${r.status}），請稍後再試。`]);
    }
  }
  const ask = async params => (await request(API + '?' + new URLSearchParams(params))).json();

  async function findFolder() {                        // 只認「我的雲端硬碟」最外層的 reports
    if (folders) return;
    const name = CONFIG.REPORTS_FOLDER_NAME;
    const r = await ask({ q: `mimeType = '${FOLDER}' and name = ${quote(name)} and 'root' in parents and trashed = false`, fields: 'files(id)' });
    if (!r.files.length) {
      throw new CloudError([`Folder “${name}” not found in Google Drive. Please check that you signed in with the right account.`,
        `Google Drive 的最外層沒有「${name}」資料夾。請確認登入的帳號對不對。`]);
    }
    folders = r.files.map(f => f.id);
  }
  // 病人的部分：去掉每個檔案都有的「_report.nolic」，才不會打「report」就列出所有人
  const who = name => plain(name.replace(/(_report)?\.nolic$/i, ''));
  async function find(text) {
    await findFolder();
    const words = text.split(/\s+/);
    const r = await ask({
      q: [`(${folders.map(id => quote(id) + ' in parents').join(' or ')})`, 'trashed = false', ...words.map(w => 'name contains ' + quote(w))].join(' and '),
      orderBy: 'modifiedTime desc',
      fields: 'nextPageToken,files(id,name,modifiedTime,size)',
      pageSize: 100,
    });
    const found = r.files.filter(f => /\.nolic$/i.test(f.name) && words.every(w => who(f.name).includes(plain(w))));
    return r.nextPageToken || found.length > MAX ? null : found;
  }

  // ---------- 搜尋：按 Enter 或按鈕才找 ----------
  $('cloudForm').onsubmit = async e => {
    e.preventDefault();
    if (busy) return;
    const text = box.value.trim();
    life.abort();                                      // 上一次的查詢不要了
    life = new AbortController();
    const mine = life;
    list.replaceChildren();
    if ([...text.replace(/\s/g, '')].length < MIN) return tell(['Type at least 2 characters.', '請至少輸入 2 個字。'], true);
    tell(['Searching…', '搜尋中…']);
    try {
      const found = await find(text);
      if (mine !== life) return;
      if (!found) return tell(['Too many matches. Please type the full name or chart number.', '符合的太多，請輸入完整的姓名或病歷號。']);
      if (!found.length) return tell(['No matching report found. Type the name or chart number from its first character.', '找不到符合的報告。請從姓名或病歷號的第一個字開始輸入。']);
      tell('');
      list.append(...found.map(card));
      if (found.length === 1) list.querySelector('button').focus();                    // 只有一筆：再按一次 Enter 就打開
    } catch (x) {
      if (mine === life) show(x);
    }
  };
  function card(f) {
    const li = document.createElement('li'), text = document.createElement('div'), name = document.createElement('b'), date = document.createElement('span'), go = document.createElement('button');
    const day = new Date(f.modifiedTime), ymd = [day.getFullYear(), String(day.getMonth() + 1).padStart(2, '0'), String(day.getDate()).padStart(2, '0')].join('-');
    name.textContent = f.name;
    I18N.set(date, ['Updated ' + ymd, '更新日期 ' + ymd]);
    I18N.set(go, ['Open Report', '開啟報告']);
    go.type = 'button';
    go.className = 'primary';
    go.onclick = () => openReport(f);
    text.append(name, date);
    li.append(text, go);
    return li;
  }

  // ---------- 打開：下載到記憶體 → 交給 app.js 解密 ----------
  async function openReport(f) {
    if (busy) return;
    const mine = life;
    busy = true;
    list.querySelectorAll('button').forEach(b => { b.disabled = true; });
    tell(['Downloading report…', '下載報告中…']);
    progress(0);
    try {
      const r = await request(`${API}/${encodeURIComponent(f.id)}?alt=media`), parts = [];
      const total = Number(f.size) || Number(r.headers.get('Content-Length')) || 0;       // 清單給的大小最可靠，下載時常常沒有 Content-Length
      let got = 0;
      for (const reader = r.body.getReader(); ;) {
        const part = await reader.read();
        if (part.done) break;
        parts.push(part.value);
        got += part.value.length;
        if (mine !== life) return;
        if (total) {
          const now = Math.min(85, got / total * 85);  // 下載佔前面 85%，後面留給解密
          tell([`Downloading report… ${Math.round(now)}%`, `下載報告中 ${Math.round(now)}%`]);
          progress(now);
        } else {
          const size = (got / 1048576).toFixed(1) + ' MB';
          tell([`Downloading report… ${size}`, `下載報告中 ${size}`]);
          progress('flow', size);
        }
      }
      if (mine !== life) return;
      const file = new File(parts, f.name, { type: 'application/octet-stream' });
      tell(['Decrypting & loading…', '解密與載入中…']);
      progress(92);
      const opened = await window.REPORT.load([file]);                                     // 成功時 app.js 會呼叫 lock()；失敗時會用 tell() 說原因
      if (!opened && !$('cloudMsg').classList.contains('err')) tell('');                   // 在輸入密碼時按了取消
    } catch (e) {
      if (mine === life) show(e);
    } finally {
      busy = false;
      if (mine === life) progress(null);               // 沒有打開（取消、出錯）。打開了的話由 lock() 收
      list.querySelectorAll('button').forEach(b => { b.disabled = false; });
    }
  }

  // ---------- 報告打開了：清掉搜尋、收起面板 ----------
  async function lock() {
    const loading = busy && panel.open;
    wipe();                                            // 搜尋的字和結果立刻清掉，不等進度條
    refresh();
    if (loading) {
      progress(100);
      await wait(260);                                 // 讓進度條走到底再收起來
    }
    close();
  }
  // ---------- 登出並清除畫面 ----------
  function signOut() {
    const old = drop();
    close();
    if (old && window.google) google.accounts.oauth2.revoke(old, () => {});            // 請 Google 讓通行碼立刻失效
    window.REPORT.clear();
    refresh();
  }
  function key(e) {                                    // 「/」：叫出空白的搜尋框。用掉這個按鍵就回傳 true
    if (e.key !== '/' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return false;
    if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) || document.querySelector('dialog[open]')) return false;
    open();
    return true;
  }
  window.addEventListener('keydown', e => { if (key(e)) e.preventDefault(); });
  $('btnDrive').onclick = open;
  $('btnFind').onclick = open;
  $('cloudShut').onclick = close;
  $('cloudOut').onclick = signOut;
  $('btnOut').onclick = signOut;

  window.ReportCloud = { lock, tell, key, refresh, get busy() { return busy && panel.open; } };
  refresh();
})();
