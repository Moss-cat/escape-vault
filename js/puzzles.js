/* puzzles.js — 跨学科谜题生成池
 * 每个生成器 (rng) => { discipline, prompt, answer, digit, hints:[h1,h2,h3] }
 *  - prompt: 展示给玩家的 HTML 题干
 *  - answer: 题目的原始整数解
 *  - digit:  该题对应的密码数字 = answer 对 10 取模（保证 0–9）
 *  - hints:  3 级渐进提示，玩家每花 1 点提示点解锁下一级
 * 全部生成器必须保证：同 rng 状态 → 唯一确定的 answer，且玩家可推出。
 */
(function (global) {
  'use strict';

  const mk = (discipline, prompt, answer, hints) => ({
    discipline,
    prompt,
    answer: answer | 0,
    digit: ((answer % 10) + 10) % 10,
    hints: hints.slice(0, 3)
  });

  // ---------- 数学 ----------
  const math = {
    linear(rng) {
      const a = rng.int(2, 9), b = rng.int(1, 9), x = rng.int(1, 9);
      const c = a * x + b;
      return mk('math',
        `解方程：<b>${a}·x + ${b} = ${c}</b>，求 x 的值。`,
        x,
        [`移项得 ${a}·x = ${c} − ${b}`, `即 ${a}·x = ${c - b}`, `x = ${x}`]);
    },
    powerLast(rng) {
      const b = rng.int(2, 9);
      const cycles = { 2: [2, 4, 8, 6], 3: [3, 9, 7, 1], 4: [4, 6], 5: [5], 6: [6], 7: [7, 9, 3, 1], 8: [8, 4, 2, 6], 9: [9, 1] };
      const cyc = cycles[b];
      const e = rng.int(2, 15);
      const ans = cyc[(e - 1) % cyc.length];
      return mk('math',
        `求 <b>${b}<sup>${e}</sup></b> 的个位数字。`,
        ans,
        [`${b} 的幂个位按 ${cyc.join('→')} 循环`, `周期为 ${cyc.length}，第 ${e} 个对应索引 ${(e - 1) % cyc.length}`, `个位 = ${ans}`]);
    },
    product(rng) {
      const a = rng.int(12, 19), b = rng.int(3, 9);
      const ans = a * b;
      return mk('math',
        `计算 <b>${a} × ${b}</b>，取结果的个位数字。`,
        ans,
        [`${a} × ${b} = ${ans}`, `只看个位：${a % 10} × ${b} = ${(a % 10) * b}`, `个位 = ${ans % 10}`]);
    },
    baseConv(rng) {
      const n = rng.int(11, 31);
      const bin = n.toString(2);
      const bits = [...bin].map((c, i) => c === '1' ? (1 << (bin.length - 1 - i)) : 0).filter(v => v > 0);
      return mk('math',
        `二进制数 <b>${bin}</b> 转成十进制，取结果的个位数字。`,
        n,
        [`从右往左各位权重为 1, 2, 4, 8, 16…`, `${bin} = ${bits.join(' + ')}`, `结果 = ${n}，个位 = ${n % 10}`]);
    },
    digitSum(rng) {
      const a = rng.int(100, 999);
      const sum = String(a).split('').reduce((s, c) => s + (+c), 0);
      return mk('math',
        `三位数 <b>${a}</b> 的各位数字之和的个位是？`,
        sum,
        [`各位数字：${String(a).split('').join(' + ')}`, `和 = ${sum}`, `个位 = ${sum % 10}`]);
    },
    arithmetic(rng) {
      const start = rng.int(1, 6), d = rng.int(2, 9);
      const terms = [start, start + d, start + 2 * d, start + 3 * d];
      const next = start + 4 * d;
      return mk('math',
        `找规律填数：<b>${terms.join(', ')}, ?</b>，问号数的个位是？`,
        next,
        [`这是公差为 ${d} 的等差数列`, `后一项 = 前一项 + ${d}`, `? = ${next}，个位 = ${next % 10}`]);
    },
    geometric(rng) {
      const a = rng.int(1, 3), r = rng.int(2, 4);
      const terms = [a, a * r, a * r * r, a * r * r * r];
      const next = a * r * r * r * r;
      return mk('math',
        `等比数列：<b>${terms.join(', ')}, ?</b>，问号数的个位是？`,
        next,
        [`公比为 ${r}，后一项 = 前一项 × ${r}`, `前 4 项为 ${terms.join(', ')}`, `? = ${next}，个位 = ${next % 10}`]);
    },
    clockAngle(rng) {
      // 时针每小时 30°；问某整点时刻时针与分针夹角（较小角）
      const h = rng.int(1, 11);
      const angle = Math.min(h * 30, 360 - h * 30);
      return mk('math',
        `时钟指向 <b>${h} 点整</b>，时针与分针的较小夹角是多少度？取个位。`,
        angle,
        [`整点时分针指向 12`, `时针与 12 点方向夹角 = ${h} × 30° = ${h * 30}°`, `较小角 = ${angle}°，个位 = ${angle % 10}`]);
    }
  };

  // ---------- 逻辑 ----------
  const logic = {
    truthTeller(rng) {
      // 模板：A:B说谎，B:C说谎，C:A和B都说谎 → 只有 B 说真话
      const pool = rng.shuffle(['甲', '乙', '丙', '丁']).slice(0, 3);
      const [A, B, C] = pool;
      const stmts = [
        `${A}：「${B}在说谎。」`,
        `${B}：「${C}在说谎。」`,
        `${C}：「${A}和${B}都在说谎。」`
      ];
      const ans = 2; // 第 2 人（B）
      return mk('logic',
        `三人各说一句，已知<b>只有一人说真话</b>：<br>${stmts.join('<br>')}<br>说真话的是第几人（按上面出现顺序 1/2/3）？`,
        ans,
        [`假设${A}真 → ${B}假 → ${C}真 → 出现两个真话，矛盾`, `假设${B}真 → ${A}假✓、${C}假✓，自洽`, `只有 ${B} 说真话，即第 ${ans} 人`]);
    },
    ranking(rng) {
      const people = ['甲', '乙', '丙'];
      const order = rng.shuffle(people); // 从高到矮
      const comps = [];
      for (let i = 0; i < order.length - 1; i++) comps.push(`${order[i]} 比 ${order[i + 1]} 高`);
      const shortest = order[order.length - 1];
      const ans = people.indexOf(shortest) + 1;
      const shuffled = rng.shuffle(comps);
      return mk('logic',
        `已知：<b>${shuffled.join('；')}</b>。<br>三人中<b>最矮</b>的是第几人（1=甲, 2=乙, 3=丙）？`,
        ans,
        [`由条件可排出从高到矮：${order.join(' > ')}`, `最矮的是 ${shortest}`, `${shortest} 是第 ${ans} 人`]);
    },
    twoDigit(rng) {
      const u = rng.int(1, 6), d = rng.int(1, 3);
      const t = u + d, s = t + u;
      return mk('logic',
        `一个两位数，十位比个位大 ${d}，十位与个位数字之和为 ${s}。求它的<b>个位</b>数字。`,
        u,
        [`设个位为 x，则十位 = x + ${d}`, `x + (x + ${d}) = ${s} → 2x = ${s - d}`, `x = ${u}`]);
    },
    age(rng) {
      // 年龄差固定 = (m−1)·x，必须整除，先定 m 和整数 x 再反推 diff
      const m = rng.int(2, 4);                 // N 年后父是子的 m 倍
      const xMin = Math.ceil(20 / (m - 1));
      const xMax = Math.floor(30 / (m - 1));
      const x = rng.int(xMin, xMax);           // N 年后儿子的岁数（整数）
      const diff = x * (m - 1);                // 年龄差，落在 20~30
      const years = rng.int(1, Math.min(6, x - 2)); // 保证今年儿子 ≥ 2 岁
      const childNow = x - years;
      return mk('logic',
        `父子年龄差 ${diff} 岁。<b>${years} 年后</b>父亲年龄恰好是儿子的 ${m} 倍。求儿子<b>今年</b>的岁数（取个位）。`,
        childNow,
        [`${years} 年后年龄差仍是 ${diff}，且父 = ${m} × 子`, `设 ${years} 年后儿子 x 岁：(${m}−1)·x = ${diff} → x = ${x}`, `儿子今年 = ${x} − ${years} = ${childNow}，个位 = ${childNow % 10}`]);
    }
  };

  // ---------- 密码 ----------
  const crypto = {
    caesar(rng) {
      const words = ['HELLO', 'WORLD', 'CRYPTO', 'SECRET', 'PUZZLE', 'ESCAPE', 'VICTOR', 'GARDEN'];
      const w = rng.pick(words);
      const shift = rng.int(1, 25);
      const enc = [...w].map(c => String.fromCharCode((c.charCodeAt(0) - 65 + shift) % 26 + 65)).join('');
      const val = [...w].reduce((s, c) => s + (c.charCodeAt(0) - 64), 0);
      return mk('crypto',
        `凯撒密码：密文 <b>${enc}</b>，已知位移量为 <b>${shift}</b>（向前移 ${shift} 位还原）。求还原后原单词各字母序号之和（A=1…Z=26）的个位。`,
        val,
        [`把每个字母往回移 ${shift} 位还原`, `还原后是 ${w}`, `序号和 = ${[...w].map(c => c.charCodeAt(0) - 64).join('+')} = ${val}，个位 = ${val % 10}`]);
    },
    morse(rng) {
      const MORSE = { 0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-', 5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.' };
      const d = rng.int(0, 9);
      return mk('crypto',
        `摩尔斯电码 <b>${MORSE[d]}</b> 表示哪个数字（0–9）？`,
        d,
        [`点 = 短音，划 = 长音`, `数字 0–9 的摩斯码：0----- 1.---- 2..--- 3...-- 4....- 5..... 6-.... 7--... 8---.. 9----.`, `该码对应数字 ${d}`]);
    },
    ascii(rng) {
      const letter = String.fromCharCode(rng.int(65, 90));
      const pos = letter.charCodeAt(0) - 64; // A=1
      const k = rng.int(1, 9);
      const ans = pos + k;
      return mk('crypto',
        `字母表中 <b>'${letter}'</b> 排第 ${pos} 位（A=1, B=2…）。求第 ${pos} 位再加上 ${k} 后的个位数字。`,
        ans,
        [`'${letter}' 的序号 = ${pos}`, `${pos} + ${k} = ${ans}`, `个位 = ${ans % 10}`]);
    },
    keyboard(rng) {
      // QWERTY 顶行字母位移
      const row = 'QWERTYUIOP';
      const i = rng.int(0, row.length - 2);
      const src = row[i], dst = row[i + 1];
      const ans = dst.charCodeAt(0) - 64;
      return mk('crypto',
        `在 QWERTY 键盘上，字母 <b>'${src}'</b> 向<b>右</b>移动一格得到的字母，在字母表中排第几位（A=1）？取个位。`,
        ans,
        [`顶行字母：${row.split('').join(' ')}`, `'${src}' 右边一格是 '${dst}'`, `'${dst}' 是第 ${ans} 位，个位 = ${ans % 10}`]);
    }
  };

  // ---------- 科学 ----------
  const science = {
    element(rng) {
      const ELEM = [['H', 1], ['He', 2], ['Li', 3], ['Be', 4], ['B', 5], ['C', 6], ['N', 7], ['O', 8], ['F', 9], ['Ne', 10],
      ['Na', 11], ['Mg', 12], ['Al', 13], ['Si', 14], ['P', 15], ['S', 16], ['Cl', 17], ['Ar', 18], ['K', 19], ['Ca', 20],
      ['Fe', 26], ['Cu', 29], ['Zn', 30], ['Ag', 47], ['Au', 79]];
      const [sym, z] = rng.pick(ELEM);
      const ask = rng.pick(['十位', '个位']);
      const ans = ask === '个位' ? z % 10 : Math.floor(z / 10);
      return mk('science',
        `元素周期表中，元素 <b>${sym}</b> 的原子序数取其<b>${ask}</b>数字。`,
        ans,
        [`${sym} 的原子序数 = ${z}`, `${z} 的${ask} = ${ans}`, `答案 = ${ans}`]);
    },
    freeFall(rng) {
      const t = rng.int(1, 9);
      const d = 5 * t * t; // 0.5*10*t^2
      return mk('science',
        `物体从静止开始自由下落 <b>${t}</b> 秒（g 取 10 m/s²），下落距离（米）的个位是？`,
        d,
        [`自由落体位移 s = ½ g t²`, `s = ½ × 10 × ${t}² = ${d} 米`, `个位 = ${d % 10}`]);
    },
    molecule(rng) {
      const MOLS = [['H₂O', 18], ['CO₂', 44], ['O₂', 32], ['N₂', 28], ['CH₄', 16], ['HCl', 36], ['NH₃', 17], ['SO₂', 64]];
      const [formula, m] = rng.pick(MOLS);
      return mk('science',
        `求 <b>${formula}</b> 的相对分子质量的个位数字（H=1, C=12, N=14, O=16, S=32, Cl=35.5 按 35 计）。`,
        m,
        [`${formula} 的相对分子质量 = ${m}`, `计算：${formula} → ${m}`, `个位 = ${m % 10}`]);
    },
    resistor(rng) {
      const COLORS = [['黑', 0], ['棕', 1], ['红', 2], ['橙', 3], ['黄', 4], ['绿', 5], ['蓝', 6], ['紫', 7], ['灰', 8], ['白', 9]];
      const [c1, d1] = rng.pick(COLORS);
      const [c2] = rng.pick(COLORS);
      return mk('science',
        `电阻色环：第一环 <b>${c1}</b>、第二环 ${c2}。第一环代表的数字是？`,
        d1,
        [`色环对应数字：黑0 棕1 红2 橙3 黄4 绿5 蓝6 紫7 灰8 白9`, `${c1} 对应数字 ${d1}`, `答案 = ${d1}`]);
    },
    density(rng) {
      // ρ = m/V，m、V 给定，求 ρ 的整数部分个位
      const V = rng.int(2, 9);
      const rhoInt = rng.int(1, 9);
      const m = rhoInt * V + rng.int(0, V - 1); // 保证商整数部分 = rhoInt
      return mk('science',
        `某物体质量 <b>${m} g</b>、体积 <b>${V} cm³</b>，其密度（g/cm³）取整数部分的个位是？`,
        rhoInt,
        [`密度 ρ = m / V = ${m} / ${V}`, `${m} ÷ ${V} ≈ ${(m / V).toFixed(2)}，整数部分 = ${rhoInt}`, `个位 = ${rhoInt % 10}`]);
    }
  };

  // ---------- 图形 / 规律 ----------
  const pattern = {
    colorCycle(rng) {
      const colors = ['红', '橙', '黄', '绿', '青', '蓝', '紫'];
      const start = rng.int(0, 6);
      const seq = [];
      for (let i = 0; i < 6; i++) seq.push(colors[(start + i) % 7]);
      const next = colors[(start + 6) % 7];
      const ans = colors.indexOf(next) + 1;
      return mk('pattern',
        `七色循环：<b>${seq.join(' → ')} → ?</b>，下一个颜色在红橙黄绿青蓝紫（红=1…紫=7）中排第几？`,
        ans,
        [`颜色按红→橙→黄→绿→青→蓝→紫循环`, `${seq[seq.length - 1]} 之后是 ${next}`, `${next} 排第 ${ans}`]);
    },
    distance(rng) {
      const x = rng.int(3, 8), y = rng.int(3, 8);
      const sq = x * x + y * y;
      const dist = Math.round(Math.sqrt(sq));
      return mk('pattern',
        `平面直角坐标系中，点 <b>(${x}, ${y})</b> 到原点的距离取整数，其个位是？`,
        dist,
        [`距离 = √(${x}² + ${y}²) = √${sq}`, `√${sq} ≈ ${Math.sqrt(sq).toFixed(3)}，取整 = ${dist}`, `个位 = ${dist % 10}`]);
    },
    shapeCount(rng) {
      // 渲染一个由小方格组成的图形，数方格数 → 取个位
      const rows = rng.int(3, 5), cols = rng.int(3, 5);
      let grid = '';
      let count = 0;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const fill = (r === 0 || c === 0 || r === rows - 1 || c === cols - 1) ? 1 : rng.chance(0.4) ? 1 : 0;
          grid += fill ? '■' : '·';
          count += fill;
        }
        grid += '<br>';
      }
      return mk('pattern',
        `下图中共有多少个 ■（实心方格）？取个位。<br><span style="font-family:monospace;font-size:18px;letter-spacing:2px">${grid}</span>`,
        count,
        [`逐行数出 ■ 的数量`, `总数 = ${count}`, `个位 = ${count % 10}`]);
    },
    matrixSum(rng) {
      // 3x3 数阵，求某行/列/对角线之和的个位
      const n = 3;
      const m = [];
      for (let r = 0; r < n; r++) {
        const row = [];
        for (let c = 0; c < n; c++) row.push(rng.int(1, 9));
        m.push(row);
      }
      const lines = m.map(row => row.join(' ')).join('<br>');
      const which = rng.pick(['主对角线', '副对角线']);
      let sum = 0;
      if (which === '主对角线') for (let i = 0; i < n; i++) sum += m[i][i];
      else for (let i = 0; i < n; i++) sum += m[i][n - 1 - i];
      return mk('pattern',
        `求下面 3×3 数阵的<b>${which}</b>三数之和的个位：<br><span style="font-family:monospace;font-size:18px;letter-spacing:3px">${lines}</span>`,
        sum,
        [`${which}三个数是：${which === '主对角线' ? m.map((r, i) => r[i]).join('、') : m.map((r, i) => r[n - 1 - i]).join('、')}`, `和 = ${sum}`, `个位 = ${sum % 10}`]);
    }
  };

  // ---------- 文字 ----------
  const word = {
    idiom(rng) {
      const IDIOMS = [['三羊开泰', 3], ['四面八方', 4], ['五光十色', 5], ['六神无主', 6], ['七上八下', 7],
      ['八仙过海', 8], ['九牛一毛', 9], ['十全十美', 10], ['一心一意', 1], ['二话不说', 2],
      ['三头六臂', 3], ['五花八门', 5], ['四平八稳', 4], ['七零八落', 7]];
      const [idiom, num] = rng.pick(IDIOMS);
      const blank = idiom.slice(1);
      return mk('word',
        `成语填空：<b>＿${blank}</b>，填入的数字是？`,
        num,
        [`该成语是「${idiom}」`, `空缺处是数字 ${num}`, `个位 = ${num % 10}`]);
    },
    roman(rng) {
      const ROMAN = [['I', 1], ['II', 2], ['III', 3], ['IV', 4], ['V', 5], ['VI', 6], ['VII', 7], ['VIII', 8], ['IX', 9], ['X', 10], ['XI', 11], ['XII', 12]];
      const [r, n] = rng.pick(ROMAN);
      return mk('word',
        `罗马数字 <b>${r}</b> 表示的数取个位是？`,
        n,
        [`罗马数字基本字符：I=1, V=5, X=10`, `${r} = ${n}`, `个位 = ${n % 10}`]);
    },
    stroke(rng) {
      // 简单汉字笔画数
      const CHARS = [['一', 1], ['二', 2], ['三', 3], ['十', 2], ['大', 3], ['小', 3], ['口', 3], ['日', 4], ['月', 4], ['木', 4], ['水', 4], ['火', 4], ['土', 3], ['王', 4], ['五', 4]];
      const [ch, n] = rng.pick(CHARS);
      return mk('word',
        `汉字 <b>${ch}</b> 的笔画数是多少？取个位。`,
        n,
        [`逐笔书写 ${ch}`, `共 ${n} 画`, `个位 = ${n % 10}`]);
    }
  };

  const DISCIPLINES = {
    math: { name: '数学', icon: '∑' },
    logic: { name: '逻辑', icon: '∴' },
    crypto: { name: '密码', icon: '⚿' },
    science: { name: '科学', icon: '⚗' },
    pattern: { name: '图形', icon: '◆' },
    word: { name: '文字', icon: '文' }
  };

  const GROUPS = { math, logic, crypto, science, pattern, word };

  // 把所有生成器展平，便于随机抽取
  const ALL_GENS = [];
  for (const d of Object.keys(GROUPS)) {
    for (const name of Object.keys(GROUPS[d])) {
      ALL_GENS.push({ discipline: d, name, fn: GROUPS[d][name] });
    }
  }

  // 从指定学科里随机抽一个生成器
  function genFromDiscipline(rng, discipline) {
    const fns = ALL_GENS.filter(g => g.discipline === discipline);
    return rng.pick(fns).fn(rng);
  }

  // 随机抽一个生成器（可用 avoid 跳过某些学科，保证多样性）
  function genAny(rng, avoid) {
    const pool = ALL_GENS.filter(g => !avoid || avoid.indexOf(g.discipline) < 0);
    const g = rng.pick(pool);
    return g.fn(rng);
  }

  const ns = { DISCIPLINES, ALL_GENS, GROUPS, genFromDiscipline, genAny };
  global.EVAULT = global.EVAULT || {};
  Object.assign(global.EVAULT, ns);
  if (typeof module !== 'undefined' && module.exports) module.exports = ns;
})(typeof window !== 'undefined' ? window : globalThis);
