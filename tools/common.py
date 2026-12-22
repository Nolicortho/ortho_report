"""共用：資料夾位置、執行 git。"""
import os
import subprocess

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))      # ortho_report
SUITE_WEB = os.path.join(os.path.dirname(ROOT), "ortho_suite", "suite", "web")


def git(*args, timeout=120):
    return subprocess.run(["git", *args], cwd=ROOT, capture_output=True, text=True, encoding="utf-8", errors="replace",
                          timeout=timeout, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))


def own_repo():
    """這個資料夾自己有 .git 才算（外層 Orthodontic apps 也是一個 Git，不能弄混）"""
    return os.path.isdir(os.path.join(ROOT, ".git"))
