"""画面まわりの確認：デッキ作り、カード一覧、あそびかた、設定、途中でやめる、長押し、CPU戦を最後まで。PCとスマホ（縦持ち）の両方で行う。
実行： python3 -m http.server 8765 & python3 test/screens.py"""
from playwright.sync_api import sync_playwright
URL='http://localhost:8765/index.html?local'; bad=[]
def ok(n,c):
    print(('  ○ ' if c else '  × ')+n)
    if not c: bad.append(n)
with sync_playwright() as p:
    b=p.chromium.launch()
    for name,kw in (('PC',dict(viewport={'width':1280,'height':720})),('スマホ縦持ち',dict(viewport={'width':390,'height':844},has_touch=True,is_mobile=True))):
        print(name); ctx=b.new_context(reduced_motion='reduce',storage_state={'cookies':[],'origins':[{'origin':'http://localhost:8765','localStorage':[{'name':'cg_fx','value':'"off"'}]}]},**kw); pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e))); q=pg.query_selector; qa=pg.query_selector_all
        tap=(lambda s:pg.tap(s)) if name!='PC' else (lambda s:pg.click(s))
        pg.goto(URL); pg.wait_for_timeout(500)
        ok('横向きの配置', pg.evaluate("document.documentElement.classList.contains('rot')")==(name!='PC'))
        over=pg.evaluate("()=>{const a=document.querySelector('#stage').getBoundingClientRect();return [Math.round(a.width)<=innerWidth+1,Math.round(a.height)<=innerHeight+1]}"); ok('画面からはみ出さない',all(over))
        tap('[data-do=rules]'); ok('あそびかた',q('.rules') is not None); tap('.hnav [data-do=gallery]'); pg.wait_for_timeout(300); ok('カード一覧',len(qa('.gal .big'))>40)
        ok('説明の字が枠に収まる',pg.evaluate("[...document.querySelectorAll('.big .bfx')].filter(e=>e.scrollHeight>e.clientHeight+1).length")==0)
        tap('.hnav [data-do=dback]'); tap('[data-lv=hard]'); ok('CPUの強さ',q('[data-lv=hard].on') is not None)
        tap('.hnav [data-do=deck]'); ok('デッキ一覧',len(qa('.dk'))==4); tap('[data-ed=s0]'); n0=int(pg.inner_text('.dn b')); tap('.tiles [data-dec]'); ok('デッキから減らす',int(pg.inner_text('.dn b'))==n0-1); tap('.tabs [data-tab="5"]'); tap('.tiles [data-inc=c501]'); ok('4枚目は警告',q('.dh .err') is not None )
        tap('.tiles [data-dec=c501]'); pg.fill('#dname','テスト<b>デッキ'); tap('[data-do=dsave]'); pg.wait_for_timeout(200); ok('一覧で使用中','テスト<b>デッキ' in pg.inner_text('.dk.on')); tap('[data-do=dnew]'); tap('.tabs [data-tab="2"]'); tap('.tiles [data-inc=c202]'); pg.fill('#dname','あ途中'); tap('[data-do=dsave]'); pg.wait_for_timeout(200); ok('途中でも保存できる','いま1枚' in pg.inner_text('.dks')); tap('[data-ds=name]'); nm=lambda:[e.inner_text() for e in qa('.dk:not(.new) b')][:2]; a=nm(); tap('[data-mv="0:1"]'); ok('並べ替え',nm()==a[::-1] and 'テスト' in pg.inner_text('.dk.on')); tap('[data-ed=u'+str(nm().index('あ途中'))+']'); tap('[data-do=ddel]'); tap('[data-do=ddel]'); ok('使っているデッキはそのまま','テスト' in pg.inner_text('.dk.on')); tap('.hnav [data-do=dback]'); ok('保存して選ばれる','テスト<b>デッキ' in pg.inner_text('#deckSel option:checked'))
        pg.reload(); pg.wait_for_timeout(400); ok('読みこみ直しても残る','テスト<b>デッキ' in pg.inner_text('#deckSel option:checked'))
        tap('.hnav [data-do=deck]'); tap('[data-ed=u0]'); tap('[data-do=ddel]'); tap('[data-do=ddel]'); tap('.hnav [data-do=dback]'); pg.wait_for_timeout(200); ok('デッキを消す','テスト' not in pg.inner_text('#deckSel'))
        tap('[data-lv=easy]'); tap('[data-do=cpu]'); pg.wait_for_timeout(300); tap('.pick .cd'); ok('引き直しを選ぶ',q('.pick .chosen') is not None); tap('[data-do=multiok]'); pg.wait_for_timeout(1500)
        for k in range(12):
            if q('.veil') is None and q('.phx .num') and pg.inner_text('.phx .num')!='0': break
            if q('[data-act=first]'): tap('[data-act=first]')
            pg.wait_for_timeout(700)
        ok('コイントスから始まる',pg.inner_text('.phx .num')!='0')
        tap('[data-do=menu]'); ok('メニュー',q('.sheet.box') is not None); tap('.sheet [data-do=close]'); tap('[data-do=log]'); ok('記録',q('.loglist') is not None); tap('.sheet .btn'); 
        for k in range(3): pg.evaluate("document.querySelector('[data-do=conf]').click()"); pg.wait_for_timeout(60)
        if name!='PC' and q('.hand .cd'):
            c=pg.evaluate("()=>{const r=document.querySelector('.hand .cd').getBoundingClientRect();return [Math.max(r.x,0)+10,r.y+r.height/2]}"); cdp=ctx.new_cdp_session(pg)
            cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':c[0]+20,'y':c[1]}]}); pg.wait_for_timeout(500); ok('長押しで詳細',pg.evaluate("!document.querySelector('.peek').hidden")); cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]}); pg.wait_for_timeout(450); ok('離すと消える',pg.evaluate("document.querySelector('.peek').hidden"))
        for n in range(3200):   # 最後まで遊ぶ
            if q('.result'): break
            for s in ('.sheet [data-do=multiok]:not([disabled])','.sheet [data-multi]:not(.chosen)','.sheet:not(:has(.tg)) [data-do=close]','[data-act=first]','.sheet .tg','.board .tg','.game:has(.hand .cd.chosen) .turn:not([disabled])','.cmds [data-go]','.info [data-do=close]','.hand .cd.can','.zone.me .cd.can','.turn:not([disabled])','.sheet [data-do=close]'):
                e=q(s)
                if e and not (s=='.hand .cd.can' and n%7==6): e.evaluate('e=>e.click()'); break
            pg.wait_for_timeout(60)
        ok('最後まで遊べる（ターン%s、%d手、%s）'%(pg.inner_text('.phx .num'),n,pg.inner_text('.say')),q('.result') is not None)
        if q('.result'): tap('[data-do=rematch]'); pg.wait_for_timeout(300); ok('もう一度',q('.pick') is not None); pg.reload(); pg.wait_for_timeout(400); ok('途中から再開',q('.board') is not None); tap('[data-do=multiok]'); pg.wait_for_timeout(300)
        pg.evaluate("()=>{const e=document.querySelector('[data-act=first]');if(e)e.click()}"); pg.wait_for_timeout(300); tap('[data-do=menu]'); tap('.sheet [data-do=leave]'); ok('やめるとホーム',q('.home') is not None); pg.reload(); pg.wait_for_timeout(300); ok('やめた後は再開しない',q('.home') is not None)
        ok('エラーなし '+str(errs[:3]),not errs); ctx.close()
    b.close()
print('まちがい',bad or 'なし'); raise SystemExit(1 if bad else 0)
