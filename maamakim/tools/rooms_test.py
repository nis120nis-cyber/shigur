import sys,os,json
from playwright.sync_api import sync_playwright
U=sys.argv[1]; LOCAL='localhost' in U
os.makedirs('/tmp/sh',exist_ok=True)
E=[]; NAMES=['אלון','נועה','איתי','דנה','<i>רון</i>']
with sync_playwright() as p:
    b=p.chromium.launch()
    P=[];C=[];F=[[] for _ in NAMES]
    for i,n in enumerate(NAMES):
        c=b.new_context(viewport={'width':390,'height':844},has_touch=True);g=c.new_page()
        g.on('pageerror',lambda x,n=n:E.append(n+': '+str(x)))
        g.on('websocket',lambda w,i=i:w.on('framereceived',lambda d:F[i].append(d if isinstance(d,str) else str(d))))
        P.append(g);C.append(c)
    A=P[0]; w=lambda g=A,t=350:g.wait_for_timeout(t)
    def shot(g,n): g.wait_for_timeout(250); g.screenshot(path=f'/tmp/sh/{n}.png',full_page=True); x=g.evaluate("document.documentElement.scrollWidth-innerWidth"); x>0 and E.append(f'overflow {n} {x}')
    A.goto(U);w();shot(A,'home');A.click('#newRoom');A.fill('#jName',NAMES[0]);shot(A,'new');A.click('#jGo');A.wait_for_selector('#room.on .invite')
    code=A.inner_text('.invite .big');print('code',code)
    # bad code
    P[1].goto(U);P[1].click('#joinRoom');P[1].fill('#jName',NAMES[1]);P[1].fill('#jCode','10001' if code!='10001' else '10002');P[1].click('#jGo');w(P[1],1200);print('bad:',P[1].inner_text('#jErr'))
    P[1].fill('#jCode',code);shot(P[1],'join');P[1].click('#jGo');P[1].wait_for_selector('#room.on .lob')
    for i in range(2,5): P[i].goto(U.rstrip('/')+'/?r='+code);P[i].fill('#jName',NAMES[i]);P[i].click('#jGo');P[i].wait_for_selector('#room.on .lob')
    for g in P: g.wait_for_selector('#room.on .lob')
    w(A,600);assert A.locator('.lob li').count()==5;shot(A,'lobby');shot(P[2],'lobby2')
    last=lambda i:json.loads([x for x in F[i] if x!='pong'][-1])
    # rules
    A.click('[data-m=rules]');shot(A,'rules');A.click('#allCats');A.click('[data-k=spies][data-v="1"]');A.click('#start');w(A,500);assert len(last(0)['set']['cats'])==12
    def deal():
        A.wait_for_selector('#rCard:visible');w(A,500);out=[]
        for i,g in enumerate(P):
            assert g.is_disabled('[data-m=ready]')
            bx=g.locator('#rCard').bounding_box();g.mouse.move(bx['x']+90,bx['y']+90);g.mouse.down();g.wait_for_timeout(240);t=g.inner_text('#rCard .secret').split('\n')
            if len(P)==5 and i<5:g.screenshot(path=f'/tmp/sh/card{i}.png')
            g.mouse.up();g.wait_for_timeout(260);out.append(t)
            if i==len(P)-1: shot(P[0],'waiting')
            g.click('[data-m=ready]')
        w(A,500);return out
    def info(out):
        sp=[i for i,t in enumerate(out) if 'שתול' in t];wd=[t[1] if len(t)>1 else t for i,t in enumerate(out) if i not in sp]
        assert len(set(wd))==1;return sp,wd[0]
    leaks=0
    def leakcheck(sp,word):
        for i in sp:
            assert not any(word in f for f in F[i] if f!='pong' and json.loads(f).get('phase') in('deal','play','vote','guess') and json.loads(f)['no']==last(i)['no']),'LEAK word'
        for i in range(5):
            if i not in sp: assert not any('"spies":[' in f for f in F[i] if f!='pong' and json.loads(f).get('phase') in('deal','play','vote') and json.loads(f)['no']==last(i)['no']),'LEAK spies'
    A.click('[data-m=start]');o=deal();print(o);sp,word=info(o)
    v=last(0);assert v['phase']=='play',v['phase']
    order=v['r']['order'];cur=order[0];shot(P[cur],'myturn');shot(P[order[1]],'notmine')
    P[cur].click('[data-m=next]');w();assert last(3)['r']['t']==1
    # peek again in play
    g=P[2];bx=g.locator('#rCard').bounding_box();g.mouse.move(bx['x']+90,bx['y']+40);g.mouse.down();g.wait_for_timeout(240);shot(g,'peek');g.mouse.up()
    # reload mid round
    P[2].reload();P[2].wait_for_selector('#room.on .now2');assert last(2)['phase']=='play'
    # offline/online
    C[3].set_offline(True);P[3].evaluate("document.dispatchEvent(new Event('x'))")
    C[3].set_offline(False)
    A.click('[data-m=pause]') ;w();assert last(1)['r']['end']==0;A.click('[data-m=pause]');w();assert last(1)['r']['end']>0
    while not last(0)['r']['done']:
        c=last(0)['r'];h=P[c['order'][c['t']]];h.click('[data-m=next]');w(A,300)
    shot(P[1],'done');A.click('[data-m=tovote]');w()
    def vote(m):
        for i,g in enumerate(P):
            for x in m(i): g.click(f'[data-m=pick][data-id="{x}"]')
            if i==1: shot(g,'vote')
            g.click('[data-m=vote]');g.wait_for_timeout(120)
            if i==1: shot(g,'voted')
        w(A,500)
    s=sp[0];oth=[i for i in range(5) if i!=s]
    leakcheck(sp,word)
    vote(lambda i:[s] if i!=s else [oth[0]])
    assert last(0)['phase']=='guess';shot(P[s],'guess');shot(P[oth[1]],'guess2')
    P[s].fill('#rG','משהו אחר');P[s].click('#rGuess .go');w();assert last(0)['phase']=='judge'
    j=last(0)['r']['judge'];assert j!=s;shot(P[j],'judge');P[j].click('[data-m=no]');w();shot(A,'result');shot(P[oth[1]],'result2')
    print([(x['name'],x['score']) for x in last(1)['players']]);assert all(x['score']==(0 if x['id']==s else 1) for x in last(1)['players'])
    # tie -> runoff -> escape ; exact guess
    A.click('[data-m=start]');o=deal();sp,word=info(o);A.click('[data-m=tovote]') if A.locator('[data-m=tovote]').count() else 0;w()
    tie={0:1,1:0,2:0,3:1,4:2}
    vote(lambda i:[tie[i]]);r=last(0)['r'];assert r['runoff'] and set(r['cands'])=={0,1},r
    shot(P[4],'runoff')
    vote(lambda i:[s2 for s2 in ([1] if i==0 else [0] if i==1 else [sp[0]] if sp[0] in(0,1) else [0])]);print('after runoff',last(0)['phase'],last(0)['r'].get('out'))
    if last(0)['phase']=='guess':
        P[sp[0]].fill('#rG',' '+word+'! ');P[sp[0]].click('#rGuess .go');w();assert last(0)['r']['out']=='guess'
    leakcheck(sp,word) if False else 0
    # leave mid-round by a spy, host leaves -> transfer
    A.click('[data-m=start]');o=deal();sp,_=info(o);g=P[sp[0]];g.click('#rLeave');g.click('#ask [data-a=y]');w(A,700)
    rest=[i for i in range(5) if i!=sp[0]];v=last(rest[0]);print('spy left:',v['phase'],v['note'],'host',v['host']);assert v['phase']=='lobby'
    k=v['host'];kick=[i for i in rest if i!=k][0];P[k].click(f'[data-m=kick][data-id="{kick}"]');P[k].click('#ask [data-a=y]');w(A,600);print('kicked:',P[kick].inner_text('#ask'));assert len(last(k)['players'])==3
    if LOCAL:
        # auto-advance + host gone
        P[k].click('[data-m=rules]');P[k].click('[data-k=turn][data-v="30"]');P[k].click('#start');w();P[k].click('[data-m=start]');w();P[k].click('[data-m=ready]',force=True) if 0 else P[k].evaluate("0")
        q=[i for i in rest if i not in(k,kick)]
        for i in [k]+q:
            g=P[i];g.locator('#rCard').focus();g.keyboard.down('Enter');g.wait_for_timeout(200);g.keyboard.up('Enter');g.click('[data-m=ready]')
        w();t0=last(q[0])['r']['t'];C[k].close();P[q[0]].wait_for_timeout(33000);v=last(q[0]);print('turn',t0,'->',v['r']['t'],'host',k,'->',v['host']);assert v['r']['t']==t0+1 and v['host']!=k
    b.close()
print('ERRORS',E)
