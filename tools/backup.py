"""自動備份：存一個版本，有連 GitHub 就上傳（上傳後，各診所開網址就是新版）。
儲存庫是公開的，所以每次上傳前都會檢查：有不該出現的檔案或圖片資料，就停下來不上傳。
手動備份：雙擊 backup_now.bat。"""
import os
import re
import shutil
import subprocess
import threading
import time

if __package__:
    from .common import ROOT, git, own_repo
else:
    from common import ROOT, git, own_repo

LOG = os.path.join(ROOT, "backup.log")
ALLOWED = re.compile(r"^(\.gitignore|\.nojekyll|README\.md|[\w-]+\.(html|js|css|bat)|(shared|modules_dev)/[\w.-]+\.js|tools/\w+\.py|assets/logo\.webp)$")
MAX_BYTES = 1_500_000
PHOTO = re.compile(rb"data:(image|application)/[\w.+-]+;base64,[A-Za-z0-9+/=]{2000}")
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
                if PHOTO.search(f.read()):
                    bad.append(p + "（裡面有圖片資料）")
    return bad


def ensure_repo():
    if own_repo():
        return
    r = git("init", "-q", "-b", "main")
    if r.returncode:
        raise RuntimeError(r.stderr.strip() or "git init 失敗")
    # 公開的版本紀錄會顯示作者信箱，所以這裡用 GitHub 的代用信箱，不用你的真實信箱
    git("config", "user.name", "Nolicortho")
    git("config", "user.email", "Nolicortho@users.noreply.github.com")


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
                say("✓ 已在這台電腦存一個版本。" if changed else "沒有新的修改。")
                print("  （還沒連到 GitHub：準備好之後雙擊 connect_github.bat）", flush=True)
                return True
            r = git("push", "-q", "-u", "origin", "main", timeout=180)
            if r.returncode:
                raise RuntimeError(r.stderr.strip())
            say("✓ 已上傳 GitHub" + ("（這次有新的修改，網頁約 10 分鐘內更新）" if changed else "（沒有新的修改）"))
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
    run()
