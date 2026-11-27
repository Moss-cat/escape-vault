/* game.js — 游戏状态机与操作
 * 持有运行时状态（当前房间、背包、已解、已开容器、提示点、倒计时），
 * 提供纯动作方法供 UI 调用。所有判定集中在此，UI 只负责渲染与输入。
 */
(function (global) {
  'use strict';
  const { generateGame } = global.EVAULT;

  class EscapeGame {
    constructor(seed) {
      this.reset(seed);
    }
    reset(seed) {
      const g = generateGame(seed);
      Object.assign(this, g);
      this.currentRoom = 0;
      this.currentPos = 0;            // 当前房间内的视角位置（锈湖式切换）
      this.inventory = [];            // 持有道具对象
      this.solved = new Set();        // 已解 station id
      this.opened = new Set();        // 已开容器 id
      this.hintsLeft = g.hintPoints;
      this.timeLeft = g.timeLimit;
      this.status = 'playing';
      this.selectedItem = null;       // 选中待使用的道具 id
      this.startTime = Date.now();
      this.endTime = null;
    }
    get room() { return this.rooms[this.currentRoom]; }
    get position() { return this.room.positions[this.currentPos]; }
    // 在房间内的不同视角位置间切换（循环）
    movePos(dir) {
      const n = this.room.posCount;
      this.currentPos = (((this.currentPos + dir) % n) + n) % n;
    }
    setPos(i) {
      const n = this.room.posCount;
      this.currentPos = (((i | 0) % n) + n) % n;
    }

    // ---- 时间 ----
    tick() {
      if (this.status !== 'playing') return false;
      this.timeLeft -= 1;
      if (this.timeLeft <= 0) {
        this.timeLeft = 0;
        this.status = 'lost';
        this.endTime = Date.now();
        return true; // 状态变化
      }
      return false;
    }
    elapsed() { return Math.round((Date.now() - this.startTime) / 1000); }

    // ---- 道具 ----
    hasItem(id) { return this.inventory.some(i => i.id === id); }
    pickItem(itemId) {
      const r = this.room;
      const idx = r.items.findIndex(i => i.id === itemId);
      if (idx < 0) return false;
      const item = r.items.splice(idx, 1)[0];
      this.inventory.push(item);
      this.selectedItem = null;
      return true;
    }
    selectItem(itemId) {
      if (!this.hasItem(itemId)) return false;
      this.selectedItem = (this.selectedItem === itemId) ? null : itemId;
      return true;
    }
    // 合成：当前房间的 recipe.a + recipe.b → result
    tryCombine(idA, idB) {
      const r = this.room;
      const a = r.recipeDef.a.name, b = r.recipeDef.b.name;
      const itemA = this.inventory.find(i => i.id === idA);
      const itemB = this.inventory.find(i => i.id === idB);
      if (!itemA || !itemB) return { ok: false, msg: '道具不存在。' };
      const names = [itemA.name, itemB.name].sort().join('|');
      const need = [a, b].sort().join('|');
      if (names !== need) return { ok: false, msg: '这两样东西似乎没法组合。' };
      // 移除两个组件，加入结果
      this.inventory = this.inventory.filter(i => i.id !== idA && i.id !== idB);
      this.inventory.push(r.resultItem);
      this.selectedItem = null;
      return { ok: true, result: r.resultItem, msg: `合成成功：获得【${r.resultItem.name}】！` };
    }
    examine(itemId) {
      const it = this.inventory.find(i => i.id === itemId);
      return it ? it.desc : null;
    }

    // ---- 容器 ----
    containerAccessible(c) { return this.opened.has(c.id); }
    stationAccessible(s) {
      if (!s.gatedBy) return true;
      return this.opened.has(s.gatedBy);
    }
    useOnContainer(itemId, containerId) {
      const r = this.room;
      const c = r.containers.find(x => x.id === containerId);
      if (!c) return { ok: false, msg: '没有这个容器。' };
      if (this.opened.has(c.id)) return { ok: false, msg: '已经打开过了。' };
      if (itemId !== c.keyId) return { ok: false, msg: `需要【${c.keyName}】才能打开。` };
      this.opened.add(c.id);
      // 消耗钥匙
      this.inventory = this.inventory.filter(i => i.id !== itemId);
      this.selectedItem = null;
      return { ok: true, msg: `咔哒一声，${c.name}打开了！里面藏着一条线索。` };
    }

    // ---- 答题 ----
    answerStation(stationId, digit) {
      const r = this.room;
      const s = r.stations.find(x => x.id === stationId);
      if (!s) return { ok: false, msg: '没有这个线索台。' };
      if (this.solved.has(stationId)) return { ok: false, msg: '已经解过了。' };
      if (!this.stationAccessible(s)) return { ok: false, msg: '这条线索还被锁着，需要先打开容器。' };
      const d = Number(digit);
      if (!Number.isFinite(d)) return { ok: false, msg: '请输入数字。' };
      if (d === s.answer) {
        this.solved.add(stationId);
        return { ok: true, correct: true, msg: `正确！密码第 ${s.digitPos + 1} 位 = ${d}` };
      }
      return { ok: true, correct: false, msg: '不对，再想想。' };
    }
    roomSolved() {
      const r = this.room;
      return r.stations.every(s => this.solved.has(s.id));
    }
    allSolvedInRoom() { return this.roomSolved(); }
    solvedDigits() {
      const r = this.room;
      return r.code.map((_, i) => {
        const s = r.stations[i];
        return this.solved.has(s.id) ? s.answer : null;
      });
    }
    // 输入出口密码
    enterCode(digits) {
      const r = this.room;
      if (!this.roomSolved()) {
        return { ok: false, msg: '还有线索没解开，出口密码不完整。' };
      }
      const arr = digits.map(Number);
      if (arr.length !== r.codeLen || arr.some(n => !Number.isFinite(n))) {
        return { ok: false, msg: `请输入 ${r.codeLen} 位数字。` };
      }
      const match = arr.every((n, i) => n === r.code[i]);
      if (!match) return { ok: false, msg: '密码错误，门锁纹丝不动。' };
      // 正确 → 进入下一房间
      if (this.currentRoom >= this.roomCount - 1) {
        this.status = 'won';
        this.endTime = Date.now();
        return { ok: true, won: true, msg: '逃脱成功！' };
      }
      this.currentRoom += 1;
      this.currentPos = 0;
      this.selectedItem = null;
      return { ok: true, next: true, msg: `门开了，进入「${this.room.name}」。` };
    }

    // ---- 提示 ----
    useHint(stationId) {
      const r = this.room;
      const s = r.stations.find(x => x.id === stationId);
      if (!s) return { ok: false, msg: '没有这个线索台。' };
      if (this.solved.has(stationId)) return { ok: false, msg: '已经解出来了。' };
      if (this.hintsLeft <= 0) return { ok: false, msg: '提示点已用完。' };
      if (s.hintsUsed >= 3) return { ok: false, msg: '这题已经没有更多提示了。' };
      s.hintsUsed += 1;
      this.hintsLeft -= 1;
      return { ok: true, hint: s.puzzle.hints[s.hintsUsed - 1], left: this.hintsLeft };
    }
  }

  const ns = { EscapeGame };
  global.EVAULT = global.EVAULT || {};
  Object.assign(global.EVAULT, ns);
  if (typeof module !== 'undefined' && module.exports) module.exports = ns;
})(typeof window !== 'undefined' ? window : globalThis);
