/* 公開する前に実行する： node tools/stamp.mjs
   index.html が読むCSSとJSに版の番号を付ける。更新した直後に、ブラウザに残った古いファイルと新しいファイルが混ざるのを防ぐ。 */
import { readFileSync, writeFileSync, readdirSync } from 'fs';
import { createHash } from 'crypto';
const root = new URL('..', import.meta.url).pathname, rd = f => readFileSync(root + f);
const js = readdirSync(root + 'js').filter(f => f.endsWith('.js')).sort(), css = readdirSync(root + 'css').sort(), h = createHash('sha1');
for (const f of [...js.map(f => 'js/' + f), ...css.map(f => 'css/' + f), 'config.js']) h.update(rd(f));
for (const d of ['audio/se/', 'audio/bgm/']) for (const f of readdirSync(root + d).sort()) h.update(rd(d + f));   // 音を差し替えた時も版が変わるように
const v = h.digest('hex').slice(0, 8);
let s = rd('index.html').toString();
const map = JSON.stringify({ imports: Object.fromEntries(js.filter(f => f !== 'app.js').map(f => ['./js/' + f, './js/' + f + '?v=' + v])) });
s = s.replace(/<script type="importmap">.*?<\/script>\n?/s, '').replace(/((?:css\/\w+\.css|js\/app\.js|config\.js))(\?v=\w+)?"/g, `$1?v=${v}"`);
s = s.replace('<script type="module"', `<script type="importmap">${map}</script>\n<script type="module"`);
writeFileSync(root + 'index.html', s); console.log('版', v);
