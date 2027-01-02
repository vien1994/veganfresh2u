import subprocess, time, re, os, sys, xml.etree.ElementTree as ET
OUT='emu/out'; os.makedirs(OUT,exist_ok=True); N=[0]; LOG=open(f'{OUT}/log.txt','w')
def say(*a): print(*a,flush=True); print(*a,file=LOG,flush=True)
def sh(*a,t=60): return subprocess.run(['adb',*a],capture_output=True,timeout=t)
def nodes():
    for _ in range(4):
        sh('shell','uiautomator','dump','/sdcard/u.xml'); x=sh('exec-out','cat','/sdcard/u.xml').stdout.decode('utf8','replace')
        try: all=[n.attrib for n in ET.fromstring(x[x.index('<?xml'):]).iter('node')]
        except Exception: time.sleep(1); continue
        if any("isn't responding" in n.get('text','') for n in all):
            w=[n for n in all if n.get('text') in ('Wait','Close app')]
            a=list(map(int,re.findall(r'\d+',w[-1]['bounds']))); sh('shell','input','tap',str((a[0]+a[2])//2),str((a[1]+a[3])//2)); time.sleep(3); continue
        return all
    return []
def texts(): return [(n.get('text') or n.get('content-desc') or '').replace('\n',' ') for n in nodes() if n.get('text') or n.get('content-desc')]
def shot(name):
    N[0]+=1; open(f'{OUT}/{N[0]:02d}-{name}.png','wb').write(sh('exec-out','screencap','-p').stdout)
def find(rx,cls=None):
    for n in nodes():
        for v in (n.get('text',''),n.get('content-desc','')):
            if v and re.search(rx,v) and (cls is None or cls in n.get('class','')): return n
def wait(rx,t=25):
    end=time.time()+t
    while time.time()<end:
        n=find(rx)
        if n: return n
        time.sleep(1)
def tapn(n):
    a=list(map(int,re.findall(r'\d+',n['bounds']))); sh('shell','input','tap',str((a[0]+a[2])//2),str((a[1]+a[3])//2)); time.sleep(1.5)
def tap(rx,t=20):
    n=wait(rx,t)
    if n: tapn(n); return True
    say('NOT FOUND',rx,texts()[:60]); shot('missing'); return False
def ok(name,c,x=''): say('ok  ' if c else 'FAIL',name,x)
def link(path): sh('shell','am','start','-W','-a','android.intent.action.VIEW','-d',f'tare://{path}','app.tare.tracker'); time.sleep(3)
def allow():
    time.sleep(3); shot('hc-prompt'); say('prompt',texts()[:40])
    g=find(r'^Get started$')
    if g: tapn(g); time.sleep(3); shot('hc-prompt2'); say('prompt2',texts()[:40])
    n=find(r'^Allow all$')
    if n:
        sws=[s for s in nodes() if 'Switch' in s.get('class','')]; tapn(sws[0] if sws else n)
    b=[n for n in nodes() if re.search(r'^Allow$',n.get('text',''))]
    if b: tapn(b[-1])
    else: say('no Allow button',texts()[:40])
    time.sleep(2)
try:
    sh('shell','settings','put','global','hide_error_dialogs','1'); time.sleep(20)
    sh('shell','monkey','-p','app.tare.tracker','-c','android.intent.category.LAUNCHER','1')
    ok('new install', wait(r'goal\?',60) is not None); tap(r'^Skip for now'); wait('calories eaten')
    link('add?meal=lunch'); tap('Search foods'); time.sleep(2); sh('shell','input','text','egg'); time.sleep(3); tap('^Add Egg, whole|^Add Egg yolk'); time.sleep(2)
    link('settings'); wait('Dark mode'); tap('^On$'); time.sleep(1)
    sh('shell','am','force-stop','app.tare.tracker'); sh('shell','monkey','-p','app.tare.tracker','-c','android.intent.category.LAUNCHER','1')
    wait('calories eaten',60); shot('home-with-data'); t=texts(); ok('has data before', not any(x=='0 calories eaten' for x in t), t[:8])
    tap('^Settings$'); wait('Dark mode')
    for _ in range(8): sh('shell','input','swipe','540','1800','540','500','200'); time.sleep(.5)
    time.sleep(1); shot('start-over'); tap('^Erase everything$'); time.sleep(1); shot('prompt1'); ok('first prompt', find('Save a backup first') is not None)
    sh('shell','input','keyevent','4'); time.sleep(1.5); ok('phone back closes the prompt', find('Save a backup first') is None and find('^Start over$') is not None)
    tap('^Erase everything$'); time.sleep(1)
    b=[n for n in nodes() if n.get('content-desc')=='Erase everything' or n.get('text')=='Erase everything']; tapn(b[-1]); time.sleep(1); shot('prompt2'); ok('second prompt', find('^Are you sure') is not None)
    tap('^Yes, erase it all$'); time.sleep(4); shot('erased'); ok('lands on setup', find('Welcome to Tare') is not None, texts()[:6])
    sh('shell','input','keyevent','4'); time.sleep(2); t=texts(); ok('back does not show old screens', not any('Dark mode' in x or 'calories' in x for x in t), t[:6])
    sh('shell','am','force-stop','app.tare.tracker'); sh('shell','monkey','-p','app.tare.tracker','-c','android.intent.category.LAUNCHER','1'); ok('still new after a restart', wait('Welcome to Tare',60) is not None); shot('restarted')
    tap(r'^Skip for now'); ok('empty Home', wait('^0 calories eaten',20) is not None); shot('home-empty'); link('pick-exercise'); ok('exercises are back', wait('Bench press',20) is not None)
except Exception as e:
    import traceback; say('CRASH',traceback.format_exc()); shot('crash')
lc=sh('logcat','-d','-v','brief').stdout.decode('utf8','replace').splitlines()
open(f'{OUT}/logcat.txt','w').write('\n'.join(l for l in lc if re.search(r'ReactNative|AndroidRuntime|Health ?Connect|HealthConnect|FATAL|tare',l))[-200000:])
ok('no native crash', not any('FATAL EXCEPTION' in l for l in lc))
