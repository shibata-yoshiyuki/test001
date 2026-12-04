# ================================================================================================
# tests/run_all.py — 自動テストをまとめて動かす
# Runs every tests/t*.py (or the ones named on the command line) a few at a time, each with its own
# web server port, and prints PASS / FAIL. A test passes when it exits normally and every line that
# reports errors ("errors ...", "ferr ...") shows none. Each test's full output goes to tests/out/<name>.log
#
#   python3 tests/run_all.py              # all of them (about 10 minutes with 4 at a time)
#   python3 tests/run_all.py t61 t63      # just these
#   JOBS=2 python3 tests/run_all.py       # fewer at a time (slow machines)
# ================================================================================================
import os, re, sys, glob, subprocess, time
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'out'); os.makedirs(OUT, exist_ok=True)
JOBS = int(os.environ.get('JOBS', '4'))
TIMEOUT = int(os.environ.get('TEST_TIMEOUT', '600'))
# tests that need an argument, and the arguments to run them with
ARGS = {'t60': [['story'], ['coop'], ['pvp']], 't63': [['story'], ['coop']]}

def bad_line(line):
    """a line that reports errors and is not empty: 'errors [...] n' / 'ferr [...] [...]'"""
    if re.search(r"\berrors\b", line) and '[]' not in line: return True
    if re.search(r"\berrors\b.*\[\]\s+[1-9]", line): return True
    if 'ferr' in line and re.search(r"ferr \[[^\]]", line): return True
    if line.startswith('Traceback') or 'Error:' in line and 'playwright' in line: return True
    return False

def run(job):
    i, name, args = job
    port = str(8800 + i % 50)
    env = dict(os.environ, PORT=port, OUT=OUT)
    tag = name + ('_' + '_'.join(args) if args else '')
    t0 = time.time()
    try:
        p = subprocess.run([sys.executable, os.path.join(HERE, name + '.py'), *args], capture_output=True, text=True, timeout=TIMEOUT, env=env)
        out, code = p.stdout + p.stderr, p.returncode
    except subprocess.TimeoutExpired as e:
        out, code = (e.stdout or b'').decode() if isinstance(e.stdout, bytes) else (e.stdout or ''), 'timeout'
    open(os.path.join(OUT, tag + '.log'), 'w').write(out)
    bad = [l for l in out.splitlines() if bad_line(l)]
    ok = code == 0 and not bad
    return tag, ok, round(time.time() - t0), (bad[:2] if bad else [] if code == 0 else ['exit ' + str(code)])

def main():
    names = [a.removesuffix('.py') for a in sys.argv[1:]] or sorted(os.path.basename(f)[:-3] for f in glob.glob(os.path.join(HERE, 't*.py')))
    jobs = []
    for n in names:
        for a in ARGS.get(n, [[]]): jobs.append((len(jobs), n, a))
    print(f'{len(jobs)} tests, {JOBS} at a time')
    fails = []
    with ThreadPoolExecutor(JOBS) as ex:
        for tag, ok, sec, why in ex.map(run, jobs):
            print(('PASS ' if ok else 'FAIL ') + tag.ljust(16) + f'{sec:4d}s ' + ('' if ok else ' '.join(why)[:160]), flush=True)
            if not ok: fails.append(tag)
    print(f'\n{len(jobs) - len(fails)} / {len(jobs)} passed' + (' — failed: ' + ', '.join(fails) if fails else ''))
    sys.exit(1 if fails else 0)

if __name__ == '__main__':
    main()
