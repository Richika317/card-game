"""部屋の出入りの確認：待っている間の読みこみ直し、出入り、3人目、途中でやめた時、もう一度、違うデッキで入り直し。
実行： python3 -m http.server 8765 & python3 test/lobby.py"""
from playwright.sync_api import sync_playwright
U='http://localhost:8765/index.html?local'; bad=[]
def ok(n,c):
    print(('  ○ ' if c else '  × ')+n)
    if not c: bad.append(n)
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':844,'height':390},reduced_motion='reduce'); er=[]
    def page(n):
        pg=ctx.new_page(); pg.on('pageerror',lambda e:er.append(n+str(e))); pg.goto(U); pg.fill('#name',n); return pg
    has=lambda pg,s:pg.query_selector(s) is not None
    def join(pg,c): pg.fill('#code',c); pg.click('[data-do=join]'); pg.wait_for_timeout(400)
    H=page('ホスト'); H.click('[data-do=host]'); H.wait_for_selector('.code'); c=H.inner_text('.code'); H.reload(); H.wait_for_timeout(400); ok('待っている間に読みこみ直しても同じ部屋',has(H,'.code') and H.inner_text('.code')==c)
    X=page('まちがい'); join(X,'0000' if c!='0000' else '1111'); ok('無い部屋','見つかりません' in X.inner_text('.lobby')); X.click('[data-do=leave]')
    G=page('ゲスト'); join(G,c); ok('入ると始められる',has(H,'[data-do=begin]')); G.reload(); G.wait_for_timeout(500); ok('ゲストが読みこみ直してもそのまま',has(H,'[data-do=begin]') and '待っています' in G.inner_text('.lobby'))
    G.click('[data-do=leave]'); G.wait_for_timeout(300); ok('出ると待ちに戻る',not has(H,'[data-do=begin]')); join(G,c); ok('入り直せる',has(H,'[data-do=begin]'))
    join(X,c); ok('3人目は入れない','もう2人' in X.inner_text('.lobby')); H.click('[data-do=begin]'); H.wait_for_timeout(500); ok('対戦が始まる',has(H,'.board') and has(G,'.board') and not has(X,'.board')); X.click('[data-do=leave]')
    G.evaluate("document.querySelector('[data-do=menu]').click()"); G.evaluate("document.querySelector('.sheet [data-do=leave]').click()"); G.wait_for_timeout(400); ok('相手が出たら知らせる',has(H,'.gone')); G.select_option('#deckSel','s1'); join(G,c); ok('同じ対戦に戻れる',has(G,'.board') and not has(H,'.gone'))
    H.evaluate("document.querySelector('[data-do=menu]').click()"); H.evaluate("document.querySelector('.sheet [data-do=leave]').click()"); G.wait_for_timeout(500); ok('部屋を作った人が出たら知らせる',has(G,'.gone')); G.click('.gone [data-do=leave]'); ok('ホームに戻る',has(G,'.home') and not has(G,'.lobby')); G.reload(); G.wait_for_timeout(300); ok('もう再開しない',not has(G,'.board') and not has(G,'.lobby'))
    H.click('[data-do=host]'); H.wait_for_selector('.code'); c2=H.inner_text('.code'); G.goto(U+'&room='+c2); G.wait_for_timeout(700); ok('招待リンクで入る',has(H,'[data-do=begin]')); H.click('[data-do=begin]'); H.wait_for_timeout(400); ok('新しい対戦',has(G,'.board') and 'もう再開' not in G.inner_text('body'))
    ok('エラーなし '+str(er[:3]),not er); b.close()
print('まちがい',bad or 'なし'); raise SystemExit(1 if bad else 0)
