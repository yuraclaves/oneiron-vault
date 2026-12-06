"""Récupère gender/race/clan/class/job/patch depuis ffxiv.consolegameswiki.com (API MediaWiki)."""
import json, re, time, urllib.request, urllib.parse, sys
API='https://ffxiv.consolegameswiki.com/mediawiki/api.php'
names=[l.strip() for l in open(sys.argv[1]) if l.strip()]
out={}
for i in range(0,len(names),20):
    chunk=names[i:i+20]
    q=urllib.parse.urlencode({'action':'query','prop':'revisions','rvprop':'content','rvslots':'main','titles':'|'.join(chunk),'redirects':1,'format':'json','formatversion':2})
    d=json.load(urllib.request.urlopen(urllib.request.Request(f'{API}?{q}',headers={'User-Agent':'Mozilla/5.0 OneironVault-research'}),timeout=30))
    redir={r['to']:r['from'] for r in d['query'].get('redirects',[])}
    norm={n['to']:n['from'] for n in d['query'].get('normalized',[])}
    for p in d['query']['pages']:
        t=p['title']; src=redir.get(t,t); src=norm.get(src,src)
        if 'missing' in p: out[src]=None; continue
        c=p['revisions'][0]['slots']['main']['content']
        f={}
        for k in ['gender','race','clan','class','job','patch','affiliation','location','title']:
            m=re.search(r'^\|[ \t]*'+k+r'[ \t]*=[ \t]*(.*)$',c,re.M)
            if m: f[k]=m.group(1).strip()
        f['_page']=t
        out[src]=f
    time.sleep(0.5)
json.dump(out,open('cgw.json','w'),ensure_ascii=False,indent=1)
for k,v in out.items(): print(k,"=>",{a:b for a,b in (v or {}).items() if a in ("gender","race","clan","class","job","patch","_page")} if v else None)
