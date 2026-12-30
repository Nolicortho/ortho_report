"""自動備份：存一個版本，有連 GitHub 就上傳（上傳後，各診所開網址就是新版）。
儲存庫是公開的，所以每次上傳前都會檢查：有不該出現的檔案或圖片資料，就停下來不上傳。
手動備份：雙擊 backup_now.bat。開 ortho_suite 的 start.bat 時也會執行這個檔案。"""
import os
import re
import shutil
import subprocess
import sys
import threading
import time

if __package__:
    from .common import ROOT, git, own_repo
else:
    from common import ROOT, git, own_repo

LOG = os.path.join(ROOT, "backup.log")
ALLOWED = re.compile(r"^(\.gitignore|\.nojekyll|README\.md|[\w-]+\.(html|js|css|bat)|(shared|modules_dev)/[\w.-]+\.js|tools/\w+\.py|assets/logo\.webp)$")
MAX_BYTES = 1_500_000
PUSH_WAIT = 150                                    # 秒；ortho_suite 最多等 180 秒，這裡要先停才寫得出原因
AUTHOR = {"user.name": "Nolicortho", "user.email": "Nolicortho@users.noreply.github.com"}
# 圖片資料：data: 網址，或直接貼上的 JPG、PNG、WebP 內容（base64 開頭固定是這幾個字）
PHOTO = re.compile(rb"(data:(image|application)/[\w.+-]+;base64,|/9j/|iVBORw0KGgo|UklGR)[A-Za-z0-9+/=]{2000}")
# 密鑰、通行碼：Google 的用戶端密鑰、access token、refresh token。用戶端 ID 本來就是公開的，不算
SECRET = re.compile(rb"GOCSPX-[\w-]{10}|ya29\.[\w-]{20}|1//0[\w-]{20}|-----BEGIN [A-Z ]*PRIVATE KEY")
LOCK = threading.Lock()


def say(text):
    print("☁ GitHub 備份：" + text, flush=True)
    try:
        with open(LOG, "a", encoding="utf-8") as f:
            f.write(time.strftime("%Y-%m-%d %H:%M:%S") + "  " + text + "\n")
    except OSError:
        pass


def tracked():
    out = git("ls-files", "-z", "--cached", "--others", "--exclude-standard").stdout
    return sorted({p for p in out.split("\0") if p and os.path.isfile(os.path.join(ROOT, p))})


def problems():
    bad = []
    for p in tracked():
        full = os.path.join(ROOT, p)
        if not ALLOWED.match(p):
            bad.append(p + "（不是程式檔）")
        elif os.path.getsize(full) > MAX_BYTES:
            bad.append(p + "（檔案太大）")
        else:
            with open(full, "rb") as f:
                data = f.read()
            if PHOTO.search(data):
                bad.append(p + "（裡面有圖片資料）")
            elif SECRET.search(data):
                bad.append(p + "（裡面有密鑰）")
    return bad


def ensure_repo():
    if not own_repo():
        r = git("init", "-q", "-b", "main")
        if r.returncode:
            raise RuntimeError(r.stderr.strip() or "git init 失敗")
    # 公開的版本紀錄會顯示作者信箱，所以每次都確認用的是 GitHub 的代用信箱，不是你的真實信箱
    for key, value in AUTHOR.items():
        if git("config", "--local", key).stdout.strip() != value:
            r = git("config", "--local", key, value)
            if r.returncode:
                raise RuntimeError(r.stderr.strip() or "作者設定失敗")


def run():
    with LOCK:
        if not shutil.which("git"):
            say("這台電腦沒有安裝 Git，略過。")
            return False
        try:
            ensure_repo()
            bad = problems()
            if bad:
                say("✕ 沒有上傳，發現不該公開的檔案：" + "、".join(bad))
                return False
            r = git("add", "-A")
            if r.returncode:
                raise RuntimeError(r.stderr.strip())
            changed = git("diff", "--cached", "--quiet").returncode != 0
            if changed:
                r = git("commit", "-q", "-m", "自動備份 " + time.strftime("%Y-%m-%d %H:%M"))
                if r.returncode:
                    raise RuntimeError(r.stderr.strip() or r.stdout.strip())
            if git("remote", "get-url", "origin").returncode:
                say("尚未設定 GitHub origin，略過推送" + ("（已在這台電腦存一個版本）" if changed else "") + "。準備好之後雙擊 connect_github.bat")
                return True
            ahead = git("rev-list", "--count", "origin/main..HEAD").stdout.strip()       # 還沒上傳的版本數，包含上次沒網路時留下的
            r = git("push", "-q", "-u", "origin", "main", timeout=PUSH_WAIT)
            if r.returncode:
                raise RuntimeError(r.stderr.strip())
            say("✓ 已是最新，不用上傳" if ahead == "0" else "✓ 已上傳新的修改（網頁約 10 分鐘內更新）")
            return True
        except subprocess.TimeoutExpired:
            say("✕ 太久沒回應（網路？），下次會再試。")
        except (OSError, RuntimeError) as e:
            say(f"✕ 失敗：{e}（修改都還在這台電腦，下次會再試）")
        return False


def snapshot():
    return {p: os.path.getmtime(os.path.join(ROOT, p)) for p in tracked()}


def watch(quiet=60, every=15):
    """視窗開著時：檔案有修改、而且停下來 60 秒沒再動，就備份"""
    saved = last = snapshot()
    since = time.time()
    while True:
        time.sleep(every)
        try:
            now = snapshot()
        except OSError:
            continue
        if now != last:
            last, since = now, time.time()
        elif now != saved and time.time() - since >= quiet:
            run()
            saved = now


def start_background():
    def work():
        run()
        if own_repo():
            watch()
    threading.Thread(target=work, daemon=True).start()


if __name__ == "__main__":
    sys.exit(0 if run() else 1)                    # ortho_suite 用這個代碼判斷有沒有成功
