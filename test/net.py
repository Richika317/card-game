"""通信のテスト：Firebase のまねをする小さなサーバーを間に入れて、本物と同じ通信の道すじ(js/net.js のオンライン側)で対戦させる。
遅れ・回線切れ（スマホのスリープや電波の悪い所）・読みこみ直し・入り直しをでたらめに起こして、止まらないか、2人の画面が合っているかを調べる。
実行： python3 -m http.server 8765 & python3 test/net.py 乱数の種 秒数 遅れ(ms)"""
import sys,random,time
from playwright.sync_api import sync_playwright
seed=int(sys.argv[1]) if len(sys.argv)>1 else 1; secs=float(sys.argv[2]) if len(sys.argv)>2 else 120; lag=int(sys.argv[3]) if len(sys.argv)>3 else 150; random.seed(seed)
SRV="""<script>const ch=new BroadcastChannel('fb'),T={},subs={},dis={},out={};
const snap=p=>{const o={};for(const k in T)if(k.startsWith(p+'/'))o[k.slice(p.length+1)]=T[k];return o};
const tell=p=>{for(const c in subs)if(subs[c].has(p)){const v=snap(p);out[c]=Math.max(out[c]||0,performance.now()+Math.random()*LAG);setTimeout(()=>ch.postMessage({c,ev:'v',p,v:structuredClone(v)}),out[c]-performance.now())}};
const roomOf=p=>p.split('/').slice(0,2).join('/');
const drop=c=>{for(const p of dis[c]||[]){delete T[p];tell(roomOf(p))}dis[c]=new Set();delete subs[c]};
ch.onmessage=({data:m})=>{if(!m.op)return;const c=m.c;if(m.op==='on'){(subs[c]=subs[c]||new Set()).add(m.p);tell(m.p)}else if(m.op==='off'){subs[c]&&subs[c].delete(m.p)}else if(m.op==='up'){T[m.p]={...T[m.p],...m.v};tell(roomOf(m.p))}else if(m.op==='rm'){delete T[m.p];tell(roomOf(m.p))}else if(m.op==='od'){(dis[c]=dis[c]||new Set()).add(m.p)}else if(m.op==='oc'){dis[c]&&dis[c].delete(m.p)}else if(m.op==='bye')drop(c)};window.T=T</script>""".replace('LAG',str(lag))
# firebase のまね：自分の書きこみはすぐ自分に見える（本物と同じ）。切れている間の書きこみは、つながった時にまとめて送る
FB="""(()=>{const ch=new BroadcastChannel('fb'),c=Math.random().toString(36).slice(2),L={},mineW={},server={};let up=true,q=[],last=0;const conn=new Set();
const raw=m=>{last=Math.max(last,performance.now()+Math.random()*LAG);setTimeout(()=>ch.postMessage({c,...m}),last-performance.now())},post=m=>up?raw(m):q.push(m);
const fire=p=>{const v=structuredClone(server[p]||{});for(const k in mineW)if(k.startsWith(p+'/')){const id=k.slice(p.length+1);if(mineW[k]===null)delete v[id];else v[id]={...v[id],...mineW[k]}}const j=JSON.stringify(v);(L[p]||[]).forEach(f=>{if(f.j===j)return;f.j=j;f({val:()=>Object.keys(v).length?v:null})})};
ch.onmessage=({data:m})=>{if(m.c!==c||m.ev!=='v'||!up)return;server[m.p]=m.v;fire(m.p)};
const room=p=>p.split('/').slice(0,2).join('/');
const ref=p=>p==='.info/connected'?{on:(e,f)=>{conn.add(f);setTimeout(()=>f({val:()=>up}),30)},off(e,f){conn.delete(f)}}:{child:k=>ref(p+'/'+k),on(e,f){(L[p]=L[p]||[]).push(f);post({op:'on',p});return f},off(e,f){L[p]=(L[p]||[]).filter(g=>g!==f);if(!L[p].length)post({op:'off',p})},
 update(v){mineW[p]={...(mineW[p]||{}),...v};post({op:'up',p,v});setTimeout(()=>fire(room(p)),0);return Promise.resolve()},remove(){mineW[p]=null;post({op:'rm',p});return Promise.resolve()},onDisconnect:()=>({remove:()=>post({op:'od',p}),cancel:()=>post({op:'oc',p})})};
const user={uid:sessionStorage.fbuid||(sessionStorage.fbuid='u'+c.slice(0,6))},auth=()=>({onAuthStateChanged:f=>{setTimeout(()=>f(user),20);return()=>{}},signInAnonymously:async()=>({user})}),app={auth,database:()=>({ref})};
window.firebase={apps:[],app:()=>app,initializeApp:()=>{window.firebase.apps.push(app);return app}};
window.__drop=ms=>{if(!up)return;up=false;conn.forEach(f=>f({val:()=>false}));setTimeout(()=>ch.postMessage({c,op:'bye'}),Math.random()*400);setTimeout(()=>{up=true;for(const p in L)if(L[p].length)raw({op:'on',p});q.splice(0).forEach(raw);conn.forEach(f=>f({val:()=>true}))},ms+450)};
addEventListener('pagehide',()=>ch.postMessage({c,op:'bye'}))})();""".replace('LAG',str(lag))
STEP="""()=>{const q=s=>document.querySelector(s),qa=s=>[...document.querySelectorAll(s)],R=a=>a[Math.random()*a.length|0];if(!q('.game'))return 'no';if(q('.lobby')){const r=q('[data-do=ready]:not([disabled]):not(.on)');if(r)r.click();return 'room'}if(q('.result'))return 'end';if(q('.toss'))return 'toss';
 const m=qa('.sheet [data-multi]:not(.chosen)'),ok=q('.sheet [data-do=multiok]:not([disabled])');
 let e=q('[data-act=first]')||(ok&&(Math.random()<.6||!m.length)?ok:null)||(m.length?R(m):null)||(qa('.sheet .tg').length?R(qa('.sheet .tg')):null)||(qa('.board .tg').length?R(qa('.board .tg')):null)||(Math.random()<.7&&qa('.cmd').length?R(qa('.cmd')):null)||(Math.random()<.6&&qa('.can,.rdy').length?R(qa('.can,.rdy')):null)||q('.turn:not([disabled])')||q('.sheet [data-do=close]');
 if(e){e.click();if(Math.random()<.2&&e.isConnected)e.click();return 'act'}return 'wait'}"""
LOOK="()=>{const n=s=>[...document.querySelectorAll(s)].map(e=>e.textContent.trim());return document.querySelector('.game')?JSON.stringify([n('.phx .num'),n('.hpt.me .num:last-of-type'),n('.hpt.opp .num:last-of-type'),document.querySelectorAll('.zone.me .cd').length,document.querySelectorAll('.zone.opp .cd').length,n('.say')]):'no'}"
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':844,'height':390},reduced_motion='reduce',storage_state={'cookies':[],'origins':[{'origin':'http://localhost:8765','localStorage':[{'name':'cg_fx','value':'"off"'}]}]}); er={}; add=lambda k:er.__setitem__(k,er.get(k,0)+1)
    ctx.route('**/fbsrv.html',lambda r:r.fulfill(body=SRV,content_type='text/html')); ctx.route('**/vendor/*.js',lambda r:r.fulfill(body='',content_type='text/javascript')); ctx.add_init_script("if(!location.pathname.includes('fbsrv')){"+FB+"}")
    S=ctx.new_page(); S.goto('http://localhost:8765/fbsrv.html'); H,G=ctx.new_page(),ctx.new_page()
    for n,pg in (('ホスト',H),('ゲスト',G)): pg.on('pageerror',lambda e,n=n:add(n+' '+str(e)[:300])); pg.on('console',lambda m,n=n:add(n+' '+m.text[:200]) if m.type=='error' and 'ERR_' not in m.text else None)
    U='http://localhost:8765/index.html'; H.goto(U);H.click('[data-do=profile]');H.fill('#name','ホスト');H.click('[data-do=dback]');H.click('[data-do=host]');H.click('[data-do=mk]');H.wait_for_selector('.code',timeout=15000);code=H.inner_text('.code');G.goto(U);G.click('[data-do=profile]');G.fill('#name','ゲスト');G.click('[data-do=dback]');G.select_option('#deckSel','s'+str(seed%3));G.click('[data-do=rooms]');G.wait_for_selector('.rm',timeout=15000);G.click('.rm');H.wait_for_selector('.seat.opp .pf',timeout=15000)
    t0=time.time();lk='';lt=t0;ends=0;cnt=dict(読み直し=0,回線切れ=0,入り直し=0);hist=[]
    while time.time()-t0<secs:
        r=[pg.evaluate(STEP) for pg in (H,G)]; k=H.evaluate(LOOK)+G.evaluate(LOOK)
        if k!=lk or r==['end','end']: lk=k;lt=time.time()
        elif time.time()-lt>15: add('止まった '+str(r)+' '+k+' 直前'+str(hist[-3:])); H.screenshot(path='/tmp/net_h.png');G.screenshot(path='/tmp/net_g.png');lt=time.time()
        if r==['end','end']:
            ends+=1; H.wait_for_timeout(900); a={H.inner_text('.result b'),G.inner_text('.result b')}
            if a not in ({'勝利','敗北'},{'引き分け'}): add('勝敗ちがい '+str(a))
            [pg.click('[data-do=toroom]') for pg in (H,G)]; H.wait_for_timeout(700); continue
        x=random.random(); w=random.choice((H,G)); t=round(time.time()-t0,1)
        if x<.012: w.reload(); cnt['読み直し']+=1; hist.append((t,'読み直し','HG'[w is G])); H.wait_for_timeout(300)
        elif x<.03: w.evaluate('ms=>window.__drop(ms)',random.choice([100,1500,4000])); cnt['回線切れ']+=1; hist.append((t,'切れ','HG'[w is G]))
        elif x<.034 and r[1]!='no':
            G.evaluate("()=>document.querySelector('[data-do=menu]').click()"); H.wait_for_timeout(60)
            if G.query_selector('.sheet [data-do=leave]'):
                G.evaluate("()=>document.querySelector('.sheet [data-do=leave]').click()"); H.wait_for_timeout(500); G.evaluate("()=>{const r=document.querySelector('[data-do=rooms]');if(r)r.click()}"); H.wait_for_timeout(60); G.fill('#code',code); G.evaluate("()=>document.querySelector('[data-do=join]').click()"); cnt['入り直し']+=1; hist.append((t,'入り直し')); H.wait_for_timeout(900)
        H.wait_for_timeout(random.choice([10,40,150]))
    print('種',seed,'決着',ends,cnt,'最後',lk[:160]); [print('  ',v,k) for k,v in er.items()]; b.close(); raise SystemExit(1 if er else 0)
