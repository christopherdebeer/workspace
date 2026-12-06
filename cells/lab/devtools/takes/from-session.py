"""Recover the generation requests and job results from the session transcript that ran the trial: every board and
queue entry the code session wrote (exactly as the gen session submitted them, with the board's `common` merged in),
and every job's status and result URL as jobs_wait returned it. Writes session-extract.json beside this file.
  python3 from-session.py <transcript.jsonl>
"""
import sys, json, os
import re
reqs, jobs, common, urls = {}, {}, None, {}
URL = re.compile(r'https://[a-z0-9.]+cloudfront\.net/[^\s"\']*?_([0-9a-f-]{36})\.mp4')
def take(entry, at):
    i = entry.get('index'); p = entry.get('params')
    if i is None or not p: return
    reqs.setdefault(i, []).append({'at': at, 'shot': entry.get('shot'), 'note': entry.get('note'), 'params': p})
for line in open(sys.argv[1]):
    for u in URL.finditer(line): urls.setdefault(u.group(1), u.group(0))
    try: m = json.loads(line)
    except Exception: continue
    at = m.get('timestamp'); msg = m.get('message') or {}
    for c in msg.get('content') or [] if isinstance(msg.get('content'), list) else []:
        if c.get('type') == 'tool_use' and str(c.get('name', '')).endswith('Substate__act'):
            inp = c.get('input') or {}; t = inp.get('target'); a = inp.get('input') or {}
            facts = [a] if t == 'workspace.remember' else a.get('facts', []) if t == 'workspace.ingest' else []
            for f in facts:
                k = f.get('key', ''); v = f.get('value')
                if not isinstance(v, dict): continue
                if k == 'dialogue/gen/board':
                    common = v.get('common', common)
                    for e in v.get('queue', []): take(e, at)
                elif k.startswith('dialogue/gen/queue/'): take(v, at)
        if c.get('type') == 'tool_result':
            body = c.get('content'); txt = body if isinstance(body, str) else ''.join(x.get('text', '') for x in body or [] if isinstance(x, dict))
            if '"result_url"' in txt and '"jobs"' in txt:
                try:
                    for j in json.loads(txt)['jobs']:
                        if j.get('status') == 'completed': jobs[j['job_id']] = {'index': j['index'], 'model': j.get('model'), 'result_url': j['result_url'], 'seen': at}
                except Exception: pass
out = {'common': common, 'requests': {str(k): v for k, v in sorted(reqs.items())}, 'jobs': jobs, 'resultUrls': urls}
json.dump(out, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'session-extract.json'), 'w'), indent=1)
print(len(reqs), 'requests', len(jobs), 'completed jobs')
