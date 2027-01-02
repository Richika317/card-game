"""対戦で使う音を作る： python3 tools/make_sounds.py <集めた音源のフォルダ>
録音された効果音（全部 CC0。出どころは audio/README.md）を切り出して重ね、音量をそろえて audio/ に書き出す。
音は合成しない。直したい時は SE の表の素材・時刻・音量を変えて、もう一度実行する（ffmpeg と numpy が必要）。"""
import subprocess, sys, os, glob, numpy as np
SRC = sys.argv[1]; ONLY = set(sys.argv[2:]); OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'audio'); SR = 44100
def find(name):
    hit = [f for f in subprocess.run(['find', SRC, '-path', '*/.git', '-prune', '-o', '-type', 'f', '-path', '*' + name, '-print'], capture_output=True, text=True).stdout.split('\n') if f]
    assert hit, name; return hit[0]
def load(f, ch=1): return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-ac', str(ch), '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True).stdout, np.float32).reshape(-1, ch).astype(np.float64)
def filt(x, lo=0, hi=0):
    X = np.fft.rfft(x, len(x) + SR // 4); f = np.fft.rfftfreq(len(x) + SR // 4, 1 / SR)
    if lo: X /= np.sqrt(1 + (lo / np.maximum(f, 1)) ** 4)
    if hi: X /= np.sqrt(1 + (f / hi) ** 4)
    return np.fft.irfft(X)[:len(x)]
# 1つの層： (素材, 置く時刻, 音量dB, {a,b:切り出す秒, sp:速さ, rev:逆再生, lo:低音を切る, hi:高音を切る, fi,fo:フェード, pan})
def layer(name, at=0, db=0, **o):
    x = load(find(name))[:, 0]; x = x[int(o.get('a', 0) * SR):int(o['b'] * SR) if 'b' in o else None].copy()
    if o.get('sp'): n = int(len(x) / o['sp']); x = np.interp(np.arange(n) * o['sp'], np.arange(len(x)), x)
    if o.get('rev'): x = x[::-1]
    x = filt(x, o.get('lo', 25), o.get('hi', 0)); x /= abs(x).max() + 1e-9
    if o.get('drv'): x = np.tanh(x * o['drv']); x /= abs(x).max()   # 低い音を歪ませて厚くする（低音の出ないスマホでも重く聞こえる）
    fi, fo = int(o.get('fi', .002) * SR), min(len(x), int(o.get('fo', .06) * SR)); x[:fi] *= np.linspace(0, 1, fi); x[len(x) - fo:] *= np.linspace(1, 0, fo) ** 1.5
    return at, x * 10 ** (db / 20), o.get('pan', 0)
rng = np.random.default_rng(5)
def room(x, sec, wet):   # 広い場所で鳴ったような響き
    if not wet: return x
    n = int(sec * SR); t = np.arange(n) / SR; out = np.vstack([x, np.zeros((n, 2))])
    for c in (0, 1):
        ir = filt(rng.standard_normal(n), 180, 5200) * np.exp(-6.2 * t / sec); ir[:int(.012 * SR)] = 0; ir /= np.sqrt((ir ** 2).sum())
        m = len(out); out[:, c] += wet * np.fft.irfft(np.fft.rfft(x.mean(1), 2 * m) * np.fft.rfft(ir, 2 * m))[:m]
    return out
def mix(layers, wet=0, sec=.9, level=-18, fo=.1):
    n = max(int(at * SR) + len(x) for at, x, _ in layers); y = np.zeros((n, 2))
    for at, x, pan in layers: k = int(at * SR); y[k:k + len(x), 0] += x * (1 - max(0, pan)); y[k:k + len(x), 1] += x * (1 + min(0, pan))
    y = room(y, sec, wet); w = int(.1 * SR); p = np.convolve((y ** 2).mean(1), np.ones(w) / w, 'same'); y *= min(10 ** (level / 20) / np.sqrt(p.max()), 10 ** ((level + 13.5) / 20) / abs(y).max())   # いちばん大きい0.1秒の音量をそろえる。カチッという短い音は、山の高さもおさえる
    y = np.where(abs(y) > .7, np.sign(y) * (.7 + .28 * np.tanh((abs(y) - .7) / .28)), y)   # 割れないように丸める
    e = np.sqrt(p); last = len(e) - np.argmax(e[::-1] > e.max() * .012); y = y[:min(len(y), last + int(.05 * SR))]; k = min(len(y), int(fo * SR)); y[len(y) - k:] *= np.linspace(1, 0, k)[:, None]
    return y
def save(y, path, q): subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', q, path], input=y.astype(np.float32).tobytes(), check=True)

K, L = 'kenney_casinoaudio/Audio/', layer
def slam(at, sp, db): return [L('impactPunch_heavy_004.ogg', at, db, sp=sp, drv=2.2, hi=2400), L('cannon_04.ogg', at, db - 3, sp=sp, drv=2, hi=1500), L('impactSoft_heavy_002.ogg', at, db - 4, sp=sp, hi=2000), L('Muffled Distant Explosion.wav', at, db - 5, b=.9, fo=.6, drv=3, hi=700), L(K + 'cardPlace3.ogg', at, db - 4, sp=max(.75, sp)), L('impactWood_heavy_002.ogg', at, db - 6, sp=sp), L('sword_clash.7.ogg', at, db - 15, sp=sp, b=.35)]   # 重い「ドンッ」
SE = {
  # --- 操作・カード（小さく） ---
  'tap': lambda: mix([L(K + 'chipLay1.ogg', 0, 0, hi=3800)], level=-29),
  # カードを選んだ時・持ち上げた時（紙のこすれる音）、カードが飛んでいく時
  'card1': lambda: mix([L(K + 'cardSlide2.ogg', 0, 0, b=.16, fo=.07), L(K + 'cardPlace4.ogg', .03, -3)], .04, .3, -22.5), 'card2': lambda: mix([L(K + 'cardSlide5.ogg', 0, 0, b=.16, fo=.07), L(K + 'cardPlace2.ogg', .03, -3)], .04, .3, -22.5), 'card3': lambda: mix([L(K + 'cardSlide8.ogg', 0, 0, b=.16, fo=.07), L(K + 'cardPlace1.ogg', .03, -3)], .04, .3, -22.5),
  'dash1': lambda: mix([L(K + 'cardShove2.ogg', 0, -2), L('swish-4.wav', .02, 0)], .1, .5, -20.5), 'dash2': lambda: mix([L(K + 'cardShove4.ogg', 0, -2), L('swish-9.wav', .02, 0)], .1, .5, -20.5),
  'draw1': lambda: mix([L(K + 'cardSlide1.ogg'), L(K + 'cardPlace1.ogg', .09, -7)], .05, .3, -20.5), 'draw2': lambda: mix([L(K + 'cardSlide4.ogg'), L(K + 'cardPlace2.ogg', .09, -7)], .05, .3, -20.5), 'draw3': lambda: mix([L(K + 'cardSlide6.ogg'), L(K + 'cardPlace4.ogg', .09, -7)], .05, .3, -20.5),
  'shuffle': lambda: mix([L('shuffleandbridge.wav')], .06, .4, -24),
  'place1': lambda: mix([L(K + 'cardPlace1.ogg'), L('impactWood_medium_000.ogg', .01, -7, hi=1800)], .1, .5, -18.5),
  'place2': lambda: mix([L(K + 'cardPlace3.ogg'), L('impactWood_medium_002.ogg', .01, -7, hi=1800)], .1, .5, -18.5),
  'phase': lambda: mix([L('kenney_rpgaudio/Audio/bookFlip2.ogg')], .1, .5, -27),
  'turn': lambda: mix([L('swish-7.wav', 0, -8), L('impactBell_heavy_001.ogg', .06, -3, lo=200), L('bell_ding3.wav', .06, -14)], .3, 1.4, -23),
  # コイントス：はじく音と、台に落ちて回って止まる音。画面のコイン（js/app.js の coin）が、落ちる音の長さに合わせて動く
  'coin': lambda: mix([L('sfx/coinflip-01.wav', 0, 0, lo=500), L('sfx/coinflip-02.wav', .02, -9, lo=700)], .16, .8, -20),
  'coinfall': lambda: mix([L('sfx/coin-spin-fall-01.wav', 0, 0)], .16, .8, -20),
  'pick': lambda: mix([L('impactBell_heavy_000.ogg', 0, 0, lo=150), L('bell_ding2.wav', .02, -12)], .35, 1.5, -21),
  # --- カードの発動・召喚 ---
  'play': lambda: mix([L(K + 'cardSlide3.ogg', 0, -4), L(K + 'cardPlace3.ogg', .1, 0), L(K + 'cardShove1.ogg', .1, -2), L('magical_3.ogg', .05, -3, b=1.2, fo=.6), L('spell_01.ogg', .04, -5)], .22, 1.1, -19),
  # 召喚：落ちてくる風切り（0.18秒）→ドンッ→魔法の広がりと余韻。A〜E＝強さ1〜5。強いほど低く、長く、響く
  'summonA': lambda: mix([L('swish-10.wav', 0, -13, b=.25), *slam(.18, .92, -3), L(K + 'cardPlace2.ogg', .18, -8), L('magical_3.ogg', .2, -13, b=1.0, fo=.6)], .22, 1.0, -17.5),
  'summonB': lambda: mix([L('swish-7.wav', 0, -12, b=.25), *slam(.18, .8, 0), L('impactPlate_heavy_002.ogg', .18, -13, sp=.8), L('magical_4.ogg', .2, -11, b=1.4, fo=.8), L('spell_01.ogg', .2, -13)], .28, 1.3, -16),
  'summonC': lambda: mix([L('swish-7.wav', 0, -11, b=.25, sp=.85), *slam(.18, .7, 0), L('Chunky Explosion.mp3', .18, -8, b=1.1, fo=.8, hi=1600), L('impactPlate_heavy_000.ogg', .18, -10, sp=.7), L('Earth Element Magic Spell_3.ogg', .1, -9, a=.35, fo=.7), L('impactBell_heavy_000.ogg', .2, -15, sp=.75)], .32, 1.6, -14.8),
  'summonD': lambda: mix([L('swish-13.wav', 0, -11, b=.25, sp=.8), *slam(.18, .62, 0), L('Chunky Explosion.mp3', .18, -3, b=1.9, fo=1.3, hi=2600), L('cannon_02.ogg', .18, -5, sp=.75, hi=3000), L('impactPlate_heavy_000.ogg', .18, -9, sp=.6), L('Earth Element Magic Spell_3.ogg', .12, -10, a=.35, fo=.7), L('impactBell_heavy_001.ogg', .2, -13, sp=.65)], .36, 2.0, -13.8),
  'summonE': lambda: mix([L('swish-13.wav', 0, -11, b=.25, sp=.7), *slam(.18, .55, 0), L('Chunky Explosion.mp3', .18, -1, b=2.6, fo=1.7, sp=.85, hi=3200), L('cannon_fire_0.ogg', .18, -5, b=1.4, fo=.8, drv=2.5), L('impactPlate_heavy_000.ogg', .18, -8, sp=.5), L('gong_02.ogg', .2, -8, sp=.5), L('sfx100v2_thunder_01.ogg', .22, -10, a=.78, b=3.4, fo=1.8)], .4, 2.6, -12.8),
  'rise': lambda: mix([L('swish-13.wav', 0, -8), L('cannon_fire_0.ogg', 0, -12, b=.3, rev=1, fi=.12, hi=2200), L('sword-unsheathe2.wav', .1, -8, lo=900), L('impactPlate_heavy_000.ogg', .26, -4), L('cannon_04.ogg', .26, -5, hi=3000), L('magic1.wav', .2, -14)], .3, 1.5, -19),
  'legend': lambda: mix([L('Chunky Explosion.mp3', 0, -9, b=.4, rev=1, fi=.2, hi=2200), L('gong_02.ogg', .36, -2, sp=.72), L('Chunky Explosion.mp3', .34, -1, b=2.6, fo=1.4, hi=5000), L('monster_roar.wav', .5, -13, a=.4, b=2.8, sp=.9, fi=.2, fo=1.2), L('sfx100v2_thunder_01.ogg', .36, -8, a=.75, b=3.2, fo=1.6)], .34, 2.2, -17),
  # --- 戦闘 ---
  'attack1': lambda: mix([L('sword.1.ogg', 0, -2), L('swish-4.wav', .02, -3)], .12, .7, -21), 'attack2': lambda: mix([L('sword.5.ogg', 0, -2), L('swish-9.wav', .02, -3)], .12, .7, -21),
  'hit1': lambda: mix([L('sword_clash.2.ogg', 0, -2), L('impactPunch_heavy_001.ogg', 0, -2)], .2, .9, -18), 'hit2': lambda: mix([L('sword_clash.5.ogg', 0, -2), L('impactPunch_heavy_003.ogg', 0, -2)], .2, .9, -18), 'hit3': lambda: mix([L('sword_clash.8.ogg', 0, -2), L('impactPunch_heavy_000.ogg', 0, -2)], .2, .9, -18),
  'heavy1': lambda: mix([L('sword_clash.7.ogg', 0, -5), L('impactPunch_heavy_004.ogg', 0, -1), L('cannon_04.ogg', 0, -4, hi=2600), L('impactPlate_heavy_001.ogg', .01, -9)], .2, .9, -17.5), 'heavy2': lambda: mix([L('sword_clash.10.ogg', 0, -5), L('impactPunch_heavy_002.ogg', 0, -1), L('cannon_05.ogg', 0, -5, hi=2600), L('impactPlate_heavy_003.ogg', .01, -9)], .2, .9, -17.5),
  'boom': lambda: mix([L('Chunky Explosion.mp3', 0, 0, b=2.2, fo=1.2), L('cannon_02.ogg', 0, -5), L('bfh1_rock_breaking_02.ogg', .08, -12)], .22, 1.4, -16.5),
  'damage': lambda: mix([L('impactPunch_heavy_002.ogg', 0, 0), L('cannon_04.ogg', 0, -5, hi=3000), L('bfh1_glass_breaking_06.ogg', .03, -11)], .2, 1.0, -17),
  'destroy1': lambda: mix([L('bfh1_rock_breaking_01.ogg', 0, -2), L('bfh1_glass_breaking_03.ogg', .02, -10), L('spell_fire_04.ogg', .04, -8), L('impactSoft_heavy_001.ogg', 0, -3)], .22, 1.0, -19), 'destroy2': lambda: mix([L('bfh1_rock_breaking_03.ogg', 0, -2), L('bfh1_glass_breaking_04.ogg', .02, -10), L('spell_fire_03.ogg', .04, -8), L('impactSoft_heavy_003.ogg', 0, -3)], .22, 1.0, -19),
  'thunder': lambda: mix([L('electricspell2.ogg', 0, -9, a=6.2, b=7.2, lo=600), L('sfx100v2_thunder_01.ogg', .02, 0, a=.78, b=4.1, fo=1.6), L('cannon_01.ogg', .03, -7)], .2, 1.6, -16),
  # --- 効果 ---
  'seal': lambda: mix([L('chain_03.ogg', 0, -3), L('chain_01.ogg', .2, -5), L('metal_close_01.ogg', .42, -2), L('fout-01.flac', .05, -13, b=1.4, fo=.8)], .28, 1.3, -21),
  'bounce': lambda: mix([L('swish-12.wav', 0, 0), L(K + 'cardFan1.ogg', .1, -7)], .15, .7, -23),
  'heal': lambda: mix([L('Cure6.wav', 0, 0), L('health_restore.wav', .05, -8, b=1.8, fo=.8)], .3, 1.5, -23),
  'level': lambda: mix([L('sword-unsheathe3.wav', 0, -10, lo=1200), L('ding.1.ogg', .05, -5, a=.14), L('Cure1.wav', .08, -2), L('impactBell_heavy_000.ogg', .08, -12, lo=200)], .28, 1.4, -21.5),
  # --- 決着 ---
  'win': lambda: mix([L('cannon_02.ogg', 0, -10, hi=2500), L('Heavy_ConceptB.wav', .05, 0, a=.08, fo=1.5)], 0, level=-17, fo=1),
  'lose': lambda: mix([L('Muffled Distant Explosion.wav', 0, -6, b=2.0, fo=1), L('gong_02.ogg', .02, 0, sp=.5), L('PowerDrain.flac', .1, -9, b=1.8, sp=.7, fo=.9)], .4, 2.4, -20),
}
for k, f in SE.items():
    if ONLY and k not in ONLY: continue
    y = f(); save(y, f'{OUT}/se/{k}.mp3', '96k' if len(y) > 3 * SR else '80k'); print(k, round(len(y) / SR, 2), 'ピーク', round(20 * np.log10(abs(y).max()), 1))
# BGM：音量を −18 LUFS にそろえる。くり返しのつなぎ目は、終わりを静かにして曲の頭へ戻す
def bgm(name, out, rep=1, fo=3.0, end=None, fi=.0):
    x = load(find(name), 2); x = np.concatenate([x[:int(end * SR) if end else None]] * rep); k = int(fo * SR); x[len(x) - k:] *= (np.linspace(1, 0, k) ** 1.3)[:, None]
    if fi: k = int(fi * SR); x[:k] *= np.linspace(0, 1, k)[:, None]
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-af', 'loudnorm=I=-18:TP=-2:LRA=9', '-ar', str(SR), '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', '96k', f'{OUT}/bgm/{out}.mp3'], input=x.astype(np.float32).tobytes(), check=True); print(out, round(len(x) / SR, 1))
if not ONLY or 'bgm' in ONLY:
    bgm('FantasyOrchestralTheme_1.mp3', 'home'); bgm('QaziJamJam.wav', 'battle'); bgm('determined_pursuit_loop.wav', 'climax', 2)
