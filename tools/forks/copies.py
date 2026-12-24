#!/usr/bin/env python3
"""Keeps plain copies of projects that can't be GitHub forks: an account gets one fork per family, so once we hold
Marlin, another project's Marlin has to be a copy.   copies.py <copies.tsv> <ssh host:dir> [--only NAME]
copies.tsv: source, name here, family. A git mirror on the storage host fetches the source; what GitHub lacks is
streamed from there, with nothing written on this machine. Nothing is ever lost: deleted branches stay, moved tags stay
as they were, and a rewritten branch is first kept as archive/<date>/<branch>."""
import base64, http.client, json, os, subprocess, sys, time
tsv, store = sys.argv[1:3]; host, base = store.split(':'); only = sys.argv[sys.argv.index('--only') + 1] if '--only' in sys.argv else None
ORG, ZERO = 'printermuseum', '0' * 40
SSH = ['ssh', '-o', 'BatchMode=yes', '-o', 'ServerAliveInterval=30', '-o', 'ServerAliveCountMax=3', host]
def far(cmd, data=None):
    r = subprocess.run(SSH + [cmd], input=data or '', capture_output=True, text=True)
    if r.returncode: raise RuntimeError(r.stderr.strip()[-300:])
    return r.stdout
def auth(): return 'Basic ' + base64.b64encode(('x-access-token:' + subprocess.run(['gh', 'auth', 'token'], capture_output=True, text=True, check=True).stdout.strip()).encode()).decode()
def refs(text): return {l.split()[1]: l.split()[0] for l in text.split('\n') if l and '^{}' not in l}
def ours(name):
    env = dict(os.environ, GIT_CONFIG_COUNT='1', GIT_CONFIG_KEY_0='http.extraHeader', GIT_CONFIG_VALUE_0='AUTHORIZATION: ' + auth(), GIT_TERMINAL_PROMPT='0')
    return refs(subprocess.run(['git', 'ls-remote', '--heads', '--tags', '--refs', f'https://github.com/{ORG}/{name}.git'], capture_output=True, text=True, check=True, env=env).stdout)
def push(name, cmds, have):
    git = f'git -C {base}/{name}.git'; want = '\n'.join(sorted({n for _, n, _ in cmds}))
    known = '\n'.join(sorted(set(have.values())))
    keep = far(f'{git} cat-file --batch-check="%(objectname) %(objecttype)" ', known + '\n') if known else ''
    revs = want + '\n' + ''.join('^' + l.split()[0] + '\n' for l in keep.split('\n') if l and not l.endswith('missing'))
    p = subprocess.Popen(SSH + [f'nice {git} pack-objects -q --revs --stdout --threads=2'], stdin=subprocess.PIPE, stdout=subprocess.PIPE)
    p.stdin.write(revs.encode()); p.stdin.close()
    first = p.stdout.read(1 << 20)  # wait for the pack before opening the connection, or GitHub gives up
    def body():
        for i, (o, n, r) in enumerate(cmds):
            l = f'{o} {n} {r}'.encode() + (b'\0 report-status agent=git/2.39' if i == 0 else b''); yield b'%04x' % (len(l) + 4) + l
        yield b'0000'
        b = first
        while b: yield b; b = p.stdout.read(1 << 20)
        if p.wait(): raise RuntimeError('making the pack failed')
    c = http.client.HTTPSConnection('github.com', timeout=1800)
    c.request('POST', f'/{ORG}/{name}.git/git-receive-pack', body=body(), encode_chunked=True, headers={'Transfer-Encoding': 'chunked', 'User-Agent': 'git/2.39', 'Authorization': auth(),
        'Content-Type': 'application/x-git-receive-pack-request', 'Accept': 'application/x-git-receive-pack-result'})
    a = c.getresponse(); t = a.read(); c.close()
    if a.status != 200 or b'unpack ok' not in t: raise RuntimeError(f'{a.status} {t[:300]!r}')
    return [x[:160].decode('utf8', 'replace') for x in t.split(b'\n') if b'ng refs' in x]
def one(src, name):
    url = f'https://github.com/{src}.git'; d = f'{base}/{name}.git'
    far(f"test -d {d} || {{ git init -q --bare {d} && git -C {d} config remote.origin.url {url} && git -C {d} config gc.auto 0; }}; git -C {d} fetch -q --no-tags origin '+refs/heads/*:refs/heads/*' 'refs/tags/*:refs/tags/*' 2>/dev/null || git -C {d} fetch -q --no-tags origin '+refs/heads/*:refs/heads/*'")
    theirs = refs(far(f"git -C {d} for-each-ref --format='%(objectname) %(refname)' refs/heads refs/tags"))
    if subprocess.run(['gh', 'repo', 'view', f'{ORG}/{name}'], capture_output=True).returncode:
        i = json.loads(subprocess.run(['gh', 'api', f'repos/{src}'], capture_output=True, text=True, check=True).stdout)
        subprocess.run(['gh', 'repo', 'create', f'{ORG}/{name}', '--public', '--description', (f'Copy of {src}, kept up to date. ' + (i['description'] or ''))[:340]], check=True, capture_output=True)
        subprocess.run(['gh', 'api', '-X', 'PUT', f'repos/{ORG}/{name}/actions/permissions', '-F', 'enabled=false'], capture_output=True); time.sleep(3)
    else: i = None
    have = ours(name); cmds, n = [], [0, 0, 0]
    main = json.loads(subprocess.run(['gh', 'api', f'repos/{src}'], capture_output=True, text=True, check=True).stdout)['default_branch'] if not have else None
    for r, s in theirs.items():
        o = have.get(r)
        if o == s or (o and r.startswith('refs/tags/')): continue
        if o and subprocess.run(SSH + ['-n'][:0] + [f'git -C {d} merge-base --is-ancestor {o} {s}'], stdin=subprocess.DEVNULL, capture_output=True).returncode:
            cmds.append((ZERO, o, r.replace('refs/heads/', f'refs/heads/archive/{time.strftime("%Y-%m-%d")}/', 1))); n[2] += 1
        cmds.append((o or ZERO, s, r)); n[1 if o else 0] += 1
    if main: cmds.sort(key=lambda c: c[2] != 'refs/heads/' + main)
    errs = push(name, cmds, have) if cmds else []
    if main: subprocess.run(['gh', 'api', '-X', 'PATCH', f'repos/{ORG}/{name}', '-f', 'default_branch=' + main], capture_output=True)
    if cmds: print(f'{name}: {n[0]} new, {n[1]} updated, {n[2]} rewritten (old kept)' + (f', {len(errs)} refused: {errs[0]}' if errs else ''), flush=True)
    return bool(errs)
far(f'mkdir -p {base}'); bad = 0; rows = [l.split('\t') for l in open(tsv).read().split('\n') if l and not l.startswith(('#', 'source\t'))]
for r in rows:
    if only in (None, r[1]):
        try: bad += one(r[0], r[1])
        except Exception as e: bad += 1; print(f'FAILED {r[1]}: {str(e)[:300]}', flush=True)
print(f'{len(rows)} copies checked, {bad} with problems'); sys.exit(1 if bad else 0)
