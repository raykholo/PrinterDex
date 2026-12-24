#!/usr/bin/env python3
"""Keeps the printermuseum forks up to date with their sources. Run daily; uses the gh login.
   sync.py [--only NAME] [--dry-run]
For each fork: new commits, branches and tags are added from the source. Nothing is ever lost: a branch the source
deleted stays, and one it rewrote is first kept as archive/<date>/<branch>. No clones: forks share their source's objects on
GitHub, so moving a ref is enough. Prints one line per changed or failed fork; exit 1 if any failed."""
import concurrent.futures, json, subprocess, sys, time
ORG = 'printermuseum'; dry = '--dry-run' in sys.argv; only = sys.argv[sys.argv.index('--only') + 1] if '--only' in sys.argv else None
def gh(*a, body=None):
    for t in range(4):
        r = subprocess.run(['gh', 'api', *a] + (['--input', '-'] if body is not None else []), input=json.dumps(body) if body is not None else None, capture_output=True, text=True)
        if r.returncode and ('rate limit' in r.stderr.lower() or 'HTTP 5' in r.stderr): time.sleep(60 * (t + 1)); continue
        break
    return r
def refs(repo):
    r = subprocess.run(['git', 'ls-remote', '--heads', '--tags', '--refs', f'https://github.com/{repo}.git'], capture_output=True, text=True, timeout=300, env={'GIT_TERMINAL_PROMPT': '0', 'PATH': '/usr/bin:/bin'})
    if r.returncode: raise RuntimeError(r.stderr.strip()[-200:])
    return {l.split('\t')[1]: l.split('\t')[0] for l in r.stdout.split('\n') if l}
def sync(name, src, branch):
    full = f'{ORG}/{name}'; new = moved = kept = 0; errs = []
    # Forks only store: the source's own build and release jobs must not run here.
    if not dry and '"enabled":true' in gh(f'repos/{full}/actions/permissions').stdout: gh('-X', 'PUT', f'repos/{full}/actions/permissions', body={'enabled': False})
    try: theirs = refs(src)
    except Exception as e: return name, f'source {src} can\'t be read: {e}', True
    if not dry: gh('-X', 'POST', f'repos/{full}/merge-upstream', '-f', 'branch=' + branch)
    ours = refs(full)
    for ref, sha in theirs.items():
        if ours.get(ref) == sha: continue
        if dry: new += ref not in ours; moved += ref in ours; continue
        if ref not in ours:
            r = gh('-X', 'POST', f'repos/{full}/git/refs', body={'ref': ref, 'sha': sha}); new += not r.returncode
        elif ref.startswith('refs/tags/'): continue                      # a tag that was moved: ours stays as it was
        else:
            r = gh('-X', 'PATCH', f'repos/{full}/git/{ref}', body={'sha': sha, 'force': False}); moved += not r.returncode
            if r.returncode and 'fast forward' in r.stderr.lower():
                keep = ref.replace('refs/heads/', f'refs/heads/archive/{time.strftime("%Y-%m-%d")}/', 1)
                r = gh('-X', 'POST', f'repos/{full}/git/refs', body={'ref': keep, 'sha': ours[ref]})
                if not r.returncode or 'already exists' in r.stderr:
                    r = gh('-X', 'PATCH', f'repos/{full}/git/{ref}', body={'sha': sha, 'force': True}); kept += not r.returncode
        if r.returncode: errs.append(f'{ref}: {r.stderr.strip()[:120]}')
    if not (new or moved or kept or errs): return name, '', False
    return name, f'{new} new, {moved} updated, {kept} rewritten (old kept)' + (f', {len(errs)} failed: {errs[0]}' if errs else ''), bool(errs)
q = 'query($c:String){organization(login:"%s"){repositories(first:100,after:$c,isFork:true){pageInfo{hasNextPage endCursor}nodes{name parent{nameWithOwner}defaultBranchRef{name}}}}}' % ORG
forks, cur = [], None
while True:
    d = json.loads(gh('graphql', '-f', 'query=' + q, *(['-f', 'c=' + cur] if cur else [])).stdout)['data']['organization']['repositories']
    forks += [(n['name'], n['parent']['nameWithOwner'], n['defaultBranchRef']['name']) for n in d['nodes'] if n['parent'] and n['defaultBranchRef'] and only in (None, n['name'])]
    if not d['pageInfo']['hasNextPage']: break
    cur = d['pageInfo']['endCursor']
bad = 0
with concurrent.futures.ThreadPoolExecutor(3) as ex:
    for f in concurrent.futures.as_completed([ex.submit(sync, *x) for x in forks]):
        try: name, msg, err = f.result()
        except Exception as e: name, msg, err = '?', str(e)[:200], True
        bad += err
        if msg: print(('FAILED ' if err else '') + f'{name}: {msg}', flush=True)
print(f'{len(forks)} forks checked, {bad} with problems'); sys.exit(1 if bad else 0)
