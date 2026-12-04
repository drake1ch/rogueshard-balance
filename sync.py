# Синхронизация сайта редактора баланса (репозиторий drake1ch/rogueshard-balance, GitHub Pages)
# с модом. Запуск из этой папки: py -3.11 sync.py [app] [--ours | --theirs]
#
#   py -3.11 sync.py         файл баланса: забрать из репозитория то, что отправил дизайнер,
#                            слить с Codes/balance_overrides.gml мода (трёхсторонне, базой -
#                            файл прошлой синхронизации .sync_base.gml), записать итог в мод и
#                            в репозиторий и отправить. Где обе стороны поменяли одно место по-
#                            разному - остановиться и показать (или --ours / --theirs: чьё взять).
#   py -3.11 sync.py app     сам сайт: скопировать редактор (Desktop\Rogueshard balance editor\app)
#                            в репозиторий, подключить site.js и отправить - после правок
#                            редактора или «Обновить данные из игры».
import json, os, shutil, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
FILE = "balance_overrides.gml"
MOD = r"C:\Users\Danylo\Desktop\msl enhanced test\ModSources\RogueShard\Codes" + "\\" + FILE
EDITOR_APP = r"C:\Users\Danylo\Desktop\Rogueshard balance editor\app"
BASE = os.path.join(HERE, ".sync_base.gml")
NONE = object()


def git(*args, check=True):
    r = subprocess.run(["git", *args], cwd=HERE, capture_output=True, text=True, encoding="utf-8")
    if check and r.returncode != 0:
        sys.exit("git " + " ".join(args) + ":\n" + r.stdout + r.stderr)
    return r.stdout.strip()


def read(path):
    with open(path, encoding="utf-8-sig") as f:
        return f.read()


def write(path, text):
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write(text)


def pretty(doc):
    return json.dumps(doc, ensure_ascii=False, indent=1) + "\n"


def merge3(base, mine, theirs, path, conflicts):
    # mine - мод, theirs - репозиторий (дизайнер). Как site.js, но спорное место решает выбор.
    if mine == theirs:
        return mine
    if base == mine:
        return theirs
    if base == theirs:
        return mine
    if isinstance(mine, dict) and isinstance(theirs, dict):
        b = base if isinstance(base, dict) else {}
        out = {}
        for k in list(theirs) + [k for k in mine if k not in theirs]:
            v = merge3(b.get(k, NONE), mine.get(k, NONE), theirs.get(k, NONE), path + "/" + k, conflicts)
            if v is not NONE:
                out[k] = v
        return out
    conflicts.append((path or "/", mine, theirs))
    return mine


def sync_balance(prefer):
    git("pull", "--ff-only")
    theirs_text = read(os.path.join(HERE, FILE))
    mine_text = read(MOD)
    base_text = read(BASE) if os.path.exists(BASE) else theirs_text
    theirs, mine, base = json.loads(theirs_text), json.loads(mine_text), json.loads(base_text)
    conflicts = []
    merged = merge3(base, mine, theirs, "", conflicts)
    if conflicts and prefer is None:
        print("Одно и то же место поменяли и мод, и дизайнер:")
        for p, m, t in conflicts[:40]:
            print(f"  {p}: мод {json.dumps(m, ensure_ascii=False)[:120]} | сайт {json.dumps(t, ensure_ascii=False)[:120]}")
        sys.exit("ничего не записано: запустите с --ours (взять мод) или --theirs (взять сайт)")
    if conflicts and prefer == "theirs":
        conflicts = []
        merged = merge3(base, theirs, mine, "", conflicts)   # те же правила, спорное - с сайта
    text = pretty(merged)
    changed_mod = json.loads(mine_text) != merged
    changed_repo = json.loads(theirs_text) != merged
    if changed_mod:
        write(MOD, text)
    if changed_repo or theirs_text != text:
        write(os.path.join(HERE, FILE), text)
        git("add", FILE)
        if git("status", "--porcelain", FILE):
            git("commit", "-m", "Баланс: правки мода")
            git("push")
    write(BASE, text)
    print(("мод обновлён" if changed_mod else "мод без изменений") + ", "
          + ("репозиторий обновлён" if changed_repo else "репозиторий без изменений"))


def sync_app():
    git("pull", "--ff-only")
    for name in os.listdir(EDITOR_APP):
        src = os.path.join(EDITOR_APP, name)
        dst = os.path.join(HERE, name)
        if os.path.isdir(src):
            shutil.rmtree(dst, ignore_errors=True)
            shutil.copytree(src, dst)
        else:
            shutil.copy2(src, dst)
    index = os.path.join(HERE, "index.html")
    html = read(index)
    if "site.js" not in html:
        html = html.replace('<script src="app.js"></script>', '<script src="site.js"></script>\n<script src="app.js"></script>', 1)
        if "site.js" not in html:
            sys.exit("index.html: не нашлось <script src=\"app.js\">")
        write(index, html)
    git("add", "-A")
    if git("status", "--porcelain"):
        git("commit", "-m", "Редактор: обновление")
        git("push")
        print("сайт обновлён")
    else:
        print("сайт без изменений")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    args = sys.argv[1:]
    prefer = "ours" if "--ours" in args else "theirs" if "--theirs" in args else None
    if "app" in args:
        sync_app()
    else:
        sync_balance(prefer)
