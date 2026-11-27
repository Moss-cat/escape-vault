/* scene-art.js — 程序化油画风场景插画（锈湖质感）
 * 每个位置（视角）画一幅：墙面/地板透视 + 主题大件剪影 + 位置构图（窗/灯/门）
 * + 光柱 / 暖光晕 / 尘埃 / 暗角 / 颗粒噪点 / 划痕。
 * 同一种子 + 房间 + 位置 => 完全确定性画面。
 */
(function (global) {
  'use strict';
  const E = global.EVAULT || (global.EVAULT = {});
  const RNG = E.RNG;

  const W = 1200, H = 800;
  const FLOOR_Y = H * 0.72;

  // ---------- 颜色工具 ----------
  function hexToRgb(h) {
    h = h.replace('#', '');
    if (h.length === 3) h = h.split('').map(c => c + c).join('');
    const n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgba(h, a) { const [r, g, b] = hexToRgb(h); return `rgba(${r},${g},${b},${a})`; }
  function mix(h1, h2, t) {
    const a = hexToRgb(h1), b = hexToRgb(h2);
    const r = Math.round(a[0] + (b[0] - a[0]) * t);
    const g = Math.round(a[1] + (b[1] - a[1]) * t);
    const bl = Math.round(a[2] + (b[2] - a[2]) * t);
    return `rgb(${r},${g},${bl})`;
  }
  // amt>0 变亮，<0 变暗
  function shade(h, amt) {
    let [r, g, b] = hexToRgb(h);
    if (amt >= 0) { r += (255 - r) * amt; g += (255 - g) * amt; b += (255 - b) * amt; }
    else { r *= (1 + amt); g *= (1 + amt); b *= (1 + amt); }
    return `rgb(${r | 0},${g | 0},${b | 0})`;
  }
  function colorsFromGrad(grad) {
    const m = (grad || '').match(/#[0-9a-fA-F]{3,6}/g) || ['#1a1410', '#0d0a08', '#050403'];
    return m;
  }
  function paletteFor(theme) {
    const c = colorsFromGrad(theme && theme.grad);
    return {
      wallTop: c[0] || '#1a1410',
      wallMid: c[1] || '#0d0a08',
      floor: c[2] || c[1] || '#070604',
      light: '#e8c98a',
      glow: '#ffc878'
    };
  }

  function roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // ---------- 主题 → 大件剪影 ----------
  // 每个 motif: (ctx, cx, baseY, scale, pal, rng)，baseY 为地面线，向上画
  function shadow(ctx, cx, baseY, w) {
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.ellipse(cx, baseY + 6, w, w * 0.18, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function bookshelf(ctx, cx, baseY, s, pal, rng) {
    const w = 220 * s, h = 360 * s;
    const x = cx - w / 2, y = baseY - h;
    shadow(ctx, cx, baseY, w * 0.55);
    ctx.fillStyle = shade(pal.wallMid, -0.35);
    roundRect(ctx, x, y, w, h, 4); ctx.fill();
    ctx.fillStyle = shade(pal.wallMid, -0.55);
    for (let i = 1; i < 5; i++) ctx.fillRect(x, y + (h / 5) * i, w, 5);
    // 书脊
    const spineColors = ['#5a3a2a', '#3a2a4a', '#2a3a4a', '#4a2a2a', '#3a4a2a', '#2a2a4a'];
    for (let row = 0; row < 5; row++) {
      const ry = y + (h / 5) * row + 6;
      let sx = x + 8;
      while (sx < x + w - 8) {
        const sw = rng.int(8, 16);
        ctx.fillStyle = rng.pick(spineColors);
        ctx.globalAlpha = 0.55 + rng.frac() * 0.35;
        ctx.fillRect(sx, ry, sw, h / 5 - 12);
        ctx.globalAlpha = 1;
        sx += sw + 2;
      }
    }
    rimHighlight(ctx, x, y, w, h, pal);
  }

  function cabinet(ctx, cx, baseY, s, pal, rng) {
    const w = 200 * s, h = 340 * s;
    const x = cx - w / 2, y = baseY - h;
    shadow(ctx, cx, baseY, w * 0.55);
    ctx.fillStyle = shade(pal.wallMid, -0.3);
    roundRect(ctx, x, y, w, h, 4); ctx.fill();
    ctx.fillStyle = shade(pal.wallMid, -0.5);
    ctx.fillRect(x + w / 2 - 2, y + 20, 4, h - 40);
    ctx.fillStyle = shade(pal.light, -0.3);
    ctx.beginPath(); ctx.arc(x + w / 2 - 12, y + h / 2, 3, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(x + w / 2 + 12, y + h / 2, 3, 0, 7); ctx.fill();
    rimHighlight(ctx, x, y, w, h, pal);
  }

  function crates(ctx, cx, baseY, s, pal, rng) {
    const drawOne = (bx, by, bw, bh, rot) => {
      ctx.save(); ctx.translate(bx + bw / 2, by + bh / 2); ctx.rotate(rot);
      ctx.fillStyle = shade(pal.floor, 0.18);
      roundRect(ctx, -bw / 2, -bh / 2, bw, bh, 3); ctx.fill();
      ctx.strokeStyle = shade(pal.floor, -0.3); ctx.lineWidth = 3;
      ctx.strokeRect(-bw / 2 + 4, -bh / 2 + 4, bw - 8, bh - 8);
      ctx.beginPath(); ctx.moveTo(-bw / 2, -bh / 2); ctx.lineTo(bw / 2, bh / 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(bw / 2, -bh / 2); ctx.lineTo(-bw / 2, bh / 2); ctx.stroke();
      ctx.restore();
    };
    shadow(ctx, cx, baseY, 130 * s);
    drawOne(cx - 70 * s, baseY - 110 * s, 130 * s, 110 * s, -0.04);
    drawOne(cx + 30 * s, baseY - 95 * s, 110 * s, 95 * s, 0.06);
    drawOne(cx - 20 * s, baseY - 190 * s, 100 * s, 90 * s, -0.02);
  }

  function table(ctx, cx, baseY, s, pal) {
    const w = 260 * s, h = 130 * s;
    const x = cx - w / 2, y = baseY - h;
    shadow(ctx, cx, baseY, w * 0.5);
    ctx.fillStyle = shade(pal.wallMid, -0.4);
    ctx.fillRect(x, y, w, 18 * s);
    ctx.fillRect(x + 8, y + 18 * s, 16 * s, h - 18 * s);
    ctx.fillRect(x + w - 24, y + 18 * s, 16 * s, h - 18 * s);
    rimHighlight(ctx, x, y, w, 18 * s, pal);
  }

  function testTubes(ctx, cx, baseY, s, pal, rng) {
    const w = 170 * s, h = 220 * s;
    const x = cx - w / 2, y = baseY - h;
    shadow(ctx, cx, baseY, w * 0.5);
    // 架子
    ctx.fillStyle = shade(pal.wallMid, -0.45);
    ctx.fillRect(x, y + h - 20, w, 14);
    ctx.fillRect(x + 6, y, 8, h);
    ctx.fillRect(x + w - 14, y, 8, h);
    ctx.fillRect(x, y + h * 0.45, w, 8);
    // 试管
    const cols = 5;
    for (let i = 0; i < cols; i++) {
      const tx = x + 16 + i * ((w - 32) / cols);
      const ty = y + 12;
      ctx.fillStyle = `rgba(180,210,220,0.18)`;
      roundRect(ctx, tx, ty, 18, h * 0.55, 9); ctx.fill();
      ctx.fillStyle = rng.pick(['#7ac142', '#c14242', '#4287c1', '#c1a242', '#8a42c1']);
      ctx.globalAlpha = 0.45;
      roundRect(ctx, tx + 2, ty + h * 0.25, 14, h * 0.28, 7); ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  function controlPanel(ctx, cx, baseY, s, pal, rng) {
    const w = 280 * s, h = 200 * s;
    const x = cx - w / 2, y = baseY - h - 60 * s;
    shadow(ctx, cx, baseY, w * 0.5);
    ctx.fillStyle = shade(pal.wallMid, -0.25);
    roundRect(ctx, x, y, w, h, 6); ctx.fill();
    ctx.fillStyle = shade(pal.wallMid, -0.5);
    roundRect(ctx, x + 10, y + 10, w - 20, 50, 3); ctx.fill();
    // 仪表
    for (let i = 0; i < 3; i++) {
      const dx = x + 35 + i * 70, dy = y + 35;
      ctx.fillStyle = shade(pal.floor, 0.25);
      ctx.beginPath(); ctx.arc(dx, dy, 20, 0, 7); ctx.fill();
      ctx.strokeStyle = shade(pal.light, -0.2); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(dx, dy); ctx.lineTo(dx + 12, dy - 8); ctx.stroke();
    }
    // 按钮 + 指示灯
    const ledColors = ['#c14242', '#42c14a', '#c1a242', '#4287c1'];
    for (let i = 0; i < 10; i++) {
      ctx.fillStyle = shade(pal.wallMid, -0.55);
      ctx.fillRect(x + 20 + i * 24, y + 90, 16, 16);
      if (rng.chance(0.5)) {
        ctx.fillStyle = rng.pick(ledColors);
        ctx.globalAlpha = 0.7 + rng.frac() * 0.3;
        ctx.beginPath(); ctx.arc(x + 28 + i * 24, y + 130, 3, 0, 7); ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
    // 支撑
    ctx.fillStyle = shade(pal.wallMid, -0.45);
    ctx.fillRect(x + 30, y + h, 18, 60 * s);
    ctx.fillRect(x + w - 48, y + h, 18, 60 * s);
    rimHighlight(ctx, x, y, w, h, pal);
  }

  function chair(ctx, cx, baseY, s, pal) {
    const w = 120 * s, h = 200 * s;
    const x = cx - w / 2, y = baseY - h;
    shadow(ctx, cx, baseY, w * 0.5);
    ctx.fillStyle = shade(pal.wallMid, -0.4);
    ctx.fillRect(x, y, w * 0.18, h);          // 靠背
    ctx.fillRect(x, y + h * 0.45, w, 18 * s); // 座
    ctx.fillRect(x + 6, y + h * 0.45 + 18 * s, 14, h * 0.55);
    ctx.fillRect(x + w - 20, y + h * 0.45 + 18 * s, 14, h * 0.55);
  }

  function bodyDrawer(ctx, cx, baseY, s, pal, rng) {
    const w = 230 * s, h = 360 * s;
    const x = cx - w / 2, y = baseY - h;
    shadow(ctx, cx, baseY, w * 0.55);
    ctx.fillStyle = shade(pal.floor, 0.1);
    roundRect(ctx, x, y, w, h, 4); ctx.fill();
    ctx.fillStyle = shade(pal.wallMid, -0.5);
    for (let i = 0; i < 4; i++) {
      const dy = y + 10 + i * (h / 4);
      ctx.fillRect(x + 8, dy, w - 16, h / 4 - 14);
      ctx.fillStyle = shade(pal.light, -0.4);
      ctx.fillRect(x + w - 36, dy + (h / 4 - 14) / 2 - 3, 16, 6);
      ctx.fillStyle = shade(pal.wallMid, -0.5);
    }
    rimHighlight(ctx, x, y, w, h, pal);
  }

  function hangingLamp(ctx, cx, baseY, s, pal) {
    const cy = baseY - 260 * s;
    ctx.strokeStyle = shade(pal.wallMid, -0.55); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(cx, 0); ctx.lineTo(cx, cy); ctx.stroke();
    ctx.fillStyle = shade(pal.wallMid, -0.4);
    ctx.beginPath();
    ctx.moveTo(cx - 40 * s, cy); ctx.lineTo(cx + 40 * s, cy);
    ctx.lineTo(cx + 24 * s, cy + 50 * s); ctx.lineTo(cx - 24 * s, cy + 50 * s);
    ctx.closePath(); ctx.fill();
    // 灯泡光晕
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(cx, cy + 54 * s, 4, cx, cy + 54 * s, 140 * s);
    g.addColorStop(0, 'rgba(255,210,150,0.5)');
    g.addColorStop(0.4, 'rgba(255,190,120,0.12)');
    g.addColorStop(1, 'rgba(255,190,120,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy + 54 * s, 140 * s, 0, 7); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }

  function pipesPanel(ctx, cx, baseY, s, pal, rng) {
    const x = cx - 160 * s, y = baseY - 380 * s;
    shadow(ctx, cx, baseY, 150 * s);
    const pipe = (px, py, pw, ph, r) => {
      ctx.fillStyle = shade(pal.floor, 0.15);
      roundRect(ctx, px, py, pw, ph, 6); ctx.fill();
      ctx.fillStyle = shade(pal.floor, -0.25);
      ctx.fillRect(px, py, pw, 5);
      ctx.fillRect(px, py + ph - 5, pw, 5);
      if (r) { ctx.fillStyle = shade(pal.wallMid, -0.5); ctx.beginPath(); ctx.arc(px + pw / 2, py + ph / 2, 10, 0, 7); ctx.fill(); }
    };
    pipe(x, y, 30, 380 * s, false);
    pipe(x + 100 * s, y + 40 * s, 30, 340 * s, true);
    pipe(x, y + 60 * s, 130 * s, 24, false);
    pipe(x + 100 * s, y + 200 * s, 90 * s, 24, false);
  }

  function cross(ctx, cx, baseY, s, pal) {
    const h = 300 * s, w = 160 * s;
    const y = baseY - h;
    shadow(ctx, cx, baseY, w * 0.4);
    ctx.fillStyle = shade(pal.wallMid, -0.45);
    ctx.fillRect(cx - 16 * s, y, 32 * s, h);
    ctx.fillRect(cx - w / 2, y + h * 0.32, w, 30 * s);
    rimHighlight(ctx, cx - 16 * s, y, 32 * s, h, pal);
  }

  function altar(ctx, cx, baseY, s, pal) {
    const w = 300 * s, h = 150 * s;
    const x = cx - w / 2, y = baseY - h;
    shadow(ctx, cx, baseY, w * 0.55);
    ctx.fillStyle = shade(pal.wallMid, -0.4);
    ctx.beginPath();
    ctx.moveTo(x, y + h); ctx.lineTo(x + 30 * s, y); ctx.lineTo(x + w - 30 * s, y); ctx.lineTo(x + w, y + h);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = shade(pal.wallMid, -0.55);
    ctx.fillRect(x + 30 * s, y, w - 60 * s, 16 * s);
    rimHighlight(ctx, x + 30 * s, y, w - 60 * s, 16 * s, pal);
  }

  function telescope(ctx, cx, baseY, s, pal) {
    const x = cx, y = baseY - 240 * s;
    shadow(ctx, cx, baseY, 110 * s);
    // 三脚架
    ctx.strokeStyle = shade(pal.wallMid, -0.5); ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(x, y + 120 * s); ctx.lineTo(x - 80 * s, baseY); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x, y + 120 * s); ctx.lineTo(x + 80 * s, baseY); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x, y + 120 * s); ctx.lineTo(x, baseY); ctx.stroke();
    // 镜筒
    ctx.save(); ctx.translate(x, y + 110 * s); ctx.rotate(-0.45);
    ctx.fillStyle = shade(pal.floor, 0.2);
    roundRect(ctx, -130 * s, -18 * s, 260 * s, 36 * s, 18); ctx.fill();
    ctx.fillStyle = shade(pal.wallMid, -0.5);
    ctx.beginPath(); ctx.arc(130 * s, 0, 20 * s, 0, 7); ctx.fill();
    ctx.restore();
  }

  function dollCabinet(ctx, cx, baseY, s, pal, rng) {
    cabinet(ctx, cx, baseY, s, pal, rng);
    const w = 200 * s, h = 340 * s;
    const x = cx - w / 2, y = baseY - h;
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 3; col++) {
        const hx = x + 28 + col * 56, hy = y + 30 + row * 78;
        ctx.fillStyle = rng.pick(['#e8d8b0', '#b09878', '#c8a890']);
        ctx.globalAlpha = 0.6;
        ctx.beginPath(); ctx.arc(hx, hy, 13, 0, 7); ctx.fill();
        ctx.fillStyle = '#0a0a0a';
        ctx.beginPath(); ctx.arc(hx - 4, hy, 2, 0, 7); ctx.arc(hx + 4, hy, 2, 0, 7); ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
  }

  function rimHighlight(ctx, x, y, w, h, pal) {
    ctx.fillStyle = rgba(mix(pal.wallMid, pal.light, 0.5), 0.12);
    ctx.fillRect(x, y, w, 3);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(x, y + h - 3, w, 3);
  }

  const THEME_MOTIFS = {
    '废弃实验室': [testTubes, cabinet],
    '尘封档案室': [cabinet, bookshelf],
    '地下机房': [controlPanel, pipesPanel],
    '旧仓库': [crates, crates],
    '天文台': [telescope, hangingLamp],
    '图书馆': [bookshelf, bookshelf],
    '手术室': [table, hangingLamp],
    '地铁控制室': [controlPanel, chair],
    '废弃教堂': [cross, altar],
    '井底泵房': [pipesPanel, bodyDrawer],
    '玩偶工坊': [dollCabinet, table],
    '停尸间': [bodyDrawer, hangingLamp]
  };

  // ---------- 位置构图 ----------
  function drawWindow(ctx, pal, rng) {
    const wx = W * 0.14, wy = H * 0.07, ww = W * 0.22, wh = H * 0.36;
    // 外框
    ctx.fillStyle = shade(pal.wallMid, -0.55);
    roundRect(ctx, wx - 8, wy - 8, ww + 16, wh + 16, 4); ctx.fill();
    // 玻璃
    const gg = ctx.createLinearGradient(wx, wy, wx, wy + wh);
    gg.addColorStop(0, '#3a4a66'); gg.addColorStop(0.5, '#1e2a44'); gg.addColorStop(1, '#10182a');
    ctx.fillStyle = gg; ctx.fillRect(wx, wy, ww, wh);
    // 夜色远景：一颗月亮
    ctx.globalCompositeOperation = 'lighter';
    const moon = ctx.createRadialGradient(wx + ww * 0.7, wy + wh * 0.3, 4, wx + ww * 0.7, wy + wh * 0.3, 60);
    moon.addColorStop(0, 'rgba(230,225,200,0.9)'); moon.addColorStop(1, 'rgba(230,225,200,0)');
    ctx.fillStyle = moon; ctx.beginPath(); ctx.arc(wx + ww * 0.7, wy + wh * 0.3, 60, 0, 7); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    // 窗棂
    ctx.strokeStyle = shade(pal.wallMid, -0.6); ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(wx + ww / 2, wy); ctx.lineTo(wx + ww / 2, wy + wh); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(wx, wy + wh / 2); ctx.lineTo(wx + ww, wy + wh / 2); ctx.stroke();
    // 光柱
    ctx.globalCompositeOperation = 'lighter';
    const shaft = ctx.createLinearGradient(wx, wy + wh, wx + ww, H);
    shaft.addColorStop(0, 'rgba(230,205,150,0.26)');
    shaft.addColorStop(0.6, 'rgba(230,205,150,0.08)');
    shaft.addColorStop(1, 'rgba(230,205,150,0)');
    ctx.fillStyle = shaft;
    ctx.beginPath();
    ctx.moveTo(wx + 4, wy + wh);
    ctx.lineTo(wx + ww - 4, wy + wh);
    ctx.lineTo(wx + ww + W * 0.14, H);
    ctx.lineTo(wx - W * 0.06, H);
    ctx.closePath(); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    return { shaftX: [wx - W * 0.06, wx + ww + W * 0.14] };
  }

  function drawCornerLamp(ctx, pal) {
    const lx = W * 0.24, ly = H * 0.18;
    ctx.globalCompositeOperation = 'lighter';
    const glow = ctx.createRadialGradient(lx, ly, 6, lx, ly, W * 0.42);
    glow.addColorStop(0, 'rgba(255,205,140,0.4)');
    glow.addColorStop(0.35, 'rgba(255,185,110,0.14)');
    glow.addColorStop(1, 'rgba(255,185,110,0)');
    ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'source-over';
    // 灯杆
    ctx.fillStyle = shade(pal.wallMid, -0.5);
    ctx.fillRect(lx - 4, ly, 8, FLOOR_Y - ly);
    // 灯罩
    ctx.beginPath();
    ctx.moveTo(lx - 46, ly); ctx.lineTo(lx + 46, ly);
    ctx.lineTo(lx + 30, ly + 44); ctx.lineTo(lx - 30, ly + 44); ctx.closePath();
    ctx.fill();
    // 灯泡
    ctx.fillStyle = '#ffe2a8';
    ctx.beginPath(); ctx.arc(lx, ly + 52, 9, 0, 7); ctx.fill();
  }

  function drawWallDoor(ctx, pal, rng) {
    const dw = W * 0.2, dh = H * 0.5;
    const dx = W * 0.6, dy = FLOOR_Y - dh;
    ctx.fillStyle = shade(pal.wallMid, -0.5);
    roundRect(ctx, dx - 6, dy - 6, dw + 12, dh + 12, 3); ctx.fill();
    ctx.fillStyle = shade(pal.floor, -0.05);
    ctx.fillRect(dx, dy, dw, dh);
    ctx.strokeStyle = shade(pal.wallMid, -0.55); ctx.lineWidth = 4;
    ctx.strokeRect(dx + 10, dy + 10, dw - 20, dh - 20);
    ctx.fillStyle = shade(pal.light, -0.3);
    ctx.beginPath(); ctx.arc(dx + dw - 26, dy + dh / 2, 4, 0, 7); ctx.fill();
  }

  function drawPicture(ctx, pal, rng) {
    const pw = W * 0.18, ph = H * 0.26;
    const px = W * 0.62, py = H * 0.14;
    ctx.fillStyle = shade(pal.wallMid, -0.5);
    ctx.fillRect(px - 8, py - 8, pw + 16, ph + 16);
    const g = ctx.createLinearGradient(px, py, px, py + ph);
    g.addColorStop(0, '#3a2a3a'); g.addColorStop(1, '#1a1420');
    ctx.fillStyle = g; ctx.fillRect(px, py, pw, ph);
    // 画里一个模糊的人影
    ctx.fillStyle = 'rgba(20,16,24,0.6)';
    ctx.beginPath(); ctx.ellipse(px + pw / 2, py + ph * 0.45, 22, 60, 0, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(px + pw / 2 - 26, py + ph * 0.55, 52, ph * 0.4);
  }

  // ---------- 氛围后期 ----------
  function drawDust(ctx, rng, shaft) {
    for (let i = 0; i < 80; i++) {
      const x = rng.frac() * W, y = rng.frac() * H;
      let inShaft = false;
      if (shaft) inShaft = x > shaft.shaftX[0] && x < shaft.shaftX[1] && y > H * 0.4;
      ctx.fillStyle = inShaft
        ? `rgba(255,230,180,${0.25 + rng.frac() * 0.5})`
        : `rgba(200,190,170,${0.05 + rng.frac() * 0.1})`;
      const r = inShaft ? rng.frac() * 2 + 0.6 : rng.frac() * 1.2 + 0.3;
      ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
    }
  }

  function drawGrain(ctx, rng) {
    for (let i = 0; i < 3200; i++) {
      const x = rng.frac() * W, y = rng.frac() * H;
      const a = 0.02 + rng.frac() * 0.06;
      ctx.fillStyle = rng.chance(0.5) ? `rgba(0,0,0,${a})` : `rgba(255,255,255,${a * 0.7})`;
      ctx.fillRect(x, y, 1 + rng.int(0, 1), 1 + rng.int(0, 1));
    }
  }

  function drawScratches(ctx, rng) {
    for (let i = 0; i < 5; i++) {
      ctx.strokeStyle = `rgba(255,245,220,${0.03 + rng.frac() * 0.04})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      const y0 = rng.frac() * H;
      ctx.moveTo(0, y0);
      ctx.lineTo(W, y0 + rng.int(-40, 40));
      ctx.stroke();
    }
  }

  function drawVignette(ctx) {
    const g = ctx.createRadialGradient(W * 0.5, H * 0.42, H * 0.2, W * 0.5, H * 0.42, H * 0.85);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.6, 'rgba(0,0,0,0.35)');
    g.addColorStop(1, 'rgba(0,0,0,0.82)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }

  // ---------- 主入口 ----------
  function draw(canvas, o) {
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');
    const rng = new RNG(`${o.seed}:R${o.roomIndex}:P${o.posIndex}`);
    const pal = paletteFor(o.theme);

    // 1. 墙面
    const wg = ctx.createLinearGradient(0, 0, 0, FLOOR_Y);
    wg.addColorStop(0, pal.wallTop);
    wg.addColorStop(1, pal.wallMid);
    ctx.fillStyle = wg; ctx.fillRect(0, 0, W, FLOOR_Y);
    // 墙板缝
    for (let x = 0; x < W; x += rng.int(45, 100)) {
      ctx.strokeStyle = `rgba(0,0,0,${rng.frac() * 0.1 + 0.04})`;
      ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, FLOOR_Y); ctx.stroke();
    }
    // 灰泥斑点
    for (let i = 0; i < 650; i++) {
      const x = rng.frac() * W, y = rng.frac() * FLOOR_Y;
      const a = rng.frac() * 0.09;
      ctx.fillStyle = rng.chance(0.5) ? `rgba(0,0,0,${a})` : `rgba(255,255,255,${a * 0.5})`;
      ctx.fillRect(x, y, rng.int(1, 3), rng.int(1, 3));
    }
    // 踢脚线
    ctx.fillStyle = shade(pal.wallMid, -0.45);
    ctx.fillRect(0, FLOOR_Y - 14, W, 14);

    // 2. 地板（透视）
    const fg = ctx.createLinearGradient(0, FLOOR_Y, 0, H);
    fg.addColorStop(0, pal.floor);
    fg.addColorStop(1, shade(pal.floor, -0.3));
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.moveTo(0, H); ctx.lineTo(W, H); ctx.lineTo(W * 0.84, FLOOR_Y); ctx.lineTo(W * 0.16, FLOOR_Y);
    ctx.closePath(); ctx.fill();
    // 透视线
    const vx = W * 0.5, vy = FLOOR_Y - 30;
    ctx.strokeStyle = 'rgba(0,0,0,0.22)'; ctx.lineWidth = 1;
    for (let i = 0; i < 9; i++) {
      const bx = (i / 8) * W;
      ctx.beginPath(); ctx.moveTo(bx, H); ctx.lineTo(vx, vy); ctx.stroke();
    }
    // 横向木板（近大远小）
    for (let i = 0; i < 16; i++) {
      const t = i / 15, y = FLOOR_Y + (H - FLOOR_Y) * t * t;
      const half = W * 0.5 * (0.16 + 0.84 * t);
      ctx.strokeStyle = `rgba(0,0,0,${0.12 + 0.22 * t})`; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(W * 0.5 - half, y); ctx.lineTo(W * 0.5 + half, y); ctx.stroke();
    }

    // 3. 主题大件剪影
    const motifNames = THEME_MOTIFS[o.theme.name] || [cabinet, table];
    const placed = rng.shuffle(motifNames);
    const slots = o.posIndex === 0
      ? [[W * 0.74, 0.62], [W * 0.5, 0.5]]   // 北壁：窗在左，大件靠右
      : o.posIndex === 2
        ? [[W * 0.22, 0.62], [W * 0.42, 0.5]] // 南墙：门/画在右，大件靠左
        : [[W * 0.7, 0.6], [W * 0.4, 0.55]];  // 隅角：灯在左
    placed.forEach((m, i) => {
      if (i >= slots.length) return;
      const [cx, sc] = slots[i];
      m(ctx, cx, FLOOR_Y, sc, pal, rng);
    });

    // 4. 位置构图
    let shaft = null;
    if (o.posIndex === 0) shaft = drawWindow(ctx, pal, rng);
    else if (o.posIndex === 1) drawCornerLamp(ctx, pal);
    else o.doorHere ? drawWallDoor(ctx, pal, rng) : drawPicture(ctx, pal, rng);

    // 5. 尘埃（光柱里更亮）
    drawDust(ctx, rng, shaft);

    // 6. 暗角 + 颗粒 + 划痕
    drawVignette(ctx);
    drawGrain(ctx, rng);
    drawScratches(ctx, rng);
  }

  E.SceneArt = { draw };
})(typeof window !== 'undefined' ? window : globalThis);
