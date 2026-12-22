"""從 ortho_suite 帶入最新的分析模組（正本在 ortho_suite，這裡只放一模一樣的副本，不要直接改 shared/）。
看 ortho_suite 的診斷頁現在載入哪個版本，就帶哪個版本。
用法：python tools/sync_modules.py（update_modules.bat）；--check 只檢查。"""
import hashlib
import json
import os
import re
import sys

if __package__:
    from .common import ROOT, SUITE_WEB
else:
    from common import ROOT, SUITE_WEB

SHARED = os.path.join(ROOT, "shared")
# 載入順序：face 要在 sim 前面，three、core 要在 bolton_tool 前面
WANTED = [r"face/face_tool_v\d+\.js", r"face/sim_tool_v\d+\.js", r"vendor/three\.min\.js",
          r"bolton/bolton_core_v\d+\.js", r"bolton/bolton_tool_v\d+\.js", r"vto/vto_tool_v\d+\.js"]
OPTIONAL = {r"vto/vto_tool_v\d+\.js"}


def read(path):
    with open(path, "rb") as f:
        return f.read()


def latest():
    """[(檔名, 內容)]，照載入順序"""
    page = read(os.path.join(SUITE_WEB, "diagnosis.html")).decode("utf-8")
    out = []
    for pattern in WANTED:
        m = re.search(r'src="/web/(' + pattern + r')', page)
        if m:
            out.append((os.path.basename(m[1]), read(os.path.join(SUITE_WEB, *m[1].split("/")))))
        elif pattern not in OPTIONAL:
            raise RuntimeError("ortho_suite 的診斷頁裡找不到模組：" + pattern)
    return out


def manifest(files):
    rows = [dict(file=n, v=hashlib.sha256(b).hexdigest()[:10]) for n, b in files]
    return ("/* 由 tools/sync_modules.py 產生，請不要手動修改 */\nwindow.SHARED_MODULES = "
            + json.dumps(rows, indent=2) + ";\n").encode("utf-8")


def outdated(files):
    want = dict(files, **{"manifest.js": manifest(files)})
    return [n for n, b in want.items() if not os.path.isfile(os.path.join(SHARED, n)) or read(os.path.join(SHARED, n)) != b]


def main():
    if not os.path.isfile(os.path.join(SUITE_WEB, "diagnosis.html")):
        print("這台電腦找不到 ortho_suite，略過模組檢查。", flush=True)
        return
    files = latest()
    old = outdated(files)
    if not old:
        print("✓ 分析模組和 ortho_suite 一樣，都是最新版。", flush=True)
        return
    if "--check" in sys.argv:
        print("● ortho_suite 有較新的模組：" + "、".join(n for n in old if n != "manifest.js")
              + "。要帶過來請雙擊 update_modules.bat。", flush=True)
        return
    os.makedirs(SHARED, exist_ok=True)
    for name, data in files + [("manifest.js", manifest(files))]:
        with open(os.path.join(SHARED, name), "wb") as f:
            f.write(data)
    keep = {n for n, _ in files} | {"manifest.js"}
    for name in os.listdir(SHARED):
        if name.endswith(".js") and name not in keep:
            os.remove(os.path.join(SHARED, name))
    print("✓ 已從 ortho_suite 帶入：" + "、".join(n for n in old if n != "manifest.js"), flush=True)
    print("  請先雙擊 start.bat 試用。start.bat 開著時會自動上傳。", flush=True)


if __name__ == "__main__":
    main()
