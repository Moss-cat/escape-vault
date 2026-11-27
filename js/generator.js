/* generator.js — 由种子生成整局密室逃脱
 * 产出结构（纯数据，不含运行时状态）：
 *   { seed, rooms:[Room], roomCount, timeLimit, hintPoints }
 * Room = { index, name, theme, desc, codeLen, code:[digits],
 *          stations:[Station], items:[Item], containers:[Container], recipe }
 * 可解性：每房第 0 位线索锁在容器里，容器钥匙由 2 个道具合成得到；
 *         其余线索台可直接交互；全部解出后在出口键盘输入 code 即可通过。
 */
(function (global) {
  'use strict';
  const { RNG } = global.EVAULT;
  const { DISCIPLINES, genFromDiscipline } = global.EVAULT;

  // 房间主题
  const THEMES = [
    { name: '废弃实验室', desc: '破碎的试管与闪烁的仪器，空气中飘着刺鼻气味。', grad: 'linear-gradient(160deg,#1a2b2b,#0d1b1e)' },
    { name: '尘封档案室', desc: '成排的铁皮柜夹着泛黄卷宗，灯泡忽明忽暗。', grad: 'linear-gradient(160deg,#2a1f1a,#14100d)' },
    { name: '地下机房', desc: '嗡嗡作响的服务器吐出热风，指示灯在黑暗中跳动。', grad: 'linear-gradient(160deg,#101a2b,#0a0f1a)' },
    { name: '旧仓库', desc: '木箱与铁桶堆叠成迷宫，唯一的光来自高窗。', grad: 'linear-gradient(160deg,#1f2418,#10130c)' },
    { name: '天文台', desc: '穹顶裂开一道缝，星光洒在停滞的望远镜上。', grad: 'linear-gradient(160deg,#0f1228,#06070f)' },
    { name: '图书馆', desc: '高耸的书架顶到天花板，书页在穿堂风中翻动。', grad: 'linear-gradient(160deg,#1f1826,#100c16)' },
    { name: '手术室', desc: '不锈钢台泛着冷光，无影灯还剩下最后一只亮着。', grad: 'linear-gradient(160deg,#1c2326,#0c1012)' },
    { name: '地铁控制室', desc: '满墙的线路与调度屏，时刻表停在一个奇怪的时刻。', grad: 'linear-gradient(160deg,#14202b,#0a121a)' },
    { name: '废弃教堂', desc: '彩窗碎裂，圣坛上积着厚厚的灰，管风琴沉默不语。', grad: 'linear-gradient(160deg,#1c1622,#0b0810)' },
    { name: '井底泵房', desc: '潮湿的石壁渗着水，水泵的残骸在暗处锈蚀。', grad: 'linear-gradient(160deg,#132024,#080f12)' },
    { name: '玩偶工坊', desc: '半成品的玩偶睁着空眼，裁缝台上散落着断线与纽扣。', grad: 'linear-gradient(160deg,#241620,#0f080c)' },
    { name: '停尸间', desc: '冷藏柜嗡嗡作响，标签牌在风中轻轻晃动。', grad: 'linear-gradient(160deg,#162024,#080c0e)' }
  ];

  // 房间内的视角位置（环顾一圈：每个视角一幅画，热点物件直接画在画里可点击）
  // art 决定场景构图：window 高窗光柱 / lamp 落地灯 / shelves 墙面架 / tapestry 挂毯 / dark 暗角
  const POSITIONS = [
    { name: '北壁', subtitle: '冷光自高处的裂缝漏下，尘埃在光柱里游动。', grad: 'linear-gradient(180deg,#2e2418 0%,#191209 55%,#0b0805 100%)', art: 'window' },
    { name: '东墙', subtitle: '墙面嵌着老旧的置物架，影子拉得很长。', grad: 'linear-gradient(170deg,#2a2014 0%,#16110a 60%,#0a0704 100%)', art: 'shelves' },
    { name: '隅角', subtitle: '家具的轮廓沉在暗处，像有什么伏在那里。', grad: 'radial-gradient(circle at 32% 30%,#3c2b18 0%,#16110a 66%,#080604 100%)', art: 'lamp' },
    { name: '南墙', subtitle: '褪色的挂毯垂在墙上，图案在昏暗里模糊不清。', grad: 'linear-gradient(160deg,#281e13 0%,#141008 70%,#0a0704 100%)', art: 'tapestry' },
    { name: '西墙', subtitle: '这里最暗，只有墙角堆着杂物，呼吸声都听得见。', grad: 'linear-gradient(200deg,#1c1610 0%,#0e0a06 70%,#060403 100%)', art: 'dark' }
  ];

  // 各学科对应的线索台外观
  const STATION_LABEL = {
    math: '写满公式的白板', logic: '逻辑谜题终端', crypto: '老式密码机',
    science: '实验仪器', pattern: '图案画板', word: '古籍残页'
  };

  // 合成配方（每房随机选一条）
  const RECIPES = [
    { a: { name: '齿轮', icon: '⚙️' }, b: { name: '金属棒', icon: '🔩' }, result: { name: '黄铜钥匙', icon: '🗝️' } },
    { a: { name: '铜线', icon: '🧵' }, b: { name: '磁铁', icon: '🧲' }, result: { name: '电磁铁', icon: '🔌' } },
    { a: { name: '玻璃片', icon: '🔷' }, b: { name: '木框', icon: '🖼️' }, result: { name: '聚光透镜', icon: '🔍' } },
    { a: { name: '弹簧', icon: '🌀' }, b: { name: '螺丝', icon: '🔩' }, result: { name: '发条机关', icon: '⚙️' } },
    { a: { name: '电池', icon: '🔋' }, b: { name: '导线', icon: '⚡' }, result: { name: '电击器', icon: '✦' } },
    { a: { name: '密码碎片A', icon: '▰' }, b: { name: '密码碎片B', icon: '▱' }, result: { name: '完整密码片', icon: '▦' } }
  ];

  // 氛围道具（纯干扰/叙事，不影响解谜）
  const FLAVOR = [
    { name: '旧报纸', icon: '📰', text: '头条被红笔圈出：「本市连发密室失踪案，警方暂无头绪」。' },
    { name: '泛黄照片', icon: '📷', text: '照片上是一群人在这个建筑前的合影，背面写着「我们一定会逃出去」。' },
    { name: '便签纸条', icon: '📝', text: '字迹潦草：「别相信第 7 号柜子……」后面被撕掉了。' },
    { name: '坏掉的怀表', icon: '⌚', text: '指针停在 3:33，表盖内侧刻着一个看不懂的符号。' },
    { name: '空玻璃瓶', icon: '🧪', text: '瓶底残留一点发光的液体，标签已被腐蚀。' },
    { name: '半截蜡烛', icon: '🕯️', text: '蜡油滴成奇怪的形状，像是某种记号。' },
    { name: '生锈硬币', icon: '🪙', text: '硬币年份模糊不清，两面都是同一个头像。' },
    { name: '神秘信封', icon: '✉️', text: '信封里空无一物，封口的火漆印着一只睁开的眼睛。' },
    { name: '发霉的面包', icon: '🍞', text: '不知道放了多久，硬得像块石头。' },
    { name: '旧钥匙', icon: '🗝️', text: '一把锈死的钥匙，试过所有锁都打不开。' }
  ];

  function makeItem(id, kind, def) {
    return { id, kind, name: def.name, icon: def.icon, desc: def.text || '一件可以拾取的物品。' };
  }

  function generateRoom(rng, index, usedThemes) {
    // 选一个没用过的主题
    let theme;
    const avail = THEMES.filter(t => usedThemes.indexOf(t.name) < 0);
    theme = rng.pick(avail.length ? avail : THEMES);
    usedThemes.push(theme.name);

    const codeLen = 3; // 每房 3 位密码
    // 选 codeLen 个不同学科
    const disciplines = rng.shuffle(['math', 'logic', 'crypto', 'science', 'pattern', 'word']).slice(0, codeLen);

    const stations = disciplines.map((d, i) => {
      const puz = genFromDiscipline(rng, d);
      return {
        id: `r${index}s${i}`,
        digitPos: i,
        discipline: d,
        label: STATION_LABEL[d],
        puzzle: puz,
        answer: puz.digit, // 该位密码数字
        gatedBy: i === 0 ? `r${index}c0` : null, // 第 0 位锁在容器里
        solved: false,
        hintsUsed: 0,
        pos: 0
      };
    });

    const code = stations.map(s => s.answer);

    // 合成配方
    const recipe = rng.pick(RECIPES);
    const itemA = makeItem(`r${index}iA`, 'component', recipe.a);
    const itemB = makeItem(`r${index}iB`, 'component', recipe.b);
    const result = makeItem(`r${index}iR`, 'key', recipe.result);

    // 1~2 个氛围道具
    const flavorCount = rng.int(1, 2);
    const flavors = rng.sample(FLAVOR, flavorCount).map((f, i) => makeItem(`r${index}if${i}`, 'flavor', f));

    const items = [itemA, itemB, ...flavors];

    const container = {
      id: `r${index}c0`,
      name: '上锁的铁箱',
      icon: '🧰',
      locked: true,
      keyId: result.id,
      keyName: result.name,
      revealsStation: stations[0].id,
      opened: false,
      pos: 0
    };

    // —— 位置分配（环顾式探索：热点分散在房间不同视角，玩家左右切换查看）——
    const posCount = POSITIONS.length;
    // 3 个线索台从所有视角里随机选 3 个不重复的，保证分散在不同画面
    const stationOrder = rng.shuffle(Array.from({ length: posCount }, (_, i) => i)).slice(0, 3);
    stations.forEach((s, i) => { s.pos = stationOrder[i]; });
    // 铁箱与被它锁住的第 0 位线索台同处一个位置，开箱即可看见线索
    container.pos = stations[0].pos;
    // 出口门放在一个随机位置
    const doorPos = rng.int(0, posCount - 1);
    // 两个配方组件强制分置不同位置，迫使玩家在房间里走动寻找
    items[0].pos = rng.int(0, posCount - 1);
    items[1].pos = (items[0].pos + 1) % posCount;
    // 氛围道具随机散落各处
    for (let i = 2; i < items.length; i++) items[i].pos = rng.int(0, posCount - 1);

    return {
      index,
      name: theme.name,
      desc: theme.desc,
      grad: theme.grad,
      codeLen,
      code,
      stations,
      items,            // 房间里可拾取的（不含 result，result 靠合成获得）
      resultItem: result,
      containers: [container],
      recipeDef: recipe,
      posCount,
      doorPos,
      positions: POSITIONS.slice()
    };
  }

  function generateGame(seed) {
    const rng = new RNG(seed);
    const roomCount = 10;
    const usedThemes = [];
    const rooms = [];
    for (let i = 0; i < roomCount; i++) rooms.push(generateRoom(rng, i, usedThemes));
    return {
      seed,
      rooms,
      roomCount,
      timeLimit: 60 * 60, // 60 分钟（10 个房间，需反复走动探索）
      hintPoints: 3
    };
  }

  // 不变量校验（测试用，也可在浏览器控制台调用）
  function verifyGame(g) {
    const errs = [];
    const ids = new Set();
    if (!g || !g.rooms || g.rooms.length === 0) errs.push('无房间');
    g.rooms.forEach((r, ri) => {
      if (r.code.length !== r.codeLen) errs.push(`房间${ri} code长度不符`);
      if (r.stations.length !== r.codeLen) errs.push(`房间${ri} stations数量不符`);
      r.stations.forEach((s, si) => {
        if (ids.has(s.id)) errs.push(`重复 station id ${s.id}`);
        ids.add(s.id);
        if (s.answer !== r.code[si]) errs.push(`房间${ri} station${si} 答案与 code 不符`);
        if (!s.puzzle || typeof s.puzzle.digit !== 'number') errs.push(`房间${ri} station${si} 缺 puzzle`);
        if (s.digitPos !== si) errs.push(`房间${ri} station${si} digitPos 错位`);
        if (typeof s.pos !== 'number' || s.pos < 0 || s.pos >= r.posCount) errs.push(`房间${ri} station${si} pos 越界`);
      });
      if (r.stations[0].gatedBy !== r.containers[0].id) errs.push(`房间${ri} 第0位未锁在容器`);
      if (r.containers[0].keyId !== r.resultItem.id) errs.push(`房间${ri} 容器钥匙不符`);
      if (r.containers[0].revealsStation !== r.stations[0].id) errs.push(`房间${ri} 容器未指向 station0`);
      // —— 位置系统不变量 ——
      if (!r.positions || r.positions.length !== r.posCount) errs.push(`房间${ri} positions 缺失`);
      if (new Set(r.stations.map(s => s.pos)).size !== r.stations.length) errs.push(`房间${ri} 线索台位置重复`);
      if (r.containers[0].pos !== r.stations[0].pos) errs.push(`房间${ri} 容器与 station0 位置不一致`);
      if (typeof r.doorPos !== 'number' || r.doorPos < 0 || r.doorPos >= r.posCount) errs.push(`房间${ri} doorPos 越界`);
      if (r.items[0].pos === r.items[1].pos) errs.push(`房间${ri} 配方组件同位置`);
      r.items.forEach((it, ii) => {
        if (typeof it.pos !== 'number' || it.pos < 0 || it.pos >= r.posCount) errs.push(`房间${ri} item${ii} pos 越界`);
      });
      const names = r.items.map(i => i.name);
      if (new Set(names).size !== names.length) errs.push(`房间${ri} 道具重名`);
      // 配方两组件必须在 items 里
      const aName = r.recipeDef.a.name, bName = r.recipeDef.b.name;
      if (names.indexOf(aName) < 0 || names.indexOf(bName) < 0) errs.push(`房间${ri} 配方组件缺失`);
      if (aName === bName) errs.push(`房间${ri} 配方组件同名`);
    });
    return errs;
  }

  const ns = { generateGame, verifyGame, THEMES };
  global.EVAULT = global.EVAULT || {};
  Object.assign(global.EVAULT, ns);
  if (typeof module !== 'undefined' && module.exports) module.exports = ns;
})(typeof window !== 'undefined' ? window : globalThis);
