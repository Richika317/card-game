"""画面からの通し確認：2つのタブ(ホストとゲスト)で部屋を作って1試合最後まで自動で遊ぶ。
通信はローカル(?local)。最後に reload を付けると、途中で何度も両方を読みこみ直して、続きから遊べるかも調べる。実行： python3 -m http.server 8765 & python3 test/online.py"""
import sys, random
from playwright.sync_api import sync_playwright
URL='http://localhost:8765/index.html?local'; random.seed(int(sys.argv[1]) if len(sys.argv)>1 else 3)
def step(pg):
    q=pg.query_selector
    if q('.say') is None: return 'nogame'
    say=q('.say').inner_text()
    if q('.result'): return 'end'
    if q('.toss'): return 'wait'   # コイントスの演出中は待つ
    if q('[data-act=first]'): q('[data-act=first]').click(); return 'order'
    if q('[data-do=multiok]:not([disabled])') and q('.sheet h2') and q('.sheet h2').inner_text() in('最初の手札','ターンエンド'):
        opts=pg.query_selector_all('.sheet [data-multi]')
        if opts and random.random()<.3: random.choice(opts).click()
        q('[data-do=multiok]').click(); return 'multi'
    tg=pg.query_selector_all('.sheet .tg') or pg.query_selector_all('.board .tg')
    if tg: random.choice(tg).click(); return 'target'
    if q('.sheet [data-multi]'):   # エクス/リミットの素材
        for k in range(len(pg.query_selector_all('.sheet [data-multi]'))):   # 押すたびに描き直されるので毎回取り直す
            if q('[data-do=multiok]:not([disabled])'): break
            pg.query_selector_all('.sheet [data-multi]')[k].click()
        b=q('[data-do=multiok]:not([disabled])')
        (b or q('.sheet [data-do=close]')).click(); return 'mats'
    if q('.bar [data-do=multiok]'):   # ターン終わりの捨て札は、手札の上で選ぶ
        c=pg.query_selector_all('.hand .cd.can')
        if c and random.random()<.3: random.choice(c).click()
        q('.bar [data-do=multiok]').click(); return 'disc'
    can=pg.query_selector_all('.game .cd.can')
    if can and random.random()<.85:
        random.choice(can).click(); go=pg.query_selector_all('.cmds [data-go]')
        if go: random.choice(go).click(); return 'card'
        if not q('.info'): return 'aim'   # 攻撃は、モンスターを押すとすぐ相手を選ぶ
        q('.info [data-do=close]').click()
    for a in ('endturn','pass','noblock'):
        b=q(f'[data-act={a}]')
        if b: b.click(); return a
    return 'wait'
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':960,'height':500},reduced_motion='reduce',storage_state={'cookies':[],'origins':[{'origin':'http://localhost:8765','localStorage':[{'name':'cg_fx','value':'"off"'}]}]})
    errs=[]; H=ctx.new_page(); G=ctx.new_page()
    for pg in (H,G): pg.on('pageerror',lambda e: errs.append(str(e))); pg.on('console',lambda m: errs.append(m.text) if m.type=='error' else None)
    H.goto(URL); H.click('[data-do=profile]');H.fill('#name','ホスト');H.click('[data-do=dback]'); H.click('[data-do=host]'); H.click('[data-do=mk]'); H.wait_for_selector('.code'); code=H.inner_text('.code')
    G.goto(URL); G.click('[data-do=profile]');G.fill('#name','ゲスト');G.click('[data-do=dback]'); G.select_option('#deckSel','s1'); G.click('[data-do=rooms]'); G.fill('#code',code); G.click('[data-do=join]')
    G.wait_for_selector('.seat.opp .pf'); H.wait_for_selector('.seat.opp .pf'); H.click('[data-do=ready]'); G.wait_for_selector('.seat.opp.ok'); G.screenshot(path='/tmp/o_lobby.png'); G.click('[data-do=ready]'); H.wait_for_selector('.hpt'); G.wait_for_selector('.hpt')
    RELOAD='reload' in sys.argv; reloads=0; n=0; shots=0; res=['','']
    while n<3000:
        for k,pg in enumerate((H,G)):
            res[k]=step(pg); pg.wait_for_timeout(25)
            if res[k]=='target' and shots<1: shots+=1
        n+=1
        if n%200==0: print(n,res,H.inner_text('.say') if H.query_selector('.say') else '',flush=True)
        if RELOAD and n%23==7 and 'end' not in res:
            pg=(H,G)[(n//23)%2]; pg.reload(); pg.wait_for_selector('.hpt',timeout=8000); reloads+=1
            (G if pg is H else H).wait_for_timeout(150)
            if (G if pg is H else H).query_selector('.gone'): errs.append('もどったのに切断表示のまま')
        if n in (40,90,160): H.screenshot(path=f'/tmp/o_h{n}.png'); G.screenshot(path=f'/tmp/o_g{n}.png')
        if res==['end','end']: break
    H.wait_for_timeout(300)
    print('reloads',reloads,'loops',n,'host:',H.inner_text('.result b'),'/ guest:',G.inner_text('.result b'))
    hp=lambda pg:[e.inner_text() for e in pg.query_selector_all('.hpt b')]
    print('host sees HP(opp,me)',hp(H),'guest sees',hp(G)); H.screenshot(path='/tmp/o_end.png')
    print('errors',errs[:5]); b.close()
