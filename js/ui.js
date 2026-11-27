/* ui.js — 渲染与交互层（纯展示 + 输入转发给 game） */
(function (global) {
  'use strict';
  const { DISCIPLINES, SceneArt } = global.EVAULT;

  let game = null;
  let activeStationId = null;

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, html) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }

  function showScreen(id) {
    ['title', 'game'].forEach(s => $(s).classList.toggle('hidden', s !== id));
  }

  let toastTimer = null;
  function toast(msg, ms) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.add('hidden'), ms || 2200);
  }

  function openModal(innerHTML) {
    $('modal-card').innerHTML = innerHTML;
    $('modal').classList.remove('hidden');
  }
  function closeModal() { $('modal').classList.add('hidden'); activeStationId = null; }
  $('modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(); });

  function fmtTime(s) {
    s = Math.max(0, s | 0);
    const m = (s / 60) | 0, sec = s % 60;
    return String(m).padStart(2, '0') + ':' + String(sec).padStart(2, '0');
  }

  // ---------------- HUD ----------------
  function renderHUD() {
    $('hud-room').textContent = `房间 ${game.currentRoom + 1}/${game.roomCount}`;
    $('hud-theme').textContent = `· ${game.room.name}`;
    const tm = $('hud-timer');
    tm.textContent = fmtTime(game.timeLeft);
    tm.classList.toggle('low', game.timeLeft <= 60);
    $('hud-hint').textContent = `提示 ${game.hintsLeft}`;
    $('hud-seed').textContent = `SEED ${game.seed}`;
  }

  // 让 3:2 画框适配舞台可用区域：用运行时真实像素计算宽高与中心位置，
  // 画框绝对定位 + translate 居中，内联像素即最终尺寸（不被 flex 压缩），
  // 点击层的百分比坐标与画作严格对齐
  function fitFrame(frame, stage) {
    const desc = stage.querySelector('.room-desc');
    const descH = desc ? desc.offsetHeight : 0;
    const stageW = stage.clientWidth;
    const stageH = stage.clientHeight;
    const availTop = 14 + descH + 10;   // 名条下方留间距
    const availBottom = stageH - 96;    // 底部留给位置导航 + 进度条
    const availH = Math.max(120, availBottom - availTop);
    let fw = stageW, fh = Math.round(fw * 2 / 3);
    if (fh > availH) { fh = availH; fw = Math.round(fh * 3 / 2); }
    frame.style.width = fw + 'px';
    frame.style.height = fh + 'px';
    frame.style.left = (stageW / 2) + 'px';
    frame.style.top = (availTop + availH / 2) + 'px';
  }

  // ---------------- 房间（锈湖式：只渲染当前视角位置的热点，用方向按钮切换） ----------------
  function renderRoom() {
    const r = game.room;
    const pos = r.positions[game.currentPos];
    const scene = $('scene');
    scene.style.background = '#050403';
    scene.innerHTML = '';

    // 画框舞台：程序化油画填满 3:2 画框，交互热点直接画在场景里并可点击
    const stage = el('div', 'stage');
    const desc = el('div', 'room-desc');
    desc.innerHTML = `<span class="room-name-tag">${r.name}</span><span class="pos-name">${pos.name}</span><span class="pos-sub">${pos.subtitle}</span>`;
    stage.appendChild(desc);

    const frame = el('div', 'scene-frame');
    const cv = el('canvas', 'scene-canvas');
    frame.appendChild(cv);
    stage.appendChild(frame);
    scene.appendChild(stage); // 先挂到 live DOM，才能用真实像素测量画框尺寸
    fitFrame(frame, stage);  // 3:2 适配舞台可用区域，画布不拉伸、点击坐标严格对齐

    // 收集当前视角的交互热点（数据传给场景绘制，物件直接画进画里）
    const hotspots = [];
    const handlers = {};
    if (r.doorPos === game.currentPos) {
      hotspots.push({ id: 'door', kind: 'door', label: '出口门', state: '' });
      handlers['door'] = () => openKeypad();
    }
    r.stations.forEach(s => {
      if (s.pos !== game.currentPos) return;
      const solved = game.solved.has(s.id);
      const acc = game.stationAccessible(s);
      const state = solved ? 'solved' : (acc ? '' : 'locked');
      hotspots.push({ id: s.id, kind: 'station', label: s.label, discipline: s.discipline, state });
      handlers[s.id] = () => {
        if (solved) { toast('这条线索已经解开了。'); return; }
        if (!acc) { toast('这条线索被锁在铁箱里，先想办法打开它。'); return; }
        openStation(s);
      };
    });
    r.containers.forEach(c => {
      if (c.pos !== game.currentPos) return;
      const opened = game.opened.has(c.id);
      hotspots.push({ id: c.id, kind: 'container', label: c.name, opened, state: opened ? 'solved' : '' });
      handlers[c.id] = () => tryOpenContainer(c);
    });
    r.items.forEach(it => {
      if (it.pos !== game.currentPos) return;
      hotspots.push({ id: it.id, kind: 'item', label: it.name, icon: it.icon, state: '' });
      handlers[it.id] = () => {
        if (game.pickItem(it.id)) { toast(`拾取了【${it.name}】`); renderAll(); }
      };
    });

    let coords = [];
    try {
      coords = SceneArt.draw(cv, {
        theme: { name: r.name, desc: r.desc, grad: r.grad },
        position: pos,
        seed: game.seed,
        roomIndex: game.currentRoom,
        posIndex: game.currentPos,
        hotspots
      }) || [];
    } catch (e) { /* 绘制失败不阻断游戏 */ }

    // 场景内点击层：与画布同处 3:2 画框，百分比坐标与画作完全对齐
    const layer = el('div', 'hotspot-layer');
    coords.forEach(c => {
      const hit = el('div', 'hit hit-' + c.kind);
      if (c.state) hit.classList.add(c.state);
      hit.dataset.id = c.id;
      hit.style.left = (c.x / 1200 * 100) + '%';
      hit.style.top = (c.y / 800 * 100) + '%';
      hit.style.width = (c.r * 2 / 1200 * 100) + '%';
      hit.style.height = (c.r * 2 / 800 * 100) + '%';
      hit.setAttribute('aria-label', c.label);
      hit.appendChild(el('div', 'lbl', c.label));
      layer.appendChild(hit);
    });
    // 事件委托在稳定的 layer 上，避免逐元素重复绑定
    layer.addEventListener('click', (e) => {
      const hit = e.target.closest('.hit');
      if (!hit) return;
      e.stopPropagation();
      const fn = handlers[hit.dataset.id];
      if (fn) fn();
    });
    frame.appendChild(layer);

    // 位置导航：‹  位置圆点  ›（锈湖式在房间内左右切换视角）
    const nav = el('div', 'pos-nav');
    const left = el('button', 'nav-btn nav-left', '‹');
    left.setAttribute('aria-label', '向左看');
    left.onclick = () => { game.movePos(-1); renderAll(); };
    const dots = el('div', 'pos-dots');
    r.positions.forEach((p, i) => {
      const d = el('button', 'pos-dot' + (i === game.currentPos ? ' active' : ''), p.name);
      d.onclick = () => { game.setPos(i); renderAll(); };
      dots.appendChild(d);
    });
    const right = el('button', 'nav-btn nav-right', '›');
    right.setAttribute('aria-label', '向右看');
    right.onclick = () => { game.movePos(1); renderAll(); };
    nav.appendChild(left); nav.appendChild(dots); nav.appendChild(right);
    scene.appendChild(nav);

    renderSolvedBar();
  }

  // 键盘左右切换视角（模态打开或答题输入时不响应）
  document.addEventListener('keydown', (e) => {
    if (!game || game.status !== 'playing') return;
    if (!$('modal').classList.contains('hidden')) return;
    if (e.key === 'ArrowLeft') { game.movePos(-1); renderAll(); e.preventDefault(); }
    else if (e.key === 'ArrowRight') { game.movePos(1); renderAll(); e.preventDefault(); }
  });

  // 窗口尺寸变化时重新适配画框（防抖）
  let resizeTimer = null;
  window.addEventListener('resize', () => {
    if (!game || game.status !== 'playing') return;
    if (!$('modal').classList.contains('hidden')) return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => renderAll(), 120);
  });

  function renderSolvedBar() {
    const r = game.room;
    const bar = $('solved-bar');
    const got = game.solvedDigits();
    let html = `<span class="hint-txt">出口密码（已解线索）：</span><div class="slots">`;
    got.forEach((d, i) => {
      html += `<div class="slot ${d === null ? '' : 'got'}">${d === null ? '?' : d}</div>`;
    });
    html += `</div><span class="hint-txt">${game.roomSolved() ? '✓ 全部解开，去出口门输入密码' : '还差 ' + got.filter(x => x === null).length + ' 位'}</span>`;
    bar.innerHTML = html;
  }

  // ---------------- 背包 ----------------
  function renderInventory() {
    const box = $('inv-slots');
    box.innerHTML = '';
    if (game.inventory.length === 0) {
      box.appendChild(el('div', 'inv-empty', '（空空如也，去房间里找找）'));
      return;
    }
    game.inventory.forEach(it => {
      const slot = el('div', 'inv-slot' + (game.selectedItem === it.id ? ' selected' : ''));
      slot.innerHTML = `${it.icon}<span class="tip">${it.name}</span>`;
      slot.onclick = () => openItemActions(it);
      box.appendChild(slot);
    });
  }

  // ---------------- 线索台模态 ----------------
  function openStation(s) {
    activeStationId = s.id;
    const disc = DISCIPLINES[s.discipline];
    const hintsShown = s.puzzle.hints.slice(0, s.hintsUsed);
    let hintHtml = '';
    hintsShown.forEach((h, i) => { hintHtml += `<div class="h">提示 ${i + 1}：${h}</div>`; });
    const hintDisabled = game.hintsLeft <= 0 || s.hintsUsed >= 3;
    openModal(`
      <h3>${disc.icon} ${s.label} <span style="font-size:13px;color:var(--muted)">（${disc.name} · 密码第 ${s.digitPos + 1} 位）</span></h3>
      <div class="prompt">${s.puzzle.prompt}</div>
      <div class="hints">${hintHtml}</div>
      <div class="row">
        <input id="ans-input" class="ans-input" type="text" inputmode="numeric" maxlength="1" placeholder="?" />
        <button class="btn btn-primary" id="btn-submit">提交</button>
        <button class="btn" id="btn-hint" ${hintDisabled ? 'disabled' : ''}>提示 (−1)</button>
      </div>
      <div class="feedback" id="ans-feedback"></div>
      <div class="close-row">
        <button class="btn btn-small" id="btn-close-station">关闭</button>
        <span style="color:var(--muted);font-size:12px">剩余提示：${game.hintsLeft}</span>
      </div>
    `);
    const input = $('ans-input');
    setTimeout(() => input && input.focus(), 50);
    $('btn-submit').onclick = submitAnswer;
    $('btn-close-station').onclick = () => { closeModal(); renderAll(); };
    $('btn-hint').onclick = () => {
      const res = game.useHint(s.id);
      if (!res.ok) { toast(res.msg); return; }
      openStation(game.room.stations.find(x => x.id === s.id)); // 重渲染
      toast(res.hint);
      renderHUD();
    };
    if (input) input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submitAnswer(); });
  }

  function submitAnswer() {
    const val = $('ans-input').value.trim();
    const fb = $('ans-feedback');
    const res = game.answerStation(activeStationId, val);
    if (!res.ok) { fb.textContent = res.msg; fb.className = 'feedback bad'; return; }
    if (res.correct) {
      fb.textContent = res.msg;
      fb.className = 'feedback ok';
      setTimeout(() => { closeModal(); renderAll(); toast(res.msg); }, 1100);
    } else {
      fb.textContent = res.msg;
      fb.className = 'feedback bad';
      $('ans-input').value = '';
      $('ans-input').focus();
    }
  }

  // ---------------- 出口键盘 ----------------
  function openKeypad() {
    const r = game.room;
    if (!game.roomSolved()) {
      toast('还有线索没解开，出口密码不完整。');
      return;
    }
    const entered = [];
    let pos = 0;
    const draw = () => {
      let disp = '';
      for (let i = 0; i < r.codeLen; i++) {
        disp += `<div class="cd ${entered[i] == null ? 'empty' : ''}">${entered[i] == null ? '_' : entered[i]}</div>`;
      }
      $('kp-display').innerHTML = disp;
    };
    openModal(`
      <h3>🚪 出口门 · 输入 ${r.codeLen} 位密码</h3>
      <div class="code-display" id="kp-display"></div>
      <div class="keypad" id="kp-pad"></div>
      <div class="feedback" id="kp-feedback"></div>
      <div class="close-row">
        <button class="btn btn-small" id="kp-close">关闭</button>
        <button class="btn btn-primary" id="kp-submit">确认</button>
      </div>
    `);
    const pad = $('kp-pad');
    [1, 2, 3, 4, 5, 6, 7, 8, 9].forEach(n => {
      const b = el('button', '', n);
      b.onclick = () => press(n);
      pad.appendChild(b);
    });
    const bClear = el('button', '', 'C'); bClear.onclick = () => { entered.length = 0; pos = 0; draw(); };
    pad.appendChild(bClear);
    const b0 = el('button', '', '0'); b0.onclick = () => press(0); pad.appendChild(b0);
    const bDel = el('button', '', '⌫'); bDel.onclick = () => { if (pos > 0) { pos--; entered[pos] = null; } draw(); };
    pad.appendChild(bDel);

    function press(n) {
      if (pos >= r.codeLen) return;
      entered[pos] = n; pos++; draw();
    }
    $('kp-close').onclick = closeModal;
    $('kp-submit').onclick = () => {
      if (entered.length < r.codeLen || entered.some(x => x == null)) {
        $('kp-feedback').textContent = `请输入完整的 ${r.codeLen} 位密码。`;
        $('kp-feedback').className = 'feedback bad';
        return;
      }
      const res = game.enterCode(entered);
      const fb = $('kp-feedback');
      if (res.ok && res.won) { closeModal(); renderResult(); return; }
      if (res.ok && res.next) { closeModal(); renderAll(); toast(res.msg); return; }
      fb.textContent = res.msg; fb.className = 'feedback bad';
    };
    draw();
  }

  // ---------------- 背包道具操作 ----------------
  function openItemActions(it) {
    openModal(`
      <h3>${it.icon} ${it.name}</h3>
      <div class="prompt">${it.desc}</div>
      <div class="row">
        <button class="btn btn-primary" id="it-combine">合成…</button>
        <button class="btn btn-small" id="it-close">关闭</button>
      </div>
    `);
    $('it-close').onclick = closeModal;
    $('it-combine').onclick = () => openCombinePicker(it);
  }

  function openCombinePicker(itemA) {
    const others = game.inventory.filter(i => i.id !== itemA.id);
    if (others.length === 0) { openModal(`<h3>合成</h3><div class="prompt">背包里没有别的道具可以组合。</div><div class="close-row"><button class="btn btn-small" onclick="EVAULT.UI.close()">关闭</button></div>`); return; }
    let list = '<div class="prompt">选择要与【' + itemA.name + '】组合的道具：</div><div class="row">';
    others.forEach(o => { list += `<button class="btn" data-id="${o.id}">${o.icon} ${o.name}</button>`; });
    list += '</div><div class="close-row"><button class="btn btn-small" id="cb-back">返回</button></div>';
    openModal(list);
    $('modal-card').querySelectorAll('button[data-id]').forEach(b => {
      b.onclick = () => {
        const res = game.tryCombine(itemA.id, b.dataset.id);
        closeModal();
        toast(res.msg);
        renderAll();
      };
    });
    $('cb-back').onclick = () => openItemActions(itemA);
  }

  function tryOpenContainer(c) {
    if (game.opened.has(c.id)) { toast('铁箱已经打开过了。'); return; }
    if (game.hasItem(c.keyId)) {
      if (confirm(`使用【${c.keyName}】打开${c.name}？`)) {
        const res = game.useOnContainer(c.keyId, c.id);
        toast(res.msg);
        renderAll();
      }
    } else {
      toast(`需要【${c.keyName}】才能打开。想办法合成吧。`);
    }
  }

  // ---------------- 菜单 / 帮助 / 结算 ----------------
  function openMenu() {
    openModal(`
      <h3>菜单</h3>
      <div class="row" style="flex-direction:column;align-items:stretch">
        <button class="btn" id="m-resume">继续游戏</button>
        <button class="btn" id="m-restart">重新开始（同一种子）</button>
        <button class="btn" id="m-share">复制种子分享</button>
        <button class="btn" id="m-help">游戏说明</button>
        <button class="btn" id="m-quit">返回主菜单</button>
      </div>
    `);
    $('m-resume').onclick = closeModal;
    $('m-restart').onclick = () => { closeModal(); global.EVAULT.Main.restart(); };
    $('m-share').onclick = () => {
      const txt = `我在玩 ESCAPE VAULT，种子：${game.seed}，来挑战同一间密室！`;
      copyText(txt);
    };
    $('m-help').onclick = openHelp;
    $('m-quit').onclick = () => { closeModal(); global.EVAULT.Main.toTitle(); };
  }

  function copyText(txt) {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(txt).then(() => toast('已复制到剪贴板')).catch(() => fallbackCopy(txt));
    } else fallbackCopy(txt);
  }
  function fallbackCopy(txt) {
    const ta = document.createElement('textarea'); ta.value = txt; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); toast('已复制到剪贴板'); } catch (e) { toast(txt); }
    document.body.removeChild(ta);
  }

  function openHelp() {
    openModal(`
      <h3>游戏说明</h3>
      <ul class="help-list">
        <li>每局随机生成 <b>10 个房间</b>，每房一个 <b>3 位出口密码</b>，需要在房间之间反复走动探索。</li>
        <li>每个房间分为 <b>5 个视角位置</b>，每次只见一处。用底部 <b>‹ › 按钮</b>或键盘 <b>← →</b> 左右环顾，线索、道具与出口门分散在不同位置。</li>
        <li>直接点击画面里发光的物件即可互动（线索台 / 铁箱 / 道具 / 出口门），悬停可看到名称。</li>
        <li>房间里有多个<b>线索台</b>（数学 / 逻辑 / 密码 / 科学 / 图形 / 文字），解出每题得到密码的一位。</li>
        <li>第 1 位线索被锁在<b>铁箱</b>里，需在不同位置拾取两件道具并<b>合成</b>出钥匙才能打开。</li>
        <li>点击背包里的道具可<b>查看 / 合成</b>；铁箱会提示需要什么钥匙。</li>
        <li>全部线索解开后，找到<b>出口门</b>输入密码进入下一房。</li>
        <li>每题有 <b>3 级提示</b>，每用一次消耗 1 点提示点（共 3 点）。</li>
        <li>限时 <b>60 分钟</b>，全部逃出即胜利；超时失败。</li>
        <li><b>同一种子 = 同一间密室</b>，可分享给朋友挑战。</li>
      </ul>
      <div class="close-row"><button class="btn btn-primary" id="h-close">明白了</button></div>
    `);
    $('h-close').onclick = closeModal;
  }

  function renderResult() {
    const win = game.status === 'won';
    const used = (game.endTime - game.startTime) / 1000;
    const m = (used / 60) | 0, s = Math.round(used % 60);
    let stats = `<div class="result-stats">
      用时：<b>${m} 分 ${s} 秒</b><br>
      提示使用：<b>${game.hintPoints - game.hintsLeft} / ${game.hintPoints}</b><br>
      种子：<b>${game.seed}</b>
    </div>`;
    if (!win) {
      let reveal = '<div class="answer-reveal">各房密码：';
      game.rooms.forEach(r => { reveal += `<div>${r.name}：${r.code.join(' ')}</div>`; });
      reveal += '</div>';
      stats += reveal;
    }
    openModal(`
      <h3>${win ? '🎉 逃脱成功！' : '⏰ 时间耗尽…'}</h3>
      ${win ? '<div class="prompt">你逃出了所有密室，恭喜！</div>' : '<div class="prompt">别灰心，换个种子或再来一次。</div>'}
      ${stats}
      <div class="close-row">
        <button class="btn" id="r-share">复制种子分享</button>
        <button class="btn btn-primary" id="r-again">再来一局</button>
        <button class="btn" id="r-menu">主菜单</button>
      </div>
    `);
    $('r-again').onclick = () => { closeModal(); global.EVAULT.Main.restart(); };
    $('r-menu').onclick = () => { closeModal(); global.EVAULT.Main.toTitle(); };
    $('r-share').onclick = () => copyText(win ? `我用 ${m}分${s}秒 逃出了 ESCAPE VAULT（种子 ${game.seed}），来挑战！` : `ESCAPE VAULT 种子：${game.seed}`);
  }

  function renderAll() {
    if (!game) return;
    if (game.status !== 'playing') { renderResult(); return; }
    renderHUD();
    renderRoom();
    renderInventory();
  }

  const UI = {
    bind(g) { game = g; },
    renderAll, renderHUD, renderRoom, renderInventory,
    showScreen, toast, openModal, closeModal,
    openMenu, openHelp,
    close() { closeModal(); }
  };
  global.EVAULT = global.EVAULT || {};
  global.EVAULT.UI = UI;
})(typeof window !== 'undefined' ? window : globalThis);
