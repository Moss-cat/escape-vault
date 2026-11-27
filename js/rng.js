/* rng.js — 可种子化伪随机数发生器（密室逃脱用）
 * 算法：xoshiro128**，种子为 base36 字符串，经 128 位 FNV-1a 变体哈希打散。
 * 同一种子 => 完全相同的随机序列 => 同一间密室。
 */
(function (global) {
  'use strict';

  function rotl(x, k) {
    return ((x << k) | (x >>> (32 - k))) >>> 0;
  }

  function hash128(str) {
    str = String(str).toUpperCase();
    let h0 = 0xdeadbeef, h1 = 0x41c6ce57, h2 = 0x9e3779b9, h3 = 0x85ebca77;
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      h0 = Math.imul(h0 ^ c, 2654435761) >>> 0;
      h1 = Math.imul(h1 ^ c, 2246822519) >>> 0;
      h2 = Math.imul(h2 ^ c, 3266489917) >>> 0;
      h3 = Math.imul(h3 ^ c, 668265263) >>> 0;
    }
    // 雪崩混合
    const mix = (x) => {
      x = (x ^ (x >>> 16)) >>> 0; x = Math.imul(x, 2246822519) >>> 0;
      x = (x ^ (x >>> 13)) >>> 0; x = Math.imul(x, 3266489917) >>> 0;
      x = (x ^ (x >>> 16)) >>> 0;
      return x >>> 0;
    };
    return [mix(h0), mix(h1), mix(h2), mix(h3)];
  }

  class RNG {
    constructor(seed) {
      const s = hash128(seed == null || seed === '' ? 'ESCAPEVAULT' : seed);
      this.s = s.slice();
      if ((this.s[0] | this.s[1] | this.s[2] | this.s[3]) === 0) this.s[0] = 1;
    }
    // 32 位无符号整数
    next() {
      const s = this.s;
      let r = Math.imul(s[0], 5);
      r = ((r << 7) | (r >>> 25)) >>> 0;
      r = Math.imul(r, 9) >>> 0;
      const t = (s[1] << 9) >>> 0;
      s[2] ^= s[0]; s[3] ^= s[1]; s[1] ^= s[2]; s[0] ^= s[3]; s[2] ^= t;
      s[3] = rotl(s[3], 11);
      return r >>> 0;
    }
    frac() { return this.next() / 4294967296; }      // [0,1)
    int(lo, hi) { return lo + Math.floor(this.frac() * (hi - lo + 1)); } // [lo,hi]
    pick(arr) { return arr[Math.floor(this.frac() * arr.length)]; }
    shuffle(arr) {
      const a = arr.slice();
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(this.frac() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    }
    chance(p) { return this.frac() < p; }
    sample(arr, n) { return this.shuffle(arr).slice(0, n); }
  }

  const BASE36 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  function newSeed(len) {
    len = len || 12;
    let out = '';
    try {
      const a = new Uint32Array(len);
      (global.crypto || global.msCrypto).getRandomValues(a);
      for (let i = 0; i < len; i++) out += BASE36[a[i] % 36];
    } catch (e) {
      for (let i = 0; i < len; i++) out += BASE36[Math.floor(Math.random() * 36)];
    }
    return out;
  }

  const ns = { RNG, hash128, newSeed, BASE36 };
  global.EVAULT = global.EVAULT || {};
  Object.assign(global.EVAULT, ns);
  if (typeof module !== 'undefined' && module.exports) module.exports = ns;
})(typeof window !== 'undefined' ? window : globalThis);
