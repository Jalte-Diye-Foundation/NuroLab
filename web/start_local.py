import getpass
import os
import secrets
import subprocess
import sys
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent


def main():
    password = getpass.getpass("Password for the nurolab_web database role: ")
    if not password:
        raise SystemExit("A database password is required.")
    env = os.environ.copy()
    env.update({
        "NUROLAB_DB_NAME": "nurolab",
        "NUROLAB_DB_USER": "nurolab_web",
        "NUROLAB_DB_PASSWORD": password,
        "NUROLAB_SECRET_KEY": secrets.token_urlsafe(50),
    })
    manage = str(BASE_DIR / "manage.py")
    subprocess.run([sys.executable, manage, "migrate"], cwd=BASE_DIR, env=env, check=True)
    subprocess.run(
        [sys.executable, manage, "runserver", "127.0.0.1:8001", "--noreload"],
        cwd=BASE_DIR,
        env=env,
        check=True,
    )


if __name__ == "__main__":
    main()
