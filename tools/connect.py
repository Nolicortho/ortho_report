"""第一次連到 GitHub（只做一次）：上傳程式，並在 OneDrive 放一個網頁捷徑。"""
import os
import re

import backup
from common import ROOT, git


def shortcut(url):
    body = f"[InternetShortcut]\r\nURL={url}\r\n"
    folder = ROOT
    drive = os.environ.get("OneDrive")
    if drive and os.path.isdir(drive):
        want = os.path.join(drive, "矯正報告")
        if input(f"\n要在 OneDrive 建立資料夾並放捷徑嗎？\n  {want}\n輸入 y 同意，其他鍵略過：").strip().lower() == "y":
            os.makedirs(want, exist_ok=True)
            folder = want
    path = os.path.join(folder, "矯正報告.url")
    with open(path, "w", encoding="utf-8", newline="") as f:
        f.write(body)
    print("✓ 捷徑：", path)


def main():
    print("請先在 GitHub 建立一個空白的儲存庫（不要勾任何初始檔案），再把網址貼在下面。")
    print("例如 https://github.com/Nolicortho/show.git\n")
    m = re.match(r"^https://github\.com/([\w-]+)/([\w.-]+?)(\.git)?/?$", input("貼上網址後按 Enter：").strip())
    if not m:
        print("✕ 網址格式不對，請再執行一次。")
        return
    owner, repo = m[1], m[2]
    if repo.lower() == "orthodontic-work-station":
        print("✕ 這是工作站的儲存庫，矯正報告要用另外一個。")
        return
    backup.ensure_repo()
    files = backup.tracked()
    print("\n會公開的檔案（%d 個，全部是程式檔）：" % len(files))
    print("\n".join("  " + name for name in files))
    if input("\n確認沒有病人資料，輸入 y 開始上傳，其他鍵取消：").strip().lower() != "y":
        print("已取消，沒有上傳任何東西。")
        return
    git("remote", "remove", "origin")
    git("remote", "add", "origin", f"https://github.com/{owner}/{repo}.git")
    print("\n上傳中…（可能會跳出瀏覽器請你登入 GitHub）")
    if not backup.run():
        print("✕ 沒有成功，請把上面的訊息截圖給 Claude。")
        return
    site = f"https://{owner.lower()}.github.io/" + ("" if repo.lower() == f"{owner.lower()}.github.io" else repo + "/")
    print(f"""
最後一步，在 GitHub 網頁打開「網頁」功能：
  1. 開 https://github.com/{owner}/{repo}/settings/pages
  2. Source 選「Deploy from a branch」
  3. Branch 選「main」、資料夾選「/ (root)」，按 Save
幾分鐘後網址就能用： {site}""")
    shortcut(site)


if __name__ == "__main__":
    main()
