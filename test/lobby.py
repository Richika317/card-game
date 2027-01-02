"""部屋の出入りの確認：待っている間の読みこみ直し、出入り、3人目、途中でやめた時、もう一度、違うデッキで入り直し。
実行： python3 -m http.server 8765 & python3 test/lobby.py"""
from playwright.sync_api import sync_playwright
U='http://localhost:8765/index.html?local'; bad=[]
def ok(n,c):
    print(('  ○ ' if c else '  × ')+n)
    if not c: bad.append(n)
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':844,'height':390},reduced_motion='reduce',storage_state={'cookies':[],'origins':[{'origin':'http://localhost:8765','localStorage':[{'name':'cg_fx','value':'"off"'}]}]}); er=[]
    def page(n):
        pg=ctx.new_page(); pg.on('pageerror',lambda e:er.append(n+str(e))); pg.goto(U); pg.click('[data-do=profile]');pg.fill('#name',n);pg.click('[data-do=dback]'); return pg
    has=lambda pg,s:pg.query_selector(s) is not None
    seated=lambda pg:has(pg,'.seat.opp .pf')
    def start(a,b): a.click('[data-do=ready]'); b.wait_for_timeout(200); ok('片方だけでは始まらない',not has(a,'.hpt') and has(b,'.seat.opp.ok')); b.click('[data-do=ready]')
    def mk(pg,lock=False): pg.click('[data-do=host]'); pg.click('[data-do=mklock]' if lock else '[data-do=mk]'); pg.wait_for_selector('.code'); return pg.inner_text('.code')
    def join(pg,c):
        if not has(pg,'#code'): pg.click('[data-do=rooms]')
        pg.fill('#code',c); pg.click('[data-do=join]'); pg.wait_for_timeout(400)
    H=page('ホスト'); c=mk(H); H.reload(); H.wait_for_timeout(400); ok('待っている間に読みこみ直しても同じ部屋',has(H,'.code') and H.inner_text('.code')==c)
    X=page('まちがい'); join(X,'0000' if c!='0000' else '1111'); ok('無い部屋','見つかりません' in X.inner_text('.lobby')); X.click('[data-do=leave]')
    G=page('ゲスト'); join(G,c); ok('入ると始められる',seated(H)); G.reload(); G.wait_for_timeout(500); ok('ゲストが読みこみ直してもそのまま',seated(H) and '準備' in G.inner_text('.lobby'))
    G.click('[data-do=leave]'); G.wait_for_timeout(300); ok('出ると待ちに戻る',not seated(H)); join(G,c); ok('入り直せる',seated(H))
    join(X,c); ok('3人目は観戦席',has(H,'.au') and '観戦席' in X.inner_text('.say')); start(H,G); H.wait_for_timeout(500); ok('対戦が始まる',has(H,'.hpt') and has(G,'.hpt') and has(X,'.hpt') and X.evaluate('__cg.st.V.watch')); X.evaluate("document.querySelector('[data-do=menu]').click()"); X.click('.sheet [data-do=leave]')
    G.evaluate("document.querySelector('[data-do=menu]').click()"); G.evaluate("document.querySelector('.sheet [data-do=leave]').click()"); G.wait_for_timeout(400); ok('相手が出たら知らせる',has(H,'.gone')); join(G,c); ok('同じ対戦に戻れる',has(G,'.hpt') and not has(H,'.gone'))
    H.evaluate("document.querySelector('[data-do=menu]').click()"); H.evaluate("document.querySelector('.sheet [data-do=leave]').click()"); G.wait_for_timeout(500); ok('部屋を作った人が出たら知らせる',has(G,'.gone')); G.click('.gone [data-do=leave]'); ok('ホームに戻る',has(G,'.home') and not has(G,'.lobby')); G.reload(); G.wait_for_timeout(300); ok('もう再開しない',not has(G,'.hpt') and not has(G,'.lobby'))
    c2=mk(H); G.goto(U+'&room='+c2); G.wait_for_timeout(700); ok('招待リンクで入る',seated(H)); start(H,G); H.wait_for_timeout(400); ok('新しい対戦',has(G,'.hpt') and 'もう再開' not in G.inner_text('body'))
    for x in (H,G): x.evaluate("document.querySelector('[data-do=menu]').click()"); x.evaluate("document.querySelector('.sheet [data-do=leave]').click()"); x.wait_for_timeout(200)
    # 部屋リストと鍵
    txt=lambda pg:pg.inner_text('.rlist'); home=lambda pg:pg.click('[data-do=dback]') if has(pg,'.rooms') else None
    for x in (H,G,X): home(x)
    X.click('[data-do=rooms]'); X.wait_for_timeout(400); ok('部屋が無い時の案内','いま開いている部屋はありません' in txt(X))
    a=mk(H); X.wait_for_timeout(300); ok('作った部屋がすぐ出る',X.locator('.rm').count()==1 and 'ホスト' in txt(X) and '鍵なし' in txt(X))
    b2=mk(G,True); X.wait_for_timeout(300); ok('鍵ありも出る',X.locator('.rm').count()==2 and '鍵あり' in txt(X)); ok('鍵ありの番号は、どこにも出ていない',b2 not in X.content() and b2 not in X.evaluate("JSON.stringify(__cg.st.rooms)"))
    X.screenshot(path='/tmp/rooms.png'); X.click('.rm:has(.lk.on)'); X.fill('#key','1000' if b2!='1000' else '1001'); X.click('[data-do=unlock]'); X.wait_for_timeout(700); ok('ちがう番号では入れない',has(X,'#key') and 'ちがいます' in X.inner_text('.toast')); ok('ちがう番号は、ほかの部屋の番号でもだめ',(X.fill('#key',a),X.click('[data-do=unlock]'),X.wait_for_timeout(700),has(X,'#key'))[-1])
    X.screenshot(path='/tmp/key.png'); X.fill('#key',b2); X.press('#key','Enter'); X.wait_for_timeout(700); ok('正しい番号で入れる',seated(G) and 'ゲスト' in X.inner_text('.lobby')); G.screenshot(path='/tmp/lob.png'); X.click('[data-do=leave]'); X.wait_for_timeout(400); ok('出ると部屋リストに戻る',X.locator('.rm').count()==2)
    G.reload(); X.wait_for_timeout(700); ok('読みこみ直しても鍵ありのまま','鍵あり' in txt(X) and b2 not in X.evaluate("JSON.stringify(__cg.st.rooms)")); G.click('[data-do=leave]'); X.wait_for_timeout(300); ok('閉じた部屋は消える',X.locator('.rm').count()==1)
    X.fill('#code','12'); G.click('[data-do=rooms]'); mk(G); X.wait_for_timeout(300); ok('番号を打っている途中でリストが変わっても消えない',X.locator('.rm').count()==2 and X.input_value('#code')=='12' and X.evaluate("document.activeElement.id")=='code'); G.click('[data-do=leave]'); ok('リストから作って閉じると、リストに戻る',has(G,'.rooms'))
    G.wait_for_timeout(400); G.click('.rm'); G.wait_for_timeout(500); ok('鍵なしは押すだけで入れる',seated(H) and has(G,'.lobby')); ok('人数が出る','2 / 10人' in X.inner_text('.rm')); start(H,G); G.wait_for_timeout(500); X.wait_for_timeout(300); ok('リストから始めた対戦',has(G,'.hpt') and '対戦中' in X.inner_text('.rm'))
    for x in (H,G): x.evaluate("()=>{const s=document.querySelector('[data-act=first]');}")
    H.evaluate("()=>{__cg.st.sess.S.winner=0;__cg.st.sess.send({a:'pass'})}"); G.wait_for_timeout(1500); G.evaluate("document.querySelector('[data-do=toroom]').click()"); G.wait_for_timeout(300); ok('終わったら対戦ルームに戻る',has(G,'.lobby') and '準備中' in G.inner_text('.seat.opp')); G.select_option('#deckSel','s2'); G.click('[data-do=ready]'); G.wait_for_timeout(300); ok('相手が準備するまで始まらない',has(H,'.result')); H.evaluate("document.querySelector('[data-do=toroom]').click()"); H.wait_for_timeout(300); ok('相手のデッキと準備が見える',has(H,'.seat.opp.ok') and 'エクス' in H.inner_text('.seat.opp')); H.click('[data-do=ready]'); G.wait_for_timeout(600); ok('続けて遊べる',has(H,'.hpt') and has(G,'.hpt') and not has(G,'.result'))
    ok('エラーなし '+str(er[:3]),not er); b.close()
print('まちがい',bad or 'なし'); raise SystemExit(1 if bad else 0)
