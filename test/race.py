# 自動で「何もしない」を送る直前(30ms)に、相手の知らせが届く場面を作る
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':844,'height':390}); er=[]; pg.on('pageerror',lambda e:er.append(str(e)))
    pg.goto('http://localhost:8765/index.html?local'); pg.wait_for_timeout(400)
    print(pg.evaluate("""async()=>{const E=await import('/js/engine.js'),{st,setView}=__cg;const S=E.newGame([Array(60).fill('b305'),Array(60).fill('c501')],['a','b'],7);let n=0;while(S.prompt.kind!=='main'&&n++<20){const p=S.prompt.p,k=S.prompt.kind;E.act(S,p,k==='mull'?{a:'mull',iids:[]}:k==='order'?{a:'order',first:p===0}:{a:'pass'})}
     const mk=(id,o,z)=>{const i=S.n++;S.C[i]={id,o,z,lv:1,js:null,tp:0,tk:{},ok:true,sum:1,atkT:0,atkN:0,blkT:0,blkN:0,useT:0};S.P[o][z].push(i);return i};mk('c501',0,'field');
     const sent=[];st.sess={role:'host',send(A){sent.push(A.a);E.act(S,0,A);setView(E.view(S,0))}};st.screen='game';st.conf='auto';setView(E.view(S,0));E.act(S,0,{a:'endturn'});let g=0;while((S.prompt.p===1||S.prompt.kind==='enddisc')&&g++<9)E.act(S,S.prompt.p,S.prompt.kind==='enddisc'?{a:'disc',iids:[]}:S.prompt.kind==='main'?{a:'summon',iid:S.P[1].hand[0]}:{a:'pass'});
     const k=S.prompt.kind+S.prompt.p;setView(E.view(S,0));const b0=st.busy;setView(E.view(S,0));await new Promise(r=>setTimeout(r,300));return [k,b0,st.busy,sent,S.prompt.kind+S.prompt.p]}"""),er); b.close()
