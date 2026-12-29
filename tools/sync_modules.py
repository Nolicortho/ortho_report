"""從 ortho_suite 帶入最新的分析模組（正本在 ortho_suite，這裡只放一模一樣的副本，不要直接改 shared/）。
看 ortho_suite 的診斷頁現在載入哪個版本，就帶哪個版本。
用法：python tools/sync_modules.py（update_modules.bat）；--check 只檢查。"""
import hashlib
import json
import os
import re
import sys
from html.parser import HTMLParser

if __package__:
    from .common import ROOT, SUITE_WEB
else:
    from common import ROOT, SUITE_WEB

SHARED = os.path.join(ROOT, "shared")
# 載入順序：畫筆 draw_overlay 最前面，face 要在 sim 前面，three、core 要在 bolton_tool 前面
WANTED = [r"shared/draw_overlay\.js", r"face/face_tool_v\d+\.js", r"face/sim_tool_v\d+\.js", r"vendor/three\.min\.js",
          r"bolton/bolton_core_v\d+\.js", r"bolton/model_show_v\d+\.js", r"bolton/bolton_tool_v\d+\.js", r"vto/vto_tool_v\d+\.js"]
OPTIONAL = {r"vto/vto_tool_v\d+\.js"}
# 打包格式：兩個程式用同一份，放在最外層（index.html 直接載入）
PACK = ("shared/pack.js", "pack.js")
# X 光頁用的：牙位圖、Ceph 公式計算器（另外還有下面 xray_data() 產生的 xray_data.js）
XRAY = [r"pano/pano_chart_v\d+\.js", r"ceph/formula_v\d+\.js"]
# Diagnosis summary 裡手寫欄位的位置：（區塊標題, 欄位前面的字）→ 名稱
FIELDS = {("panoramic findings", "others:"): "others"}
FIELDS.update({("cephalometric findings", k.lower()): k for k in (
    "SNA", "SNB", "ANB", "AB vector", "Mx/Md", "SN-FH", "SN-MP", "∠1", "U1-SN", "AU vector", "L1-MP", "BL vector")})
FIELDS[("cephalometric findings", "transverse:")] = "transverse"
for _arch in ("upper", "lower"):
    FIELDS[("intraoral %s occlusal view" % _arch, "deficient/ excess")] = "space " + _arch
    FIELDS[("bolton / model", "(%s) s.a.−s.r.=" % _arch)] = "SA-SR " + _arch


def read(path):
    with open(path, "rb") as f:
        return f.read()


class Editable(HTMLParser):
    """照順序找出診斷頁的手寫欄位。病例 JSON 用「第幾個欄位」當名稱（__i25），所以要知道每一格是第幾個。"""

    def __init__(self):
        super().__init__()
        self.count, self.keys, self.section, self.text, self.in_title = 0, {}, "", "", False

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        self.in_title = "sec-h" in (a.get("class") or "").split()
        if self.in_title:
            self.section = ""
        if a.get("contenteditable") == "true":
            for (section, label), name in FIELDS.items():
                if self.section.strip().lower() == section and re.sub(r"\s+", " ", self.text).strip().lower().endswith(label):
                    self.keys[name] = a.get("id") or "__i%d" % self.count
            self.count += 1
            self.text = ""
        elif tag != "span":                           # 選項（span）的字留著，欄位前面的字才認得出來
            self.text = ""

    def handle_endtag(self, tag):
        self.in_title = False
        if tag != "span":
            self.text = ""

    def handle_data(self, data):
        self.text += data
        if self.in_title:
            self.section += data


def xray_data(page):
    """Ceph 的公式、台大參考值、手寫欄位的位置。只拿公式，Excel 裡的範例數字不帶過來。"""
    form = Editable()
    form.feed(re.sub(r"<script\b.*?</script>", "", page, flags=re.S | re.I))
    lost = set(FIELDS.values()) - set(form.keys)
    if lost:
        raise RuntimeError("ortho_suite 的診斷頁裡找不到欄位：" + "、".join(sorted(lost)))
    cells = json.loads(read(os.path.join(SUITE_WEB, "ceph", "tbo_sheet.json")))["cells"]
    data = dict(formulas={k: v for k, v in cells.items() if isinstance(v, str) and v.startswith("=")},
                norms=json.loads(read(os.path.join(SUITE_WEB, "ceph", "norms.json"))),
                edits=dict(count=form.count, older=older_counts(form), keys=form.keys))
    return ("/* 由 tools/sync_modules.py 從 ortho_suite 產生，請不要手動修改 */\nwindow.XRAY_DATA = "
            + json.dumps(data, ensure_ascii=False, indent=1) + ";\n").encode("utf-8")


def older_counts(form):
    """診斷頁以前的格數。只有欄位的位置都沒變時才留著，這樣以前存的病例也讀得到手寫欄位。"""
    try:
        text = read(os.path.join(SHARED, "xray_data.js")).decode("utf-8")
        old = json.loads(text[text.index("= ") + 2:].rstrip().rstrip(";"))["edits"]
    except (OSError, ValueError, KeyError):
        return []
    if old["keys"] != form.keys:
        return []
    return sorted({old["count"], *old.get("older", [])} - {form.count})


def latest():
    """（分析工具, X 光頁用的）：各是 [(檔名, 內容)]，照載入順序"""
    page = read(os.path.join(SUITE_WEB, "diagnosis.html")).decode("utf-8")
    return find(page, WANTED), find(page, XRAY) + [("xray_data.js", xray_data(page))]


def find(page, patterns):
    out = []
    for pattern in patterns:
        m = re.search(r'src="/web/(' + pattern + r')', page)
        if m:
            out.append((os.path.basename(m[1]), read(os.path.join(SUITE_WEB, *m[1].split("/")))))
        elif pattern not in OPTIONAL:
            raise RuntimeError("ortho_suite 的診斷頁裡找不到模組：" + pattern)
    return out


def manifest(tools, xray):
    def rows(files):
        return json.dumps([dict(file=n, v=hashlib.sha256(b).hexdigest()[:10]) for n, b in files], indent=2)
    return ("/* 由 tools/sync_modules.py 產生，請不要手動修改 */\nwindow.SHARED_MODULES = " + rows(tools)
            + ";\nwindow.SHARED_XRAY = " + rows(xray) + ";\n").encode("utf-8")


def outdated(files):
    return [n for n, b in files if not os.path.isfile(os.path.join(ROOT, n)) or read(os.path.join(ROOT, n)) != b]


def main():
    if not os.path.isfile(os.path.join(SUITE_WEB, "diagnosis.html")):
        print("這台電腦找不到 ortho_suite，略過模組檢查。", flush=True)
        return
    tools, xray = latest()
    files = [(os.path.join("shared", n), b) for n, b in tools + xray + [("manifest.js", manifest(tools, xray))]]
    files.append((PACK[1], read(os.path.join(SUITE_WEB, *PACK[0].split("/")))))
    old = outdated(files)
    if "--check" in sys.argv:
        print("● ortho_suite 有較新的模組：" + names(old) + "。要帶過來請雙擊 update_modules.bat。" if old
              else "✓ 分析模組和 ortho_suite 一樣，都是最新版。", flush=True)
        return
    os.makedirs(SHARED, exist_ok=True)
    for name, data in files:
        if name in old:
            with open(os.path.join(ROOT, name), "wb") as f:
                f.write(data)
    clean({os.path.basename(n) for n, _ in files})
    if old:
        print("✓ 已從 ortho_suite 帶入：" + names(old), flush=True)
        print("  請先雙擊 start.bat 試用。start.bat 開著時會自動上傳。", flush=True)
    else:
        print("✓ 分析模組和 ortho_suite 一樣，都是最新版。", flush=True)


def names(files):
    return "、".join(os.path.basename(n) for n in files if not n.endswith("manifest.js"))


def clean(keep):
    """shared/ 裡已經沒在用的舊版本刪掉，才不會一起公開"""
    old = [n for n in os.listdir(SHARED) if n.endswith(".js") and n not in keep]
    for name in old:
        try:
            os.remove(os.path.join(SHARED, name))
        except OSError:
            print("● 舊版本刪不掉，可以自己刪：shared/" + name, flush=True)


if __name__ == "__main__":
    main()
