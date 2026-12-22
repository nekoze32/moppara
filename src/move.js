// 公開先の引っ越し。保存領域はURLのドメインごとに分かれるので、旧サイトの記録を新サイトへ手渡す。
// 記録は URL の # に載せて渡す（# はサーバーに送られない）。APIキーは載せない。

import { el, toast } from './util.js';
import * as db from './db.js';
import { state, saveSettings, refresh } from './store.js';

// 新しい公開先。空のあいだは旧サイトに引っ越しの案内を出さない
export const MOVE_TO = '';
const MOVE_FROM = 'https://nekoze32.github.io';

async function gzip(bytes, mode) {
  const s = new Blob([bytes]).stream().pipeThrough(mode === 'c' ? new CompressionStream('gzip') : new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
function toB64url(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromB64url(str) {
  const s = atob(str.replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
  return bytes;
}

export async function pack() {
  const data = await db.exportAll();
  if (data.settings) data.settings = { ...data.settings, geminiKey: '', anthropicKey: '' };
  return toB64url(await gzip(new TextEncoder().encode(JSON.stringify(data)), 'c'));
}
export async function unpack(str) {
  return JSON.parse(new TextDecoder().decode(await gzip(fromB64url(str), 'd')));
}

/** 旧サイトでだけ、上の帯に引っ越しの案内を出す */
export function offer() {
  if (!MOVE_TO || location.origin !== MOVE_FROM) return;
  const w = document.getElementById('warnbar');
  w.textContent = '';
  w.append(
    el('div', {}, el('b', {}, 'Moppara は引っ越しました')),
    el('div', { style: 'margin-top:3px' }, 'ここまでの記録ごと新しい場所へ移れます。APIキーは移らないので、移った先で入れ直してください。'),
    el('button', { class: 'btn sm', style: 'margin-top:8px', onclick: async () => {
      try { location.href = MOVE_TO + '#move=' + await pack(); }
      catch { toast('移せませんでした。設定の「書き出す」を使ってください'); }
    } }, '記録ごと新しい場所へ移る'));
  w.hidden = false;
}

/** 新サイトで、# から記録を受け取る。受け取ったら true */
export async function receive() {
  const m = (location.hash || '').match(/^#move=(.+)$/);
  if (!m) return false;
  history.replaceState(null, '', location.pathname + location.search);
  let data;
  try { data = await unpack(m[1]); }
  catch { toast('記録を受け取れませんでした。前の場所で「書き出す」を使ってください', 5000); return false; }
  const has = (await db.allMeals()).length || (await db.allWeights()).length;
  if (has && !confirm('前の場所から記録が届きました。この端末の記録と置き換えますか。')) return false;
  try {
    await db.importAll(data, { replace: true });
    if (data.settings) {
      const s = state.settings;
      await saveSettings({ ...data.settings, geminiKey: s.geminiKey, anthropicKey: s.anthropicKey });
    }
    await refresh();
    toast('前の場所から記録を引き継ぎました。APIキーを入れ直してください', 5000);
    return true;
  } catch (e) {
    toast(e.message || '記録を受け取れませんでした', 5000);
    return false;
  }
}
