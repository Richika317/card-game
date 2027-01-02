"""10人の部屋：対戦席と観戦席、入れかわり、手札の表示、途中からの観戦。実行： python3 test/room10.py 844 390 （確認用の絵は /tmp/rx.jpg）"""
import sys,time
from playwright.sync_api import sync_playwright
from PIL import Image
W,H=int(sys.argv[1]),int(sys.argv[2]); bad=[]; f=[]
def ok(n,c): print('  ○' if c else '  ×',n); c or bad.append(n)
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':W,'height':H},storage_state={'cookies':[],'origins':[{'origin':'http://localhost:8765','localStorage':[{'name':'cg_fx','value':'"off"'}]}]}); U='http://localhost:8765/index.html?local'; er=[]
    def pg(n,icon=None):
        x=ctx.new_page(); x.on('pageerror',lambda e:er.append(n+str(e))); x.goto(U); x.evaluate("([n,i])=>{__cg.st.name=n;__cg.st.prof={icon:i||'c501',bg:'f04'}}",[n,icon]); return x
    has=lambda x,s:x.query_selector(s) is not None; w=lambda ms=300:A.wait_for_timeout(ms); shot=lambda x:(x.bring_to_front(),x.screenshot(path=f'/tmp/rx{len(f)}.png'),f.append(1))
    A=pg('りちか','c901'); A.click('[data-do=host]'); A.click('[data-do=mk]'); A.wait_for_selector('.code'); c=A.inner_text('.code'); shot(A)
    names=['たろう','はなこ','ケン','ミカ','ゲストさん','アオイ','ソラ','レン','ユイ','あふれ']; ic=['c701','c902','c601','x01','l01','c1001','x02','j504','c803','c501']; M=[]
    for n,i in zip(names,ic):
        x=pg(n,i); x.click('[data-do=rooms]'); x.fill('#code',c); x.click('[data-do=join]'); x.wait_for_timeout(200); M.append(x)
    w(600); ok('2人が対戦席、8人が観戦席',A.locator('.seat .pf').count()==2 and A.locator('.au').count()==8); ok('11人目は満員','満員' in M[9].inner_text('.say')); shot(A); shot(M[1])
    ok('人数','10 / 10人' in A.inner_text('.aud'))
    M[9].click('[data-do=leave]')
    # 部屋を作った人が観戦席へ → はなこが座る → 2人のゲスト同士で対戦
    A.click('[data-do=stand]'); w(); ok('席があく',A.locator('.seat .pf').count()==1 and A.locator('.au').count()==9); M[1].click('.turn'); w(); ok('観戦席から座れる','はなこ' in A.inner_text('.seats .seat.opp')+A.inner_text('.seats .seat.me')); shot(A)
    T,K=M[0],M[1]; T.click('[data-do=ready]'); w(); ok('片方だけでは始まらない',not has(A,'.hpt')); K.click('[data-do=ready]'); w(800); ok('ゲスト同士で始まる',has(T,'.hpt') and has(K,'.hpt')); ok('全員に対戦が見える',all(has(x,'.hpt') for x in [A]+M[:9])); w(500); shot(A); shot(T)
    ok('観戦は操作できない',not has(M[3],'.sheet') and M[3].is_disabled('.turn')); ok('観戦者に手札が見える',M[3].locator('.hand .cd').count()==5)
    A.evaluate("document.querySelector('[data-do=toroom]').click()"); w(); ok('観戦をやめて部屋に戻れる',has(A,'.lobby') and '対戦中' in A.inner_text('.seats')); shot(A); A.evaluate("document.querySelector('[data-do=open]').click()"); w(); ok('手札を隠せる',M[3].locator('.hand .cd').count()==0 and M[3].locator('.bkc').count()==5 and not has(M[3],'.ohand.see')); shot(M[3])
    N=pg('あとから'); N.click('[data-do=rooms]'); N.wait_for_timeout(300); M[8].evaluate("document.querySelector('[data-do=menu]').click()"); M[8].click('.sheet [data-do=leave]'); w(500); print('   リスト:',N.inner_text('.rm').replace(chr(10),' ')); ok('対戦中の部屋に入れる',not has(N,'.rm.busy')); N.click('.rm'); N.wait_for_timeout(500); ok('途中で来た人は部屋から',has(N,'.lobby') and '観戦' in N.inner_text('.turn')); N.click('.turn'); N.wait_for_timeout(400); ok('観戦する',has(N,'.hpt'))
    # 少し進める
    for k in range(150):
        for x in (T,K):
            x.evaluate("()=>{const q=s=>document.querySelector(s);const e=q('[data-act=first]')||q('.sheet [data-do=multiok]')||q('.turn:not([disabled])');e&&e.click()}")
        w(60)
        if T.evaluate("__cg.st.V.turnNo")>=3: break
    print('   ',T.evaluate("[__cg.st.V.turnNo,__cg.st.V.phase,JSON.stringify(__cg.st.V.prompt).slice(0,80),__cg.st.busy]"),K.evaluate("[JSON.stringify(__cg.st.V.prompt).slice(0,80),__cg.st.busy]"))
    ok('対戦が進む',T.evaluate("__cg.st.V.turnNo")>=3 and N.evaluate("__cg.st.V.turnNo")>=3)
    T.reload(); w(700); ok('読みこみ直しても続きから',has(T,'.hpt') and T.evaluate("!__cg.st.V.watch")); A.reload(); w(900); ok('部屋を作った人が読みこみ直しても続く',K.evaluate("!__cg.st.gone")); N.reload(); w(600); ok('観戦者が読みこみ直しても見られる',has(N,'.hpt'))
    K.evaluate("document.querySelector('[data-do=menu]').click()"); K.click('[data-do=giveup]'); K.click('[data-do=giveup]'); w(800); ok('降参で決着',has(T,'.result') and '勝利' in T.inner_text('.result b') and 'の勝ち' in N.inner_text('.result b')); shot(N)
    for x in (T,K): x.evaluate("document.querySelector('[data-do=toroom]').click()")
    w(400); ok('部屋に戻る',has(T,'.lobby') and has(K,'.lobby')); K.click('[data-do=stand]'); w(); M[2].evaluate("document.querySelector('[data-do=toroom]')&&document.querySelector('[data-do=toroom]').click()"); w(); M[2].click('[data-do=sit]'); w(); M[2].click('[data-do=ready]'); T.click('[data-do=ready]'); w(900); ok('交代して次の対戦',has(T,'.hpt') and has(M[2],'.hpt') and M[2].evaluate("!__cg.st.V.watch") and K.evaluate("__cg.st.V.watch"))
    M[2].close(); w(600); ok('対戦者が切れたら知らせる',has(T,'.gone')); A.evaluate("document.querySelector('[data-do=abort]')?.click()"); w(200); print('   ホスト画面',A.evaluate("__cg.st.screen"),has(A,'.gone'))
    print(er); b.close()
S=Image.new('RGB',(W*2,H*((len(f)+1)//2))); [S.paste(Image.open(f'/tmp/rx{i}.png').convert('RGB'),(i%2*W,i//2*H)) for i in range(len(f))]; S.save('/tmp/rx.jpg',quality=82); print('まちがい',bad or 'なし'); raise SystemExit(1 if bad or er else 0)
