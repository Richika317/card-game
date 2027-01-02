"""画面をでたらめに触り続けて、エラー・止まり・はみ出しを探す。実行： python3 -m http.server 8765 & python3 test/monkey.py s 120 1
画面の種類は s xs old l rot tab pc fhd sq、次が秒数、最後が乱数の種。"""
import sys, random, time, json
from playwright.sync_api import sync_playwright
name=sys.argv[1]; secs=float(sys.argv[2]); seed=int(sys.argv[3]) if len(sys.argv)>3 else 1; random.seed(seed)
V={'s':(844,390,1),'xs':(667,375,1),'l':(932,430,1),'rot':(390,844,1),'tab':(1024,768,1),'pc':(1280,720,0),'fhd':(1920,1080,0),'sq':(900,700,0),'old':(568,320,1)}[name]
CHK="""()=>{const W=innerWidth,H=innerHeight,bad=[];const vis=e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return r.width>1&&r.height>1&&s.visibility!=='hidden'&&s.display!=='none'&&+s.opacity>.05};
 const shk=[document.querySelector('.table'),document.querySelector('.game'),document.querySelector('#app'),document.querySelector('#stage')].some(e=>e&&e.getAnimations().length);const inn=(s,tol=shk?70:3)=>{for(const e of document.querySelectorAll(s)){if(!vis(e))continue;const r=e.getBoundingClientRect();if(r.left<-tol||r.top<-tol||r.right>W+tol||r.bottom>H+tol)bad.push('はみ出し '+s+' '+[r.left,r.top,r.right,r.bottom].map(Math.round));}};
 inn('.sheet');inn('.cmds');inn('.info');inn('.peek');inn('.ctl .turn');inn('.plate');inn('.top .icb');inn('.result .btn');inn('.say');inn('.toast');inn('.hpt');inn('.cp');
 for(const s of ['.say','.plate .who','.turn span','.cmd','.btn','.sheet h2','.phx b','.stk']) for(const e of document.querySelectorAll(s)){ if(!vis(e))continue; const st=getComputedStyle(e); if((e.scrollWidth>e.clientWidth+2&&st.textOverflow!=='ellipsis')||(e.scrollHeight>e.clientHeight+3&&st.display!=='inline'&&!st.webkitLineClamp.match(/\\d/))) bad.push('字があふれる '+s+' 「'+e.textContent.slice(0,40)+'」'+[e.scrollWidth,e.clientWidth,e.scrollHeight,e.clientHeight]);}
 for(const e of document.querySelectorAll('.zone .cd .nm,.zone .cd .pw')) if(vis(e)&&e.scrollWidth>e.clientWidth+2&&getComputedStyle(e).textOverflow!=='ellipsis') bad.push('カードの字 '+e.className+' '+e.textContent+' '+[e.scrollWidth,e.clientWidth]);
 {const t=document.createElement('template');t.innerHTML=__cg.html();const X='peeking tg dtg drag aim lft can rt',cl=e=>(e.getAttribute('class')||'').split(/\\s+/).filter(c=>c&&!X.includes(c)).sort().join('.'),f=r=>[...r.querySelectorAll('*')].filter(e=>!e.matches('.dv,.left')).map(e=>e.tagName+cl(e)+(e.dataset.c||'')+(e.disabled?'D':'')+(e.children.length?'':e.textContent)),a=f(t.content),b=f(document.querySelector('#app'));if(a.join()!==b.join()){const i=a.findIndex((x,k)=>x!==b[k]);bad.push('描き直しのずれ '+a.length+'/'+b.length+' 正 '+a[i]+' / 画面 '+b[i])}}
 const st=__cg.st; const mine=st.V&&st.V.prompt&&st.V.prompt.p===st.V.me&&!st.busy&&st.V.winner==null;
 return {bad:[...new Set(bad)],scr:st.screen,key:st.V?[st.V.turnNo,st.V.phase,st.V.log.length,st.V.log[st.V.log.length-1],st.V.winner].join('|'):'',mine,over:[...document.querySelectorAll('#stage>*')].map(e=>e.className||e.id||e.tagName).join(','),n:document.querySelectorAll('#stage *').length}}"""
with sync_playwright() as p:
    b=p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required']); ctx=b.new_context(viewport={'width':V[0],'height':V[1]},has_touch=bool(V[2]),is_mobile=bool(V[2])); ctx.add_init_script("for(const k of ['drawImage','fill','stroke','fillRect','clearRect'])CanvasRenderingContext2D.prototype[k]=function(){}"); pg=ctx.new_page(); er={}
    note=lambda k,shot=True:(er.__setitem__(k,er.get(k,0)+1), (pg.screenshot(path=f'/tmp/mk_{name}_{len(er)}.png') if shot and er[k]==1 else None))
    pg.on('pageerror',lambda e:er.__setitem__('例外 '+str(e)[:300],1)); pg.on('console',lambda m: er.__setitem__('console '+m.text[:200],1) if m.type=='error' and 'ERR_' not in m.text else None)
    pg.goto('http://localhost:8765/index.html?local'); pg.wait_for_timeout(500); cdp=ctx.new_cdp_session(pg)
    pg.evaluate("localStorage.setItem('cg_name','\"りちかりちかりちかりち\"')"); pg.reload(); pg.wait_for_timeout(300)
    def tap(x,y):
        if V[2]:
            cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':x,'y':y}]}); 
            if random.random()<.05: pg.wait_for_timeout(450)
            cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
        else: pg.mouse.move(x,y,steps=2); pg.mouse.down(); pg.mouse.up()
    def dragto(a,b_):
        n=6
        if V[2]:
            T=lambda t,x,y:cdp.send('Input.dispatchTouchEvent',{'type':t,'touchPoints':[] if t=='touchEnd' else [{'x':x,'y':y}]})
            T('touchStart',*a)
            for k in range(1,n+1): T('touchMove',a[0]+(b_[0]-a[0])*k/n,a[1]+(b_[1]-a[1])*k/n); pg.wait_for_timeout(12)
            T('touchEnd',0,0)
        else: pg.mouse.move(*a); pg.mouse.down(); pg.mouse.move(*b_,steps=n); pg.mouse.up()
    ctr=lambda s:pg.evaluate("s=>[...document.querySelectorAll(s)].map(e=>{const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]}).filter(p=>p[0]>0&&p[1]>0&&p[0]<innerWidth&&p[1]<innerHeight&&document.elementFromPoint(p[0],p[1]))",s)
    t0=time.time(); last=('',t0); games=0; steps=0; wins=0
    while time.time()-t0<secs:
        steps+=1; s=pg.evaluate(CHK)
        for x in s['bad']: note(x[:160])
        if s['scr']=='home':
            if any(k in s['over'] for k in ('cine','toss','played','arrow','ghost','strike')): note('ホームに残った演出 '+s['over'])
            pg.evaluate("k=>document.querySelector(`[data-lv=${k}]`).click()",random.choice(['easy','easy','normal'])); pg.evaluate("()=>{const e=document.querySelector('#deckSel');e.selectedIndex=Math.random()*e.options.length|0;e.dispatchEvent(new Event('input',{bubbles:true}))}"); c=ctr('[data-do=cpu]'); tap(*c[0]); games+=1; pg.wait_for_timeout(250); continue
        if s['key']!=last[0]: last=(s['key'],time.time())
        elif time.time()-last[1]>25 and not pg.query_selector('.result'): note('止まった '+s['key']+' '+str(s['mine'])+pg.inner_text('.say')); last=(s['key'],time.time())
        if pg.query_selector('.result'):
            wins+=1; pg.wait_for_timeout(1500); c=ctr('.result .btn'); 
            if c: tap(*random.choice(c))
            pg.wait_for_timeout(300); continue
        r=random.random()
        if r<.004: pg.reload(); pg.wait_for_timeout(300); continue
        if r<.006 and s['scr']=='game': pg.evaluate("document.querySelector('[data-do=menu]').click();document.querySelector('.sheet [data-do=leave]')?.click()"); pg.wait_for_timeout(random.choice([0,300,1500])); continue
        if r<.03: c=ctr('.top .icb,.pl.end,.pl.seal,.fzone .cd')
        elif r<.10: c=ctr('.board .cd,.hand .cd,.hpt')
        elif r<.35 and ctr('.hand .cd.can,.zone .cd.can,.zone .cd.rdy'):
            a=random.choice(ctr('.hand .cd.can,.zone .cd.can,.zone .cd.rdy')); d=random.choice(ctr('.zone,.hpt') or [a]); dragto(a,d); pg.wait_for_timeout(random.choice([20,120,400])); continue
        elif r<.40: tap(random.uniform(0,V[0]),random.uniform(0,V[1])); continue
        elif r<.5: c=ctr('.turn:not([disabled]),.bar .btn')
        else: c=ctr('.sheet .btn:not([disabled]),.sheet .cd,.cmd') or ctr('.board .tg') or ctr('.can,.rdy') or ctr('.turn:not([disabled])')
        if c: tap(*random.choice(c))
        pg.wait_for_timeout(random.choice([10,40,120,300]))
    print(name,'操作',steps,'試合',games,'決着',wins); [print('  ',v,k) for k,v in er.items()]; b.close()
