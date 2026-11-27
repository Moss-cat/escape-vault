/* main.js — 入口：开场、标题页、游戏循环、持久化 */
(function (global) {
  'use strict';
  const { EscapeGame, newSeed, SceneArt } = global.EVAULT;
  const UI = global.EVAULT.UI;

  let game = null;
  let tickTimer = null;
  const LS_LAST = 'evaul_last_seed';

  function $(id) { return document.getElementById(id); }

  function startGame(seed) {
    seed = (seed || '').toUpperCase();
    if (!/^[A-Z0-9]{1,32}$/.test(seed)) { toast('种子只能含字母和数字'); return; }
    game = new EscapeGame(seed);
    UI.bind(game);
    try { localStorage.setItem(LS_LAST, seed); } catch (e) {}
    updateLastSeed();
    UI.showScreen('game');
    UI.renderAll();
    startTicker();
  }

  function startTicker() {
    stopTicker();
    tickTimer = setInterval(() => {
      const changed = game.tick();
      UI.renderHUD();
      if (game.status !== 'playing') { stopTicker(); UI.renderAll(); }
    }, 1000);
  }
  function stopTicker() { if (tickTimer) { clearInterval(tickTimer); tickTimer = null; } }

  function updateLastSeed() {
    let last = null;
    try { last = localStorage.getItem(LS_LAST); } catch (e) {}
    $('last-seed').textContent = last ? `上次种子：${last}  （点“输入种子”可重玩）` : '';
  }

  function toast(msg) { UI.toast(msg); }

  const Main = {
    restart() { if (game) startGame(game.seed); },
    toTitle() { stopTicker(); game = null; UI.bind(null); UI.closeModal(); UI.showScreen('title'); updateLastSeed(); }
  };
  global.EVAULT.Main = Main;

  function drawTitleArt() {
    const cv = $('title-canvas');
    if (!cv || !SceneArt) return;
    try {
      SceneArt.draw(cv, {
        theme: { name: '废弃教堂', desc: '', grad: 'linear-gradient(160deg,#1c1622,#0b0810)' },
        position: { name: '' },
        seed: 'TITLE', roomIndex: 0, posIndex: 0, doorHere: false
      });
    } catch (e) { /* 不阻断 */ }
  }

  function boot() {
    drawTitleArt();
    // 开场署名结束后显示标题
    setTimeout(() => { $('splash').style.display = 'none'; UI.showScreen('title'); updateLastSeed(); }, 2600);

    $('btn-new').onclick = () => startGame(newSeed(12));
    $('btn-seed').onclick = () => $('seed-box').classList.toggle('hidden');
    $('btn-seed-go').onclick = () => { const v = $('seed-input').value.trim(); if (v) startGame(v); };
    $('seed-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btn-seed-go').click(); });
    $('btn-help').onclick = () => UI.openHelp();
    $('btn-menu').onclick = () => UI.openMenu();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(typeof window !== 'undefined' ? window : globalThis);
