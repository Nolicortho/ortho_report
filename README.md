# 矯正報告

給病人看診斷報告用的網頁。在瀏覽器裡打開病人檔案，檔案不會上傳。

## 平常使用
1. 開網頁（或在自己的電腦雙擊 `start.bat`）。
2. 把病人檔案拖進去：ortho_suite 儲存的 `Diagnosis summary_姓名.json`、口掃 STL、`.nolic` 打包檔，或整個病人資料夾。
3. 用上方分頁切換功能。看完按「結束」。

「打包檔案」會把照片、分析和口掃合成一個加密的 `.nolic` 檔，放 OneDrive 用。病人的 JSON 不要直接放 OneDrive。

## 檔案
| 檔案 | 用途 |
|---|---|
| `index.html`、`app.js`、`app.css` | 外框：讀檔、分頁、打包 |
| `photos.js` | 照片檢視（口外、口內、X 光） |
| `intro.js`、`assets/logo.webp` | 開場動畫、LOGO |
| `modules.js` | 功能清單（分頁照這個產生） |
| `tools.html`、`tools_host.js`、`tools.css` | 讓 ortho_suite 的模組在這裡執行，只留線條和數據，修改用的按鈕藏起來 |
| `shared/` | 從 ortho_suite 複製來的模組，**不要直接改** |
| `modules_dev/` | 先在這裡開發、還沒放進 ortho_suite 的模組 |
| `pack.js` | `.nolic` 打包、加密 |
| `tools/` | 本機試用、備份、帶入模組的 Python 程式 |

## 和 ortho_suite 共用模組
外觀分析、側貌模擬、口掃模型的正本在 ortho_suite。改好之後雙擊 `update_modules.bat` 就會帶過來。

新模組（例如 VTO）只要照下面的規則寫，兩邊都能用，不用改：
- 一個 `.js` 檔，用 `(function(){ … })()` 包起來，最後放 `window.VtoTool = { open, state }`。
- 畫面自己建立，最外層用固定的 id（例如 `vtoTool`），`position:fixed; inset:0`。
- 照片讀 `images.f4`、`images.xray_ceph`；病人的點讀 `FaceTool.state`、`CephTool.state`。
- 暫存用 `localStorage`，名稱是 `LS_KEY + '::vto'`。
- 要跟病例一起存，就像 `sim_tool` 一樣包住 `collectState`、`loadCase`，資料放在 `vto`。

先在這裡開發：檔案放 `modules_dev/vto_tool_v1.js`，在 `modules.js` 的 VTO 那一項填 `file`、把 `need` 改成檢查需要的資料。
移到 ortho_suite：檔案放 `suite/web/vto/`，在 `diagnosis.html` 加一行 `<script src="/web/vto/vto_tool_v1.js">`，再執行 `update_modules.bat`，並清掉 `modules.js` 裡的 `file`。

## 備份
- `start.bat` 開啟時備份一次；視窗開著時，檔案改完停 60 秒也會自動備份。
- 上傳後，各診所開網址約 10 分鐘內會是新版。
- 這個儲存庫是公開的。`.gitignore` 只放行程式檔，上傳前還會再檢查一次；病人檔案、照片都不會上傳。
- 寫程式和說明時不要寫病人姓名。
