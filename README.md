# 矯正報告

給病人看診斷報告用的網頁。在瀏覽器裡打開病人檔案，檔案不會上傳。

## 平常使用
1. 開網頁（或在自己的電腦雙擊 `start.bat`）。
2. 把病人檔案拖進去：ortho_suite 儲存的 `Diagnosis summary_姓名.json`、口掃 STL、`.nolic` 打包檔，或整個病人資料夾。
   忘記放的檔案（例如口掃）：按上方「+ 補檔」，或直接拖進畫面。同一位病人的新 JSON 會保留已經放好的口掃。
3. 用上方分頁切換功能。看完按「Close Case／結束」。

介面預設是英文，右上角「中文／EN」可以隨時切換，瀏覽器會記住。

「打包檔案」會把照片、分析和口掃合成一個加密的 `.nolic` 檔，放 OneDrive 用。病人的 JSON 不要直接放 OneDrive。
ortho_suite 的「⑥ 一鍵匯出」也可以直接匯出 `.nolic`，口掃會自動放進去。

打開加密的 `.nolic` 要輸入密碼。密碼只暫存在這個分頁，同一個分頁再開別的檔案會自動解密；關掉分頁，或按首頁的「忘記暫存密碼」就會清掉。

右上角「Tx Plan／治療計畫」或按 **P**：看這位病人的治療計畫小浮層，按 **Esc** 收起。

外觀分析、VTO、側貌模擬、模型檢視的側欄平常收在畫面右邊。滑鼠移到最右緣或小拉耳就會滑出來，移開就收起；按「Pin／固定」會一直開著。平板可以直接點拉耳。

## 檔案
| 檔案 | 用途 |
|---|---|
| `index.html`、`app.js`、`app.css` | 外框：讀檔、分頁、打包 |
| `photos.js` | 照片檢視（口外、口內、X 光）、並排、畫筆（畫筆本身在 `shared/draw_overlay.js`） |
| `xray.js` | X 光右側的資料：Pano 牙位圖和診斷、Ceph 數據表 |
| `i18n.js` | 中英文切換。每段文字寫成一對：`['English', '中文']` |
| `tools_i18n.js` | 分析工具（`shared/`）的英文對照表，有沒翻到的字就在這裡加 |
| `intro.js`、`assets/logo.webp` | 開場動畫（拖入新病人的檔案後才播放，點一下或按鍵可跳過）、LOGO |
| `modules.js` | 功能清單（分頁照這個產生） |
| `tools.html`、`tools_host.js`、`tools.css` | 讓 ortho_suite 的模組在這裡執行，只留線條和數據，修改用的按鈕藏起來。滑出式側欄也在這裡 |
| `tools_space.js` | 模型檢視 Bolton 最下面的「診斷：需要多少空間」 |
| `shared/` | 從 ortho_suite 複製來的模組，**不要直接改** |
| `modules_dev/` | 先在這裡開發、還沒放進 ortho_suite 的模組 |
| `txplan.js` | 治療計畫的小浮層（P 鍵） |
| `drive.js`、`config.js` | 從 Google Drive 搜尋、打開 `.nolic`；用戶端 ID、資料夾名稱 |
| `pack.js` | `.nolic` 打包、加密，也決定哪些內容可以放進去。從 ortho_suite 複製來的，**不要直接改** |
| `tools/` | 本機試用、備份、帶入模組的 Python 程式 |

## Pano、Ceph 的資料從哪裡來
- Pano：病例 JSON 的 `pano`（牙位＋診斷，**沒有 X 光片上的座標**）、`optSel`（髁頭、下顎枝、第三大臼齒）和手寫的 Others。
- Ceph：先用醫師填在 Diagnosis summary 的數字；沒填才用 `ceph` 的定點算（和 ortho_suite 同一套公式、參考值）。綠＝正常、紅＝偏高 ↑ 或偏低 ↓。
- 模型檢視 Bolton 最下面的空間：先用 Diagnosis summary 的 Space、Bolton 數字；沒填才用模型的牙齒寬度、牙弓線算（標「由模型計算」）。
- 手寫欄位在 JSON 裡只記「第幾格」。位置表由 `update_modules.bat` 產生（`shared/xray_data.js`），所以改過 ortho_suite 的 Diagnosis summary 版面後要再執行一次。格數不同的舊病例，不會讀手寫欄位。
- `.nolic` 只放需要的幾項（`findings`），不會放整份診斷。

## 哪些內容不會放進 `.nolic` 和治療計畫浮層
- `pack.js` 用白名單：費用、生日、簽名、同意書的欄位根本不讀。
- 治療計畫（`txPlan`）只讀 Diagnosis summary 的治療計畫文字和 Finish position。計畫書的方案長文、難度和方法的勾選不讀；舊的 `.nolic` 裡如果還有這些，會直接忽略。
- 手寫文字會一行一行檢查，有金額、分期、生日、身分證字號、電話、同意書等字樣的那一行整行不放。規則在 `PRIVATE`。
- X 光片**圖片上**印的姓名、生日，程式看不到也不會塗掉，匯出前請自己看一下。

## 和 ortho_suite 共用模組
外觀分析、側貌模擬、VTO、口掃模型和 `pack.js` 的正本在 ortho_suite。改好之後雙擊 `update_modules.bat` 就會帶過來。

新模組只要照下面的規則寫（以 VTO 為例），兩邊都能用，不用改：
- 一個 `.js` 檔，用 `(function(){ … })()` 包起來，最後放 `window.VtoTool = { open, state }`。
- 畫面自己建立，最外層用固定的 id（例如 `vtoTool`），`position:fixed; inset:0`。
- 照片讀 `images.f4`、`images.xray_ceph`；病人的點讀 `FaceTool.state`、`CephTool.state`。
- 暫存用 `localStorage`，名稱是 `LS_KEY + '::vto'`。
- 要跟病例一起存，就像 `sim_tool` 一樣包住 `collectState`、`loadCase`，資料放在 `vto`。

模型檢視的畫筆、裝置圖示在 `model_show_v4.js`（只畫在畫面上，不會存檔）。畫圖工具就是共用畫筆 `draw_overlay.js`，畫完換成貼在模型上的立體線條。要加新的裝置圖示，在這個檔案的 `PARTS` 加一項、把代號放進 `GROUPS`（圖示列的分組和順序），再把名稱的英文加進 `tools_i18n.js`。TPA、Nance、MSE、LHA 這類橫跨左右的裝置在 `SPANS`，會照模型的形狀自動裝到大臼齒上。半透明牙齒（示範牙齒要移到哪裡）在 `TEETH`，拖曳時沿著畫面移動，不貼著牙面。

VTO 的治療計畫存在 `vto.plans`：在這裡新增的計畫，關閉病例就會消失；先按 Pack 打包就會一起存進 `.nolic`。

VTO 的 `open(3)` 會直接打開第 3 步；這裡只開放疊合微調（含側貌線的節點）和治療模擬，輪廓要在 ortho_suite 修。照片的側面輪廓抓錯時，按「改用 Ceph 重設側貌線」（`vto.softCeph`），就用 Ceph 定點重畫；照片位置不變，打包後也會保留。

新模組先在這裡開發：檔案放 `modules_dev/`，在 `modules.js` 的那一項填 `file`、把 `need` 改成檢查需要的資料（回傳 `['English', '中文']`，沒問題就回傳空字串）。
移到 ortho_suite：檔案放 `suite/web/` 的子資料夾，在 `diagnosis.html` 加一行 `<script src="/web/vto/vto_tool_v5.js">`，把路徑加進 `tools/sync_modules.py` 的 `WANTED`，再執行 `update_modules.bat`，並清掉 `modules.js` 裡的 `file`。

## 從 Google Drive 開報告
首頁「從 Google Drive 開啟」：登入 Google → 打姓名或病歷號（至少 2 個字）→ 按 Enter → 開啟報告。
- `.nolic` 從哪裡來：ortho_suite 每次匯出時，會在背景複製一份到那個帳號「我的雲端硬碟」最外層的 `reports` 資料夾。
- 設定在 `config.js`：用戶端 ID 和 ortho_db 是同一個；資料夾名稱要和 ortho_suite 的 `db_mirror.py`（`DRIVE_REPORTS`）一樣。
- Google Cloud 的「已授權的 JavaScript 來源」要有 `https://nolicortho.github.io`。在這台電腦用 `start.bat` 試登入，要再加 `http://127.0.0.1:8790`。
- Drive 的檔名搜尋只比對每個詞的開頭，所以要從姓名或病歷號的第一個字開始打。
- 簡報時按右上角的放大鏡或「/」，會叫出空白的搜尋框。

改 `drive.js` 時要保留的規則：
- 權限只能是 `drive.readonly`；通行碼只放在變數裡，不寫進瀏覽器儲存空間或 Cookie。
- 只找最外層的 `reports`，找不到就停，不可以改成找整個雲端硬碟。
- 不列檔案、最近紀錄、總數，不可以邊打字邊找。符合的超過 10 份就一份都不顯示。
- 報告打開、收起面板、登出時，都要清掉搜尋的字和結果。檔案只在記憶體裡，不下載。
- `index.html` 的 CSP 只放行 Google 登入和讀取檔案的網址，不可以放行上傳的網址。
- 下載時有進度條：0～85% 是下載，92% 是解密和載入，打開後走到 100% 就收起來。檔案大小來自 Google Drive 的 `size`；不知道大小時只顯示流動的金色和 MB。

## 版本號
- 版本號在 `app.js` 最上面的 `window.REPORT_VERSION`，首頁最下面和左上角的提示會一起更新。
- 改版時，`index.html` 和 `tools.html` 裡的 `?v=` 也要一起改成同樣的數字（例如 `v2026.12.30` 就用 `?v=2026.12.30`），瀏覽器才不會用舊檔。`shared/` 的模組不用管，它們用內容算出來的編號。

## 備份
- `start.bat` 開啟時備份一次；視窗開著時，檔案改完停 60 秒也會自動備份。
- 打開 ortho_suite 的 `start.bat` 時也會備份一次。
- 上傳後，各診所開網址約 10 分鐘內會是新版。
- 這個儲存庫是公開的。`.gitignore` 只放行程式檔，上傳前還會再檢查一次；病人檔案、照片都不會上傳。
- 寫程式和說明時不要寫病人姓名。
