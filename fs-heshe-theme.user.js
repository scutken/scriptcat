// ==UserScript==
// @name         纷享合社主题
// @namespace    https://github.com/scutken/he-theme
// @version      1.1.5
// @description  基于 @heshe/theme 合社色谱（明暗 × 宣笺/瓷釉/墨印 × 传统八色/24节气/岁时节令）的纷享企信、待办、CRM 与工作台主题适配（非官方）
// @author       Kayu Tse
// @license      MIT
// @homepageURL  https://github.com/scutken/scriptcat
// @supportURL   https://github.com/scutken/scriptcat/issues
// @tag          纷享
// @tag          合社主题
// @tag          主题美化
// @tag          深色模式
// @match        https://*.fxiaoke.com/XV/UI/Home*
// @match        https://crm.ceshi112.com/XV/UI/Home*
// @match        https://*.sharecrm.com/XV/UI/Home*
// @run-at       document-start
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addValueChangeListener
// @grant        GM_registerMenuCommand
// @grant        GM_addStyle
// ==/UserScript==

(function () {
  'use strict';

  // --------------------------------------------------------------------------
  // @heshe/theme 内嵌模块注册表（零外部依赖，构建自 @heshe/theme）
  // --------------------------------------------------------------------------
  const __heModules = {
    'color': function (__heRequire) {
      /**
       * 色彩解析、预计算与感知空间（OKLab）平滑插值工具。
       * 用于构建期预编译静态 CSS 变量、运行时业务派生变量（兼容 uTools，不依赖 color-mix()）
       * 以及 24 节气 30 秒连续流转动画的自然过渡。
       */

      function parseColor(color) {
        if (color && typeof color === 'object') {
          return {
            r: Number(color.r) || 0,
            g: Number(color.g) || 0,
            b: Number(color.b) || 0,
            a: color.a === undefined ? 1 : Number(color.a),
          };
        }

        const value = String(color || '').trim();

        if (value.startsWith('#')) {
          let hex = value.slice(1);
          if (hex.length === 3 || hex.length === 4) {
            hex = hex
              .split('')
              .map((ch) => ch + ch)
              .join('');
          }
          if (hex.length === 6) {
            const int = Number.parseInt(hex, 16);
            return {
              r: (int >> 16) & 255,
              g: (int >> 8) & 255,
              b: int & 255,
              a: 1,
            };
          }
          if (hex.length === 8) {
            const int = Number.parseInt(hex, 16);
            return {
              r: (int >>> 24) & 255,
              g: (int >>> 16) & 255,
              b: (int >>> 8) & 255,
              a: (int & 255) / 255,
            };
          }
        }

        const match = value.match(/rgba?\(([^)]+)\)/i);
        if (match) {
          const [r, g, b, a = '1'] = match[1].split(',').map((part) => part.trim());
          return {
            r: Number.parseFloat(r) || 0,
            g: Number.parseFloat(g) || 0,
            b: Number.parseFloat(b) || 0,
            a: Number.parseFloat(a),
          };
        }

        if (value.toLowerCase() === 'transparent') {
          return { r: 0, g: 0, b: 0, a: 0 };
        }

        return { r: 0, g: 0, b: 0, a: 1 };
      }

      function toRgba({ r, g, b, a = 1 }) {
        const rr = Math.max(0, Math.min(255, Math.round(r)));
        const gg = Math.max(0, Math.min(255, Math.round(g)));
        const bb = Math.max(0, Math.min(255, Math.round(b)));
        const aa = Math.max(0, Math.min(1, Number(a)));
        const alphaStr = Number(aa.toFixed(3)).toString();
        return `rgba(${rr}, ${gg}, ${bb}, ${alphaStr})`;
      }

      function toHex(color) {
        const { r, g, b } = parseColor(color);
        const hex = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
        return `#${hex(r)}${hex(g)}${hex(b)}`;
      }

      function mixColors(color1, color2, weight = 0.5) {
        const c1 = parseColor(color1);
        const c2 = parseColor(color2);
        const w1 = Math.max(0, Math.min(1, weight));
        const w2 = 1 - w1;

        return toRgba({
          r: c1.r * w1 + c2.r * w2,
          g: c1.g * w1 + c2.g * w2,
          b: c1.b * w1 + c2.b * w2,
          a: c1.a * w1 + c2.a * w2,
        });
      }

      function srgbToLinear(c) {
        const v = Math.max(0, Math.min(255, c)) / 255;
        return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
      }

      function linearToSrgb(v) {
        const clamped = Math.max(0, Math.min(1, v));
        const s = clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
        return Math.round(s * 255);
      }

      function rgbToOklab({ r, g, b }) {
        const lr = srgbToLinear(r);
        const lg = srgbToLinear(g);
        const lb = srgbToLinear(b);

        const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
        const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
        const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);

        return {
          L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
          a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
          b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
        };
      }

      function oklabToRgb({ L, a, b }) {
        const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
        const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
        const s_ = L - 0.0894841775 * a - 1.291485548 * b;

        const l = l_ * l_ * l_;
        const m = m_ * m_ * m_;
        const s = s_ * s_ * s_;

        return {
          r: linearToSrgb(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
          g: linearToSrgb(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
          b: linearToSrgb(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
        };
      }

      /**
       * 在 OKLab 感知均匀色彩空间内平滑插值（t=0 返回 colorA，t=1 返回 colorB）。
       * 相比直接 RGB 插值，跨色相过渡（如黄→绿→桃红→蓝）不发灰、明度过渡更自然。
       */
      function mixColorsOklab(colorA, colorB, t = 0.5) {
        const c1 = parseColor(colorA);
        const c2 = parseColor(colorB);
        const k = Math.max(0, Math.min(1, t));
        const lab1 = rgbToOklab(c1);
        const lab2 = rgbToOklab(c2);

        const mixed = oklabToRgb({
          L: lab1.L + (lab2.L - lab1.L) * k,
          a: lab1.a + (lab2.a - lab1.a) * k,
          b: lab1.b + (lab2.b - lab1.b) * k,
        });

        const alpha = c1.a + (c2.a - c1.a) * k;
        if (alpha >= 0.999) {
          return toHex(mixed);
        }
        return toRgba({ ...mixed, a: alpha });
      }

      function withAlpha(color, alpha) {
        const parsed = parseColor(color);
        return toRgba({ ...parsed, a: alpha });
      }

      function relativeLuminance(color) {
        const { r, g, b } = parseColor(color);
        const linear = (v) => {
          const s = v / 255;
          return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
        };
        return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
      }

      function contrastRatio(color1, color2) {
        const l1 = relativeLuminance(color1);
        const l2 = relativeLuminance(color2);
        const bright = Math.max(l1, l2);
        const dark = Math.min(l1, l2);
        return (bright + 0.05) / (dark + 0.05);
      }

      /**
       * 将带透明度的前景色合成到不透明底色上，用于准确计算半透明徽章底色的实际对比度。
       */
      function compositeOver(fg, bg) {
        const f = parseColor(fg);
        const b = parseColor(bg);
        const a = Math.max(0, Math.min(1, f.a));
        return toHex({
          r: f.r * a + b.r * (1 - a),
          g: f.g * a + b.g * (1 - a),
          b: f.b * a + b.b * (1 - a),
          a: 1,
        });
      }

      /**
       * 在 OKLab 空间内最小幅度压深或提亮前景色，保证对指定底色达到目标 WCAG 对比度（默认 AA 4.5:1）。
       */
      function ensureContrast(fg, bg, minRatio = 4.5, goalColor = null) {
        if (contrastRatio(fg, bg) >= minRatio) {
          return toHex(fg);
        }
        const goal = goalColor || (relativeLuminance(bg) > 0.25 ? '#121110' : '#ffffff');
        let lo = 0;
        let hi = 1;
        let best = goal;
        for (let i = 0; i < 14; i++) {
          const mid = (lo + hi) / 2;
          const candidate = mixColorsOklab(fg, goal, mid);
          if (contrastRatio(candidate, bg) >= minRatio) {
            best = candidate;
            hi = mid;
          } else {
            lo = mid;
          }
        }
        return best;
      }

      /**
       * 按 WCAG 对比度自动选择更清晰的深/浅前景色。
       * 默认比较 dark 与 light 各自对底色的真实对比度（数学最优分界点 L≈0.20）；
       * 如显式传入 threshold，则回退为按相对亮度阈值判断。
       */
      function readableOn(color, dark = '#1c1917', light = '#ffffff', threshold = null) {
        if (typeof threshold === 'number') {
          return relativeLuminance(color) > threshold ? dark : light;
        }
        return contrastRatio(color, dark) >= contrastRatio(color, light) ? dark : light;
      }

      return {
        parseColor,
        toRgba,
        toHex,
        mixColors,
        mixColorsOklab,
        withAlpha,
        relativeLuminance,
        contrastRatio,
        compositeOver,
        ensureContrast,
        readableOn,
      };
    },

    'solar-term': function (__heRequire) {
      /**
       * 零依赖二十四节气计算器（基于太阳视黄经 Jean Meeus 算法，按北京时间 UTC+8 判日）。
       * 适用范围广（1900-2100+），同时允许业务方通过 createThemeManager({ resolveSolarTerm }) 注入 tyme4ts 等外部实现。
       */

      const DEG_TO_RAD = Math.PI / 180;

      /** 按视黄经 0°（春分）起，每 15° 一节气 */
      const SOLAR_TERMS_BY_LONGITUDE = [
        { term: '春分', slug: 'chunfen' },
        { term: '清明', slug: 'qingming' },
        { term: '谷雨', slug: 'guyu' },
        { term: '立夏', slug: 'lixia' },
        { term: '小满', slug: 'xiaoman' },
        { term: '芒种', slug: 'mangzhong' },
        { term: '夏至', slug: 'xiazhi' },
        { term: '小暑', slug: 'xiaoshu' },
        { term: '大暑', slug: 'dashu' },
        { term: '立秋', slug: 'liqiu' },
        { term: '处暑', slug: 'chushu' },
        { term: '白露', slug: 'bailu' },
        { term: '秋分', slug: 'qiufen' },
        { term: '寒露', slug: 'hanlu' },
        { term: '霜降', slug: 'shuangjiang' },
        { term: '立冬', slug: 'lidong' },
        { term: '小雪', slug: 'xiaoxue' },
        { term: '大雪', slug: 'daxue' },
        { term: '冬至', slug: 'dongzhi' },
        { term: '小寒', slug: 'xiaohan' },
        { term: '大寒', slug: 'dahan' },
        { term: '立春', slug: 'lichun' },
        { term: '雨水', slug: 'yushui' },
        { term: '惊蛰', slug: 'jingzhe' },
      ];

      /** 按传统立春起排序的 24 节气列表 */
      const SOLAR_TERMS = [
        ...SOLAR_TERMS_BY_LONGITUDE.slice(21),
        ...SOLAR_TERMS_BY_LONGITUDE.slice(0, 21),
      ];

      const SLUG_BY_TERM = Object.fromEntries(SOLAR_TERMS.map((item) => [item.term, item.slug]));
      const TERM_BY_SLUG = Object.fromEntries(SOLAR_TERMS.map((item) => [item.slug, item.term]));

      function normalizeDeg(deg) {
        const mod = deg % 360;
        return mod < 0 ? mod + 360 : mod;
      }

      /**
       * 计算给定儒略历书日 JDE 的太阳视黄经（单位：度，0-360）
       */
      function getSolarApparentLongitude(jde) {
        const t = (jde - 2451545.0) / 36525.0;
        const t2 = t * t;
        const l0 = normalizeDeg(280.46646 + 36000.76983 * t + 0.0003032 * t2);
        const m = normalizeDeg(357.52911 + 35999.05029 * t - 0.0001537 * t2);
        const mRad = m * DEG_TO_RAD;

        const c =
          (1.914602 - 0.004817 * t - 0.000014 * t2) * Math.sin(mRad) +
          (0.019993 - 0.000101 * t) * Math.sin(2 * mRad) +
          0.000289 * Math.sin(3 * mRad);

        const trueLon = l0 + c;
        const omega = (125.04 - 1934.136 * t) * DEG_TO_RAD;
        const apparentLon = trueLon - 0.00569 - 0.00478 * Math.sin(omega);
        return normalizeDeg(apparentLon);
      }

      /**
       * 权威农历传统节令对照表（2020–2060，经 tyme4ts v1.5.5 逐日交叉核对零误差）。
       * 格式：年份 -> [正月初一 MMDD, 端午五月初五 MMDD, 中秋八月十五 MMDD]。
       * 除夕固定为正月初一前一天，上元固定为正月初一后 14 天。
       */
      const FESTIVAL_TABLE_2020_2060 = Object.freeze({
        2020: ['0125', '0625', '1001'], 2021: ['0212', '0614', '0921'], 2022: ['0201', '0603', '0910'],
        2023: ['0122', '0622', '0929'], 2024: ['0210', '0610', '0917'], 2025: ['0129', '0531', '1006'],
        2026: ['0217', '0619', '0925'], 2027: ['0206', '0609', '0915'], 2028: ['0126', '0528', '1003'],
        2029: ['0213', '0616', '0922'], 2030: ['0203', '0605', '0912'], 2031: ['0123', '0624', '1001'],
        2032: ['0211', '0612', '0919'], 2033: ['0131', '0601', '0908'], 2034: ['0219', '0620', '0927'],
        2035: ['0208', '0610', '0916'], 2036: ['0128', '0530', '1004'], 2037: ['0215', '0618', '0924'],
        2038: ['0204', '0607', '0913'], 2039: ['0124', '0527', '1002'], 2040: ['0212', '0614', '0920'],
        2041: ['0201', '0603', '0910'], 2042: ['0122', '0622', '0928'], 2043: ['0210', '0611', '0917'],
        2044: ['0130', '0531', '1005'], 2045: ['0217', '0619', '0925'], 2046: ['0206', '0608', '0915'],
        2047: ['0126', '0529', '1004'], 2048: ['0214', '0615', '0922'], 2049: ['0202', '0604', '0911'],
        2050: ['0123', '0623', '0930'], 2051: ['0211', '0613', '0919'], 2052: ['0201', '0601', '0907'],
        2053: ['0219', '0620', '0926'], 2054: ['0208', '0610', '0916'], 2055: ['0128', '0530', '1005'],
        2056: ['0215', '0617', '0924'], 2057: ['0204', '0606', '0913'], 2058: ['0124', '0625', '1002'],
        2059: ['0212', '0614', '0921'], 2060: ['0202', '0603', '0909'],
      });

      /**
       * 统一按北京时间（UTC+8）提取公历年月日，避免非东八区设备跨日偏移。
       *
       * @param {Date} [date=new Date()]
       * @returns {{ year: number, month: number, day: number, key: string }}
       */
      function getBeijingYmd(date = new Date()) {
        try {
          const parts = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Shanghai',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
          }).formatToParts(date);
          const year = Number(parts.find((p) => p.type === 'year')?.value);
          const month = Number(parts.find((p) => p.type === 'month')?.value);
          const day = Number(parts.find((p) => p.type === 'day')?.value);
          if (Number.isFinite(year) && Number.isFinite(month) && Number.isFinite(day)) {
            return {
              year,
              month,
              day,
              key: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
            };
          }
        } catch {
          // 回退至固定 UTC+8 偏移计算
        }
        const shifted = new Date(date.getTime() + 8 * 3600000);
        const year = shifted.getUTCFullYear();
        const month = shifted.getUTCMonth() + 1;
        const day = shifted.getUTCDate();
        return {
          year,
          month,
          day,
          key: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
        };
      }

      function getLunarMonthDayFallback(noonDate) {
        try {
          const parts = new Intl.DateTimeFormat('en-US-u-ca-chinese', {
            timeZone: 'Asia/Shanghai',
            month: 'numeric',
            day: 'numeric',
          }).formatToParts(noonDate);
          const monthStr = String(parts.find((p) => p.type === 'month')?.value || '').trim();
          const dayStr = String(parts.find((p) => p.type === 'day')?.value || '').trim();
          if (!monthStr || !dayStr) return null;
          const isLeap = !/^\d+$/.test(monthStr);
          const monthMatch = monthStr.match(/\d+/);
          const dayMatch = dayStr.match(/\d+/);
          if (!monthMatch || !dayMatch) return null;
          return {
            month: Number(monthMatch[0]),
            day: Number(dayMatch[0]),
            isLeap,
          };
        } catch {
          return null;
        }
      }

      /**
       * 按公历年月日（北京时间）返回对应的四大传统节令 ID：
       * - 岁朝（fest-spring）：除夕～正月初七
       * - 上元（fest-lantern）：正月十五
       * - 端午（fest-dragon）：五月初五（排除闰月）
       * - 中秋（fest-midautumn）：八月十五（排除闰月）
       *
       * @param {number} year
       * @param {number} month
       * @param {number} day
       * @returns {'fest-spring' | 'fest-lantern' | 'fest-dragon' | 'fest-midautumn' | null}
       */
      function getTraditionalFestivalFromYmd(year, month, day) {
        const row = FESTIVAL_TABLE_2020_2060[year];
        if (row) {
          const [springMmdd, dragonMmdd, midAutumnMmdd] = row;
          const springUtc = Date.UTC(
            year,
            Number(springMmdd.slice(0, 2)) - 1,
            Number(springMmdd.slice(2, 4))
          );
          const diffDays = Math.round((Date.UTC(year, month - 1, day) - springUtc) / 86400000);
          if (diffDays >= -1 && diffDays <= 6) return 'fest-spring';
          if (diffDays === 14) return 'fest-lantern';
          const mmdd = `${String(month).padStart(2, '0')}${String(day).padStart(2, '0')}`;
          if (mmdd === dragonMmdd) return 'fest-dragon';
          if (mmdd === midAutumnMmdd) return 'fest-midautumn';
          return null;
        }

        const todayNoon = new Date(Date.UTC(year, month - 1, day, 4, 0, 0));
        const today = getLunarMonthDayFallback(todayNoon);
        if (!today) return null;
        if (!today.isLeap && today.month === 1 && today.day >= 1 && today.day <= 7) {
          return 'fest-spring';
        }
        const tomorrowNoon = new Date(Date.UTC(year, month - 1, day + 1, 4, 0, 0));
        const tomorrow = getLunarMonthDayFallback(tomorrowNoon);
        if (tomorrow && !tomorrow.isLeap && tomorrow.month === 1 && tomorrow.day === 1) {
          return 'fest-spring';
        }
        if (!today.isLeap && today.month === 1 && today.day === 15) return 'fest-lantern';
        if (!today.isLeap && today.month === 5 && today.day === 5) return 'fest-dragon';
        if (!today.isLeap && today.month === 8 && today.day === 15) return 'fest-midautumn';
        return null;
      }

      /**
       * 获取指定日期（按北京时间 UTC+8）命中的传统节令 ID。
       *
       * @param {Date} [date=new Date()]
       * @returns {'fest-spring' | 'fest-lantern' | 'fest-dragon' | 'fest-midautumn' | null}
       */
      function getTraditionalFestival(date = new Date()) {
        const { year, month, day } = getBeijingYmd(date);
        return getTraditionalFestivalFromYmd(year, month, day);
      }

      /**
       * 获取指定公历日期所属的节气名称（按北京时间 UTC+8 当天 23:59:59 判定）。
       * 若当天交节，即归入该新节气，与 he-calendar 原有逻辑一致。
       *
       * @param {Date} [date=new Date()]
       * @returns {string} 节气中文名，如 '立春'
       */
      function getSolarTerm(date = new Date()) {
        const { year, month, day } = getBeijingYmd(date);
        return getSolarTermFromYmd(year, month, day);
      }

      /**
       * 按公历年月日获取所属节气中文名。
       */
      function getSolarTermFromYmd(year, month, day) {
        // 北京时间当天 23:59:59 对应 UTC 当天 15:59:59，附加 ΔT ≈ 69s
        const utcMs = Date.UTC(year, month - 1, day, 15, 59, 59);
        const jde = utcMs / 86400000 + 2440587.5 + 69 / 86400;
        const lon = getSolarApparentLongitude(jde);
        const idx = Math.floor(lon / 15) % 24;
        return SOLAR_TERMS_BY_LONGITUDE[idx].term;
      }

      function getSolarTermSlug(term) {
        return SLUG_BY_TERM[term] || 'lichun';
      }

      function getSolarTermBySlug(slug) {
        return TERM_BY_SLUG[slug] || null;
      }

      return {
        getSolarApparentLongitude,
        getBeijingYmd,
        getTraditionalFestivalFromYmd,
        getTraditionalFestival,
        getSolarTerm,
        getSolarTermFromYmd,
        getSolarTermSlug,
        getSolarTermBySlug,
        SOLAR_TERMS_BY_LONGITUDE,
        SOLAR_TERMS,
        FESTIVAL_TABLE_2020_2060,
      };
    },

    'textures': function (__heRequire) {
      /**
       * 第二轴：质感（texture）定义 — 三档中国风材质工艺：
       * 1. paper（宣笺）：哑光温润宣纸，纸托笺明显层次 + 轻纤维肌理 + 柔和圆角；
       * 2. porcelain（瓷釉）：半透清润釉面，毛玻璃通透感 + 顶边亮釉高光 + 随色柔影 + 饱满大圆角；
       * 3. seal（墨印）：雕版落印极简，0% 染色纯灰 + 清晰 1.5px 实墨框 + 锐直棱角 + 落印硬边轻影 + 顶丝点睛。
       *
       * - 质感无 auto，由宿主应用设默认值并按需开放切换；
       * - paper / porcelain 会随色彩 tone（warm / cool / neutral）切换基底，并在 OKLab/OKLCH 空间微染本色 swatch；
       * - seal 始终 0% 染色、锁死纯净中性灰阶。
       */

      const TEXTURE_IDS = ['paper', 'porcelain', 'seal'];
      const TONE_IDS = ['warm', 'cool', 'neutral'];

      const TEXTURE_PRESETS = {
        paper: {
          id: 'paper',
          name: '宣笺',
          subtitle: '哑光宣纸 · 纸托笺温润层次',
          absorbsTone: true,
          bgMix: { light: 0.11, dark: 0.095 },
          surfaceMix: { light: 0.02, dark: 0.055 },
          surfaceAlpha: { light: 1, dark: 1 },
          backdrop: 'none',
          paperGrain: 0.055,
          radii: { sm: '8px', md: '12px', lg: '16px', badge: '999px' },
          borderWidth: '1px',
          ribbonHeight: '0px',
          coloredShadow: false,
          pressTransform: 'scale(0.98)',
          light: {
            highlight: 'inset 0 0 0 1px rgba(255, 255, 255, 0.55)',
            text: '#231F1A',
            textSecondary: '#665F54',
            border: 'rgba(54, 45, 32, 0.13)',
            borderStrong: 'rgba(54, 45, 32, 0.24)',
            shadowSm: '0 1px 3px rgba(48, 38, 22, 0.06)',
            shadowMd: '0 4px 12px rgba(48, 38, 22, 0.08)',
            shadowLg: '0 10px 26px rgba(48, 38, 22, 0.11)',
            tones: {
              warm: { groundBg: '#EFE7D8', panelBg: '#FAF8F2', headerBg: '#F4EFE4', surfaceBg: '#FCFBF7' },
              cool: { groundBg: '#E6EEEA', panelBg: '#F8FAF8', headerBg: '#EFF4F1', surfaceBg: '#FBFDFB' },
              neutral: { groundBg: '#ECEAE3', panelBg: '#FAF9F5', headerBg: '#F3F1EB', surfaceBg: '#FCFCF9' },
            },
          },
          dark: {
            highlight: 'inset 0 0 0 1px rgba(255, 248, 236, 0.04)',
            text: '#EDE7DC',
            textSecondary: '#A39B8F',
            border: 'rgba(237, 231, 220, 0.11)',
            borderStrong: 'rgba(237, 231, 220, 0.21)',
            shadowSm: '0 2px 4px rgba(0, 0, 0, 0.28)',
            shadowMd: '0 5px 16px rgba(0, 0, 0, 0.38)',
            shadowLg: '0 12px 28px rgba(0, 0, 0, 0.48)',
            deepDark: { groundBg: '#0C0D0F', panelBg: '#141619', headerBg: '#111316', surfaceBg: '#16181C' },
            tones: {
              warm: { groundBg: '#181410', panelBg: '#231E18', headerBg: '#1E1A15', surfaceBg: '#27221C' },
              cool: { groundBg: '#121618', panelBg: '#1C2225', headerBg: '#171D20', surfaceBg: '#20272B' },
              neutral: { groundBg: '#151514', panelBg: '#1F1F1D', headerBg: '#1A1A19', surfaceBg: '#242321' },
            },
          },
        },
        porcelain: {
          id: 'porcelain',
          name: '瓷釉',
          subtitle: '半透釉面 · 润泽浮光大圆角',
          absorbsTone: true,
          bgMix: { light: 0.14, dark: 0.13 },
          surfaceMix: { light: 0.045, dark: 0.1 },
          surfaceAlpha: { light: 0.74, dark: 0.72 },
          backdrop: 'blur(14px) saturate(1.18)',
          paperGrain: 0,
          radii: { sm: '12px', md: '18px', lg: '24px', badge: '999px' },
          borderWidth: '1px',
          ribbonHeight: '0px',
          coloredShadow: true,
          pressTransform: 'scale(0.97)',
          light: {
            highlight: 'inset 0 1.5px 0 rgba(255, 255, 255, 0.94), inset 0 -1px 0 rgba(255, 255, 255, 0.4)',
            text: '#192425',
            textWarm: '#241E1A',
            textSecondary: '#546769',
            textSecondaryWarm: '#6B5C52',
            border: 'rgba(255, 255, 255, 0.72)',
            borderStrong: 'rgba(25, 36, 37, 0.18)',
            shadowSm: '0 4px 14px -2px rgba(24, 52, 66, 0.1)',
            shadowMd: '0 14px 34px -8px rgba(24, 52, 66, 0.15)',
            shadowLg: '0 24px 52px -12px rgba(24, 52, 66, 0.2)',
            tones: {
              warm: { groundBg: '#F2ECE4', panelBg: '#FDFBF8', headerBg: '#FAF7F2', surfaceBg: '#FEFCFA' },
              cool: { groundBg: '#E7F0F0', panelBg: '#F9FDFD', headerBg: '#F2F8F8', surfaceBg: '#FBFEFE' },
              neutral: { groundBg: '#ECEFF1', panelBg: '#FAFBFD', headerBg: '#F4F7F9', surfaceBg: '#FCFDFE' },
            },
          },
          dark: {
            highlight: 'inset 0 1.5px 0 rgba(255, 255, 255, 0.16), inset 0 -1px 0 rgba(255, 255, 255, 0.04)',
            text: '#E9F1F3',
            textWarm: '#F2ECE7',
            textSecondary: '#94AAB0',
            textSecondaryWarm: '#AA9E96',
            border: 'rgba(232, 244, 248, 0.16)',
            borderStrong: 'rgba(232, 244, 248, 0.28)',
            shadowSm: '0 4px 16px -2px rgba(0, 0, 0, 0.42)',
            shadowMd: '0 14px 36px -8px rgba(0, 0, 0, 0.56)',
            shadowLg: '0 24px 54px -12px rgba(0, 0, 0, 0.68)',
            deepDark: { groundBg: '#0C0D0F', panelBg: '#141619', headerBg: '#111316', surfaceBg: '#171A1F' },
            tones: {
              warm: { groundBg: '#141110', panelBg: '#201B19', headerBg: '#1B1715', surfaceBg: '#251F1D' },
              cool: { groundBg: '#0E1418', panelBg: '#172127', headerBg: '#131C21', surfaceBg: '#1B272E' },
              neutral: { groundBg: '#111417', panelBg: '#1A2026', headerBg: '#151A1F', surfaceBg: '#1F262D' },
            },
          },
        },
        seal: {
          id: 'seal',
          name: '墨印',
          subtitle: '雕版极简 · 纯灰实框落印锐角',
          absorbsTone: false,
          bgMix: { light: 0, dark: 0 },
          surfaceMix: { light: 0, dark: 0 },
          surfaceAlpha: { light: 1, dark: 1 },
          backdrop: 'none',
          paperGrain: 0,
          radii: { sm: '2px', md: '3px', lg: '4px', badge: '2px' },
          borderWidth: '2px',
          ribbonHeight: '3px',
          coloredShadow: false,
          pressTransform: 'translate(1.5px, 1.5px)',
          light: {
            highlight: '0 0 0 0 transparent',
            text: '#141413',
            textSecondary: '#5A5A55',
            border: 'rgba(20, 20, 19, 0.28)',
            borderStrong: 'rgba(20, 20, 19, 0.5)',
            shadowSm: '2px 2px 0 rgba(20, 20, 19, 0.16)',
            shadowMd: '3px 3px 0 rgba(20, 20, 19, 0.2)',
            shadowLg: '5px 5px 0 rgba(20, 20, 19, 0.24)',
            tones: {
              warm: { groundBg: '#F4F4F2', panelBg: '#FFFFFF', headerBg: '#FFFFFF', surfaceBg: '#FFFFFF' },
              cool: { groundBg: '#F4F4F2', panelBg: '#FFFFFF', headerBg: '#FFFFFF', surfaceBg: '#FFFFFF' },
              neutral: { groundBg: '#F4F4F2', panelBg: '#FFFFFF', headerBg: '#FFFFFF', surfaceBg: '#FFFFFF' },
            },
          },
          dark: {
            highlight: '0 0 0 0 transparent',
            text: '#F0F1F3',
            textSecondary: '#9499A3',
            border: 'rgba(240, 241, 243, 0.26)',
            borderStrong: 'rgba(240, 241, 243, 0.46)',
            shadowSm: '2px 2px 0 rgba(0, 0, 0, 0.65)',
            shadowMd: '3px 3px 0 rgba(0, 0, 0, 0.78)',
            shadowLg: '5px 5px 0 rgba(0, 0, 0, 0.88)',
            deepDark: { groundBg: '#0C0D0F', panelBg: '#141619', headerBg: '#111316', surfaceBg: '#141619' },
            tones: {
              warm: { groundBg: '#111214', panelBg: '#181A1D', headerBg: '#15171A', surfaceBg: '#181A1D' },
              cool: { groundBg: '#111214', panelBg: '#181A1D', headerBg: '#15171A', surfaceBg: '#181A1D' },
              neutral: { groundBg: '#111214', panelBg: '#181A1D', headerBg: '#15171A', surfaceBg: '#181A1D' },
            },
          },
        },
      };

      const BUILTIN_TEXTURES = TEXTURE_IDS.map((id) => TEXTURE_PRESETS[id]);

      function resolveTextureConfig(textureId = 'paper') {
        return TEXTURE_PRESETS[textureId] || TEXTURE_PRESETS.paper;
      }

      return {
        resolveTextureConfig,
        TEXTURE_IDS,
        TONE_IDS,
        TEXTURE_PRESETS,
        BUILTIN_TEXTURES,
      };
    },

    'presets': function (__heRequire) {
      /**
       * 第三轴：色彩（palette）单一数据源 — 严格按 docs/visual-spec.md 定稿落位。
       * 包含：
       * - 8 套静态传统色（七彩 + 阴阳一体水墨，兼容 he-calendar 旧 ID：default/red/gold/cyan/ink）
       * - 24 节气「四时物候色卷」（双轨亮/暗 AA 校准 + 专属点睛印色 seal + 七十二候短签 + 粒子类型）
       * - 可选扩展：4 套传统节日限定色（FESTIVAL_PALETTES）与 2 套隐藏雅色（EASTER_PALETTES）
       */

      const { getSolarTerm, getSolarTermSlug, getTraditionalFestival, SOLAR_TERMS } = __heRequire('solar-term');
      /** 兼容 he-calendar 与早期版本的旧 ID 映射 */
      const LEGACY_PALETTE_ALIASES = {
        default: 'tianqing',
        red: 'zhusha',
        gold: 'liujin',
        cyan: 'dailan',
        ink: 'ink',
      };

      /** 8 套静态经典传统色（7 彩色 + 1 阴阳一体水墨） */
      const STATIC_PALETTES = [
        {
          id: 'zhusha',
          name: '朱砂',
          hueGroup: '赤',
          tone: 'warm',
          note: '宫墙朱砂点绛',
          swatch: '#C24136',
          seal: '#3B6E5C',
          light: { fill: '#AB3329', ink: '#92281F' },
          dark: { fill: '#E06E63', ink: '#F29086' },
        },
        {
          id: 'hupo',
          name: '琥珀',
          hueGroup: '橙',
          tone: 'warm',
          note: '晚霞映暖珀',
          swatch: '#D87A38',
          seal: '#3F6B80',
          light: { fill: '#A85216', ink: '#8E430F' },
          dark: { fill: '#E89252', ink: '#F5B07A' },
        },
        {
          id: 'liujin',
          name: '鎏金',
          hueGroup: '黄',
          tone: 'warm',
          note: '古器鎏光藤黄',
          swatch: '#DFB03A',
          seal: '#355D7A',
          light: { fill: '#8E620A', ink: '#785106' },
          dark: { fill: '#E5BA4E', ink: '#F3D175' },
        },
        {
          id: 'zhuqing',
          name: '竹青',
          hueGroup: '绿',
          tone: 'cool',
          note: '清风拂苍竹',
          swatch: '#5B9A76',
          seal: '#6C5682',
          light: { fill: '#2E6C4B', ink: '#23583C' },
          dark: { fill: '#70B48E', ink: '#90CEAB' },
        },
        {
          id: 'tianqing',
          name: '天青',
          hueGroup: '青',
          tone: 'cool',
          note: '雨过天青云破处',
          swatch: '#72B2BE',
          seal: '#8C6848',
          light: { fill: '#2E6F7D', ink: '#235966' },
          dark: { fill: '#76B7C4', ink: '#96D0DC' },
        },
        {
          id: 'dailan',
          name: '黛蓝',
          hueGroup: '蓝',
          tone: 'cool',
          note: '远山含花青',
          swatch: '#3F6A9A',
          seal: '#4B7D6A',
          light: { fill: '#2C517A', ink: '#224166' },
          dark: { fill: '#75A1CF', ink: '#97BCE3' },
        },
        {
          id: 'zitan',
          name: '紫檀',
          hueGroup: '紫',
          tone: 'cool',
          note: '暮山微紫韵',
          swatch: '#8B679E',
          seal: '#467B78',
          light: { fill: '#644478', ink: '#533666' },
          dark: { fill: '#AC8AC0', ink: '#C6A9D8' },
        },
        {
          id: 'ink',
          name: '水墨',
          lightName: '水墨·月白',
          darkName: '水墨·玄墨',
          hueGroup: '无彩',
          tone: 'neutral',
          note: '白宣落墨 · 阴阳一体',
          swatch: 'linear-gradient(135deg, #EAECE9 50%, #1F2328 50%)',
          lightSwatch: '#EAECE9',
          darkSwatch: '#1F2328',
          seal: '#B83D32',
          deepDark: true,
          light: {
            fill: '#E4E8E5',
            ink: '#384248',
            primaryBorder: 'rgba(40, 52, 58, 0.22)',
          },
          dark: {
            fill: '#E8ECEF',
            ink: '#F0F3F5',
          },
        },
      ];

      /** 24 节气「四时物候色卷」（按立春起序，双轨 AA 校准） */
      const SOLAR_TERM_THEMES = {
        立春: {
          slug: 'lichun', season: '春', tone: 'warm', name: '立春·迎春黄', phenology: '东风解冻', particle: 'mist',
          swatch: '#E9C358', seal: '#3E7A5B',
          light: { fill: '#966C0F', ink: '#7E5908' },
          dark: { fill: '#EBC966', ink: '#F5DA84' },
        },
        雨水: {
          slug: 'yushui', season: '春', tone: 'cool', name: '雨水·嫩柳绿', phenology: '草木萌动', particle: 'rain',
          swatch: '#8BC48A', seal: '#4B7296',
          light: { fill: '#34733B', ink: '#285E2E' },
          dark: { fill: '#83C485', ink: '#A0D9A2' },
        },
        惊蛰: {
          slug: 'jingzhe', season: '春', tone: 'warm', name: '惊蛰·桃夭粉', phenology: '桃始华', particle: 'petal',
          swatch: '#EA8C9D', seal: '#3E7A5D',
          light: { fill: '#B03D56', ink: '#963046' },
          dark: { fill: '#EB8FA1', ink: '#F7AEBC' },
        },
        春分: {
          slug: 'chunfen', season: '春', tone: 'cool', name: '春分·霁蓝青', phenology: '玄鸟至', particle: 'petal',
          swatch: '#7AAED6', seal: '#8F6291',
          light: { fill: '#2E6794', ink: '#24547A' },
          dark: { fill: '#7EB5DE', ink: '#9ECCEE' },
        },
        清明: {
          slug: 'qingming', season: '春', tone: 'cool', name: '清明·桐叶绿', phenology: '桐始华', particle: 'rain',
          swatch: '#6DA88B', seal: '#B64F5E',
          light: { fill: '#2F6D52', ink: '#255942' },
          dark: { fill: '#75B898', ink: '#94D1B4' },
        },
        谷雨: {
          slug: 'guyu', season: '春', tone: 'cool', name: '谷雨·丁香紫', phenology: '萍始生', particle: 'rain',
          swatch: '#A084B5', seal: '#457D69',
          light: { fill: '#6B4D85', ink: '#593E70' },
          dark: { fill: '#B397C9', ink: '#CCB4DF' },
        },
        立夏: {
          slug: 'lixia', season: '夏', tone: 'warm', name: '立夏·栀子黄', phenology: '蝼蝈鸣', particle: 'petal',
          swatch: '#EAB93E', seal: '#386F66',
          light: { fill: '#966308', ink: '#7E5104' },
          dark: { fill: '#EFC24F', ink: '#F7D474' },
        },
        小满: {
          slug: 'xiaoman', season: '夏', tone: 'warm', name: '小满·石榴红', phenology: '苦菜秀', particle: 'mist',
          swatch: '#E06243', seal: '#3F7258',
          light: { fill: '#B83C20', ink: '#9C3018' },
          dark: { fill: '#EA785C', ink: '#F69A82' },
        },
        芒种: {
          slug: 'mangzhong', season: '夏', tone: 'warm', name: '芒种·麦穗金', phenology: '螳螂生', particle: 'mist',
          swatch: '#D8A452', seal: '#3E6582',
          light: { fill: '#8D5F16', ink: '#754D0E' },
          dark: { fill: '#E2B366', ink: '#F0CA88' },
        },
        夏至: {
          slug: 'xiazhi', season: '夏', tone: 'cool', name: '夏至·碧落青', phenology: '鹿角解', particle: 'firefly',
          swatch: '#4B8A9E', seal: '#7A5B8F',
          light: { fill: '#296578', ink: '#205363' },
          dark: { fill: '#6AA9BD', ink: '#8AC3D4' },
        },
        小暑: {
          slug: 'xiaoshu', season: '夏', tone: 'cool', name: '小暑·藕荷紫', phenology: '温风至', particle: 'firefly',
          swatch: '#8D7BB0', seal: '#3D7872',
          light: { fill: '#5C4B85', ink: '#4C3D70' },
          dark: { fill: '#A896CC', ink: '#C2B3E0' },
        },
        大暑: {
          slug: 'dashu', season: '夏', tone: 'cool', name: '大暑·萤夜墨', phenology: '腐草为萤', particle: 'firefly',
          swatch: '#3D4E59', seal: '#A88228',
          light: { fill: '#32434E', ink: '#26353F' },
          dark: { fill: '#8FA8B8', ink: '#B2C7D4' },
        },
        立秋: {
          slug: 'liqiu', season: '秋', tone: 'cool', name: '立秋·苍竹绿', phenology: '凉风至', particle: 'leaf',
          swatch: '#7DA37D', seal: '#466D8A',
          light: { fill: '#426B42', ink: '#355935' },
          dark: { fill: '#8DB88D', ink: '#ABD0AB' },
        },
        处暑: {
          slug: 'chushu', season: '秋', tone: 'cool', name: '处暑·晴山蓝', phenology: '天地始肃', particle: 'leaf',
          swatch: '#6E99BD', seal: '#527862',
          light: { fill: '#346187', ink: '#295070' },
          dark: { fill: '#80ACD1', ink: '#A0C5E3' },
        },
        白露: {
          slug: 'bailu', season: '秋', tone: 'warm', name: '白露·秋香金', phenology: '鸿雁来', particle: 'leaf',
          swatch: '#DFB445', seal: '#3F6580',
          light: { fill: '#8C660E', ink: '#745308' },
          dark: { fill: '#E6BF5A', ink: '#F2D37D' },
        },
        秋分: {
          slug: 'qiufen', season: '秋', tone: 'warm', name: '秋分·桂赭橙', phenology: '雷始收声', particle: 'leaf',
          swatch: '#D4824E', seal: '#467360',
          light: { fill: '#9B4F20', ink: '#824018' },
          dark: { fill: '#E39664', ink: '#F2B288' },
        },
        寒露: {
          slug: 'hanlu', season: '秋', tone: 'warm', name: '寒露·丹枫红', phenology: '菊有黄华', particle: 'leaf',
          swatch: '#C95B4A', seal: '#436B7D',
          light: { fill: '#A33A2A', ink: '#8A2F21' },
          dark: { fill: '#DF7868', ink: '#F09A8C' },
        },
        霜降: {
          slug: 'shuangjiang', season: '秋', tone: 'warm', name: '霜降·柿漆红', phenology: '草木黄落', particle: 'leaf',
          swatch: '#B8472F', seal: '#5A507A',
          light: { fill: '#9B361F', ink: '#822B17' },
          dark: { fill: '#D96D55', ink: '#EB8F7A' },
        },
        立冬: {
          slug: 'lidong', season: '冬', tone: 'warm', name: '立冬·琥珀褐', phenology: '水始冰', particle: 'mist',
          swatch: '#BE8638', seal: '#3D6278',
          light: { fill: '#8A5B14', ink: '#734A0E' },
          dark: { fill: '#D49E52', ink: '#E8B976' },
        },
        小雪: {
          slug: 'xiaoxue', season: '冬', tone: 'cool', name: '小雪·霜雪青', phenology: '虹藏不见', particle: 'snow',
          swatch: '#9DBBC4', seal: '#6C5682',
          light: { fill: '#406B78', ink: '#325863' },
          dark: { fill: '#96BAC5', ink: '#B5D3DC' },
        },
        大雪: {
          slug: 'daxue', season: '冬', tone: 'cool', name: '大雪·素雪银', phenology: '鹖鴠不鸣', particle: 'snow',
          swatch: '#DCE4E8', seal: '#3E6680',
          light: { fill: '#4B5F6B', ink: '#3A4E59' },
          dark: { fill: '#B9C9D4', ink: '#D6E3EC' },
        },
        冬至: {
          slug: 'dongzhi', season: '冬', tone: 'cool', name: '冬至·墨群青', phenology: '一阳初生', particle: 'snow',
          swatch: '#3F6288', seal: '#B84438',
          light: { fill: '#2E5075', ink: '#234061' },
          dark: { fill: '#789EC7', ink: '#9ABBE0' },
        },
        小寒: {
          slug: 'xiaohan', season: '冬', tone: 'cool', name: '小寒·寒松青', phenology: '雁北乡', particle: 'snow',
          swatch: '#547F90', seal: '#6D5380',
          light: { fill: '#2E5E70', ink: '#234C5C' },
          dark: { fill: '#7AA8BA', ink: '#9BC4D4' },
        },
        大寒: {
          slug: 'dahan', season: '冬', tone: 'cool', name: '大寒·梅绛紫', phenology: '水泽腹坚', particle: 'snow',
          swatch: '#6D527D', seal: '#3B7268',
          light: { fill: '#5A3E6B', ink: '#4A3159' },
          dark: { fill: '#A487B8', ink: '#BEA5D1' },
        },
      };

      /** 可选扩展：四大传统节日限定色（默认不混入主列表，可由引入方按需启用） */
      const FESTIVAL_PALETTES = [
        {
          id: 'fest-spring',
          name: '岁朝·朱金',
          tone: 'warm',
          note: '爆竹迎岁朝',
          phenology: '爆竹迎岁朝',
          swatch: '#C83228',
          seal: '#D8A236',
          particle: 'firework',
          isFestival: true,
          light: { fill: '#B0251C', ink: '#961D15' },
          dark: { fill: '#E66055', ink: '#F5837A' },
        },
        {
          id: 'fest-lantern',
          name: '上元·灯火',
          tone: 'warm',
          note: '东风夜放花千树',
          phenology: '东风夜放花千树',
          swatch: '#E39434',
          seal: '#C44032',
          particle: 'lantern',
          isFestival: true,
          light: { fill: '#A35B0A', ink: '#8A4A05' },
          dark: { fill: '#F0A94A', ink: '#FAC373' },
        },
        {
          id: 'fest-dragon',
          name: '端午·艾青',
          tone: 'cool',
          note: '艾蒲青翠挂门楣',
          phenology: '艾蒲青翠挂门楣',
          swatch: '#4E8E6E',
          seal: '#D49830',
          particle: 'mugwort',
          isFestival: true,
          light: { fill: '#2B684A', ink: '#21543B' },
          dark: { fill: '#69AD8B', ink: '#8AC9AA' },
        },
        {
          id: 'fest-midautumn',
          name: '中秋·桂魄',
          tone: 'warm',
          note: '桂影满月白',
          phenology: '桂影满月白',
          swatch: '#DFBC58',
          seal: '#5B7FA3',
          particle: 'osmanthus',
          isFestival: true,
          light: { fill: '#8F6A0E', ink: '#785708' },
          dark: { fill: '#E8C86B', ink: '#F5DC8E' },
        },
      ];

      /** 可选扩展：隐藏雅色彩蛋（默认不展示，可由引入方做解锁彩蛋） */
      const EASTER_PALETTES = [
        {
          id: 'easter-qianli',
          name: '千里江山·青绿',
          tone: 'cool',
          note: '石青石绿配泥金',
          phenology: '石青石绿配泥金',
          swatch: '#3B8A82',
          seal: '#C88E38',
          particle: 'goldmist',
          isEaster: true,
          light: { fill: '#236B64', ink: '#1A5751' },
          dark: { fill: '#5FB3AA', ink: '#82CFC7' },
        },
        {
          id: 'easter-ruyao',
          name: '汝窑·雨过天青',
          tone: 'cool',
          note: '天青釉色嵌朱印',
          phenology: '天青釉色嵌朱印',
          swatch: '#84B7BF',
          seal: '#C24A3E',
          particle: 'crackle',
          isEaster: true,
          light: { fill: '#36727D', ink: '#295D66' },
          dark: { fill: '#88BFC7', ink: '#A8D6DD' },
        },
      ];

      /** 按立春起序的 24 节气可选色彩列表 */
      const SOLAR_PALETTES = SOLAR_TERMS.map(({ term, slug }) => {
        const meta = SOLAR_TERM_THEMES[term];
        return {
          id: `solar-${slug}`,
          slug,
          term,
          season: meta.season,
          tone: meta.tone,
          name: meta.name,
          note: meta.phenology,
          phenology: meta.phenology,
          particle: meta.particle,
          swatch: meta.swatch,
          seal: meta.seal,
          isSolarTerm: true,
          light: { ...meta.light },
          dark: { ...meta.dark },
        };
      });

      /** 按四季分组的 24 节气色彩 */
      const SOLAR_PALETTES_BY_SEASON = ['春', '夏', '秋', '冬'].map((season) => ({
        season,
        items: SOLAR_PALETTES.filter((item) => item.season === season),
      }));

      /** 动态节气色彩条目 */
      const AUTO_SOLAR_PALETTE = {
        id: 'auto',
        name: '四时流转',
        swatch: 'linear-gradient(135deg, #7AAED6 0%, #E9C358 100%)',
        dynamic: true,
      };

      /** 内置主列表（1 动态 + 8 静态 = 九宫格） */
      const BUILTIN_PALETTES = [AUTO_SOLAR_PALETTE, ...STATIC_PALETTES];

      /** 全部可静态编译的扩展色板集合 */
      const ALL_SPECIAL_PALETTES = [...FESTIVAL_PALETTES, ...EASTER_PALETTES];

      /** 兼容旧导出名 */
      const STATIC_THEMES = STATIC_PALETTES;
      const AUTO_SOLAR_THEME = AUTO_SOLAR_PALETTE;
      const BUILTIN_THEMES = BUILTIN_PALETTES;
      const DEFAULT_DARK_BG = '#151515';

      /**
       * 规范化外部传入的色彩 ID：
       * - 兼容旧静态 ID（default -> tianqing / red -> zhusha / gold -> liujin / cyan -> dailan）
       * - 支持 24 节气 ID（'solar-qingming'）、slug（'qingming'）或中文名（'清明'）
       * - 支持节日与彩蛋 ID（'fest-spring' / 'easter-qianli'）
       */
      function normalizePaletteId(input, solarTermThemes = SOLAR_TERM_THEMES) {
        if (!input || input === 'auto') return 'auto';
        if (typeof input !== 'string') return 'tianqing';
        if (LEGACY_PALETTE_ALIASES[input]) return LEGACY_PALETTE_ALIASES[input];
        if (input.startsWith('solar-') || input.startsWith('fest-') || input.startsWith('easter-')) {
          return input;
        }
        if (solarTermThemes[input]) {
          const slug = solarTermThemes[input].slug || getSolarTermSlug(input);
          return `solar-${slug}`;
        }
        const bySlug = Object.values(solarTermThemes).find((meta) => meta.slug === input);
        if (bySlug) return `solar-${bySlug.slug}`;
        return input;
      }

      function materializeRecord(meta, { id, cssId, isDark, isDynamic = false, isSolarTerm = false, solarTerm = null }) {
        const modeKey = isDark ? 'dark' : 'light';
        const modeSpec = meta[modeKey] || meta.light || meta;
        const fill = modeSpec.fill || modeSpec.primaryColor || meta.swatch;
        const ink = modeSpec.ink || modeSpec.accentColor || fill;
        const swatchColor = isDark
          ? meta.darkSwatch || meta.swatch
          : meta.lightSwatch || meta.swatch;
        const displayName = isDark
          ? meta.darkName || meta.name
          : meta.lightName || meta.name;

        return {
          id,
          cssId,
          solarTerm,
          season: meta.season || null,
          tone: meta.tone || 'neutral',
          note: meta.note || meta.phenology || '',
          phenology: meta.phenology || meta.note || '',
          particle: meta.particle || null,
          name: displayName,
          baseName: meta.name,
          swatch: swatchColor,
          displaySwatch: meta.swatch,
          fill,
          ink,
          seal: meta.seal || '#C4473A',
          primaryBorder: modeSpec.primaryBorder || null,
          deepDark: Boolean(meta.deepDark || modeSpec.deepDark),
          // 兼容旧字段名
          primaryColor: fill,
          accentColor: ink,
          bgColor: modeSpec.bgColor || null,
          isDynamic,
          isSolarTerm,
          isFestival: Boolean(meta.isFestival),
          isEaster: Boolean(meta.isEaster),
        };
      }

      /**
       * 将任意色彩项解析为当前明暗下的双轨锚点对象。
       */
      function resolvePaletteConfig(paletteId, options = {}) {
        const {
          isDark = false,
          palettes = options.themes || BUILTIN_PALETTES,
          solarTermThemes = SOLAR_TERM_THEMES,
          resolveSolarTerm = getSolarTerm,
          autoIncludeFestivals = true,
          resolveFestival = getTraditionalFestival,
          resolveAutoPalette = null,
          date = new Date(),
        } = options;

        const normalizedId = normalizePaletteId(paletteId, solarTermThemes);

        // 1. 智能动态（优先自定义回调，其次四大传统节令，最后 24 节气）
        if (normalizedId === 'auto') {
          const term = resolveSolarTerm(date);
          if (typeof resolveAutoPalette === 'function') {
            const overrideId = resolveAutoPalette(date);
            if (overrideId && overrideId !== 'auto') {
              const resolved = resolvePaletteConfig(overrideId, {
                ...options,
                resolveAutoPalette: null,
              });
              return {
                ...resolved,
                id: 'auto',
                isDynamic: true,
                solarTerm: resolved.solarTerm || term,
              };
            }
          }

          if (autoIncludeFestivals && typeof resolveFestival === 'function') {
            const festId = resolveFestival(date);
            if (festId) {
              const festMeta = ALL_SPECIAL_PALETTES.find((item) => item.id === festId);
              if (festMeta) {
                return materializeRecord(festMeta, {
                  id: 'auto',
                  cssId: festMeta.id,
                  isDark,
                  isDynamic: true,
                  isSolarTerm: false,
                  solarTerm: term,
                });
              }
            }
          }

          const termMeta = solarTermThemes[term] || solarTermThemes['立春'];
          const slug = termMeta.slug || getSolarTermSlug(term);
          const cssId =
            termMeta.cssId ||
            (slug.startsWith('fest-') || slug.startsWith('easter-') || slug.startsWith('solar-')
              ? slug
              : `solar-${slug}`);
          return materializeRecord(termMeta, {
            id: 'auto',
            cssId,
            isDark,
            isDynamic: true,
            isSolarTerm: !termMeta.isFestival && !termMeta.isEaster && cssId.startsWith('solar-'),
            solarTerm: term,
          });
        }

        // 2. 显式指定 24 节气
        if (normalizedId.startsWith('solar-')) {
          const slug = normalizedId.slice(6);
          const entry = Object.entries(solarTermThemes).find(([, v]) => v.slug === slug);
          if (entry) {
            const [term, termMeta] = entry;
            return materializeRecord(termMeta, {
              id: normalizedId,
              cssId: normalizedId,
              isDark,
              isDynamic: false,
              isSolarTerm: true,
              solarTerm: term,
            });
          }
        }

        // 3. 节日限定色 & 隐藏雅色
        const special = ALL_SPECIAL_PALETTES.find((item) => item.id === normalizedId);
        if (special) {
          return materializeRecord(special, {
            id: special.id,
            cssId: special.id,
            isDark,
          });
        }

        // 4. 静态预设或自定义注册色彩
        const matched =
          palettes.find((t) => t.id === normalizedId && !t.dynamic) ||
          palettes.find((t) => t.id === 'tianqing' && !t.dynamic) ||
          STATIC_PALETTES.find((t) => t.id === 'tianqing') ||
          STATIC_PALETTES[0];

        return materializeRecord(matched, {
          id: matched.id,
          cssId: matched.id,
          isDark,
        });
      }

      const resolveThemeConfig = resolvePaletteConfig;

      return {
        normalizePaletteId,
        resolvePaletteConfig,
        LEGACY_PALETTE_ALIASES,
        STATIC_PALETTES,
        SOLAR_TERM_THEMES,
        FESTIVAL_PALETTES,
        EASTER_PALETTES,
        SOLAR_PALETTES,
        SOLAR_PALETTES_BY_SEASON,
        AUTO_SOLAR_PALETTE,
        BUILTIN_PALETTES,
        ALL_SPECIAL_PALETTES,
        STATIC_THEMES,
        AUTO_SOLAR_THEME,
        BUILTIN_THEMES,
        DEFAULT_DARK_BG,
        resolveThemeConfig,
      };
    },

    'storage': function (__heRequire) {
      /**
       * 持久化存储适配器。
       * 默认自动识别运行环境：uTools 插件环境走 utools.dbStorage（随账号云同步），
       * 普通浏览器环境走 localStorage，SSR / 无存储环境安全降级为内存存储。
       */

      function createMemoryStorage() {
        const map = new Map();
        return {
          get(key, defaultValue = null) {
            return map.has(key) ? map.get(key) : defaultValue;
          },
          set(key, value) {
            map.set(key, value);
          },
          remove(key) {
            map.delete(key);
          },
        };
      }

      function createAutoStorage() {
        const fallback = createMemoryStorage();

        return {
          get(key, defaultValue = null) {
            try {
              if (typeof window !== 'undefined' && window.utools?.dbStorage) {
                const val = window.utools.dbStorage.getItem(key);
                return val !== undefined && val !== null ? val : defaultValue;
              }
              if (typeof localStorage !== 'undefined') {
                const val = localStorage.getItem(key);
                return val !== null ? val : defaultValue;
              }
            } catch {
              // 隐私模式或受限 iframe 下回退到内存
            }
            return fallback.get(key, defaultValue);
          },
          set(key, value) {
            try {
              if (typeof window !== 'undefined' && window.utools?.dbStorage) {
                window.utools.dbStorage.setItem(key, value);
                return;
              }
              if (typeof localStorage !== 'undefined') {
                localStorage.setItem(key, value);
                return;
              }
            } catch {
              // ignore
            }
            fallback.set(key, value);
          },
          remove(key) {
            try {
              if (typeof window !== 'undefined' && window.utools?.dbStorage) {
                window.utools.dbStorage.removeItem(key);
                return;
              }
              if (typeof localStorage !== 'undefined') {
                localStorage.removeItem(key);
                return;
              }
            } catch {
              // ignore
            }
            fallback.remove(key);
          },
        };
      }

      return {
        createMemoryStorage,
        createAutoStorage,
      };
    },

    'tokens': function (__heRequire) {
      /**
       * 三轴 CSS Token 计算器：明暗（mode）× 质感（texture）× 色彩（palette）。
       * - 字体栈内置纯系统跨平台字体（正文黑体 / 展示楷宋 / 等宽 monospace），零外部字体 CDN 依赖；
       * - 锚点色（swatch / fill / ink / seal）来自手工 AA 校准表；
       * - 宣笺（paper）哑光纸托笺 + 纤维肌理；瓷釉（porcelain）半透毛玻璃 + 随色浮影；墨印（seal）0% 染色 + 实墨硬影。
       */

      const { mixColors, mixColorsOklab, withAlpha, readableOn, compositeOver, ensureContrast } = __heRequire('color');
      const { resolveTextureConfig } = __heRequire('textures');
      const BODY_FONT_STACK =
        '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

      const DISPLAY_FONT_STACK =
        '"Kaiti SC", "STKaiti", "KaiTi", "Songti SC", "STSong", "Noto Serif SC", "Source Han Serif SC", Georgia, serif';

      const MONO_FONT_STACK =
        'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';

      const NEUTRAL_TOKENS = {
        light: {
          text: '#231F1A',
          textSecondary: '#665F54',
          panelBg: '#FAF8F2',
          headerBg: '#F4EFE4',
          surfaceBg: '#FCFBF7',
          hoverBg: 'rgba(22, 22, 21, 0.045)',
          activeBg: 'rgba(22, 22, 21, 0.08)',
          border: 'rgba(54, 45, 32, 0.13)',
          borderStrong: 'rgba(54, 45, 32, 0.24)',
          scrollbarThumb: 'rgba(34, 32, 28, 0.16)',
          scrollbarThumbHover: 'rgba(34, 32, 28, 0.3)',
          error: '#B8382B',
          shadowSm: '0 1px 3px rgba(48, 38, 22, 0.06)',
          shadowMd: '0 4px 12px rgba(48, 38, 22, 0.08)',
          shadowLg: '0 10px 26px rgba(48, 38, 22, 0.11)',
        },
        dark: {
          text: '#EDE7DC',
          textSecondary: '#A39B8F',
          panelBg: '#231E18',
          headerBg: '#1E1A15',
          surfaceBg: '#27221C',
          hoverBg: 'rgba(255, 255, 255, 0.055)',
          activeBg: 'rgba(255, 255, 255, 0.095)',
          border: 'rgba(237, 231, 220, 0.11)',
          borderStrong: 'rgba(237, 231, 220, 0.21)',
          scrollbarThumb: 'rgba(255, 255, 255, 0.2)',
          scrollbarThumbHover: 'rgba(255, 255, 255, 0.34)',
          error: '#F07E72',
          shadowSm: '0 2px 4px rgba(0, 0, 0, 0.28)',
          shadowMd: '0 5px 16px rgba(0, 0, 0, 0.38)',
          shadowLg: '0 12px 28px rgba(0, 0, 0, 0.48)',
        },
      };

      /**
       * 暗色下在 OKLab 空间向中性明灰提亮，严格保留各色板原本的辅色色相（松绿仍是绿、群青仍是蓝、紫仍是紫）。
       */
      function resolveSealColor(sealHex, isDark) {
        const base = sealHex || '#4B7D6A';
        const raw = isDark ? mixColorsOklab(base, '#F2F4F7', 0.32) : base;
        const onSeal = readableOn(raw, '#11100f', '#ffffff');
        return ensureContrast(raw, onSeal, 4.55, onSeal === '#ffffff' ? '#121110' : '#ffffff');
      }

      /** 轴 1：仅随明暗变化的基础交互极性 + 字体 Token */
      function computeModeTokens(isDark = false, varPrefix = 'he-') {
        const n = isDark ? NEUTRAL_TOKENS.dark : NEUTRAL_TOKENS.light;
        const p = (name) => `--${varPrefix}${name}`;
        return {
          [p('font-body')]: BODY_FONT_STACK,
          [p('font-display')]: DISPLAY_FONT_STACK,
          [p('font-mono')]: MONO_FONT_STACK,
          [p('hover-bg')]: n.hoverBg,
          [p('active-bg')]: n.activeBg,
          [p('scrollbar-thumb')]: n.scrollbarThumb,
          [p('scrollbar-thumb-hover')]: n.scrollbarThumbHover,
          [p('error')]: n.error,
        };
      }

      /** 轴 2：质感 × 明暗 × 色温（掌控基底、透明度、毛玻璃、纸纹、圆角、边框宽度、高光与阴影） */
      function computeTextureTokens(
        textureId = 'paper',
        isDark = false,
        tone = 'neutral',
        varPrefix = 'he-'
      ) {
        const tex = resolveTextureConfig(textureId);
        const modeSpec = isDark ? tex.dark : tex.light;
        const toneKey = tex.absorbsTone && modeSpec.tones[tone] ? tone : 'neutral';
        const surface = modeSpec.tones[toneKey];
        const isWarm = toneKey === 'warm';
        const text = (isWarm && modeSpec.textWarm) || modeSpec.text;
        const textSecondary = (isWarm && modeSpec.textSecondaryWarm) || modeSpec.textSecondary;
        const bgMix = isDark ? tex.bgMix.dark : tex.bgMix.light;
        const surfaceMix = isDark ? tex.surfaceMix.dark : tex.surfaceMix.light;
        const surfaceAlpha = isDark ? tex.surfaceAlpha.dark : tex.surfaceAlpha.light;
        const p = (name) => `--${varPrefix}${name}`;

        const fallbackPanel = surfaceAlpha < 1 ? withAlpha(surface.panelBg, surfaceAlpha) : surface.panelBg;
        const fallbackSurface = surfaceAlpha < 1 ? withAlpha(surface.surfaceBg, surfaceAlpha) : surface.surfaceBg;
        const fallbackHeader =
          surfaceAlpha < 1 ? withAlpha(surface.headerBg, Math.min(0.92, surfaceAlpha + 0.08)) : surface.headerBg;

        return {
          [p('radius-sm')]: tex.radii.sm,
          [p('radius-md')]: tex.radii.md,
          [p('radius-lg')]: tex.radii.lg,
          [p('radius-badge')]: tex.radii.badge,
          [p('border-width')]: tex.borderWidth,
          [p('ribbon-height')]: tex.ribbonHeight,
          [p('backdrop')]: tex.backdrop,
          [p('paper-grain')]: String(tex.paperGrain),
          [p('press-transform')]: tex.pressTransform,
          [p('surface-highlight')]: modeSpec.highlight,
          [p('text')]: text,
          [p('text-secondary')]: textSecondary,
          [p('border')]: modeSpec.border,
          [p('border-strong')]: modeSpec.borderStrong,
          [p('shadow-sm')]: modeSpec.shadowSm,
          [p('shadow-md')]: modeSpec.shadowMd,
          [p('shadow-lg')]: modeSpec.shadowLg,
          [p('bg-mix')]: `${Number((bgMix * 100).toFixed(2))}%`,
          [p('surface-mix')]: `${Number((surfaceMix * 100).toFixed(2))}%`,
          [p('surface-alpha')]: `${Math.round(surfaceAlpha * 100)}%`,
          [p('ground-bg')]: surface.groundBg,
          [p('panel-base-bg')]: surface.panelBg,
          [p('header-base-bg')]: surface.headerBg,
          [p('surface-base-bg')]: surface.surfaceBg,
          // 静态回退值（纯 CSS 中由 @supports color-mix(in oklch) 叠加微染与半透釉感）
          [p('bg')]: surface.groundBg,
          [p('panel-bg')]: fallbackPanel,
          [p('header-bg')]: fallbackHeader,
          [p('surface-bg')]: fallbackSurface,
          [p('card-tinted-bg')]:
            surfaceMix > 0 ? `var(${p('accent-board-bg')}, ${fallbackSurface})` : fallbackSurface,
        };
      }

      /** 轴 3：色彩 × 明暗（双轨锚点 swatch / fill / ink / seal + 预计算派生色） */
      function computePaletteTokens(palette, isDark = false, options = {}) {
        const { savedPalette = palette, varPrefix = 'he-', panelBgOverride, borderOverride } = options;
        const neutral = isDark ? NEUTRAL_TOKENS.dark : NEUTRAL_TOKENS.light;
        const panelBg = panelBgOverride || neutral.panelBg;
        const border = borderOverride || neutral.border;

        const swatch = palette.swatch || palette.fill || palette.primaryColor;
        const fill = palette.fill || palette.primaryColor;
        const ink = palette.ink || palette.accentColor || fill;
        const seal = resolveSealColor(palette.seal, isDark);
        const sealSoft = withAlpha(seal, isDark ? 0.2 : 0.12);
        const sealSoftBg = compositeOver(sealSoft, panelBg);
        const sealTextBase = ensureContrast(seal, panelBg, 4.6);
        const sealText = ensureContrast(sealTextBase, sealSoftBg, 4.6);
        const savedFill = savedPalette?.fill || savedPalette?.primaryColor || fill;
        const primaryBorder = palette.primaryBorder || fill;
        const p = (name) => `--${varPrefix}${name}`;

        return {
          [p('swatch')]: swatch,
          [p('primary')]: fill,
          [p('on-primary')]: readableOn(fill, '#1c1917', '#ffffff'),
          [p('primary-border')]: primaryBorder,
          [p('ink')]: ink,
          [p('accent')]: ink,
          [p('on-accent')]: readableOn(ink, '#1c1917', '#ffffff'),
          [p('seal')]: seal,
          [p('seal-text')]: sealText,
          [p('on-seal')]: readableOn(seal, '#11100f', '#ffffff'),
          [p('seal-soft')]: sealSoft,
          [p('aura')]: withAlpha(swatch, isDark ? 0.19 : 0.18),
          [p('saved-primary')]: savedFill,
          [p('primary-soft')]: withAlpha(swatch, isDark ? 0.2 : 0.14),
          [p('primary-soft-hover')]: withAlpha(swatch, isDark ? 0.3 : 0.23),
          [p('primary-tint')]: mixColors(swatch, panelBg, isDark ? 0.09 : 0.05),
          [p('accent-line')]: mixColors(swatch, border, isDark ? 0.28 : 0.24),
          [p('accent-soft-line')]: mixColors(swatch, border, isDark ? 0.16 : 0.14),
          [p('accent-tint')]: mixColors(swatch, panelBg, isDark ? 0.11 : 0.065),
          [p('accent-board-bg')]: mixColors(swatch, panelBg, isDark ? 0.085 : 0.04),
          [p('accent-text')]: ink,
          [p('accent-text-soft')]: mixColors(ink, neutral.textSecondary, 0.55),
        };
      }

      /**
       * 合并计算完整三轴 Token（运行时在 OKLab 空间直接算出实值，无延迟且 60fps 友好）。
       */
      function computeTokens(palette, options = {}) {
        const {
          isDark = false,
          texture = 'paper',
          tone = palette.tone || 'neutral',
          savedPalette = options.savedTheme || palette,
          varPrefix = 'he-',
        } = options;

        const tex = resolveTextureConfig(texture);
        const modeSpec = isDark ? tex.dark : tex.light;
        const toneKey = tex.absorbsTone && modeSpec.tones[tone] ? tone : 'neutral';
        const useDeepDark = Boolean(isDark && palette.deepDark && modeSpec.deepDark);
        const surface = useDeepDark ? modeSpec.deepDark : modeSpec.tones[toneKey];

        const swatch = palette.swatch || palette.fill || palette.primaryColor;
        const bgMix = useDeepDark ? 0 : isDark ? tex.bgMix.dark : tex.bgMix.light;
        const surfaceMix = useDeepDark ? 0 : isDark ? tex.surfaceMix.dark : tex.surfaceMix.light;
        const surfaceAlpha = isDark ? tex.surfaceAlpha.dark : tex.surfaceAlpha.light;

        const resolvedBg = bgMix > 0 ? mixColorsOklab(surface.groundBg, swatch, bgMix) : surface.groundBg;
        const opaquePanel =
          surfaceMix > 0 ? mixColorsOklab(surface.panelBg, swatch, surfaceMix) : surface.panelBg;
        const opaqueSurface =
          surfaceMix > 0 ? mixColorsOklab(surface.surfaceBg, swatch, surfaceMix) : surface.surfaceBg;
        const opaqueHeader =
          surfaceMix > 0
            ? mixColorsOklab(surface.headerBg, swatch, Math.min(0.14, surfaceMix * 1.15))
            : surface.headerBg;

        const resolvedPanel = surfaceAlpha < 1 ? withAlpha(opaquePanel, surfaceAlpha) : opaquePanel;
        const resolvedSurface = surfaceAlpha < 1 ? withAlpha(opaqueSurface, surfaceAlpha) : opaqueSurface;
        const resolvedHeader =
          surfaceAlpha < 1
            ? withAlpha(opaqueHeader, Math.min(0.92, surfaceAlpha + 0.08))
            : opaqueHeader;

        // 瓷釉半透表面的真实合成底色，用于 AA 对比度校准
        const effectivePanelBg = surfaceAlpha < 1 ? compositeOver(resolvedPanel, resolvedBg) : opaquePanel;

        const p = (name) => `--${varPrefix}${name}`;
        const modeTokens = computeModeTokens(isDark, varPrefix);
        const textureTokens = computeTextureTokens(texture, isDark, tone, varPrefix);
        const paletteTokens = computePaletteTokens(palette, isDark, {
          savedPalette,
          varPrefix,
          panelBgOverride: effectivePanelBg,
          borderOverride: modeSpec.border,
        });

        // 瓷釉模式下为阴影混入当前主题色光，摆脱生硬灰影
        const coloredShadows = tex.coloredShadow
          ? {
              [p('shadow-sm')]: isDark
                ? `0 4px 16px -2px rgba(0, 0, 0, 0.44), 0 0 18px -6px ${withAlpha(swatch, 0.22)}`
                : `0 4px 14px -2px ${withAlpha(swatch, 0.2)}, 0 2px 6px rgba(15, 23, 42, 0.05)`,
              [p('shadow-md')]: isDark
                ? `0 14px 36px -8px rgba(0, 0, 0, 0.58), 0 0 28px -8px ${withAlpha(swatch, 0.26)}`
                : `0 14px 34px -8px ${withAlpha(swatch, 0.26)}, 0 4px 12px rgba(15, 23, 42, 0.06)`,
              [p('shadow-lg')]: isDark
                ? `0 24px 54px -12px rgba(0, 0, 0, 0.7), 0 0 40px -10px ${withAlpha(swatch, 0.3)}`
                : `0 24px 52px -12px ${withAlpha(swatch, 0.32)}, 0 8px 20px rgba(15, 23, 42, 0.08)`,
            }
          : {};

        const resolvedTintedBg =
          surfaceMix > 0
            ? surfaceAlpha < 1
              ? withAlpha(paletteTokens[p('accent-board-bg')], Math.min(0.86, surfaceAlpha + 0.08))
              : paletteTokens[p('accent-board-bg')]
            : resolvedSurface;

        return {
          ...modeTokens,
          ...textureTokens,
          ...paletteTokens,
          ...coloredShadows,
          [p('ground-bg')]: surface.groundBg,
          [p('bg')]: resolvedBg,
          [p('panel-bg')]: resolvedPanel,
          [p('header-bg')]: resolvedHeader,
          [p('surface-bg')]: resolvedSurface,
          [p('card-tinted-bg')]: resolvedTintedBg,
        };
      }

      /**
       * 在 OKLab 感知空间中平滑插值两个已解析双轨色板（用于 24 节气自然流转动画）。
       */
      function interpolatePalettes(paletteA, paletteB, t) {
        const k = Math.max(0, Math.min(1, t));
        const anchor = k < 0.5 ? paletteA : paletteB;
        const swatch = mixColorsOklab(paletteA.swatch, paletteB.swatch, k);
        const fill = mixColorsOklab(paletteA.fill, paletteB.fill, k);
        const ink = mixColorsOklab(paletteA.ink, paletteB.ink, k);
        const seal = mixColorsOklab(paletteA.seal, paletteB.seal, k);

        return {
          ...anchor,
          swatch,
          fill,
          ink,
          seal,
          primaryColor: fill,
          accentColor: ink,
        };
      }

      return {
        computeModeTokens,
        computeTextureTokens,
        computePaletteTokens,
        computeTokens,
        interpolatePalettes,
        BODY_FONT_STACK,
        DISPLAY_FONT_STACK,
        MONO_FONT_STACK,
        NEUTRAL_TOKENS,
      };
    },

    'manager': function (__heRequire) {
      /**
       * 框架无关的三轴主题控制器：明暗（mode）× 质感（texture）× 色彩（palette）+ 动效分级（motion）。
       * 支持原生 JS / Vue 3 / Svelte 共用内核，内置：
       * - 明暗自动跟随系统（light / dark / auto）
       * - 三档正交质感（paper 笺纸 / porcelain 瓷釉 / seal 墨印）及宿主锁定
       * - 8 套静态传统色（含阴阳一体水墨）+ 24 节气动态与单色锁定 + 节日/彩蛋色板
       * - 悬停预览 + 临时连续插值帧（30s OKLab 动画）
       */

      const { parseColor, toRgba, toHex, mixColors, mixColorsOklab, withAlpha, readableOn, relativeLuminance, contrastRatio, compositeOver, ensureContrast } = __heRequire('color');
      const { getSolarTerm, getBeijingYmd, getTraditionalFestival } = __heRequire('solar-term');
      const { BUILTIN_PALETTES, SOLAR_TERM_THEMES, SOLAR_PALETTES, SOLAR_PALETTES_BY_SEASON, FESTIVAL_PALETTES, EASTER_PALETTES, normalizePaletteId, resolvePaletteConfig } = __heRequire('presets');
      const { BUILTIN_TEXTURES, TEXTURE_IDS, resolveTextureConfig } = __heRequire('textures');
      const { createAutoStorage } = __heRequire('storage');
      const { computeTokens, NEUTRAL_TOKENS } = __heRequire('tokens');
      const COLOR_UTILS = Object.freeze({
        parseColor,
        toRgba,
        toHex,
        mixColors,
        mixColorsOklab,
        withAlpha,
        readableOn,
        relativeLuminance,
        contrastRatio,
        compositeOver,
        ensureContrast,
      });

      const VALID_MODES = new Set(['light', 'dark', 'auto']);
      const VALID_MOTIONS = new Set(['off', 'subtle', 'ambient']);

      function isBrowser() {
        return typeof window !== 'undefined' && typeof document !== 'undefined';
      }

      function createThemeManager(options = {}) {
        const {
          palettes: initialPalettes = options.themes || BUILTIN_PALETTES,
          solarTermThemes = SOLAR_TERM_THEMES,
          defaultMode = options.defaultColorMode || 'auto',
          defaultTexture = 'paper',
          allowedTextures = TEXTURE_IDS,
          defaultPalette = options.defaultTheme || 'auto',
          defaultMotion = 'subtle',
          storage = createAutoStorage(),
          storageKeys = {},
          bootSnapshotKey = null,
          target: explicitTarget = null,
          varPrefix = 'he-',
          aliases = null,
          injectCssVars = true,
          syncDarkClass = true,
          resolveSolarTerm = getSolarTerm,
          autoIncludeFestivals = true,
          resolveFestival = getTraditionalFestival,
          resolveAutoPalette = null,
          syncTabs = true,
          autoRefreshOnDayChange = true,
          deriveTokens = null,
          getDate = () => new Date(),
        } = options;

        const validTextures = allowedTextures.filter((id) => TEXTURE_IDS.includes(id));
        const textureWhitelist = validTextures.length > 0 ? validTextures : TEXTURE_IDS;
        const safeDefaultTexture = textureWhitelist.includes(defaultTexture)
          ? defaultTexture
          : textureWhitelist[0];

        const keys = {
          mode: storageKeys.mode || storageKeys.colorMode || 'he-mode',
          texture: storageKeys.texture || 'he-texture',
          palette: storageKeys.palette || storageKeys.theme || 'he-palette',
          motion: storageKeys.motion || 'he-motion',
        };

        let paletteList = [...initialPalettes];
        let mode = VALID_MODES.has(defaultMode) ? defaultMode : 'auto';
        let texture = safeDefaultTexture;
        let paletteId = normalizePaletteId(defaultPalette, solarTermThemes);
        let motion = VALID_MOTIONS.has(defaultMotion) ? defaultMotion : 'subtle';
        let previewPaletteId = null;
        let transientPalette = null;
        let systemDark = false;
        let initialized = false;
        let mediaQuery = null;
        let lastDayKey = '';
        let visibilityBound = false;
        let storageBound = false;
        let appliedCustomKeys = new Set();
        let cachedState = null;

        const listeners = new Set();

        function getTarget() {
          if (explicitTarget) return explicitTarget;
          return isBrowser() ? document.documentElement : null;
        }

        function detectSystemDark() {
          if (!isBrowser() || typeof window.matchMedia !== 'function') return false;
          return window.matchMedia('(prefers-color-scheme: dark)').matches;
        }

        function resolveIsDark() {
          if (mode === 'auto') return systemDark;
          return mode === 'dark';
        }

        function buildState() {
          const now = getDate();
          const isDark = resolveIsDark();
          const resolvedMode = isDark ? 'dark' : 'light';
          const resolveOpts = {
            isDark,
            palettes: paletteList,
            solarTermThemes,
            resolveSolarTerm,
            autoIncludeFestivals,
            resolveFestival,
            resolveAutoPalette,
            date: now,
          };

          const autoPalette = resolvePaletteConfig('auto', resolveOpts);
          const savedPalette = paletteId === 'auto' ? autoPalette : resolvePaletteConfig(paletteId, resolveOpts);
          const activePalette =
            transientPalette ||
            (previewPaletteId ? resolvePaletteConfig(previewPaletteId, resolveOpts) : savedPalette);

          const textureConfig = resolveTextureConfig(texture);
          const effectiveTone = textureConfig.absorbsTone ? activePalette.tone || 'neutral' : 'neutral';

          const currentSolarTerm = resolveSolarTerm(now);

          const displayPalettes = paletteList.map((p) => {
            if (p.dynamic) {
              return {
                ...p,
                displayName: autoPalette.name || p.name,
                phenology: autoPalette.phenology || '',
                cssId: autoPalette.cssId,
                solarTerm: currentSolarTerm,
                isFestival: Boolean(autoPalette.isFestival),
              };
            }
            const modeName = isDark ? p.darkName || p.name : p.lightName || p.name;
            return { ...p, displayName: modeName };
          });

          const availableTextures = BUILTIN_TEXTURES.filter((t) => textureWhitelist.includes(t.id));

          const tokens = computeTokens(activePalette, {
            isDark,
            texture,
            tone: activePalette.tone || 'neutral',
            savedPalette,
            varPrefix,
          });

          const neutral = isDark ? NEUTRAL_TOKENS.dark : NEUTRAL_TOKENS.light;
          const extraTokens =
            typeof deriveTokens === 'function'
              ? deriveTokens({
                  mode: resolvedMode,
                  isDark,
                  texture,
                  textureConfig,
                  tone: effectiveTone,
                  motion,
                  palette: activePalette,
                  savedPalette,
                  theme: activePalette,
                  savedTheme: savedPalette,
                  neutral,
                  tokens,
                  utils: COLOR_UTILS,
                }) || {}
              : {};

          const mergedTokens = { ...tokens, ...extraTokens };

          if (aliases && typeof aliases === 'object') {
            for (const [aliasVar, sourceVar] of Object.entries(aliases)) {
              if (mergedTokens[sourceVar] !== undefined) {
                mergedTokens[aliasVar] = mergedTokens[sourceVar];
              }
            }
          }

          const frozenActive = Object.freeze(activePalette);
          const frozenSaved = Object.freeze(savedPalette);
          const frozenAuto = Object.freeze(autoPalette);
          const frozenPalettes = Object.freeze(displayPalettes);

          return Object.freeze({
            mode,
            resolvedMode,
            isDark,
            texture,
            textureConfig,
            textures: Object.freeze(availableTextures),
            motion,
            paletteId,
            previewPaletteId,
            isTransient: Boolean(transientPalette),
            tone: effectiveTone,
            activePalette: frozenActive,
            savedPalette: frozenSaved,
            autoPalette: frozenAuto,
            solarTerm: currentSolarTerm,
            palettes: frozenPalettes,
            solarPalettes: SOLAR_PALETTES,
            solarPalettesBySeason: SOLAR_PALETTES_BY_SEASON,
            festivalPalettes: FESTIVAL_PALETTES,
            easterPalettes: EASTER_PALETTES,
            tokens: Object.freeze(mergedTokens),

            // 兼容旧命名
            colorMode: mode,
            themeId: paletteId,
            previewThemeId: previewPaletteId,
            activeTheme: frozenActive,
            savedTheme: frozenSaved,
            themes: frozenPalettes,
          });
        }

        function applyToDom(state) {
          const el = getTarget();
          if (!el) return;

          el.setAttribute('data-he-mode', state.resolvedMode);
          el.setAttribute('data-he-color-mode', state.mode);
          el.setAttribute('data-he-texture', state.texture);
          el.setAttribute('data-he-tone', state.tone);
          el.setAttribute('data-he-motion', state.motion);
          el.setAttribute('data-he-palette', state.activePalette.cssId);
          el.setAttribute('data-he-palette-setting', state.paletteId);
          el.setAttribute('data-he-theme', state.activePalette.cssId);
          el.setAttribute('data-he-theme-setting', state.paletteId);

          if (state.isDark && state.activePalette.deepDark) {
            el.setAttribute('data-he-deep-dark', 'true');
          } else {
            el.removeAttribute('data-he-deep-dark');
          }

          if (state.previewPaletteId) {
            el.setAttribute('data-he-preview', state.previewPaletteId);
          } else {
            el.removeAttribute('data-he-preview');
          }

          if (syncDarkClass && el.classList) {
            el.classList.toggle('dark', state.isDark);
            el.classList.toggle('light', !state.isDark);
          }

          if (el.style) {
            el.style.colorScheme = state.resolvedMode;

            if (injectCssVars) {
              const nextKeys = new Set(Object.keys(state.tokens));
              for (const oldKey of appliedCustomKeys) {
                if (!nextKeys.has(oldKey)) {
                  el.style.removeProperty(oldKey);
                }
              }
              for (const [k, v] of Object.entries(state.tokens)) {
                el.style.setProperty(k, v);
              }
              appliedCustomKeys = nextKeys;
            }
          }

          if (
            bootSnapshotKey &&
            !state.previewPaletteId &&
            !state.isTransient &&
            typeof localStorage !== 'undefined'
          ) {
            try {
              const p = (name) => `--${varPrefix}${name}`;
              const snapshot = {
                m: state.resolvedMode,
                c: state.mode,
                t: state.texture,
                p: state.activePalette.cssId,
                d: Boolean(state.isDark && state.activePalette.deepDark),
                v: {
                  [p('bg')]: state.tokens[p('bg')],
                  [p('panel-bg')]: state.tokens[p('panel-bg')],
                  [p('header-bg')]: state.tokens[p('header-bg')],
                  [p('surface-bg')]: state.tokens[p('surface-bg')],
                  [p('text')]: state.tokens[p('text')],
                  [p('text-secondary')]: state.tokens[p('text-secondary')],
                  [p('primary')]: state.tokens[p('primary')],
                  [p('ink')]: state.tokens[p('ink')],
                  [p('border')]: state.tokens[p('border')],
                },
              };
              localStorage.setItem(bootSnapshotKey, JSON.stringify(snapshot));
            } catch {
              // 隐私模式或无权限存储时静默忽略
            }
          }
        }

        function refresh(notify = true) {
          cachedState = buildState();
          applyToDom(cachedState);
          if (notify) {
            for (const fn of listeners) {
              fn(cachedState);
            }
          }
          return cachedState;
        }

        function handleMediaChange(event) {
          systemDark = Boolean(event.matches);
          if (mode === 'auto') {
            refresh(true);
          }
        }

        function handleVisibilityChange() {
          if (typeof document === 'undefined' || document.visibilityState !== 'visible') return;
          const nextKey = getBeijingYmd(getDate()).key;
          if (nextKey === lastDayKey) return;
          lastDayKey = nextKey;
          if (paletteId === 'auto') {
            refresh(true);
          }
        }

        function handleStorageEvent(event) {
          if (!event || !event.key) return;
          const { key, newValue } = event;
          if (key === keys.mode) {
            const next = VALID_MODES.has(newValue) ? newValue : defaultMode;
            if (next !== mode) {
              mode = next;
              refresh(true);
            }
            return;
          }
          if (key === keys.texture) {
            const next = newValue && textureWhitelist.includes(newValue) ? newValue : safeDefaultTexture;
            if (next !== texture) {
              texture = next;
              refresh(true);
            }
            return;
          }
          if (key === keys.palette) {
            const next = normalizePaletteId(newValue || defaultPalette, solarTermThemes);
            if (next !== paletteId) {
              paletteId = next;
              previewPaletteId = null;
              transientPalette = null;
              refresh(true);
            }
            return;
          }
          if (key === keys.motion) {
            const next = VALID_MOTIONS.has(newValue) ? newValue : defaultMotion;
            if (next !== motion) {
              motion = next;
              refresh(true);
            }
          }
        }

        function init() {
          const savedMode = storage.get(keys.mode, defaultMode);
          const savedTexture = storage.get(keys.texture, safeDefaultTexture);
          const savedPalette = storage.get(keys.palette, defaultPalette);
          const savedMotion = storage.get(keys.motion, defaultMotion);

          if (VALID_MODES.has(savedMode)) {
            mode = savedMode;
          }
          if (savedTexture && textureWhitelist.includes(savedTexture)) {
            texture = savedTexture;
          }
          if (savedPalette) {
            paletteId = normalizePaletteId(savedPalette, solarTermThemes);
          }
          if (VALID_MOTIONS.has(savedMotion)) {
            motion = savedMotion;
          }

          systemDark = detectSystemDark();
          lastDayKey = getBeijingYmd(getDate()).key;

          if (!initialized && isBrowser() && typeof window.matchMedia === 'function') {
            mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
            if (typeof mediaQuery.addEventListener === 'function') {
              mediaQuery.addEventListener('change', handleMediaChange);
            } else if (typeof mediaQuery.addListener === 'function') {
              mediaQuery.addListener(handleMediaChange);
            }
          }
          if (
            autoRefreshOnDayChange &&
            !visibilityBound &&
            typeof document !== 'undefined' &&
            typeof document.addEventListener === 'function'
          ) {
            document.addEventListener('visibilitychange', handleVisibilityChange);
            visibilityBound = true;
          }
          if (
            syncTabs &&
            !storageBound &&
            typeof window !== 'undefined' &&
            typeof window.addEventListener === 'function'
          ) {
            window.addEventListener('storage', handleStorageEvent);
            storageBound = true;
          }

          initialized = true;
          return refresh(true);
        }

        function getState() {
          if (!cachedState) {
            cachedState = buildState();
          }
          return cachedState;
        }

        function setMode(nextMode, { persist = true } = {}) {
          if (!VALID_MODES.has(nextMode)) return getState();
          mode = nextMode;
          if (persist) {
            storage.set(keys.mode, nextMode);
          }
          return refresh(true);
        }

        function toggleMode() {
          return setMode(resolveIsDark() ? 'light' : 'dark');
        }

        function setTexture(nextTexture, { persist = true } = {}) {
          if (!textureWhitelist.includes(nextTexture)) return getState();
          texture = nextTexture;
          if (persist) {
            storage.set(keys.texture, nextTexture);
          }
          return refresh(true);
        }

        function setMotion(nextMotion, { persist = true } = {}) {
          const normalized = nextMotion === true || nextMotion === 'on' ? 'ambient' : nextMotion === false ? 'off' : nextMotion;
          if (!VALID_MOTIONS.has(normalized)) return getState();
          motion = normalized;
          if (persist) {
            storage.set(keys.motion, normalized);
          }
          return refresh(true);
        }

        function toggleMotion() {
          return setMotion(motion === 'off' ? 'ambient' : 'off');
        }

        function setPalette(nextPaletteId, { persist = true } = {}) {
          const normalized = normalizePaletteId(nextPaletteId, solarTermThemes);
          paletteId = normalized;
          previewPaletteId = null;
          transientPalette = null;
          if (persist) {
            storage.set(keys.palette, normalized);
          }
          return refresh(true);
        }

        function setPreview(nextPreviewId) {
          const normalized = nextPreviewId ? normalizePaletteId(nextPreviewId, solarTermThemes) : null;
          if (previewPaletteId === normalized) return getState();
          previewPaletteId = normalized;
          return refresh(true);
        }

        function clearPreview() {
          return setPreview(null);
        }

        function setTransientPalette(resolvedPalette, { notify = false } = {}) {
          transientPalette = resolvedPalette || null;
          return refresh(notify);
        }

        function clearTransientPalette() {
          if (!transientPalette) return getState();
          transientPalette = null;
          return refresh(true);
        }

        function registerPalette(paletteDef) {
          if (!paletteDef || !paletteDef.id) {
            throw new Error('[he-theme] registerPalette requires an object with an `id`.');
          }
          const idx = paletteList.findIndex((item) => item.id === paletteDef.id);
          if (idx >= 0) {
            paletteList[idx] = paletteDef;
          } else {
            paletteList.push(paletteDef);
          }
          return refresh(true);
        }

        function subscribe(listener, { immediate = false } = {}) {
          if (typeof listener !== 'function') return () => {};
          listeners.add(listener);
          if (immediate) {
            listener(getState());
          }
          return () => {
            listeners.delete(listener);
          };
        }

        function destroy() {
          if (mediaQuery) {
            if (typeof mediaQuery.removeEventListener === 'function') {
              mediaQuery.removeEventListener('change', handleMediaChange);
            } else if (typeof mediaQuery.removeListener === 'function') {
              mediaQuery.removeListener(handleMediaChange);
            }
            mediaQuery = null;
          }
          if (visibilityBound && typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
            document.removeEventListener('visibilitychange', handleVisibilityChange);
            visibilityBound = false;
          }
          if (storageBound && typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
            window.removeEventListener('storage', handleStorageEvent);
            storageBound = false;
          }
          listeners.clear();
          initialized = false;
        }

        return {
          init,
          getState,
          setMode,
          toggleMode,
          setTexture,
          setMotion,
          toggleMotion,
          setPalette,
          setPreview,
          clearPreview,
          setTransientPalette,
          clearTransientPalette,
          registerPalette,
          subscribe,
          refresh: () => refresh(true),
          destroy,
          // 兼容旧命名
          setColorMode: setMode,
          toggleColorMode: toggleMode,
          setTheme: setPalette,
          registerTheme: registerPalette,
        };
      }

      let defaultManager = null;

      function getDefaultThemeManager(options) {
        if (!defaultManager) {
          defaultManager = createThemeManager(options);
        }
        return defaultManager;
      }

      function setDefaultThemeManager(manager) {
        defaultManager = manager;
        return manager;
      }

      return {
        createThemeManager,
        getDefaultThemeManager,
        setDefaultThemeManager,
      };
    },

    'picker': function (__heRequire) {
      /**
       * 框架无关的三轴主题选择器 Web Component（<he-theme-picker>）。
       * 支持：
       * - 明暗切换（show-mode，默认开启）
       * - 质感切换：宣笺 / 瓷釉 / 墨印（show-texture，默认关闭，宿主可按需开启）
       * - 天象动效二态开关（show-motion，默认关闭，宿主可按需开启）
       * - 静态预设 + 四时流转（show-palette，默认开启）
       * - 24 节气按四季分组选定（show-solar-terms，默认开启，折叠收纳保持弹窗精巧）
       */

      const { getDefaultThemeManager } = __heRequire('manager');
      const ICON_PALETTE = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/></svg>`;
      const ICON_SUN = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>`;
      const ICON_MOON = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>`;
      const ICON_MONITOR = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="20" height="14" x="2" y="3" rx="2"/><line x1="8" x2="16" y1="21" y2="21"/><line x1="12" x2="12" y1="17" y2="21"/></svg>`;

      const PICKER_STYLES = `
      :host {
        position: relative;
        display: inline-flex;
        align-items: center;
        font-family: var(--he-font-body, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif);
      }

      * {
        box-sizing: border-box;
      }

      .trigger {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 34px;
        height: 34px;
        padding: 0;
        border-radius: var(--he-radius-sm, 8px);
        border: 1px solid transparent;
        background: transparent;
        color: var(--he-text, #1f2937);
        cursor: pointer;
        transition: background-color 0.2s ease, border-color 0.2s ease, color 0.2s ease;
      }

      .trigger:hover,
      .trigger.active {
        background-color: var(--he-hover-bg, rgba(0, 0, 0, 0.04));
        border-color: var(--he-primary, #A3D5E0);
      }

      .trigger:focus-visible,
      .segment-btn:focus-visible,
      .motion-row:focus-visible,
      .option-item:focus-visible,
      .solar-toggle:focus-visible,
      .solar-btn:focus-visible {
        outline: 2px solid var(--he-ink, var(--he-primary, #2E6F7D));
        outline-offset: 2px;
      }

      .popover {
        position: absolute;
        top: calc(100% + 10px);
        right: 0;
        width: min(232px, calc(100vw - 24px));
        max-height: min(80vh, 540px);
        overflow-y: auto;
        padding: 10px;
        border-radius: var(--he-radius-md, 12px);
        background: var(--he-panel-bg, #ffffff);
        backdrop-filter: var(--he-backdrop, none);
        -webkit-backdrop-filter: var(--he-backdrop, none);
        border: var(--he-border-width, 1px) solid var(--he-border, rgba(0, 0, 0, 0.08));
        box-shadow: var(--he-surface-highlight, 0 0 0 0 transparent), var(--he-shadow-md, 0 6px 18px rgba(0, 0, 0, 0.14));
        display: flex;
        flex-direction: column;
        gap: 6px;
        z-index: 1000;
      }

      .popover::-webkit-scrollbar {
        width: 4px;
      }

      .popover::-webkit-scrollbar-thumb {
        background: var(--he-scrollbar-thumb, rgba(0, 0, 0, 0.16));
        border-radius: 2px;
      }

      :host([align="left"]) .popover {
        right: auto;
        left: 0;
      }

      .popover[hidden] {
        display: none;
      }

      .segment-group {
        display: flex;
        gap: 3px;
        padding: 2px;
        border-radius: var(--he-radius-sm, 8px);
        background: var(--he-hover-bg, rgba(0, 0, 0, 0.04));
      }

      .segment-btn {
        flex: 1;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 4px;
        padding: 6px 4px;
        border: none;
        border-radius: calc(var(--he-radius-sm, 8px) - 2px);
        background: transparent;
        color: var(--he-text-secondary, #6b7280);
        font: inherit;
        font-size: 12px;
        cursor: pointer;
        transition: background-color 0.2s ease, color 0.2s ease, box-shadow 0.2s ease;
      }

      .segment-btn:hover {
        background: var(--he-active-bg, rgba(0, 0, 0, 0.06));
      }

      .segment-btn.active {
        background: var(--he-panel-bg, #ffffff);
        color: var(--he-ink, var(--he-accent-text, var(--he-primary, #2E6F7D)));
        font-weight: 600;
        box-shadow: var(--he-shadow-sm, 0 1px 3px rgba(0, 0, 0, 0.12));
      }

      .motion-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        width: 100%;
        padding: 5px 8px;
        border: none;
        border-radius: var(--he-radius-sm, 7px);
        background: transparent;
        color: var(--he-text, #1f2937);
        font: inherit;
        font-size: 12px;
        cursor: pointer;
        transition: background-color 0.18s ease;
      }

      .motion-row:hover {
        background: var(--he-hover-bg, rgba(0, 0, 0, 0.04));
      }

      .motion-pill {
        position: relative;
        width: 32px;
        height: 18px;
        border-radius: 999px;
        background: var(--he-border-strong, rgba(0, 0, 0, 0.2));
        transition: background-color 0.2s ease;
        flex-shrink: 0;
      }

      .motion-pill::after {
        content: "";
        position: absolute;
        top: 2px;
        left: 2px;
        width: 14px;
        height: 14px;
        border-radius: 50%;
        background: var(--he-panel-bg, #ffffff);
        box-shadow: 0 1px 2px rgba(0, 0, 0, 0.2);
        transition: transform 0.2s ease;
      }

      .motion-row[aria-checked="true"] .motion-pill {
        background: var(--he-primary, #2E6F7D);
      }

      .motion-row[aria-checked="true"] .motion-pill::after {
        transform: translateX(14px);
      }

      .sep {
        height: 1px;
        background: var(--he-border, rgba(0, 0, 0, 0.08));
        margin: 2px 0;
      }

      .option-list {
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .option-item {
        display: flex;
        align-items: center;
        gap: 9px;
        width: 100%;
        padding: 5px 8px;
        border: none;
        border-radius: var(--he-radius-sm, 7px);
        background: transparent;
        color: var(--he-text, #1f2937);
        font: inherit;
        font-size: 13px;
        text-align: left;
        white-space: nowrap;
        cursor: pointer;
        transition: background-color 0.18s ease;
      }

      .option-item:hover {
        background: var(--he-hover-bg, rgba(0, 0, 0, 0.04));
      }

      .dot {
        width: 20px;
        height: 20px;
        border-radius: 50%;
        border: 2px solid transparent;
        flex-shrink: 0;
        transition: transform 0.18s ease, box-shadow 0.18s ease;
      }

      .option-item:hover .dot {
        transform: scale(1.1);
      }

      .dot.active {
        border-color: var(--he-panel-bg, #ffffff);
        box-shadow: 0 0 0 2px var(--he-ink, var(--he-saved-primary, var(--he-primary, #2E6F7D)));
      }

      .label {
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .solar-toggle {
        display: flex;
        align-items: center;
        justify-content: space-between;
        width: 100%;
        padding: 5px 8px;
        border: none;
        border-radius: var(--he-radius-sm, 7px);
        background: transparent;
        color: var(--he-text-secondary, #6b7280);
        font: inherit;
        font-size: 12px;
        cursor: pointer;
        transition: background-color 0.18s ease, color 0.18s ease;
      }

      .solar-toggle:hover {
        background: var(--he-hover-bg, rgba(0, 0, 0, 0.04));
        color: var(--he-text, #1f2937);
      }

      .solar-toggle-meta {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        color: var(--he-accent-text, var(--he-primary));
        font-weight: 500;
      }

      .solar-drawer[hidden] {
        display: none;
      }

      .solar-drawer {
        display: flex;
        flex-direction: column;
        gap: 6px;
        padding-top: 4px;
      }

      .season-block {
        display: flex;
        flex-direction: column;
        gap: 4px;
      }

      .season-label {
        font-size: 11px;
        color: var(--he-text-secondary, #6b7280);
        padding-left: 4px;
      }

      .season-grid {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 4px;
      }

      .solar-btn {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 4px 6px;
        border-radius: var(--he-radius-sm, 6px);
        border: 1px solid transparent;
        background: var(--he-hover-bg, rgba(0, 0, 0, 0.03));
        color: var(--he-text, #1f2937);
        font: inherit;
        font-size: 11px;
        cursor: pointer;
        transition: border-color 0.16s ease, background-color 0.16s ease;
      }

      .solar-btn:hover {
        border-color: var(--he-primary);
      }

      .solar-btn.active {
        border-color: var(--he-saved-primary, var(--he-primary));
        background: var(--he-primary-soft, rgba(163, 213, 224, 0.15));
        font-weight: 600;
      }

      .special-section[hidden] {
        display: none;
      }

      .special-section {
        display: flex;
        flex-direction: column;
        gap: 4px;
      }

      .special-grid {
        display: grid;
        grid-template-columns: repeat(2, 1fr);
        gap: 4px;
      }

      .mini-dot {
        width: 10px;
        height: 10px;
        border-radius: 50%;
        flex-shrink: 0;
      }
      `;

      const BaseElement = typeof HTMLElement !== 'undefined' ? HTMLElement : class {};

      function parseBoolAttr(el, name, defaultValue) {
        if (!el.hasAttribute(name)) return defaultValue;
        const val = el.getAttribute(name);
        if (val === '' || val === 'true') return true;
        if (val === 'false') return false;
        return defaultValue;
      }

      class HeThemePickerElement extends BaseElement {
        static get observedAttributes() {
          return ['align', 'show-mode', 'show-mode-switch', 'show-texture', 'show-motion', 'show-palette', 'show-solar-terms', 'show-festivals', 'show-easter'];
        }

        constructor() {
          super();
          this._manager = null;
          this._unsubscribe = null;
          this._open = false;
          this._solarExpanded = false;
          this._renderedPaletteSig = '';
          this._renderedTextureSig = '';
          this._renderedSolar = false;
          this._renderedFestivals = false;
          this._renderedEaster = false;
          this._onDocClick = this._handleDocumentClick.bind(this);
          this._onKeyDown = this._handleKeyDown.bind(this);

          if (this.attachShadow) {
            this._root = this.attachShadow({ mode: 'open' });
            this._root.innerHTML = `
              <style>${PICKER_STYLES}</style>
              <button type="button" class="trigger" part="trigger" aria-haspopup="true" aria-expanded="false" title="主题与配色" aria-label="主题与配色">
                <slot name="trigger">${ICON_PALETTE}</slot>
              </button>
              <div class="popover" part="popover" role="dialog" aria-label="主题与配色" hidden>
                <div class="segment-group mode-switch" part="mode-switch">
                  <button type="button" class="segment-btn" data-mode="light" title="日间模式" aria-label="日间模式">${ICON_SUN}</button>
                  <button type="button" class="segment-btn" data-mode="dark" title="夜间模式" aria-label="夜间模式">${ICON_MOON}</button>
                  <button type="button" class="segment-btn" data-mode="auto" title="跟随系统" aria-label="跟随系统">${ICON_MONITOR}</button>
                </div>
                <div class="segment-group texture-switch" part="texture-switch" hidden></div>
                <div class="segment-group motion-switch" part="motion-switch" role="group" aria-label="天象动效" hidden>
                  <button type="button" class="segment-btn" data-motion="off" title="关闭天象动效">关闭</button>
                  <button type="button" class="segment-btn" data-motion="subtle" title="轻盈天象动效">轻盈</button>
                  <button type="button" class="segment-btn" data-motion="ambient" title="悠然天象动效">悠然</button>
                </div>
                <div class="sep sep-top"></div>
                <div class="option-list" part="options"></div>
                <div class="sep sep-solar"></div>
                <div class="solar-section">
                  <button type="button" class="solar-toggle" aria-expanded="false">
                    <span>二十四节气选色</span>
                    <span class="solar-toggle-meta">
                      <span class="solar-selected-text"></span>
                      <span class="solar-arrow">▾</span>
                    </span>
                  </button>
                  <div class="solar-drawer" hidden></div>
                </div>
                <div class="special-section festival-section" hidden>
                  <div class="season-label">岁时节令</div>
                  <div class="special-grid festival-grid"></div>
                </div>
                <div class="special-section easter-section" hidden>
                  <div class="season-label">隐藏秘色</div>
                  <div class="special-grid easter-grid"></div>
                </div>
              </div>
            `;

            this._triggerEl = this._root.querySelector('.trigger');
            this._popoverEl = this._root.querySelector('.popover');
            this._modeSwitchEl = this._root.querySelector('.mode-switch');
            this._textureSwitchEl = this._root.querySelector('.texture-switch');
            this._motionSwitchEl = this._root.querySelector('.motion-switch');
            this._sepTopEl = this._root.querySelector('.sep-top');
            this._listEl = this._root.querySelector('.option-list');
            this._sepSolarEl = this._root.querySelector('.sep-solar');
            this._solarSectionEl = this._root.querySelector('.solar-section');
            this._solarToggleEl = this._root.querySelector('.solar-toggle');
            this._solarSelectedEl = this._root.querySelector('.solar-selected-text');
            this._solarArrowEl = this._root.querySelector('.solar-arrow');
            this._solarDrawerEl = this._root.querySelector('.solar-drawer');
            this._festivalSectionEl = this._root.querySelector('.festival-section');
            this._festivalGridEl = this._root.querySelector('.festival-grid');
            this._easterSectionEl = this._root.querySelector('.easter-section');
            this._easterGridEl = this._root.querySelector('.easter-grid');

            this._triggerEl.addEventListener('click', (e) => {
              e.stopPropagation();
              this.toggle();
            });

            this._popoverEl.addEventListener('click', (e) => {
              e.stopPropagation();
            });

            this._modeSwitchEl.addEventListener('click', (e) => {
              const btn = e.target.closest('[data-mode]');
              if (!btn) return;
              const mode = btn.getAttribute('data-mode');
              this.manager.setMode(mode);
              this.dispatchEvent(
                new CustomEvent('he-mode-change', { detail: { mode }, bubbles: true, composed: true })
              );
            });

            this._textureSwitchEl.addEventListener('click', (e) => {
              const btn = e.target.closest('[data-texture]');
              if (!btn) return;
              const texture = btn.getAttribute('data-texture');
              this.manager.setTexture(texture);
              this.dispatchEvent(
                new CustomEvent('he-texture-change', { detail: { texture }, bubbles: true, composed: true })
              );
            });

            this._motionSwitchEl.addEventListener('click', (e) => {
              const btn = e.target.closest('[data-motion]');
              if (!btn) return;
              const motion = btn.getAttribute('data-motion');
              if (!motion) return;
              const next = this.manager.setMotion(motion);
              this.dispatchEvent(
                new CustomEvent('he-motion-change', {
                  detail: { motion: next.motion, enabled: next.motion !== 'off' },
                  bubbles: true,
                  composed: true,
                })
              );
            });

            const handlePaletteClick = (e) => {
              const btn = e.target.closest('[data-palette-id]');
              if (!btn) return;
              const id = btn.getAttribute('data-palette-id');
              if (!id) return;
              this.manager.setPalette(id);
              this.dispatchEvent(
                new CustomEvent('he-palette-change', { detail: { paletteId: id }, bubbles: true, composed: true })
              );
              this.dispatchEvent(
                new CustomEvent('he-theme-change', { detail: { themeId: id }, bubbles: true, composed: true })
              );
              this.close({ restoreFocus: true });
            };

            const handlePaletteHover = (e) => {
              const btn = e.target.closest('[data-palette-id]');
              if (!btn) return;
              const id = btn.getAttribute('data-palette-id');
              if (id) this.manager.setPreview(id);
            };

            const handlePaletteLeave = () => {
              this.manager.clearPreview();
            };

            this._listEl.addEventListener('click', handlePaletteClick);
            this._listEl.addEventListener('mouseover', handlePaletteHover);
            this._listEl.addEventListener('mouseleave', handlePaletteLeave);

            this._solarDrawerEl.addEventListener('click', handlePaletteClick);
            this._solarDrawerEl.addEventListener('mouseover', handlePaletteHover);
            this._solarDrawerEl.addEventListener('mouseleave', handlePaletteLeave);

            this._festivalGridEl.addEventListener('click', handlePaletteClick);
            this._festivalGridEl.addEventListener('mouseover', handlePaletteHover);
            this._festivalGridEl.addEventListener('mouseleave', handlePaletteLeave);

            this._easterGridEl.addEventListener('click', handlePaletteClick);
            this._easterGridEl.addEventListener('mouseover', handlePaletteHover);
            this._easterGridEl.addEventListener('mouseleave', handlePaletteLeave);

            this._solarToggleEl.addEventListener('click', () => {
              this._solarExpanded = !this._solarExpanded;
              this._solarDrawerEl.hidden = !this._solarExpanded;
              this._solarToggleEl.setAttribute('aria-expanded', String(this._solarExpanded));
              this._solarArrowEl.textContent = this._solarExpanded ? '▴' : '▾';
              if (this._solarExpanded && typeof this._solarDrawerEl.scrollIntoView === 'function') {
                requestAnimationFrame(() => {
                  this._solarToggleEl.scrollIntoView({ block: 'start', behavior: 'smooth' });
                });
              }
            });
          }
        }

        get manager() {
          if (!this._manager) {
            this._manager = getDefaultThemeManager();
          }
          return this._manager;
        }

        set manager(nextManager) {
          if (this._unsubscribe) {
            this._unsubscribe();
            this._unsubscribe = null;
          }
          this._manager = nextManager;
          if (this.isConnected && this._manager) {
            this._bindManager();
          }
        }

        connectedCallback() {
          this._bindManager();
          this._syncSectionVisibility(this.manager.getState());
          document.addEventListener('click', this._onDocClick);
          document.addEventListener('keydown', this._onKeyDown);
        }

        disconnectedCallback() {
          if (this._unsubscribe) {
            this._unsubscribe();
            this._unsubscribe = null;
          }
          document.removeEventListener('click', this._onDocClick);
          document.removeEventListener('keydown', this._onKeyDown);
          if (this._open) {
            this._manager?.clearPreview();
          }
        }

        attributeChangedCallback() {
          if (this.isConnected) {
            this._syncSectionVisibility(this.manager.getState());
          }
        }

        _bindManager() {
          if (this._unsubscribe) this._unsubscribe();
          this._unsubscribe = this.manager.subscribe((state) => this._render(state), { immediate: true });
        }

        _syncSectionVisibility(state) {
          if (!this._root) return;
          const showMode =
            parseBoolAttr(this, 'show-mode', true) && parseBoolAttr(this, 'show-mode-switch', true);
          const showTexture =
            parseBoolAttr(this, 'show-texture', false) && (state?.textures?.length || 0) > 1;
          const showMotion = parseBoolAttr(this, 'show-motion', false);
          const showPalette = parseBoolAttr(this, 'show-palette', true);
          const showSolarTerms = showPalette && parseBoolAttr(this, 'show-solar-terms', true);
          const showFestivals = showPalette && parseBoolAttr(this, 'show-festivals', false);
          const showEaster = showPalette && parseBoolAttr(this, 'show-easter', false);

          this._modeSwitchEl.hidden = !showMode;
          this._textureSwitchEl.hidden = !showTexture;
          this._motionSwitchEl.hidden = !showMotion;
          this._sepTopEl.hidden = !(showMode || showTexture || showMotion) || !showPalette;
          this._listEl.hidden = !showPalette;
          this._sepSolarEl.hidden = !(showSolarTerms || showFestivals || showEaster);
          this._solarSectionEl.hidden = !showSolarTerms;
          this._festivalSectionEl.hidden = !showFestivals;
          this._easterSectionEl.hidden = !showEaster;
        }

        open() {
          if (this._open) return;
          this._open = true;
          this._popoverEl.hidden = false;
          this._triggerEl.classList.add('active');
          this._triggerEl.setAttribute('aria-expanded', 'true');
        }

        close({ restoreFocus = false } = {}) {
          if (!this._open) return;
          this._open = false;
          this._popoverEl.hidden = true;
          this._triggerEl.classList.remove('active');
          this._triggerEl.setAttribute('aria-expanded', 'false');
          this.manager.clearPreview();
          if (restoreFocus) {
            this._triggerEl?.focus();
          }
        }

        toggle() {
          if (this._open) this.close();
          else this.open();
        }

        _handleDocumentClick(event) {
          if (!this._open) return;
          const path = event.composedPath ? event.composedPath() : [];
          if (!path.includes(this)) {
            this.close();
          }
        }

        _handleKeyDown(event) {
          if (this._open && event.key === 'Escape') {
            this.close({ restoreFocus: true });
          }
        }

        _render(state) {
          if (!this._root) return;
          this._syncSectionVisibility(state);

          // 1. 明暗三段开关
          for (const btn of this._modeSwitchEl.querySelectorAll('[data-mode]')) {
            const active = btn.getAttribute('data-mode') === state.mode;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-pressed', String(active));
          }

          // 2. 质感三段开关
          const texSig = state.textures.map((t) => `${t.id}|${t.name}`).join(';');
          if (texSig !== this._renderedTextureSig) {
            this._renderedTextureSig = texSig;
            this._textureSwitchEl.innerHTML = '';
            for (const tex of state.textures) {
              const btn = document.createElement('button');
              btn.type = 'button';
              btn.className = 'segment-btn';
              btn.setAttribute('data-texture', tex.id);
              btn.title = tex.subtitle || tex.name;
              btn.textContent = tex.name;
              this._textureSwitchEl.appendChild(btn);
            }
          }
          for (const btn of this._textureSwitchEl.querySelectorAll('[data-texture]')) {
            const active = btn.getAttribute('data-texture') === state.texture;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-pressed', String(active));
          }

          // 2.5 天象动效三档分段开关（关闭 / 轻盈 / 悠然）
          for (const btn of this._motionSwitchEl.querySelectorAll('[data-motion]')) {
            const active = btn.getAttribute('data-motion') === state.motion;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-pressed', String(active));
          }

          // 3. 主色彩列表（四时流转 + 静态传统色）
          const palSig = state.palettes
            .map((t) => `${t.id}|${t.displayName || t.name}|${t.swatch || t.light?.fill || ''}`)
            .join(';');

          if (palSig !== this._renderedPaletteSig) {
            this._renderedPaletteSig = palSig;
            this._listEl.innerHTML = '';
            for (const item of state.palettes) {
              const btn = document.createElement('button');
              btn.type = 'button';
              btn.className = 'option-item';
              btn.setAttribute('data-palette-id', item.id);

              const dot = document.createElement('span');
              dot.className = 'dot';
              dot.style.background = item.swatch || item.light?.fill || '#ccc';
              if (item.id === 'ink') {
                dot.style.borderColor = 'var(--he-border-strong, rgba(0, 0, 0, 0.2))';
              }

              const label = document.createElement('span');
              label.className = 'label';
              label.textContent = item.displayName || item.name;

              btn.append(dot, label);
              this._listEl.appendChild(btn);
            }
          }

          for (const btn of this._listEl.querySelectorAll('[data-palette-id]')) {
            const active = btn.getAttribute('data-palette-id') === state.paletteId;
            const dot = btn.querySelector('.dot');
            if (dot) dot.classList.toggle('active', active);
            btn.setAttribute('aria-current', active ? 'true' : 'false');
          }

          // 4. 24 节气四季分组抽屉
          if (!this._renderedSolar && state.solarPalettesBySeason?.length) {
            this._renderedSolar = true;
            this._solarDrawerEl.innerHTML = '';
            for (const group of state.solarPalettesBySeason) {
              const block = document.createElement('div');
              block.className = 'season-block';

              const title = document.createElement('div');
              title.className = 'season-label';
              title.textContent = `${group.season}季`;

              const grid = document.createElement('div');
              grid.className = 'season-grid';

              for (const item of group.items) {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'solar-btn';
                btn.setAttribute('data-palette-id', item.id);
                btn.title = `${item.name} · ${item.note}`;

                const dot = document.createElement('span');
                dot.className = 'mini-dot';
                dot.style.background = item.swatch;

                const text = document.createElement('span');
                text.textContent = item.term;

                btn.append(dot, text);
                grid.appendChild(btn);
              }

              block.append(title, grid);
              this._solarDrawerEl.appendChild(block);
            }
          }

          const isLockedSolar = state.paletteId.startsWith('solar-');
          this._solarSelectedEl.textContent = isLockedSolar
            ? state.savedPalette.solarTerm || state.savedPalette.term || ''
            : '';

          for (const btn of this._solarDrawerEl.querySelectorAll('[data-palette-id]')) {
            const active = btn.getAttribute('data-palette-id') === state.paletteId;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-current', active ? 'true' : 'false');
          }

          // 5. 岁时节令 & 隐藏秘色（可选）
          if (!this._renderedFestivals && state.festivalPalettes?.length) {
            this._renderedFestivals = true;
            this._festivalGridEl.innerHTML = '';
            for (const item of state.festivalPalettes) {
              const btn = document.createElement('button');
              btn.type = 'button';
              btn.className = 'solar-btn';
              btn.setAttribute('data-palette-id', item.id);
              btn.title = item.note ? `${item.name} · ${item.note}` : item.name;
              const dot = document.createElement('span');
              dot.className = 'mini-dot';
              dot.style.background = item.swatch;
              const text = document.createElement('span');
              text.textContent = item.name.split('·')[0];
              btn.append(dot, text);
              this._festivalGridEl.appendChild(btn);
            }
          }
          for (const btn of this._festivalGridEl.querySelectorAll('[data-palette-id]')) {
            const active = btn.getAttribute('data-palette-id') === state.paletteId;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-current', active ? 'true' : 'false');
          }

          if (!this._renderedEaster && state.easterPalettes?.length) {
            this._renderedEaster = true;
            this._easterGridEl.innerHTML = '';
            for (const item of state.easterPalettes) {
              const btn = document.createElement('button');
              btn.type = 'button';
              btn.className = 'solar-btn';
              btn.setAttribute('data-palette-id', item.id);
              btn.title = item.note ? `${item.name} · ${item.note}` : item.name;
              const dot = document.createElement('span');
              dot.className = 'mini-dot';
              dot.style.background = item.swatch;
              const text = document.createElement('span');
              text.textContent = item.name.split('·')[0];
              btn.append(dot, text);
              this._easterGridEl.appendChild(btn);
            }
          }
          for (const btn of this._easterGridEl.querySelectorAll('[data-palette-id]')) {
            const active = btn.getAttribute('data-palette-id') === state.paletteId;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-current', active ? 'true' : 'false');
          }
        }
      }

      function registerThemePicker(tagName = 'he-theme-picker') {
        if (typeof customElements === 'undefined') return;
        if (!customElements.get(tagName)) {
          customElements.define(tagName, HeThemePickerElement);
        }
      }

      function mountThemePicker(container, options = {}) {
        const {
          manager = getDefaultThemeManager(),
          align = 'right',
          showMode = true,
          showTexture = false,
          showMotion = false,
          showPalette = true,
          showSolarTerms = true,
          showFestivals = false,
          showEaster = false,
          tagName = 'he-theme-picker',
        } = options;
        registerThemePicker(tagName);
        const el = document.createElement(tagName);
        el.setAttribute('align', align);
        el.setAttribute('show-mode', String(showMode));
        el.setAttribute('show-texture', String(showTexture));
        el.setAttribute('show-motion', String(showMotion));
        el.setAttribute('show-palette', String(showPalette));
        el.setAttribute('show-solar-terms', String(showSolarTerms));
        el.setAttribute('show-festivals', String(showFestivals));
        el.setAttribute('show-easter', String(showEaster));
        el.manager = manager;
        container.appendChild(el);
        return {
          element: el,
          destroy() {
            el.remove();
          },
        };
      }

      registerThemePicker();

      return {
        registerThemePicker,
        mountThemePicker,
        HeThemePickerElement,
      };
    },

    'atmosphere': function (__heRequire) {
      /**
       * @heshe/theme/atmosphere — 克制而精细的中国风天象与岁时氛围引擎（Canvas 2D · 零依赖）
       *
       * 设计哲学：少而精，不喧宾夺主，细细琢磨见物理细节。
       * 仅在精选的 5 大节气 + 4 大传统节令 + 2 款隐藏秘色触发，其余节气与静态色保持静谧留白：
       * - 节气（5）：惊蛰（远雷桃夭）/ 清明（三层烟雨与溅起水花涟漪）/ 大暑（呼吸流萤）/ 寒露（空气动力学落枫）/ 大雪（三层景深静雪）
       * - 节令（4）：岁朝（升空垂柳烟花）/ 上元（三层景深孔明灯海）/ 端午（烟波水纹与艾叶）/ 中秋（云掩明月银边与金桂）
       * - 秘色（2）：千里江山（青绿岚烟与泥金微芒）/ 汝窑天青（蝉翼开片与釉面流光）
       */

      const CURATED_ATMOSPHERE_MAP = {
        'solar-jingzhe': 'jingzhe',
        'solar-qingming': 'qingming',
        'solar-dashu': 'dashu',
        'solar-hanlu': 'hanlu',
        'solar-daxue': 'daxue',
        'fest-spring': 'spring',
        'fest-lantern': 'lantern',
        'fest-dragon': 'dragon',
        'fest-midautumn': 'midautumn',
        'easter-qianli': 'qianli',
        'easter-ruyao': 'ruyao',
      };

      function resolveAtmosphereScene(paletteOrId) {
        if (!paletteOrId) return null;
        if (typeof paletteOrId === 'string') {
          return CURATED_ATMOSPHERE_MAP[paletteOrId] || null;
        }
        const key = paletteOrId.cssId || paletteOrId.id;
        return CURATED_ATMOSPHERE_MAP[key] || null;
      }

      const rand = (min, max) => min + Math.random() * (max - min);
      const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

      /** 偏向左右留白边缘取 X 坐标，避免大元素遮挡中央正文 */
      function randEdgeX(width, edgeBand = 0.26) {
        if (Math.random() < 0.5) return rand(width * 0.02, width * edgeBand);
        return rand(width * (1 - edgeBand), width * 0.98);
      }

      /** 构造汝窑蝉翼开片折线分支 */
      function buildCrackleSegments(ox, oy, baseAngle, depth = 0) {
        const segs = [];
        let x = ox;
        let y = oy;
        let ang = baseAngle;
        const steps = depth === 0 ? Math.floor(rand(6, 10)) : Math.floor(rand(3, 6));
        for (let i = 0; i < steps; i++) {
          const len = rand(22, 48) * (depth === 0 ? 1 : 0.68);
          ang += rand(-0.42, 0.42);
          const nx = x + Math.cos(ang) * len;
          const ny = y + Math.sin(ang) * len;
          segs.push({ x1: x, y1: y, x2: nx, y2: ny, secondary: depth > 0 });
          if (depth < 1 && Math.random() < 0.52) {
            const side = Math.random() < 0.5 ? 1 : -1;
            segs.push(...buildCrackleSegments(nx, ny, ang + side * rand(0.55, 1.08), depth + 1));
          }
          x = nx;
          y = ny;
        }
        return segs;
      }

      /** 绘制逼真五裂枫叶剪影 */
      function drawMapleLeaf(ctx, size) {
        ctx.beginPath();
        // 叶柄起点
        ctx.moveTo(0, size * 0.65);
        ctx.lineTo(0, size * 0.3);
        // 左下小裂
        ctx.lineTo(-size * 0.42, size * 0.34);
        ctx.lineTo(-size * 0.28, size * 0.12);
        // 左中主裂
        ctx.lineTo(-size * 0.78, -size * 0.04);
        ctx.lineTo(-size * 0.36, -size * 0.14);
        // 顶中主裂
        ctx.lineTo(-size * 0.44, -size * 0.48);
        ctx.lineTo(-size * 0.16, -size * 0.34);
        ctx.lineTo(0, -size * 0.92);
        ctx.lineTo(size * 0.16, -size * 0.34);
        ctx.lineTo(size * 0.44, -size * 0.48);
        // 右中主裂
        ctx.lineTo(size * 0.36, -size * 0.14);
        ctx.lineTo(size * 0.78, -size * 0.04);
        // 右下小裂
        ctx.lineTo(size * 0.28, size * 0.12);
        ctx.lineTo(size * 0.42, size * 0.34);
        ctx.lineTo(0, size * 0.3);
        ctx.closePath();
      }

      /** 绘制带微缺口的真实桃花瓣 */
      function drawPeachPetal(ctx, size) {
        ctx.beginPath();
        ctx.moveTo(0, size * 0.65);
        ctx.bezierCurveTo(-size * 0.62, size * 0.25, -size * 0.58, -size * 0.42, -size * 0.12, -size * 0.62);
        ctx.quadraticCurveTo(0, -size * 0.42, size * 0.12, -size * 0.62);
        ctx.bezierCurveTo(size * 0.58, -size * 0.42, size * 0.62, size * 0.25, 0, size * 0.65);
        ctx.closePath();
      }

      /** 绘制精细六角雪晶（用于极稀疏近景雪花） */
      function drawSnowCrystal(ctx, r) {
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3;
          const x2 = Math.cos(a) * r;
          const y2 = Math.sin(a) * r;
          ctx.moveTo(0, 0);
          ctx.lineTo(x2, y2);
          // 枝杈
          const bx = Math.cos(a) * r * 0.58;
          const by = Math.sin(a) * r * 0.58;
          const br = r * 0.32;
          ctx.moveTo(bx, by);
          ctx.lineTo(bx + Math.cos(a + 0.65) * br, by + Math.sin(a + 0.65) * br);
          ctx.moveTo(bx, by);
          ctx.lineTo(bx + Math.cos(a - 0.65) * br, by + Math.sin(a - 0.65) * br);
        }
      }

      /**
       * 创建中国风天象氛围渲染器（支持二态开/关 setEnabled，关闭时彻底停帧清空、零开销）。
       * @param {HTMLCanvasElement} canvas
       * @param {{ enabled?: boolean, respectReducedMotion?: boolean }} [options]
       */
      function createAtmosphere(canvas, options = {}) {
        const { enabled: initialEnabled = true, respectReducedMotion = true } = options;
        const ctx = canvas && typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
        const reduced =
          respectReducedMotion &&
          typeof window !== 'undefined' &&
          typeof window.matchMedia === 'function' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches;

        if (!canvas || !ctx || reduced) {
          return {
            setScene() {},
            setEnabled() {},
            isEnabled: () => false,
            burst() {},
            destroy() {},
            getScene: () => null,
          };
        }

        let width = window.innerWidth;
        let height = window.innerHeight;
        let dpr = Math.min(window.devicePixelRatio || 1, 2);
        let enabled = Boolean(initialEnabled);
        let activeScene = null;
        let desiredScene = null;
        let isDark = false;
        let sceneOpacity = 0;
        let fadeTarget = 0;
        let pendingScene = null;
        let raf = 0;
        let lastTs = 0;
        let state = {};
        let celebrationBursts = [];

        function resize() {
          width = window.innerWidth;
          height = window.innerHeight;
          dpr = Math.min(window.devicePixelRatio || 1, 2);
          canvas.width = Math.round(width * dpr);
          canvas.height = Math.round(height * dpr);
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          if (enabled && (activeScene || celebrationBursts.length > 0) && !raf && document.hidden) {
            renderOnce();
          }
        }
        resize();
        window.addEventListener('resize', resize);

        /* ================= 场景初始化 ================= */

        function initScene(scene) {
          if (scene === 'qingming') {
            // 三层景深江南烟雨 + 落点水花 + 涟漪
            const drops = [];
            for (let i = 0; i < 64; i++) {
              const z = i < 28 ? rand(0.2, 0.45) : i < 54 ? rand(0.45, 0.78) : rand(0.78, 1.0);
              drops.push({
                x: rand(-80, width + 140),
                y: rand(-height, height),
                z,
                len: 14 + z * 28,
                speed: 320 + z * 420,
                hitHeader: z > 0.55 && Math.random() < 0.22,
              });
            }
            state = { drops, splashes: [], ripples: [], mistPhase: 0 };
          } else if (scene === 'jingzhe') {
            // 远天柔和春雷 + 7 瓣 3D 翻滚桃花瓣
            const petals = [];
            for (let i = 0; i < 8; i++) {
              const z = i < 2 ? rand(0.35, 0.55) : i < 6 ? rand(0.58, 0.85) : rand(0.9, 1.05);
              petals.push({
                x: rand(-40, width + 40),
                y: rand(-40, height),
                z,
                size: 5.5 + z * 5.5,
                vx: 14 + z * 24,
                vy: 12 + z * 18,
                rot: rand(0, Math.PI * 2),
                vrot: rand(-1.3, 1.3),
                flip: rand(0, Math.PI * 2),
                vflip: rand(1.4, 2.8),
                phase: rand(0, Math.PI * 2),
              });
            }
            state = {
              petals,
              lightningCooldown: rand(4.5, 8.5),
              lightningGlow: 0,
              lightningSecond: 0,
              lightningX: width * 0.78,
            };
          } else if (scene === 'dashu') {
            // 腐草为萤：有机航迹 + 真实生物呼吸频闪 + 景深散景
            const flies = [];
            for (let i = 0; i < 16; i++) {
              const z = i < 6 ? rand(0.35, 0.58) : i < 13 ? rand(0.6, 0.88) : rand(0.92, 1.15);
              flies.push({
                x: z > 0.9 ? randEdgeX(width, 0.28) : rand(width * 0.04, width * 0.96),
                y: rand(height * 0.16, height * 0.92),
                z,
                angle: rand(0, Math.PI * 2),
                turnVel: rand(-0.4, 0.4),
                speed: 8 + z * 14,
                cycle: rand(3.2, 5.8),
                phase: rand(0, 6),
              });
            }
            state = { flies };
          } else if (scene === 'hanlu') {
            // 寒露丹枫：7 片空气动力学摆动五裂枫叶
            const leaves = [];
            for (let i = 0; i < 7; i++) {
              const z = i < 2 ? rand(0.45, 0.65) : i < 6 ? rand(0.68, 0.92) : 1.05;
              leaves.push({
                x: i === 6 ? randEdgeX(width, 0.22) : rand(0, width),
                y: rand(-40, height),
                z,
                size: 8 + z * 7.5,
                swingAmp: rand(32, 62),
                swingFreq: rand(0.85, 1.35),
                phase: rand(0, Math.PI * 2),
                fallSpeed: 16 + z * 16,
                driftX: rand(6, 16),
                hueShift: rand(-10, 14),
              });
            }
            state = { leaves };
          } else if (scene === 'daxue') {
            // 大雪素雪：三层景深飘雪 + 极稀疏 4 朵六角冰晶 + 落地轻融
            const flakes = [];
            for (let i = 0; i < 42; i++) {
              const z = i < 20 ? rand(0.2, 0.46) : i < 38 ? rand(0.48, 0.82) : rand(0.88, 1.1);
              flakes.push({
                x: z > 0.88 ? randEdgeX(width, 0.28) : rand(0, width),
                y: rand(0, height),
                z,
                crystal: i >= 38,
                r: i >= 38 ? rand(5.5, 8.2) : 1.1 + z * 2.4,
                vy: 14 + z * 26,
                swayAmp: rand(8, 22),
                swayFreq: rand(0.45, 0.95),
                rot: rand(0, Math.PI * 2),
                vrot: rand(-0.45, 0.45),
                phase: rand(0, Math.PI * 2),
              });
            }
            state = { flakes };
          } else if (scene === 'spring') {
            // 岁朝朱金：升空拖尾 + 垂柳金菊烟花 + 轻柔金箔
            const foils = [];
            for (let i = 0; i < 16; i++) {
              foils.push({
                x: randEdgeX(width, 0.34),
                y: rand(0, height),
                vx: rand(-7, 7),
                vy: rand(10, 22),
                size: rand(2.2, 4.0),
                rot: rand(0, Math.PI * 2),
                vrot: rand(-1.5, 1.5),
                phase: rand(0, Math.PI * 2),
                gold: Math.random() < 0.72,
              });
            }
            state = {
              foils,
              rockets: [],
              shells: [],
              launchCooldown: 0.4,
            };
          } else if (scene === 'lantern') {
            // 上元灯火：三层景深孔明灯海（远景星灯 + 中景纸灯 + 左右留白偶现近景虚化灯）
            const lanterns = [];
            for (let i = 0; i < 22; i++) {
              const layer = i < 12 ? 0 : i < 20 ? 1 : 2;
              const z = layer === 0 ? rand(0.24, 0.44) : layer === 1 ? rand(0.55, 0.85) : rand(1.05, 1.3);
              lanterns.push({
                layer,
                z,
                x: layer === 2 ? randEdgeX(width, 0.18) : rand(width * 0.04, width * 0.96),
                y: rand(height * 0.06, height * 1.02),
                vy: -(8 + z * 18),
                swayAmp: 6 + z * 14,
                swayFreq: rand(0.45, 0.85),
                phase: rand(0, Math.PI * 2),
              });
            }
            state = { lanterns };
          } else if (scene === 'dragon') {
            // 端午艾青：底部青绿水面同心涟漪 + 稀疏艾蒲细叶
            const ripples = [];
            for (let i = 0; i < 6; i++) {
              ripples.push({
                x: rand(width * 0.08, width * 0.92),
                y: rand(height * 0.72, height * 0.96),
                r: rand(10, 70),
                maxR: rand(75, 135),
                speed: rand(12, 20),
              });
            }
            const leaves = [];
            for (let i = 0; i < 6; i++) {
              leaves.push({
                x: randEdgeX(width, 0.32),
                y: rand(0, height * 0.8),
                vx: rand(26, 48),
                vy: rand(12, 24),
                len: rand(16, 28),
                rot: rand(-0.4, 0.4),
                vrot: rand(-0.8, 0.8),
                phase: rand(0, Math.PI * 2),
              });
            }
            state = { ripples, leaves };
          } else if (scene === 'midautumn') {
            // 中秋桂魄：满月（带月海微影）+ 飘过月面泛银边的薄云 + 稀疏金桂四瓣花
            const clouds = [
              { x: width * 0.72, y: height * 0.17, w: 210, h: 36, vx: 9, alpha: 0.42 },
              { x: width * 0.94, y: height * 0.21, w: 165, h: 28, vx: 6.5, alpha: 0.34 },
            ];
            const blossoms = [];
            for (let i = 0; i < 16; i++) {
              blossoms.push({
                x: rand(width * 0.08, width * 0.98),
                y: rand(0, height),
                vx: rand(-14, -5),
                vy: rand(12, 24),
                size: rand(2.5, 4.2),
                rot: rand(0, Math.PI * 2),
                vrot: rand(-1.6, 1.6),
                phase: rand(0, Math.PI * 2),
              });
            }
            state = { clouds, blossoms };
          } else if (scene === 'qianli') {
            // 千里江山：三层缓慢横移青绿水墨岚烟 + 侧光微闪的矿物泥金粉
            const mists = [
              { x: width * 0.15, y: height * 0.28, rx: 320, ry: 72, vx: 11, hue: 'jade' },
              { x: width * 0.75, y: height * 0.56, rx: 360, ry: 86, vx: -8, hue: 'gold' },
              { x: width * 0.42, y: height * 0.82, rx: 300, ry: 68, vx: 7, hue: 'jade' },
            ];
            const motes = [];
            for (let i = 0; i < 26; i++) {
              motes.push({
                x: rand(0, width),
                y: rand(0, height),
                vx: rand(4, 12),
                vy: rand(-5, 4),
                r: rand(0.9, 2.2),
                phase: rand(0, Math.PI * 2),
                gold: Math.random() < 0.78,
              });
            }
            state = { mists, motes };
          } else if (scene === 'ruyao') {
            // 汝窑天青：边角徐徐生长的蟹爪蝉翼开片 + 偶尔拂过的珍珠釉光带
            state = {
              networks: [spawnCrackleNetwork(), spawnCrackleNetwork()],
              sheenProgress: -0.4,
              sheenCooldown: rand(3.5, 6.5),
            };
          } else {
            state = {};
          }
        }

        function spawnCrackleNetwork() {
          const corners = [
            [rand(0, width * 0.11), rand(64, height * 0.22), rand(0.22, 0.88)],
            [rand(width * 0.89, width), rand(64, height * 0.26), rand(2.26, 2.92)],
            [rand(0, width * 0.13), rand(height * 0.76, height), rand(-0.88, -0.22)],
            [rand(width * 0.87, width), rand(height * 0.74, height), rand(-2.92, -2.26)],
          ];
          const [ox, oy, ang] = corners[Math.floor(Math.random() * corners.length)];
          return {
            segs: buildCrackleSegments(ox, oy, ang, 0),
            progress: 0,
            life: 0,
            maxLife: rand(8, 12),
            growRate: rand(0.22, 0.34),
          };
        }

        function spawnSpringRocket() {
          const x = randEdgeX(width, 0.25);
          const targetY = rand(height * 0.16, height * 0.34);
          state.rockets.push({
            x,
            y: height * 0.68,
            vx: rand(-14, 14),
            vy: -rand(240, 310),
            targetY,
            trail: [],
          });
        }

        function explodeWillowShell(cx, cy, targetList, palette) {
          const count = Math.floor(rand(28, 38));
          const colors = palette || (isDark
            ? ['#F8D57E', '#F07D6E', '#FFEAB0', '#E59A54']
            : ['#C4382E', '#C98F24', '#B22E24', '#D9A438']);
          const sparks = [];
          for (let i = 0; i < count; i++) {
            const ang = (i / count) * Math.PI * 2 + rand(-0.07, 0.07);
            const speed = rand(52, 118);
            sparks.push({
              x: cx,
              y: cy,
              px: cx,
              py: cy,
              vx: Math.cos(ang) * speed,
              vy: Math.sin(ang) * speed,
              color: colors[i % colors.length],
              r: rand(1.1, 2.1),
              age: 0,
              maxAge: rand(1.8, 2.6),
              twinklePhase: rand(0, Math.PI * 2),
            });
          }
          targetList.push({ sparks, flash: 1 });
        }

        /* ================= 逐场景精细绘制 ================= */

        function drawQingming(dt) {
          // 顶部极淡江南水雾
          const mistGrad = ctx.createLinearGradient(0, 0, 0, height * 0.38);
          mistGrad.addColorStop(0, isDark ? 'rgba(130, 178, 162, 0.09)' : 'rgba(109, 168, 139, 0.08)');
          mistGrad.addColorStop(1, 'rgba(109, 168, 139, 0)');
          ctx.fillStyle = mistGrad;
          ctx.fillRect(0, 0, width, height * 0.38);

          const windRatio = -0.17; // 约 10° 轻风斜雨
          const floorY = height - 18;
          const headerY = 61;

          for (const d of state.drops) {
            d.y += d.speed * dt;
            d.x += d.speed * windRatio * dt;

            // 雨滴撞击书眉下沿产生微溅水珠
            if (d.hitHeader && d.y >= headerY && d.y - d.speed * dt < headerY && state.splashes.length < 24) {
              for (let k = 0; k < 2; k++) {
                state.splashes.push({
                  x: d.x,
                  y: headerY,
                  vx: rand(-34, 24),
                  vy: -rand(24, 56),
                  age: 0,
                  maxAge: rand(0.28, 0.46),
                  r: rand(0.9, 1.5),
                });
              }
            }

            // 雨滴落至底部水面：溅起微水珠 + 扩散椭圆涟漪
            if (d.y > floorY) {
              if (d.z > 0.5 && state.ripples.length < 18 && Math.random() < 0.42) {
                state.ripples.push({
                  x: clamp(d.x, 12, width - 12),
                  y: rand(height - 54, height - 12),
                  r: 2,
                  maxR: 16 + d.z * 26,
                  alpha: 0.2 + d.z * 0.22,
                });
                for (let k = 0; k < 3; k++) {
                  state.splashes.push({
                    x: d.x,
                    y: height - 22,
                    vx: rand(-40, 40),
                    vy: -rand(40, 88) * d.z,
                    age: 0,
                    maxAge: rand(0.32, 0.52),
                    r: rand(0.9, 1.6),
                  });
                }
              }
              d.y = rand(-120, -10);
              d.x = rand(-40, width + 180);
            }

            const alpha = (isDark ? 0.12 : 0.11) + d.z * (isDark ? 0.24 : 0.2);
            ctx.strokeStyle = isDark
              ? `rgba(176, 224, 206, ${alpha})`
              : `rgba(56, 114, 92, ${alpha})`;
            ctx.lineWidth = 0.65 + d.z * 0.75;
            ctx.beginPath();
            ctx.moveTo(d.x, d.y);
            ctx.lineTo(d.x - d.len * windRatio, d.y - d.len);
            ctx.stroke();
          }

          // 绘制微水花抛物线弹跳
          for (let i = state.splashes.length - 1; i >= 0; i--) {
            const s = state.splashes[i];
            s.age += dt;
            if (s.age >= s.maxAge) {
              state.splashes.splice(i, 1);
              continue;
            }
            s.vy += 260 * dt;
            s.x += s.vx * dt;
            s.y += s.vy * dt;
            const a = (1 - s.age / s.maxAge) * (isDark ? 0.55 : 0.46);
            ctx.fillStyle = isDark ? `rgba(190, 232, 214, ${a})` : `rgba(56, 114, 92, ${a})`;
            ctx.beginPath();
            ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
            ctx.fill();
          }

          // 绘制底部透视椭圆涟漪
          for (let i = state.ripples.length - 1; i >= 0; i--) {
            const r = state.ripples[i];
            r.r += 26 * dt;
            if (r.r >= r.maxR) {
              state.ripples.splice(i, 1);
              continue;
            }
            const a = (1 - r.r / r.maxR) * r.alpha;
            ctx.strokeStyle = isDark ? `rgba(176, 224, 206, ${a})` : `rgba(56, 114, 92, ${a})`;
            ctx.lineWidth = 0.9;
            ctx.beginPath();
            ctx.ellipse(r.x, r.y, r.r, r.r * 0.28, 0, 0, Math.PI * 2);
            ctx.stroke();
          }
        }

        function drawJingzhe(dt, t) {
          // 远天云层深处极柔的春雷微光（双脉冲闷雷，克制不刺眼）
          state.lightningCooldown -= dt;
          if (state.lightningCooldown <= 0) {
            state.lightningGlow = 1;
            state.lightningSecond = 0.24;
            state.lightningX = rand(width * 0.62, width * 0.9);
            state.lightningCooldown = rand(8.5, 13.5);
          }
          if (state.lightningSecond > 0) {
            state.lightningSecond -= dt;
            if (state.lightningSecond <= 0) state.lightningGlow = Math.max(state.lightningGlow, 0.72);
          }
          if (state.lightningGlow > 0.01) {
            const rg = ctx.createRadialGradient(state.lightningX, height * 0.06, 10, state.lightningX, height * 0.06, width * 0.36);
            const peak = (isDark ? 0.16 : 0.12) * state.lightningGlow;
            rg.addColorStop(0, isDark ? `rgba(255, 232, 238, ${peak})` : `rgba(255, 244, 246, ${peak})`);
            rg.addColorStop(1, 'rgba(255, 232, 238, 0)');
            ctx.fillStyle = rg;
            ctx.fillRect(0, 0, width, height * 0.52);
            state.lightningGlow *= Math.pow(0.03, dt);
          }

          // 3D 翻滚桃花瓣
          for (const p of state.petals) {
            p.x += (p.vx + Math.sin(t * 1.2 + p.phase) * 14) * dt;
            p.y += (p.vy + Math.cos(t * 0.9 + p.phase) * 5) * dt;
            p.rot += p.vrot * dt;
            p.flip += p.vflip * dt;
            if (p.y > height + 24 || p.x > width + 24) {
              p.y = rand(-30, height * 0.25);
              p.x = rand(-30, width * 0.75);
            }
            const scaleY = 0.28 + Math.abs(Math.cos(p.flip)) * 0.72;
            const shade = Math.cos(p.flip) > 0;
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(p.rot);
            ctx.scale(1, scaleY);
            const baseAlpha = 0.26 + p.z * 0.26;
            ctx.fillStyle = shade
              ? isDark ? `rgba(247, 178, 194, ${baseAlpha})` : `rgba(232, 134, 154, ${baseAlpha})`
              : isDark ? `rgba(218, 128, 148, ${baseAlpha * 0.85})` : `rgba(198, 96, 118, ${baseAlpha * 0.85})`;
            drawPeachPetal(ctx, p.size);
            ctx.fill();
            ctx.restore();
          }
        }

        function drawDashu(dt, t) {
          // 腐草为萤：有机航迹 + 生物发光曲线 + 景深光斑
          for (const f of state.flies) {
            f.turnVel += rand(-0.9, 0.9) * dt;
            f.turnVel = clamp(f.turnVel, -0.75, 0.75);
            f.angle += f.turnVel * dt;
            f.x += Math.cos(f.angle) * f.speed * dt;
            f.y += Math.sin(f.angle) * f.speed * dt;
            if (f.x < -20) f.x = width + 20;
            if (f.x > width + 20) f.x = -20;
            if (f.y < 64) f.angle = Math.abs(f.angle);
            if (f.y > height - 24) f.angle = -Math.abs(f.angle);

            // 生物脉冲发光包络（暗滑时间长，亮起短促柔和）
            const wave = 0.5 + 0.5 * Math.sin(((t + f.phase) / f.cycle) * Math.PI * 2);
            const pulse = 0.08 + 0.92 * Math.pow(wave, 3.6);
            const haloR = (6 + f.z * 14) * (0.75 + 0.35 * pulse);
            const alpha = pulse * (isDark ? 0.68 : 0.44) * (0.55 + f.z * 0.45);

            const rg = ctx.createRadialGradient(f.x, f.y, 0.5, f.x, f.y, haloR);
            rg.addColorStop(0, isDark ? `rgba(246, 236, 150, ${alpha})` : `rgba(198, 162, 42, ${alpha})`);
            rg.addColorStop(0.35, isDark ? `rgba(214, 206, 92, ${alpha * 0.42})` : `rgba(182, 148, 36, ${alpha * 0.35})`);
            rg.addColorStop(1, 'rgba(214, 206, 92, 0)');
            ctx.fillStyle = rg;
            ctx.beginPath();
            ctx.arc(f.x, f.y, haloR, 0, Math.PI * 2);
            ctx.fill();

            // 萤虫暖亮内核
            if (pulse > 0.35) {
              ctx.fillStyle = isDark
                ? `rgba(255, 252, 210, ${alpha * 1.15})`
                : `rgba(235, 198, 72, ${alpha * 1.1})`;
              ctx.beginPath();
              ctx.arc(f.x, f.y, 1.1 + f.z * 0.9, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }

        function drawHanlu(dt, t) {
          // 寒露落枫：空气动力学摆动 + 五裂真实枫叶剪影
          for (const l of state.leaves) {
            const swayPhase = t * l.swingFreq + l.phase;
            const swayVel = Math.cos(swayPhase) * l.swingAmp;
            // 摆到端点时垂直速度变慢（真实滑翔停顿感）
            const glideFactor = 0.52 + 0.48 * Math.abs(Math.cos(swayPhase));
            l.x += (swayVel + l.driftX) * dt;
            l.y += l.fallSpeed * glideFactor * dt;

            if (l.y > height + 30 || l.x > width + 40) {
              l.y = -24;
              l.x = rand(-20, width * 0.88);
            }

            const tilt = Math.sin(swayPhase) * 0.68;
            const foreshorten = 0.45 + 0.55 * Math.abs(Math.cos(swayPhase * 0.85));
            const a = 0.28 + l.z * 0.3;

            ctx.save();
            ctx.translate(l.x, l.y);
            ctx.rotate(tilt);
            ctx.scale(1, foreshorten);
            ctx.fillStyle = isDark
              ? `rgba(228, ${Math.round(118 + l.hueShift)}, 96, ${a})`
              : `rgba(188, ${Math.round(68 + l.hueShift)}, 52, ${a})`;
            drawMapleLeaf(ctx, l.size);
            ctx.fill();

            // 细微叶脉
            ctx.strokeStyle = isDark ? `rgba(255, 210, 180, ${a * 0.35})` : `rgba(120, 34, 24, ${a * 0.28})`;
            ctx.lineWidth = 0.65;
            ctx.beginPath();
            ctx.moveTo(0, l.size * 0.58);
            ctx.lineTo(0, -l.size * 0.62);
            ctx.moveTo(0, l.size * 0.1);
            ctx.lineTo(-l.size * 0.48, -sizeFactor(l.size, 0.04));
            ctx.moveTo(0, l.size * 0.1);
            ctx.lineTo(l.size * 0.48, -sizeFactor(l.size, 0.04));
            ctx.stroke();
            ctx.restore();
          }
        }

        function sizeFactor(s, k) {
          return s * k;
        }

        function drawDaxue(dt, t) {
          // 大雪静雪：三层景深飘雪 + 极稀疏六角冰晶 + 落地悄然融化
          for (const f of state.flakes) {
            f.y += f.vy * dt;
            f.x += Math.sin(t * f.swayFreq + f.phase) * f.swayAmp * dt;
            f.rot += f.vrot * dt;
            if (f.y > height + 16) {
              f.y = -16;
              f.x = f.z > 0.88 ? randEdgeX(width, 0.28) : rand(0, width);
            }

            // 接近视口底边 80px 时缓缓融化淡出
            const melt = clamp((height - f.y) / 80, 0, 1);
            const a = melt * ((isDark ? 0.22 : 0.18) + f.z * (isDark ? 0.44 : 0.36));

            if (f.crystal) {
              ctx.save();
              ctx.translate(f.x, f.y);
              ctx.rotate(f.rot);
              ctx.strokeStyle = isDark ? `rgba(232, 242, 250, ${a})` : `rgba(104, 134, 150, ${a})`;
              ctx.lineWidth = 0.9;
              ctx.lineCap = 'round';
              ctx.beginPath();
              drawSnowCrystal(ctx, f.r);
              ctx.stroke();
              ctx.restore();
            } else {
              const rg = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r * 1.5);
              rg.addColorStop(0, isDark ? `rgba(236, 245, 252, ${a})` : `rgba(126, 154, 170, ${a})`);
              rg.addColorStop(1, 'rgba(236, 245, 252, 0)');
              ctx.fillStyle = rg;
              ctx.beginPath();
              ctx.arc(f.x, f.y, f.r * 1.5, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }

        function drawWillowShells(list, dt, t) {
          for (let i = list.length - 1; i >= 0; i--) {
            const shell = list[i];
            if (shell.flash > 0.02 && shell.sparks.length) {
              const s0 = shell.sparks[0];
              const fg = ctx.createRadialGradient(s0.x, s0.y, 0, s0.x, s0.y, 72);
              fg.addColorStop(0, `rgba(255, 232, 168, ${shell.flash * (isDark ? 0.22 : 0.14)})`);
              fg.addColorStop(1, 'rgba(255, 232, 168, 0)');
              ctx.fillStyle = fg;
              ctx.beginPath();
              ctx.arc(s0.x, s0.y, 72, 0, Math.PI * 2);
              ctx.fill();
              shell.flash *= Math.pow(0.015, dt);
            }

            let alive = 0;
            for (const s of shell.sparks) {
              s.age += dt;
              if (s.age >= s.maxAge) continue;
              alive++;
              s.px = s.x;
              s.py = s.y;
              // 真实空气阻力 + 垂柳柔和重力
              s.vx *= Math.pow(0.22, dt);
              s.vy = s.vy * Math.pow(0.24, dt) + 34 * dt;
              s.x += s.vx * dt;
              s.y += s.vy * dt;

              const life = 1 - s.age / s.maxAge;
              const twinkle = s.age > s.maxAge * 0.55 ? 0.45 + 0.55 * Math.sin(t * 22 + s.twinklePhase) : 1;
              const alpha = life * twinkle * (isDark ? 0.85 : 0.72);

              // 细长拖尾丝
              ctx.strokeStyle = s.color;
              ctx.globalAlpha = alpha * 0.58;
              ctx.lineWidth = Math.max(0.7, s.r * life);
              ctx.lineCap = 'round';
              ctx.beginPath();
              ctx.moveTo(s.px, s.py);
              ctx.lineTo(s.x, s.y);
              ctx.stroke();

              // 火星头
              ctx.globalAlpha = alpha;
              ctx.fillStyle = s.color;
              ctx.beginPath();
              ctx.arc(s.x, s.y, s.r * (0.45 + 0.55 * life), 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.globalAlpha = 1;
            if (alive === 0) list.splice(i, 1);
          }
        }

        function drawSpring(dt, t) {
          state.launchCooldown -= dt;
          if (state.launchCooldown <= 0 && state.rockets.length < 1 && state.shells.length < 2) {
            spawnSpringRocket();
            state.launchCooldown = rand(2.6, 4.2);
          }

          // 升空引信与柔和尾迹
          for (let i = state.rockets.length - 1; i >= 0; i--) {
            const r = state.rockets[i];
            r.trail.push({ x: r.x, y: r.y });
            if (r.trail.length > 10) r.trail.shift();
            r.vy += 180 * dt;
            r.x += r.vx * dt;
            r.y += r.vy * dt;

            for (let k = 0; k < r.trail.length; k++) {
              const pt = r.trail[k];
              const a = (k / r.trail.length) * (isDark ? 0.55 : 0.42);
              ctx.fillStyle = isDark ? `rgba(255, 224, 148, ${a})` : `rgba(202, 136, 36, ${a})`;
              ctx.beginPath();
              ctx.arc(pt.x, pt.y, 1.3, 0, Math.PI * 2);
              ctx.fill();
            }

            if (r.y <= r.targetY || r.vy >= -25) {
              explodeWillowShell(r.x, r.y, state.shells);
              state.rockets.splice(i, 1);
            }
          }

          drawWillowShells(state.shells, dt, t);

          // 轻柔翻转金箔
          for (const f of state.foils) {
            f.x += (f.vx + Math.sin(t * 1.1 + f.phase) * 8) * dt;
            f.y += f.vy * dt;
            f.rot += f.vrot * dt;
            if (f.y > height + 12) {
              f.y = -12;
              f.x = randEdgeX(width, 0.34);
            }
            ctx.save();
            ctx.translate(f.x, f.y);
            ctx.rotate(f.rot);
            ctx.scale(1, 0.25 + 0.75 * Math.abs(Math.cos(t * 2.2 + f.phase)));
            ctx.fillStyle = f.gold
              ? isDark ? 'rgba(246, 212, 118, 0.46)' : 'rgba(208, 152, 38, 0.4)'
              : isDark ? 'rgba(238, 112, 98, 0.38)' : 'rgba(196, 52, 42, 0.3)';
            ctx.fillRect(-f.size / 2, -f.size / 2, f.size, f.size * 0.7);
            ctx.restore();
          }
        }

        function drawLantern(dt, t) {
          for (const l of state.lanterns) {
            l.y += l.vy * dt;
            const x = l.x + Math.sin(t * l.swayFreq + l.phase) * l.swayAmp;
            if (l.y < -50) {
              l.y = height + 40;
              l.x = l.layer === 2 ? randEdgeX(width, 0.18) : rand(width * 0.04, width * 0.96);
            }
            const flicker = 0.86 + Math.sin(t * 4.5 + l.phase) * 0.1 + Math.sin(t * 9.3 + l.phase) * 0.04;

            // 远景千灯：柔和星点暖光
            if (l.layer === 0) {
              const r = 6 + l.z * 14;
              const g = ctx.createRadialGradient(x, l.y, 0.5, x, l.y, r);
              g.addColorStop(0, isDark ? `rgba(255, 214, 128, ${0.52 * flicker})` : `rgba(226, 138, 42, ${0.36 * flicker})`);
              g.addColorStop(1, 'rgba(255, 190, 88, 0)');
              ctx.fillStyle = g;
              ctx.beginPath();
              ctx.arc(x, l.y, r, 0, Math.PI * 2);
              ctx.fill();
              continue;
            }

            // 中景/近景孔明灯：暖光晕 + 纸灯轮廓 + 竹圈暗边 + 呼吸烛芯 + 微晃红穗
            const w = 13 * l.z;
            const h = 18 * l.z;
            const nearSoft = l.layer === 2 ? 0.78 : 1;

            const glow = ctx.createRadialGradient(x, l.y + h * 0.12, 1, x, l.y, 32 * l.z);
            glow.addColorStop(0, isDark ? `rgba(255, 206, 108, ${0.44 * flicker * nearSoft})` : `rgba(232, 146, 48, ${0.32 * flicker * nearSoft})`);
            glow.addColorStop(1, 'rgba(255, 180, 72, 0)');
            ctx.fillStyle = glow;
            ctx.beginPath();
            ctx.arc(x, l.y, 32 * l.z, 0, Math.PI * 2);
            ctx.fill();

            ctx.save();
            ctx.translate(x, l.y);
            const bodyGrad = ctx.createLinearGradient(0, -h * 0.55, 0, h * 0.5);
            bodyGrad.addColorStop(0, isDark ? `rgba(214, 106, 44, ${0.78 * nearSoft})` : `rgba(196, 86, 32, ${0.62 * nearSoft})`);
            bodyGrad.addColorStop(0.65, isDark ? `rgba(248, 174, 72, ${0.86 * flicker * nearSoft})` : `rgba(232, 138, 46, ${0.72 * flicker * nearSoft})`);
            bodyGrad.addColorStop(1, isDark ? `rgba(255, 232, 160, ${0.9 * flicker * nearSoft})` : `rgba(248, 196, 104, ${0.82 * flicker * nearSoft})`);
            ctx.fillStyle = bodyGrad;
            ctx.beginPath();
            ctx.moveTo(-w * 0.44, -h * 0.48);
            ctx.quadraticCurveTo(0, -h * 0.68, w * 0.44, -h * 0.48);
            ctx.quadraticCurveTo(w * 0.64, 0, w * 0.33, h * 0.48);
            ctx.lineTo(-w * 0.33, h * 0.48);
            ctx.quadraticCurveTo(-w * 0.64, 0, -w * 0.44, -h * 0.48);
            ctx.closePath();
            ctx.fill();

            // 底部细竹口框
            ctx.strokeStyle = isDark ? `rgba(120, 52, 22, ${0.55 * nearSoft})` : `rgba(130, 56, 20, ${0.42 * nearSoft})`;
            ctx.lineWidth = 0.8;
            ctx.beginPath();
            ctx.moveTo(-w * 0.32, h * 0.48);
            ctx.lineTo(w * 0.32, h * 0.48);
            ctx.stroke();

            // 呼吸烛芯
            ctx.fillStyle = `rgba(255, 250, 220, ${0.95 * flicker * nearSoft})`;
            ctx.beginPath();
            ctx.arc(0, h * 0.25, 2.1 * l.z, 0, Math.PI * 2);
            ctx.fill();

            // 细红灯穗
            ctx.strokeStyle = isDark ? `rgba(236, 102, 82, ${0.55 * nearSoft})` : `rgba(186, 58, 44, ${0.45 * nearSoft})`;
            ctx.lineWidth = 0.9;
            ctx.beginPath();
            ctx.moveTo(0, h * 0.48);
            ctx.lineTo(Math.sin(t * 2.2 + l.phase) * 2.4, h * 0.48 + 5.5 * l.z);
            ctx.stroke();
            ctx.restore();
          }
        }

        function drawDragon(dt, t) {
          // 底部烟波同心双环水纹
          for (const r of state.ripples) {
            r.r += r.speed * dt;
            if (r.r > r.maxR) {
              r.r = 8;
              r.x = rand(width * 0.08, width * 0.92);
              r.y = rand(height * 0.72, height * 0.96);
            }
            const fade = Math.sin((r.r / r.maxR) * Math.PI);
            const a = fade * (isDark ? 0.24 : 0.2);
            ctx.strokeStyle = isDark ? `rgba(136, 208, 174, ${a})` : `rgba(48, 118, 86, ${a})`;
            ctx.lineWidth = 1.1;
            ctx.beginPath();
            ctx.ellipse(r.x, r.y, r.r, r.r * 0.26, 0, 0, Math.PI * 2);
            ctx.stroke();

            if (r.r > 22) {
              ctx.strokeStyle = isDark ? `rgba(136, 208, 174, ${a * 0.5})` : `rgba(48, 118, 86, ${a * 0.5})`;
              ctx.lineWidth = 0.8;
              ctx.beginPath();
              ctx.ellipse(r.x, r.y, r.r * 0.65, r.r * 0.17, 0, 0, Math.PI * 2);
              ctx.stroke();
            }
          }

          // 稀疏弯弧艾蒲/竹叶掠过边角
          for (const l of state.leaves) {
            l.x += l.vx * dt;
            l.y += (l.vy + Math.sin(t * 1.8 + l.phase) * 10) * dt;
            l.rot += l.vrot * dt;
            if (l.x > width + 36 || l.y > height + 36) {
              l.x = rand(-40, width * 0.45);
              l.y = rand(-20, height * 0.35);
            }
            ctx.save();
            ctx.translate(l.x, l.y);
            ctx.rotate(l.rot);
            ctx.fillStyle = isDark ? 'rgba(130, 204, 168, 0.44)' : 'rgba(54, 126, 90, 0.36)';
            ctx.beginPath();
            ctx.moveTo(-l.len * 0.5, 0);
            ctx.quadraticCurveTo(0, -l.len * 0.24, l.len * 0.5, 0);
            ctx.quadraticCurveTo(0, l.len * 0.14, -l.len * 0.5, 0);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
          }
        }

        function drawMidautumn(dt, t) {
          const mx = width * 0.88;
          const my = height * 0.18;
          const moonR = 26;
          const breathe = 0.94 + Math.sin(t * 0.7) * 0.06;

          // 三层瑞利大气月晕
          const halo = ctx.createRadialGradient(mx, my, moonR * 0.7, mx, my, moonR * 5.2 * breathe);
          halo.addColorStop(0, isDark ? 'rgba(255, 240, 186, 0.28)' : 'rgba(224, 184, 72, 0.22)');
          halo.addColorStop(0.35, isDark ? 'rgba(244, 214, 134, 0.12)' : 'rgba(224, 184, 72, 0.09)');
          halo.addColorStop(1, 'rgba(244, 214, 134, 0)');
          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.arc(mx, my, moonR * 5.2 * breathe, 0, Math.PI * 2);
          ctx.fill();

          // 满月本体 + 柔和月海暗影
          ctx.save();
          ctx.beginPath();
          ctx.arc(mx, my, moonR, 0, Math.PI * 2);
          ctx.clip();
          const moonBody = ctx.createRadialGradient(mx - 6, my - 6, 4, mx, my, moonR);
          moonBody.addColorStop(0, isDark ? 'rgba(255, 249, 224, 0.72)' : 'rgba(242, 212, 118, 0.52)');
          moonBody.addColorStop(1, isDark ? 'rgba(232, 204, 132, 0.56)' : 'rgba(212, 170, 64, 0.36)');
          ctx.fillStyle = moonBody;
          ctx.fillRect(mx - moonR, my - moonR, moonR * 2, moonR * 2);

          // 柔和月海影（桂影意象）
          ctx.fillStyle = isDark ? 'rgba(176, 152, 98, 0.18)' : 'rgba(164, 126, 44, 0.16)';
          ctx.beginPath();
          ctx.ellipse(mx - 5, my - 2, 11, 8, -0.3, 0, Math.PI * 2);
          ctx.ellipse(mx + 7, my + 6, 9, 6, 0.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

          // 薄云缓缓横过月轮 —— 靠近月轮时边缘实时泛出暖银镶边（silver lining）！
          for (const c of state.clouds) {
            c.x += c.vx * dt;
            if (c.x - c.w > width + 40) c.x = width * 0.55 - c.w;
            const distToMoon = Math.hypot(c.x - mx, c.y - my);
            const proximity = clamp(1 - distToMoon / 170, 0, 1);

            const cg = ctx.createRadialGradient(c.x, c.y, 4, c.x, c.y, c.w * 0.55);
            cg.addColorStop(0, isDark ? `rgba(26, 24, 20, ${c.alpha})` : `rgba(244, 238, 222, ${c.alpha * 1.1})`);
            cg.addColorStop(1, 'rgba(26, 24, 20, 0)');
            ctx.fillStyle = cg;
            ctx.beginPath();
            ctx.ellipse(c.x, c.y, c.w * 0.55, c.h * 0.55, 0, 0, Math.PI * 2);
            ctx.fill();

            // 月光银边高光
            if (proximity > 0.05) {
              const rimX = c.x + (mx - c.x) * 0.22;
              const rimY = c.y + (my - c.y) * 0.22;
              const rg = ctx.createRadialGradient(rimX, rimY, 2, rimX, rimY, c.w * 0.36);
              rg.addColorStop(0, isDark ? `rgba(255, 246, 204, ${0.26 * proximity})` : `rgba(255, 238, 170, ${0.24 * proximity})`);
              rg.addColorStop(1, 'rgba(255, 246, 204, 0)');
              ctx.fillStyle = rg;
              ctx.beginPath();
              ctx.ellipse(rimX, rimY, c.w * 0.36, c.h * 0.35, 0, 0, Math.PI * 2);
              ctx.fill();
            }
          }

          // 稀疏四瓣金桂飘落
          for (const p of state.blossoms) {
            p.x += (p.vx + Math.sin(t * 1.3 + p.phase) * 10) * dt;
            p.y += p.vy * dt;
            p.rot += p.vrot * dt;
            if (p.y > height + 12 || p.x < -12) {
              p.y = -10;
              p.x = rand(width * 0.16, width + 24);
            }
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(p.rot);
            ctx.fillStyle = isDark ? 'rgba(247, 218, 122, 0.52)' : 'rgba(202, 148, 32, 0.42)';
            for (let k = 0; k < 4; k++) {
              ctx.rotate(Math.PI / 2);
              ctx.beginPath();
              ctx.ellipse(p.size * 0.46, 0, p.size * 0.44, p.size * 0.25, 0, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.restore();
          }
        }

        function drawQianli(dt, t) {
          // 青绿水墨云岚缓缓横向渗流
          for (const m of state.mists) {
            m.x += m.vx * dt;
            if (m.vx > 0 && m.x - m.rx > width + 40) m.x = -m.rx;
            if (m.vx < 0 && m.x + m.rx < -40) m.x = width + m.rx;

            const mg = ctx.createRadialGradient(m.x, m.y, 10, m.x, m.y, m.rx);
            if (m.hue === 'jade') {
              mg.addColorStop(0, isDark ? 'rgba(95, 179, 170, 0.13)' : 'rgba(59, 138, 130, 0.1)');
            } else {
              mg.addColorStop(0, isDark ? 'rgba(220, 178, 92, 0.1)' : 'rgba(200, 142, 56, 0.085)');
            }
            mg.addColorStop(1, 'rgba(59, 138, 130, 0)');
            ctx.fillStyle = mg;
            ctx.beginPath();
            ctx.ellipse(m.x, m.y, m.rx, m.ry, 0, 0, Math.PI * 2);
            ctx.fill();
          }

          // 侧光下微微反光的矿物泥金微尘
          for (const p of state.motes) {
            p.x += p.vx * dt;
            p.y += (p.vy + Math.sin(t * 0.9 + p.phase) * 5) * dt;
            if (p.x > width + 10) p.x = -10;
            if (p.y < -10) p.y = height + 10;
            if (p.y > height + 10) p.y = -10;

            const glint = Math.pow(0.5 + 0.5 * Math.sin(t * 2.2 + p.phase), 2.5);
            const a = 0.12 + 0.52 * glint;
            ctx.fillStyle = p.gold
              ? isDark ? `rgba(244, 206, 118, ${a})` : `rgba(196, 138, 42, ${a * 0.85})`
              : isDark ? `rgba(128, 214, 202, ${a * 0.8})` : `rgba(48, 132, 124, ${a * 0.72})`;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        function drawRuyao(dt) {
          // 边角徐徐生长的汝窑蝉翼开片（主裂纹 + 极淡双线高光）
          if (state.networks.length < 3 && Math.random() < dt * 0.3) {
            state.networks.push(spawnCrackleNetwork());
          }
          for (let i = state.networks.length - 1; i >= 0; i--) {
            const net = state.networks[i];
            net.life += dt;
            net.progress = Math.min(1, net.progress + net.growRate * dt);
            const fadeIn = Math.min(1, net.life / 0.9);
            const fadeOut = clamp(1 - Math.max(0, net.life - (net.maxLife - 2.6)) / 2.6, 0, 1);
            const alpha = fadeIn * fadeOut * (isDark ? 0.38 : 0.34);

            const count = Math.ceil(net.segs.length * net.progress);
            ctx.lineCap = 'round';
            for (let s = 0; s < count; s++) {
              const seg = net.segs[s];
              const segA = seg.secondary ? alpha * 0.55 : alpha;
              // 极细开片暗纹
              ctx.strokeStyle = isDark
                ? `rgba(176, 224, 232, ${segA})`
                : `rgba(54, 114, 125, ${segA})`;
              ctx.lineWidth = seg.secondary ? 0.75 : 1.1;
              ctx.beginPath();
              ctx.moveTo(seg.x1, seg.y1);
              ctx.lineTo(seg.x2, seg.y2);
              ctx.stroke();

              // 伴生微弱珍珠釉边高光
              ctx.strokeStyle = isDark
                ? `rgba(240, 252, 255, ${segA * 0.35})`
                : `rgba(255, 255, 255, ${segA * 0.65})`;
              ctx.lineWidth = 0.6;
              ctx.beginPath();
              ctx.moveTo(seg.x1 + 1, seg.y1 + 1);
              ctx.lineTo(seg.x2 + 1, seg.y2 + 1);
              ctx.stroke();
            }

            if (net.life >= net.maxLife) state.networks.splice(i, 1);
          }

          // 偶尔一道极柔的 45° 珍珠釉面反光轻轻拂过
          state.sheenCooldown -= dt;
          if (state.sheenCooldown <= 0 && state.sheenProgress < -0.2) {
            state.sheenProgress = -0.2;
            state.sheenCooldown = rand(7.5, 11.5);
          }
          if (state.sheenProgress >= -0.2 && state.sheenProgress <= 1.35) {
            state.sheenProgress += dt * 0.36;
            const cx = width * state.sheenProgress;
            const grad = ctx.createLinearGradient(cx - 160, 0, cx + 160, height * 0.65);
            grad.addColorStop(0, 'rgba(255, 255, 255, 0)');
            grad.addColorStop(0.5, isDark ? 'rgba(186, 232, 240, 0.055)' : 'rgba(255, 255, 255, 0.16)');
            grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
            ctx.fillStyle = grad;
            ctx.fillRect(0, 0, width, height);
            if (state.sheenProgress > 1.35) state.sheenProgress = -0.5;
          }
        }

        /* ================= 主循环与平滑淡入淡出 ================= */

        function drawFrame(ts) {
          if (!enabled) {
            ctx.clearRect(0, 0, width, height);
            raf = 0;
            return;
          }
          if (!activeScene && !pendingScene && celebrationBursts.length === 0 && sceneOpacity <= 0.005) {
            ctx.clearRect(0, 0, width, height);
            raf = 0;
            return;
          }
          if (!lastTs) lastTs = ts;
          const dt = Math.min(0.05, (ts - lastTs) / 1000);
          lastTs = ts;
          const t = ts / 1000;

          // 场景平滑交叉淡入淡出
          if (pendingScene !== null && sceneOpacity <= 0.02) {
            activeScene = pendingScene === '__none__' ? null : pendingScene;
            pendingScene = null;
            if (activeScene) {
              initScene(activeScene);
              fadeTarget = 1;
            } else {
              fadeTarget = 0;
            }
          }

          const fadeStep = dt * 2.2;
          if (sceneOpacity < fadeTarget) sceneOpacity = Math.min(fadeTarget, sceneOpacity + fadeStep);
          else if (sceneOpacity > fadeTarget) sceneOpacity = Math.max(fadeTarget, sceneOpacity - fadeStep);

          ctx.clearRect(0, 0, width, height);

          if (activeScene && sceneOpacity > 0.005) {
            ctx.save();
            ctx.globalAlpha = sceneOpacity;
            if (activeScene === 'qingming') drawQingming(dt);
            else if (activeScene === 'jingzhe') drawJingzhe(dt, t);
            else if (activeScene === 'dashu') drawDashu(dt, t);
            else if (activeScene === 'hanlu') drawHanlu(dt, t);
            else if (activeScene === 'daxue') drawDaxue(dt, t);
            else if (activeScene === 'spring') drawSpring(dt, t);
            else if (activeScene === 'lantern') drawLantern(dt, t);
            else if (activeScene === 'dragon') drawDragon(dt, t);
            else if (activeScene === 'midautumn') drawMidautumn(dt, t);
            else if (activeScene === 'qianli') drawQianli(dt, t);
            else if (activeScene === 'ruyao') drawRuyao(dt);
            ctx.restore();
          }

          if (celebrationBursts.length > 0) {
            drawWillowShells(celebrationBursts, dt, t);
          }

          raf = requestAnimationFrame(drawFrame);
        }

        function ensureRunning() {
          if (enabled && !raf && !document.hidden && (activeScene || pendingScene || celebrationBursts.length > 0)) {
            lastTs = 0;
            raf = requestAnimationFrame(drawFrame);
          }
        }

        function renderOnce() {
          if (pendingScene !== null) {
            activeScene = pendingScene === '__none__' ? null : pendingScene;
            pendingScene = null;
            if (activeScene) initScene(activeScene);
          }
          sceneOpacity = activeScene ? 1 : 0;
          fadeTarget = sceneOpacity;
          const now = performance.now();
          lastTs = now - 32;
          drawFrame(now);
          if (raf) {
            cancelAnimationFrame(raf);
            raf = 0;
          }
        }

        function onVisibility() {
          if (document.hidden && raf) {
            cancelAnimationFrame(raf);
            raf = 0;
          } else {
            ensureRunning();
          }
        }
        document.addEventListener('visibilitychange', onVisibility);

        function applyDesiredScene(darkChanged = false) {
          if (!enabled) {
            if (raf) {
              cancelAnimationFrame(raf);
              raf = 0;
            }
            activeScene = null;
            pendingScene = null;
            sceneOpacity = 0;
            fadeTarget = 0;
            celebrationBursts = [];
            ctx.clearRect(0, 0, width, height);
            return;
          }

          if (desiredScene === activeScene && pendingScene === null) {
            if (darkChanged && activeScene && document.hidden) renderOnce();
            return;
          }

          if (!activeScene || sceneOpacity <= 0.05) {
            activeScene = desiredScene;
            pendingScene = null;
            if (activeScene) {
              initScene(activeScene);
              fadeTarget = 1;
              if (document.hidden) renderOnce();
              ensureRunning();
            } else {
              fadeTarget = 0;
              ctx.clearRect(0, 0, width, height);
            }
          } else {
            pendingScene = desiredScene || '__none__';
            fadeTarget = 0;
            if (document.hidden) renderOnce();
            ensureRunning();
          }
        }

        return {
          setScene(paletteOrScene, darkMode = false) {
            const darkChanged = isDark !== Boolean(darkMode);
            isDark = Boolean(darkMode);
            desiredScene =
              typeof paletteOrScene === 'string' && Object.values(CURATED_ATMOSPHERE_MAP).includes(paletteOrScene)
                ? paletteOrScene
                : resolveAtmosphereScene(paletteOrScene);
            applyDesiredScene(darkChanged);
          },

          setEnabled(nextEnabled) {
            const next = Boolean(nextEnabled);
            if (next === enabled) return;
            enabled = next;
            applyDesiredScene(false);
          },

          isEnabled() {
            return enabled;
          },

          burst(kind = 'easter') {
            if (!enabled) return;
            const pal =
              kind === 'easter'
                ? ['#3B8A82', '#C88E38', '#7CC6BE', '#F0D078']
                : undefined;
            explodeWillowShell(width * 0.2, height * 0.22, celebrationBursts, pal);
            explodeWillowShell(width * 0.8, height * 0.2, celebrationBursts, pal);
            ensureRunning();
          },

          getScene() {
            return enabled ? activeScene : null;
          },

          destroy() {
            if (raf) cancelAnimationFrame(raf);
            raf = 0;
            window.removeEventListener('resize', resize);
            document.removeEventListener('visibilitychange', onVisibility);
            ctx.clearRect(0, 0, width, height);
          },
        };
      }

      /**
       * 一行绑定 ThemeManager 与天象画布：自动同步二态动效开关（motion !== 'off'）与当前配色天象。
       */
      function bindAtmosphere(manager, canvas, options = {}) {
        const controller = createAtmosphere(canvas, options);
        const unsub = manager.subscribe(
          (state) => {
            controller.setEnabled(state.motion !== 'off');
            controller.setScene(state.activePalette, state.isDark);
          },
          { immediate: true }
        );
        return {
          controller,
          destroy() {
            unsub();
            controller.destroy();
          },
        };
      }

      return {
        resolveAtmosphereScene,
        createAtmosphere,
        bindAtmosphere,
        CURATED_ATMOSPHERE_MAP,
      };
    },
  };

  const __heCache = Object.create(null);

  function __heRequire(id) {
    if (Object.prototype.hasOwnProperty.call(__heCache, id)) {
      return __heCache[id];
    }
    const factory = __heModules[id];
    if (!factory) {
      throw new Error('[fs-heshe-theme] Unknown @heshe/theme module: ' + id);
    }
    const mod = factory(__heRequire);
    __heCache[id] = mod;
    return mod;
  }

  const __FS_HESHE_CSS__ = "/* ============================================================================\n * 纷享合社主题 — 企信 IM & 主壳层样式表\n * 所有规则严格限定在 html[data-fs-heshe=\"on\"] 作用域下；\n * 关闭总开关后移除该属性与行内变量即可完全恢复原生外观。\n * ============================================================================ */\n\n/* ============================================================================\n * 0. 天象氛围画布（仅顶层窗口且 motion !== 'off' 时挂载）\n * ============================================================================ */\n#fs-heshe-atmosphere {\n  position: fixed;\n  inset: 0;\n  width: 100vw;\n  height: 100vh;\n  pointer-events: none;\n  z-index: 30;\n  transition: opacity 0.35s ease;\n}\n\nhtml[data-fs-heshe=\"on\"][data-he-motion=\"subtle\"] #fs-heshe-atmosphere {\n  opacity: 0.48;\n}\n\nhtml[data-fs-heshe=\"on\"][data-he-motion=\"ambient\"] #fs-heshe-atmosphere {\n  opacity: 0.88;\n}\n\nhtml:not([data-fs-heshe=\"on\"]) #fs-heshe-atmosphere,\nhtml[data-he-motion=\"off\"] #fs-heshe-atmosphere {\n  opacity: 0;\n  display: none;\n}\n\n/* ============================================================================\n * 1. 全局基座、选区、滚动条与三境质感微肌理\n * ============================================================================ */\nhtml[data-fs-heshe=\"on\"],\nhtml[data-fs-heshe=\"on\"] body {\n  background-color: var(--fs-he-desk-bg) !important;\n  color: var(--fs-he-text-1);\n}\n\nhtml[data-fs-heshe=\"on\"] ::selection {\n  background-color: var(--fs-he-selection-bg) !important;\n  color: var(--fs-he-selection-fg) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .msg-item-wrapper-mine .msg ::selection,\nhtml[data-fs-heshe=\"on\"] .msg-item-wrapper-service .msg ::selection,\nhtml[data-fs-heshe=\"on\"] .send-message-content ::selection,\nhtml[data-fs-heshe=\"on\"] .send-message ::selection {\n  background-color: var(--fs-he-selection-bg) !important;\n  color: var(--fs-he-selection-fg) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] ::-webkit-scrollbar {\n  width: 6px;\n  height: 6px;\n  background-color: transparent !important;\n}\n\nhtml[data-fs-heshe=\"on\"] ::-webkit-scrollbar-track,\nhtml[data-fs-heshe=\"on\"] ::-webkit-scrollbar-track-piece,\nhtml[data-fs-heshe=\"on\"] ::-webkit-scrollbar-corner {\n  background: transparent !important;\n  background-color: transparent !important;\n}\n\nhtml[data-fs-heshe=\"on\"] ::-webkit-scrollbar-thumb {\n  background-color: var(--fs-he-scrollbar-thumb);\n  border-radius: 999px;\n}\n\nhtml[data-fs-heshe=\"on\"] ::-webkit-scrollbar-thumb:hover {\n  background-color: var(--fs-he-scrollbar-thumb-hover);\n}\n\n/* 宣笺（paper）：轻量宣纸纤维微噪点（纯 SVG data URI，零外部请求） */\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"paper\"] .f-message-panel-wrapper .msg-list-panel,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"paper\"] .f-qx-session-list-wrapper {\n  background-image: var(--fs-he-paper-grain-bg) !important;\n  background-repeat: repeat !important;\n  background-size: 160px 160px !important;\n}\n\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"paper\"] .f-qx-session-list-wrapper .f-qx-session-list-wrapper,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"paper\"] .f-qx-session-list-body .f-qx-session-list-wrapper {\n  background-image: none !important;\n}\n\n/* 瓷釉（porcelain）：毛玻璃釉面透光与顶边高光 */\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] .fx-g-topnav-container,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] .top-header-wrap,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] .fx-top-header-wrap,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] .f-qx-window-header,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] .f-qx-customize-window-header,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] section.f-qx-subnav.f-qx-session-list-wrapper,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] section.f-qx-window-wrapper,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] .f-qx-session-list-wrapper,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] .f-qx-send-wrapper,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] .f-qx-card-panel,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] .f-qx-title-more,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] .f-qx-link-more,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] .f-qx-at-panel,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] .f-qx-search-board,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] .f-qx-search-history-wrapper,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] .emoticon-panel,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] .f-g-right-click-container .container,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] .f-g-right-click-sub-container .container,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] .forward-dialog {\n  backdrop-filter: var(--he-backdrop) !important;\n  -webkit-backdrop-filter: var(--he-backdrop) !important;\n}\n\n/* 避免瓷釉半透底色与 backdrop-filter 在会话列表与聊天卡片多层祖先上重复叠加 */\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] .f-qx-session-list-body,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] .f-qx-session-list-body .f-qx-session-list-wrapper,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] .f-qx-session-list-wrapper .f-qx-session-list-wrapper,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] .j-session-list,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] .user-list-wrapper,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] .user-list,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] .f-qx-window-wrapper .f-qx-window,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] .f-qx-window-wrapper .f-message-panel-wrapper,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] .f-qx-window-wrapper .msg-list-panel,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] .f-qx-window-wrapper .msg-list-panel-inner {\n  background: transparent !important;\n  background-color: transparent !important;\n  backdrop-filter: none !important;\n  -webkit-backdrop-filter: none !important;\n}\n\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] .f-qx-window-header,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] .f-qx-customize-window-header,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] .f-qx-send-wrapper {\n  box-shadow: var(--he-surface-highlight) !important;\n}\n\n/* 墨印（seal）：雕版顶丝点睛（顶栏内阴影保证不遮挡图标、不推挤布局） */\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"seal\"] .fx-g-topnav-container,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"seal\"] .top-header-wrap,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"seal\"] .fx-top-header-wrap {\n  box-shadow: inset 0 var(--he-ribbon-height, 3px) 0 var(--he-primary) !important;\n}\n\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"seal\"] .f-qx-window-header,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"seal\"] .f-qx-customize-window-header,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"seal\"] .f-qx-card-panel,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"seal\"] .forward-dialog,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"seal\"] .emoticon-panel {\n  border-top: 3px solid var(--he-primary) !important;\n}\n\n/* ============================================================================\n * 2. 主壳层：顶栏 & 左侧导航\n * ============================================================================ */\nhtml[data-fs-heshe=\"on\"] .fx-g-topnav-container,\nhtml[data-fs-heshe=\"on\"] .top-header-wrap,\nhtml[data-fs-heshe=\"on\"] .fx-top-header-wrap {\n  --fx-main-menu-selected-bg-color: var(--fs-he-nav-selected-rgb) !important;\n  --fx-company-main-topnav-selected-bg-color: var(--fs-he-nav-selected-rgb) !important;\n  background: var(--fs-he-topbar-bg) !important;\n  color: var(--fs-he-text-1) !important;\n  border-bottom: var(--he-border-width, 1px) solid var(--fs-he-border-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .tool-icon-list .icon:hover,\nhtml[data-fs-heshe=\"on\"] .tool-icon-list .icon-btn:hover {\n  background: var(--fs-he-hover-bg) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .tool-icon-list .icon.cur,\nhtml[data-fs-heshe=\"on\"] .tool-icon-list .icon.force-active,\nhtml[data-fs-heshe=\"on\"] .tool-icon-list .icon.more-btn.cur,\nhtml[data-fs-heshe=\"on\"] .tool-icon-list .icon.more-btn:focus,\nhtml[data-fs-heshe=\"on\"] .tool-icon-list .icon-btn.cur,\nhtml[data-fs-heshe=\"on\"] .tool-icon-list .icon-btn.force-active {\n  background: var(--fs-he-active-bg) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .tool-icon-list .icon i::before,\nhtml[data-fs-heshe=\"on\"] .tool-icon-list .icon.cur i::before,\nhtml[data-fs-heshe=\"on\"] .tool-icon-list .icon.more-btn i::before {\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .tool-icon-list .badge-number:not(.undeal),\nhtml[data-fs-heshe=\"on\"] .fx-g-nheader .badge-number:not(.undeal) {\n  background: var(--fs-he-badge-bg) !important;\n  background-color: var(--fs-he-badge-bg) !important;\n  border: 1px solid transparent !important;\n  color: var(--fs-he-badge-fg) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .tool-icon-list .badge-number.undeal,\nhtml[data-fs-heshe=\"on\"] .fx-g-nheader .badge-number.undeal,\nhtml[data-fs-heshe=\"on\"] .badge-number.undeal {\n  background: var(--fs-he-badge-undeal-bg) !important;\n  background-color: var(--fs-he-badge-undeal-bg) !important;\n  border: 1px solid var(--fs-he-badge-undeal-border) !important;\n  color: var(--fs-he-badge-undeal-fg) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .tool-icon-list .badge-point,\nhtml[data-fs-heshe=\"on\"] .fx-g-nheader .badge-point {\n  background: var(--fs-he-badge-bg) !important;\n  border-color: transparent !important;\n}\n\n/* 顶栏全局搜索 */\nhtml[data-fs-heshe=\"on\"] .top-nav-global-search,\nhtml[data-fs-heshe=\"on\"] .top-nav-global-search .el-input.is-search,\nhtml[data-fs-heshe=\"on\"] .top-nav-global-search .el-input {\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .top-nav-global-search .el-input.is-search,\nhtml[data-fs-heshe=\"on\"] .top-nav-global-search .search-input-wrap,\nhtml[data-fs-heshe=\"on\"] .top-nav-global-search .el-input__wrapper {\n  background-color: var(--fs-he-input-bg) !important;\n  border: var(--he-border-width, 1px) solid var(--fs-he-border-2) !important;\n  border-radius: var(--fs-he-radius-ctrl) !important;\n  box-shadow: none !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .top-nav-global-search .el-input.is-search:focus-within {\n  border-color: var(--he-ink) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .top-nav-global-search .el-input__inner {\n  background-color: transparent !important;\n  color: var(--fs-he-text-1) !important;\n  caret-color: var(--he-ink) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .top-nav-global-search .el-input.is-search .el-input__inner {\n  border: none !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .top-nav-global-search .el-input__inner::placeholder {\n  color: var(--fs-he-text-2) !important;\n  opacity: 1 !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .top-nav-global-search .selected-label,\nhtml[data-fs-heshe=\"on\"] .top-nav-global-search .selected-label .txt,\nhtml[data-fs-heshe=\"on\"] .top-nav-global-search .selected-label span,\nhtml[data-fs-heshe=\"on\"] .top-nav-global-search .selected-label i::before {\n  background-color: transparent !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .top-nav-global-search .selected-label::after {\n  border-color: var(--fs-he-text-2) transparent transparent !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .top-nav-global-search .el-input__prefix,\nhtml[data-fs-heshe=\"on\"] .top-nav-global-search .el-input__suffix,\nhtml[data-fs-heshe=\"on\"] .top-nav-global-search .el-input__icon,\nhtml[data-fs-heshe=\"on\"] .top-nav-global-search .el-icon-search,\nhtml[data-fs-heshe=\"on\"] .top-nav-global-search .el-icon-circle-close,\nhtml[data-fs-heshe=\"on\"] .top-nav-global-search .el-input__clear,\nhtml[data-fs-heshe=\"on\"] .top-nav-global-search .search-icon,\nhtml[data-fs-heshe=\"on\"] .top-nav-global-search .fx-icon-search::before,\nhtml[data-fs-heshe=\"on\"] .top-nav-global-search .el-input__icon::before,\nhtml[data-fs-heshe=\"on\"] .top-nav-global-search .el-input__prefix i::before,\nhtml[data-fs-heshe=\"on\"] .top-nav-global-search .el-input__suffix i::before {\n  color: var(--fs-he-text-2) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .top-nav-global-search .el-input__clear:hover,\nhtml[data-fs-heshe=\"on\"] .top-nav-global-search .el-input__clear:hover::before,\nhtml[data-fs-heshe=\"on\"] .top-nav-global-search .el-input__suffix i:hover::before {\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .top-nav-global-search .el-input-group__prepend,\nhtml[data-fs-heshe=\"on\"] .top-nav-global-search .el-input-group__append {\n  background-color: var(--fs-he-surface-bg) !important;\n  border-color: var(--fs-he-border-2) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .top-nav-global-search .el-select-dropdown,\nhtml[data-fs-heshe=\"on\"] .top-nav-global-search .search-dropdown,\nhtml[data-fs-heshe=\"on\"] .top-nav-global-search .dropdown-menu,\nhtml[data-fs-heshe=\"on\"] .top-nav-global-search .search-result-panel,\nhtml[data-fs-heshe=\"on\"] .top-nav-global-search .global-search-popover,\nhtml[data-fs-heshe=\"on\"] .top-nav-global-search-popover,\nhtml[data-fs-heshe=\"on\"] .top-nav-global-search-dropdown,\nhtml[data-fs-heshe=\"on\"] .global-search-dropdown,\nhtml[data-fs-heshe=\"on\"] .el-select-dropdown.fx-global-search-dropdown,\nhtml[data-fs-heshe=\"on\"] .el-popover.fx-popover.global-search {\n  background-color: var(--fs-he-elevated-bg) !important;\n  border: var(--he-border-width, 1px) solid var(--fs-he-border-2) !important;\n  border-radius: var(--fs-he-radius-card) !important;\n  color: var(--fs-he-text-1) !important;\n  box-shadow: var(--fs-he-shadow-pop) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .el-select-dropdown.fx-global-search-dropdown .popper__arrow,\nhtml[data-fs-heshe=\"on\"] .el-popover.fx-popover.global-search .popper__arrow {\n  border-bottom-color: var(--fs-he-border-2) !important;\n  border-top-color: var(--fs-he-border-2) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .el-select-dropdown.fx-global-search-dropdown .popper__arrow::after,\nhtml[data-fs-heshe=\"on\"] .el-popover.fx-popover.global-search .popper__arrow::after {\n  border-bottom-color: var(--fs-he-elevated-bg) !important;\n  border-top-color: var(--fs-he-elevated-bg) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .top-nav-global-search .el-select-dropdown__item,\nhtml[data-fs-heshe=\"on\"] .top-nav-global-search-popover li,\nhtml[data-fs-heshe=\"on\"] .top-nav-global-search-dropdown li,\nhtml[data-fs-heshe=\"on\"] .global-search-dropdown li,\nhtml[data-fs-heshe=\"on\"] .el-select-dropdown.fx-global-search-dropdown .el-select-dropdown__item,\nhtml[data-fs-heshe=\"on\"] .el-select-dropdown.fx-global-search-dropdown li,\nhtml[data-fs-heshe=\"on\"] .el-popover.fx-popover.global-search li,\nhtml[data-fs-heshe=\"on\"] .el-popover.fx-popover.global-search a,\nhtml[data-fs-heshe=\"on\"] .el-popover.fx-popover.global-search .title,\nhtml[data-fs-heshe=\"on\"] .el-popover.fx-popover.global-search .label,\nhtml[data-fs-heshe=\"on\"] .el-popover.fx-popover.global-search .name,\nhtml[data-fs-heshe=\"on\"] .el-popover.fx-popover.global-search .el-tabs__item {\n  background-color: transparent !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .el-select-dropdown.fx-global-search-dropdown .title,\nhtml[data-fs-heshe=\"on\"] .el-select-dropdown.fx-global-search-dropdown .title span {\n  color: var(--fs-he-picker-muted, var(--fs-he-text-1)) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .el-select-dropdown.fx-global-search-dropdown .el-select-dropdown__empty,\nhtml[data-fs-heshe=\"on\"] .el-popover.fx-popover.global-search .empty,\nhtml[data-fs-heshe=\"on\"] .el-popover.fx-popover.global-search .desc,\nhtml[data-fs-heshe=\"on\"] .el-popover.fx-popover.global-search .tip,\nhtml[data-fs-heshe=\"on\"] .el-popover.fx-popover.global-search .sub-title,\nhtml[data-fs-heshe=\"on\"] .el-popover.fx-popover.global-search .hint {\n  color: var(--fs-he-text-2) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .el-select-dropdown.fx-global-search-dropdown a,\nhtml[data-fs-heshe=\"on\"] .el-popover.fx-popover.global-search .association-model a {\n  color: var(--fs-he-link, var(--he-ink)) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .el-select-dropdown.fx-global-search-dropdown .divider,\nhtml[data-fs-heshe=\"on\"] .el-popover.fx-popover.global-search .el-tabs__nav-wrap::after,\nhtml[data-fs-heshe=\"on\"] .el-popover.fx-popover.global-search .divider,\nhtml[data-fs-heshe=\"on\"] .el-popover.fx-popover.global-search li {\n  border-color: var(--fs-he-border-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .top-nav-global-search .el-select-dropdown__item:hover,\nhtml[data-fs-heshe=\"on\"] .top-nav-global-search .el-select-dropdown__item.hover,\nhtml[data-fs-heshe=\"on\"] .top-nav-global-search-popover li:hover,\nhtml[data-fs-heshe=\"on\"] .top-nav-global-search-dropdown li:hover,\nhtml[data-fs-heshe=\"on\"] .global-search-dropdown li:hover,\nhtml[data-fs-heshe=\"on\"] .el-select-dropdown.fx-global-search-dropdown .el-select-dropdown__item:hover,\nhtml[data-fs-heshe=\"on\"] .el-select-dropdown.fx-global-search-dropdown .el-select-dropdown__item.hover,\nhtml[data-fs-heshe=\"on\"] .el-popover.fx-popover.global-search li:hover {\n  background-color: var(--fs-he-hover-bg) !important;\n  color: var(--he-ink) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .top-nav-global-search .el-select-dropdown__item.selected,\nhtml[data-fs-heshe=\"on\"] .el-select-dropdown.fx-global-search-dropdown .el-select-dropdown__item.selected,\nhtml[data-fs-heshe=\"on\"] .el-popover.fx-popover.global-search .el-tabs__item.is-active {\n  background-color: var(--fs-he-active-bg) !important;\n  color: var(--he-ink) !important;\n  font-weight: 600;\n}\n\n/* 左侧主导航 */\nhtml[data-fs-heshe=\"on\"] .fx-g-nheader,\nhtml[data-fs-heshe=\"on\"] .fx-g-nheader .header-wrap,\nhtml[data-fs-heshe=\"on\"] div.header-wrap,\nhtml[data-fs-heshe=\"on\"] div.header.header-name,\nhtml[data-fs-heshe=\"on\"] .header-wrap .header,\nhtml[data-fs-heshe=\"on\"] .header-wrap .header-name,\nhtml[data-fs-heshe=\"on\"] .header-wrap .el-scrollbar__view {\n  background: var(--fs-he-nav-bg) !important;\n  background-color: var(--fs-he-nav-bg) !important;\n  color: var(--he-text-secondary, var(--fs-he-nav-ink)) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .fx-g-nheader,\nhtml[data-fs-heshe=\"on\"] .fx-g-nheader .header-wrap,\nhtml[data-fs-heshe=\"on\"] div.header-wrap {\n  border-right: var(--he-border-width, 1px) solid var(--fs-he-border-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .header-wrap .el-scrollbar__wrap {\n  background: transparent !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .header-wrap .menu-name,\nhtml[data-fs-heshe=\"on\"] .header-wrap .header-item,\nhtml[data-fs-heshe=\"on\"] .header-wrap .header-item a,\nhtml[data-fs-heshe=\"on\"] .header-wrap .header-item .menu-name,\nhtml[data-fs-heshe=\"on\"] .header-wrap .header-item i::before,\nhtml[data-fs-heshe=\"on\"] .header-wrap .menu-icon::before,\nhtml[data-fs-heshe=\"on\"] .header-wrap .icon::before,\nhtml[data-fs-heshe=\"on\"] .fx-g-nheader .menu-name,\nhtml[data-fs-heshe=\"on\"] .fx-g-nheader .header-item {\n  color: var(--fs-he-nav-ink, var(--he-text-secondary)) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .header-wrap .header-item {\n  background-color: transparent !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .header-wrap .header-item:hover,\nhtml[data-fs-heshe=\"on\"] .header-wrap .menu-item:hover {\n  background-color: var(--fs-he-hover-bg) !important;\n  color: var(--he-text, var(--fs-he-text-1)) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .header-wrap .header-item:hover .menu-name,\nhtml[data-fs-heshe=\"on\"] .header-wrap .header-item:hover i::before,\nhtml[data-fs-heshe=\"on\"] .header-wrap .header-item:hover .menu-icon::before,\nhtml[data-fs-heshe=\"on\"] .header-wrap .menu-item:hover .menu-name,\nhtml[data-fs-heshe=\"on\"] .header-wrap .menu-item:hover i::before {\n  color: var(--he-text, var(--fs-he-text-1)) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .header-wrap a.active,\nhtml[data-fs-heshe=\"on\"] .header-wrap .el-tooltip.fx-tooltip.active,\nhtml[data-fs-heshe=\"on\"] .fx-g-nheader .el-tooltip.fx-tooltip.active,\nhtml[data-fs-heshe=\"on\"] .header-wrap .header-item.active,\nhtml[data-fs-heshe=\"on\"] .header-wrap .header-item.cur,\nhtml[data-fs-heshe=\"on\"] .header-wrap .header-item.is-active,\nhtml[data-fs-heshe=\"on\"] .header-wrap .header-item.selected,\nhtml[data-fs-heshe=\"on\"] .header-wrap .header-item.state-active,\nhtml[data-fs-heshe=\"on\"] .header-wrap .menu-item.active,\nhtml[data-fs-heshe=\"on\"] .header-wrap .menu-item.cur,\nhtml[data-fs-heshe=\"on\"] .header-wrap .menu-item.is-active {\n  background-color: var(--fs-he-active-bg) !important;\n  color: var(--he-ink, var(--fs-he-text-1)) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .header-wrap a.active .menu-name,\nhtml[data-fs-heshe=\"on\"] .header-wrap .el-tooltip.fx-tooltip.active .menu-name,\nhtml[data-fs-heshe=\"on\"] .fx-g-nheader .el-tooltip.fx-tooltip.active .menu-name,\nhtml[data-fs-heshe=\"on\"] .header-wrap a.active i::before,\nhtml[data-fs-heshe=\"on\"] .header-wrap .el-tooltip.fx-tooltip.active i::before,\nhtml[data-fs-heshe=\"on\"] .fx-g-nheader .el-tooltip.fx-tooltip.active i::before,\nhtml[data-fs-heshe=\"on\"] .header-wrap .header-item.active .menu-name,\nhtml[data-fs-heshe=\"on\"] .header-wrap .header-item.cur .menu-name,\nhtml[data-fs-heshe=\"on\"] .header-wrap .header-item.is-active .menu-name,\nhtml[data-fs-heshe=\"on\"] .header-wrap .header-item.selected .menu-name,\nhtml[data-fs-heshe=\"on\"] .header-wrap .header-item.state-active .menu-name,\nhtml[data-fs-heshe=\"on\"] .header-wrap .header-item.active i::before,\nhtml[data-fs-heshe=\"on\"] .header-wrap .header-item.cur i::before,\nhtml[data-fs-heshe=\"on\"] .header-wrap .header-item.is-active i::before,\nhtml[data-fs-heshe=\"on\"] .header-wrap .header-item.selected i::before,\nhtml[data-fs-heshe=\"on\"] .header-wrap .header-item.state-active i::before,\nhtml[data-fs-heshe=\"on\"] .header-wrap .menu-item.active .menu-name,\nhtml[data-fs-heshe=\"on\"] .header-wrap .menu-item.cur .menu-name,\nhtml[data-fs-heshe=\"on\"] .header-wrap .menu-item.is-active .menu-name {\n  color: var(--he-ink, var(--fs-he-text-1)) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .header-wrap .el-scrollbar__thumb,\nhtml[data-fs-heshe=\"on\"] .fx-g-nheader .header-wrap .el-scrollbar__thumb {\n  background-color: var(--fs-he-scrollbar-thumb) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .header-wrap .el-scrollbar__thumb:hover,\nhtml[data-fs-heshe=\"on\"] .fx-g-nheader .header-wrap .el-scrollbar__thumb:hover {\n  background-color: var(--fs-he-scrollbar-thumb-hover) !important;\n}\n\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .fx-g-nheader .el-badge__content:not(.is-dot):not(.is-stroke):not(.is-plain):not(.undeal),\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .fx-g-nheader .header-wrap .el-badge__content.is-fixed:not(.is-dot):not(.is-stroke):not(.is-plain):not(.undeal),\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .fx-g-nheader .fx-badge__web .el-badge__content:not(.is-dot):not(.is-stroke):not(.is-plain):not(.undeal) {\n  background: var(--fs-he-badge-bg) !important;\n  border: 1px solid transparent !important;\n  color: var(--fs-he-badge-fg) !important;\n  font-weight: 600 !important;\n  box-shadow: 0 0 0 1.5px var(--fs-he-nav-bg) !important;\n}\n\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .fx-g-nheader .undeal .el-badge__content:not(.is-dot),\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .fx-g-nheader .el-badge.undeal .el-badge__content:not(.is-dot),\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .fx-g-nheader .el-badge__content.undeal:not(.is-dot),\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .fx-g-nheader .el-badge__content.is-stroke:not(.is-dot),\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .fx-g-nheader .el-badge__content.is-plain:not(.is-dot),\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .fx-g-nheader .el-badge__content.is-outline:not(.is-dot),\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .fx-g-nheader .el-badge__content.is-light:not(.is-dot) {\n  background: var(--fs-he-badge-undeal-bg) !important;\n  border: 1px solid var(--fs-he-badge-undeal-border) !important;\n  color: var(--fs-he-badge-undeal-fg) !important;\n  font-weight: 600 !important;\n  box-shadow: 0 0 0 1.5px var(--fs-he-nav-bg) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .topnav-more-tools-popover,\nhtml[data-fs-heshe=\"on\"] .fx-nheader-all-app-panel,\nhtml[data-fs-heshe=\"on\"] .shortcuts-more-popover.el-popover {\n  background: var(--fs-he-elevated-bg) !important;\n  border: var(--he-border-width, 1px) solid var(--fs-he-border-2) !important;\n  border-radius: var(--fs-he-radius-card) !important;\n  color: var(--fs-he-text-1) !important;\n  box-shadow: var(--fs-he-shadow-pop) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .shortcuts-more-popover.el-popover li:hover {\n  background: var(--fs-he-hover-bg) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .shortcuts-more-popover.el-popover li a {\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .fx-aitopbtn-wrap .fx-aitopbtn {\n  background: var(--fs-he-surface-bg) !important;\n  color: var(--he-ink) !important;\n  border-color: var(--fs-he-border-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .fx-aitopbtn-wrap .fx-aitopbtn:hover {\n  background: var(--fs-he-elevated-bg) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .fx-aitopbtn-wrap .fx-icon-AI::before,\nhtml[data-fs-heshe=\"on\"] .fx-aitopbtn-wrap .fx-spanpbtn-text {\n  color: var(--he-ink) !important;\n}\n\n/* ============================================================================\n * 3. 企信主容器 & 会话列表 & 置顶 & 筛选 Tab\n * ============================================================================ */\nhtml[data-fs-heshe=\"on\"] .f-qx-container-new,\nhtml[data-fs-heshe=\"on\"] .f-qx-wrapper {\n  background-color: var(--fs-he-desk-bg) !important;\n  color: var(--fs-he-text-1) !important;\n  border-color: var(--fs-he-border-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-window,\nhtml[data-fs-heshe=\"on\"] .f-qx-window-wrapper,\nhtml[data-fs-heshe=\"on\"] .f-qx-customize-window {\n  background-color: var(--fs-he-chat-bg) !important;\n  color: var(--fs-he-text-1) !important;\n  border-color: var(--fs-he-border-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] section.f-qx-subnav.f-qx-session-list-wrapper,\nhtml[data-fs-heshe=\"on\"] .f-qx-window-wrapper {\n  border: var(--he-border-width, 1px) solid var(--fs-he-border-1) !important;\n  border-radius: var(--fs-he-radius-card) !important;\n  box-shadow: var(--fs-he-shadow-card) !important;\n}\n\n/* 隐藏左侧「企信」标题栏（36px）并上移会话列表主体无缝补位 */\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-hide-qx-title=\"on\"] section.f-qx-subnav.f-qx-session-list-wrapper > .f-qx-title {\n  display: none !important;\n}\n\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-hide-qx-title=\"on\"] section.f-qx-subnav.f-qx-session-list-wrapper > .f-qx-session-list-header {\n  border-radius: var(--fs-he-radius-card) var(--fs-he-radius-card) 0 0;\n}\n\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-hide-qx-title=\"on\"] section.f-qx-subnav.f-qx-session-list-wrapper > .f-qx-session-list-body {\n  top: 51px !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-wrapper,\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-body,\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-body .list,\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-body .f-qx-session-list-wrapper,\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-body .f-qx-contacts-list,\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-wrapper .list,\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-wrapper .user-list,\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-filter,\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-header,\nhtml[data-fs-heshe=\"on\"] .f-qx-contacts-list,\nhtml[data-fs-heshe=\"on\"] .f-qx-contact-info,\nhtml[data-fs-heshe=\"on\"] .f-participant-panel,\nhtml[data-fs-heshe=\"on\"] .f-qx-senior-search-wrapper,\nhtml[data-fs-heshe=\"on\"] .remind-list,\nhtml[data-fs-heshe=\"on\"] .qx-session-crm-panel,\nhtml[data-fs-heshe=\"on\"] .qx-sl-third-wrapper {\n  background-color: var(--fs-he-sidebar-bg) !important;\n  color: var(--fs-he-text-1) !important;\n  border-color: var(--fs-he-border-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-wrapper {\n  border-right: var(--he-border-width, 1px) solid var(--fs-he-border-1) !important;\n}\n\n/* 去除会话列表占位骨架 PNG 并避免内层容器重复铺底 */\nhtml[data-fs-heshe=\"on\"] .user-list-wrapper,\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-wrapper .user-list-wrapper {\n  background-image: none !important;\n  background-color: transparent !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-body,\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-body .f-qx-session-list-wrapper,\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-wrapper .f-qx-session-list-wrapper,\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-body .list.j-session-list,\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-wrapper .list.j-session-list,\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-wrapper .j-session-list,\nhtml[data-fs-heshe=\"on\"] .j-session-list,\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-wrapper .user-list {\n  background: transparent !important;\n  background-color: transparent !important;\n  backdrop-filter: none !important;\n  -webkit-backdrop-filter: none !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-body .f-qx-session-list-wrapper,\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-wrapper .f-qx-session-list-wrapper {\n  border-right: none !important;\n}\n\n/* 会话列表项：置顶 / 悬停 / 激活 */\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-wrapper .user-list li,\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-body .list li {\n  background-color: transparent !important;\n  color: var(--fs-he-text-1);\n  transition: background-color 140ms ease;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-wrapper .user-list li.sticky,\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-body .list li.sticky {\n  background-color: var(--fs-he-sticky-bg) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-wrapper .user-list li:hover,\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-wrapper .user-list li.sticky:hover::before {\n  background-color: var(--fs-he-hover-bg) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-wrapper .user-list li.state-active,\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-wrapper .user-list li.state-active::before {\n  background-color: var(--fs-he-active-bg) !important;\n}\n\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"seal\"] .f-qx-session-list-wrapper .user-list li.state-active {\n  box-shadow: inset 3px 0 0 var(--he-primary) !important;\n}\n\n/* 二级会话列表（CRM 提醒 / 服务号 / 群助手） */\nhtml[data-fs-heshe=\"on\"] .second-level-header,\nhtml[data-fs-heshe=\"on\"] .f-qx-second-session-level-header,\nhtml[data-fs-heshe=\"on\"] .qx-sl-third-wrapper .qx-header {\n  background-color: var(--fs-he-sidebar-bg) !important;\n  border-bottom: var(--he-border-width, 1px) solid var(--fs-he-border-1) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .second-level-header .j-name {\n  color: var(--fs-he-text-2) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .second-level-header .back,\nhtml[data-fs-heshe=\"on\"] .second-level-header .back.back-highlight {\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .second-level-header .back:hover,\nhtml[data-fs-heshe=\"on\"] .second-level-header .back.back-highlight:hover {\n  color: var(--he-ink) !important;\n}\n\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .second-level-header .back:before {\n  background: none !important;\n  background-image: none !important;\n  top: 50% !important;\n  left: 3px !important;\n  width: 7px !important;\n  height: 7px !important;\n  margin-top: -3.5px !important;\n  border-left: 1.6px solid currentColor;\n  border-bottom: 1.6px solid currentColor;\n  transform: rotate(45deg);\n  box-sizing: border-box;\n}\n\nhtml[data-fs-heshe=\"on\"] .second-level-filter .item {\n  border-color: var(--fs-he-border-1) !important;\n  color: var(--fs-he-text-3) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .second-level-filter .item:hover,\nhtml[data-fs-heshe=\"on\"] .second-level-filter .item.active {\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .second-level-filter .item .icon {\n  border-color: var(--fs-he-text-3) transparent transparent !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .second-level-filter .item ul {\n  background: var(--fs-he-elevated-bg) !important;\n  border: var(--he-border-width, 1px) solid var(--fs-he-border-2) !important;\n  border-radius: var(--fs-he-radius-ctrl) !important;\n  color: var(--fs-he-text-2) !important;\n  box-shadow: var(--fs-he-shadow-pop) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .second-level-filter .item ul li:hover {\n  background: var(--fs-he-hover-bg) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\n/* 通讯录 */\nhtml[data-fs-heshe=\"on\"] .f-qx-contacts-list .f-qx-contacts-list-nav .nav-items {\n  border-bottom-color: var(--fs-he-border-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-contacts-list-wrapper .person-list .names-container .name {\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-contacts-list-wrapper .person-list .names-container:hover {\n  background-color: var(--fs-he-hover-bg) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-contacts-list-wrapper .person-list .names-container-active {\n  background-color: var(--fs-he-active-bg) !important;\n}\n\n/* 筛选 Tab（全部 / 未读 / @我 / 单聊 / 右侧 ≡） */\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-wrapper .btn-filter-session,\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-header .btn-filter-session,\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-header .btn-workbench-search {\n  background: var(--fs-he-surface-bg) !important;\n  background-image: none !important;\n  color: var(--fs-he-text-2) !important;\n  border: var(--he-border-width, 1px) solid var(--fs-he-border-2) !important;\n  border-radius: var(--fs-he-radius-ctrl) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-filter .tabs-wrapper,\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-filter .tabs-wrapper .tabs,\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-filter .container {\n  background-color: var(--fs-he-sidebar-bg) !important;\n  border-color: var(--fs-he-border-1) !important;\n  color: var(--fs-he-text-2) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-filter .tabs-item {\n  color: var(--fs-he-text-2) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-filter .tabs-item:hover {\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-filter .tabs-item.tabs-item_active {\n  color: var(--he-ink) !important;\n  font-weight: 600;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-filter .tabs-list-more,\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-filter .tabs-list-more i,\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-filter .tabs-list-more::before,\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-filter .tabs-wrapper .fx-icon-more::before,\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-filter .tabs-wrapper i::before {\n  color: var(--fs-he-text-2) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-filter .tabs-list-more:hover,\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-filter .tabs-list-more:hover i::before {\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-filter .current-filter {\n  border-bottom-color: var(--fs-he-border-1) !important;\n  color: var(--fs-he-text-2) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-filter .container li::after {\n  background-color: var(--fs-he-border-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-header .btn-filter-session i::before,\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-header .btn-workbench-search i::before {\n  color: var(--fs-he-text-2) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-header .btn-filter-session:hover,\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-header .btn-filter-session:hover i::before,\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-header .btn-workbench-search:hover i::before {\n  color: var(--he-ink) !important;\n  border-color: var(--he-ink) !important;\n}\n\n/* 新建群聊「+」按钮 */\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-header .btn-create-session {\n  background-color: var(--fs-he-surface-bg) !important;\n  border: var(--he-border-width, 1px) solid var(--fs-he-border-2) !important;\n  border-radius: var(--fs-he-radius-ctrl) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-header .btn-create-session:has(.fx-icon-add-2) {\n  background: var(--fs-he-surface-bg) !important;\n  background-image: none !important;\n}\n\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .f-qx-session-list-header .btn-create-session:not(:has(.fx-icon-add-2)) {\n  filter: invert(0.84) hue-rotate(180deg);\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-header .btn-create-session .fx-icon-add-2::before {\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-header .btn-create-session:hover {\n  border-color: var(--he-ink) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-header .btn-create-session:hover .fx-icon-add-2::before {\n  color: var(--he-ink) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-header .btn-create-session .btn-create-items {\n  background-color: var(--fs-he-elevated-bg) !important;\n  border: var(--he-border-width, 1px) solid var(--fs-he-border-2) !important;\n  border-radius: var(--fs-he-radius-card) !important;\n  color: var(--fs-he-text-1) !important;\n  box-shadow: var(--fs-he-shadow-pop) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-header .btn-create-session .btn-create-items li {\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-header .btn-create-session .btn-create-items li:hover {\n  background-color: var(--fs-he-hover-bg) !important;\n}\n\n/* ============================================================================\n * 4. 搜索栏、聊天内搜索条、搜索浮层与关键词高亮\n * ============================================================================ */\nhtml[data-fs-heshe=\"on\"] .f-qx-search-wrapper,\nhtml[data-fs-heshe=\"on\"] .f-qx-search-wrapper-mask,\nhtml[data-fs-heshe=\"on\"] .f-qx-advanced-input-wrapper,\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-header .qx-search-wrapper-focus {\n  background-color: var(--fs-he-input-bg) !important;\n  border: var(--he-border-width, 1px) solid var(--fs-he-border-2) !important;\n  border-radius: var(--fs-he-radius-ctrl) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-search-bar {\n  background-color: var(--fs-he-surface-bg) !important;\n  border-bottom: var(--he-border-width, 1px) solid var(--fs-he-border-1) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-search-bar .keyword-input-wrapper .keyword {\n  background-color: var(--fs-he-input-bg) !important;\n  border: var(--he-border-width, 1px) solid var(--fs-he-border-2) !important;\n  border-radius: var(--fs-he-radius-ctrl) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-search-bar .keyword-input-wrapper .keyword:focus {\n  border-color: var(--he-ink) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-search-bar .result-count {\n  color: var(--fs-he-text-3) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-search-bar .navigator {\n  background-color: var(--fs-he-surface-bg) !important;\n  border: var(--he-border-width, 1px) solid var(--fs-he-border-2) !important;\n  border-radius: var(--fs-he-radius-ctrl) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-search-bar .navigator .previous {\n  border-right-color: var(--fs-he-border-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-search-bar .navigator span:hover {\n  background-color: var(--fs-he-hover-bg) !important;\n}\n\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .f-qx-search-bar .navigator .previous::after,\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .f-qx-search-bar .navigator .next::after {\n  filter: brightness(2.2) contrast(0.95);\n}\n\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .f-qx-search-bar .navigator .previous.state-disabled::after,\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .f-qx-search-bar .navigator .next.state-disabled::after {\n  opacity: 0.35;\n  filter: brightness(1.6);\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-search-wrapper input,\nhtml[data-fs-heshe=\"on\"] .f-qx-search-wrapper-mask input,\nhtml[data-fs-heshe=\"on\"] .f-qx-advanced-input-wrapper input,\nhtml[data-fs-heshe=\"on\"] .f-qx-search-bar input,\nhtml[data-fs-heshe=\"on\"] .f-qx-senior-search-wrapper input {\n  background-color: transparent !important;\n  color: var(--fs-he-text-1) !important;\n  caret-color: var(--he-ink) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-search-wrapper input::placeholder,\nhtml[data-fs-heshe=\"on\"] .f-qx-advanced-input-wrapper input::placeholder,\nhtml[data-fs-heshe=\"on\"] .f-qx-search-bar input::placeholder,\nhtml[data-fs-heshe=\"on\"] .f-qx-senior-search-wrapper input::placeholder {\n  color: var(--fs-he-text-3) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-search-board,\nhtml[data-fs-heshe=\"on\"] .f-qx-search-menu,\nhtml[data-fs-heshe=\"on\"] .f-qx-search-history-wrapper,\nhtml[data-fs-heshe=\"on\"] .f-qx-search-history {\n  background-color: var(--fs-he-elevated-bg) !important;\n  border: var(--he-border-width, 1px) solid var(--fs-he-border-2) !important;\n  border-radius: var(--fs-he-radius-card) !important;\n  color: var(--fs-he-text-1) !important;\n  box-shadow: var(--fs-he-shadow-pop) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-window-wrapper .highlight-keyword,\nhtml[data-fs-heshe=\"on\"] .highlight-keyword {\n  background-color: var(--fs-he-highlight-bg) !important;\n  color: var(--fs-he-highlight-fg) !important;\n  border-radius: 3px;\n  padding: 1px 3px !important;\n}\n\n/* ============================================================================\n * 5. 聊天头部、服务号快捷菜单 & 操作浮层\n * ============================================================================ */\nhtml[data-fs-heshe=\"on\"] .f-qx-window-header,\nhtml[data-fs-heshe=\"on\"] .f-qx-customize-window-header,\nhtml[data-fs-heshe=\"on\"] .f-qx-chat-board,\nhtml[data-fs-heshe=\"on\"] .f-qx-window .hd-wrapper,\nhtml[data-fs-heshe=\"on\"] .f-qx-customize-window .hd-wrapper {\n  background-color: var(--fs-he-chrome-bg) !important;\n  color: var(--fs-he-text-1) !important;\n  border-color: var(--fs-he-border-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-window-header,\nhtml[data-fs-heshe=\"on\"] .f-qx-customize-window-header {\n  border-bottom: var(--he-border-width, 1px) solid var(--fs-he-border-1) !important;\n  border-radius: var(--fs-he-radius-card) var(--fs-he-radius-card) 0 0 !important;\n}\n\n/* 聊天头部激活页签（浅色与深色模式均覆盖原生橙色） */\nhtml[data-fs-heshe=\"on\"] .f-qx-window-header .state-active,\nhtml[data-fs-heshe=\"on\"] .f-qx-window-header .state-active a,\nhtml[data-fs-heshe=\"on\"] .f-qx-window-header .state-active span,\nhtml[data-fs-heshe=\"on\"] .f-qx-window-header .state-active i::before,\nhtml[data-fs-heshe=\"on\"] .f-qx-customize-window-header .state-active,\nhtml[data-fs-heshe=\"on\"] .f-qx-customize-window-header .state-active a,\nhtml[data-fs-heshe=\"on\"] .f-qx-customize-window-header .state-active span,\nhtml[data-fs-heshe=\"on\"] .f-qx-customize-window-header .state-active i::before,\nhtml[data-fs-heshe=\"on\"] .f-qx-window .hd-wrapper .state-active,\nhtml[data-fs-heshe=\"on\"] .f-qx-customize-window .hd-wrapper .state-active {\n  color: var(--he-ink, var(--he-primary)) !important;\n  border-bottom-color: var(--he-primary) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-window-header .state-active::before,\nhtml[data-fs-heshe=\"on\"] .f-qx-customize-window-header .state-active::before {\n  border-color: var(--he-primary) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-window-header .state-active::after,\nhtml[data-fs-heshe=\"on\"] .f-qx-customize-window-header .state-active::after,\nhtml[data-fs-heshe=\"on\"] .f-qx-window .hd-wrapper .state-active::after,\nhtml[data-fs-heshe=\"on\"] .f-qx-customize-window .hd-wrapper .state-active::after {\n  background-color: var(--he-primary) !important;\n  border-color: var(--he-primary) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-title-more,\nhtml[data-fs-heshe=\"on\"] .f-qx-link-more,\nhtml[data-fs-heshe=\"on\"] .f-qx-window-wrapper .chat-actions-wrapper {\n  background-color: var(--fs-he-elevated-bg) !important;\n  border: var(--he-border-width, 1px) solid var(--fs-he-border-2) !important;\n  border-radius: var(--fs-he-radius-card) !important;\n  color: var(--fs-he-text-1) !important;\n  box-shadow: var(--fs-he-shadow-pop) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-title-more li,\nhtml[data-fs-heshe=\"on\"] .f-qx-link-more li,\nhtml[data-fs-heshe=\"on\"] .f-qx-window-wrapper .chat-actions-wrapper li {\n  background-color: transparent !important;\n  border-color: var(--fs-he-border-1) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-title-more li:hover,\nhtml[data-fs-heshe=\"on\"] .f-qx-title-more li.state-active,\nhtml[data-fs-heshe=\"on\"] .f-qx-link-more li:hover,\nhtml[data-fs-heshe=\"on\"] .f-qx-link-more li.state-active,\nhtml[data-fs-heshe=\"on\"] .f-qx-window-wrapper .chat-actions-wrapper li:hover {\n  background-color: var(--fs-he-hover-bg) !important;\n  color: var(--he-ink) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-session-menus .menu,\nhtml[data-fs-heshe=\"on\"] .f-qx-session-menus .menu-group {\n  background-color: var(--fs-he-surface-bg) !important;\n  border: var(--he-border-width, 1px) solid var(--fs-he-border-2) !important;\n  border-radius: var(--fs-he-radius-ctrl) !important;\n  color: var(--fs-he-text-2) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-session-menus .menu:hover,\nhtml[data-fs-heshe=\"on\"] .f-qx-session-menus .menu-group:hover,\nhtml[data-fs-heshe=\"on\"] .f-qx-session-menus .menu-group.menu-group-expand {\n  background-color: var(--fs-he-elevated-bg) !important;\n  border-color: var(--fs-he-border-strong) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-session-menus .menu-group ul {\n  background: var(--fs-he-elevated-bg) !important;\n  border: var(--he-border-width, 1px) solid var(--fs-he-border-2) !important;\n  border-radius: var(--fs-he-radius-ctrl) !important;\n  box-shadow: var(--fs-he-shadow-pop) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-session-menus .menu-group li {\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-session-menus .menu-group li:hover {\n  background: var(--fs-he-hover-bg) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .session-chat-action-bar .zoom-meeting {\n  color: var(--fs-he-text-2) !important;\n}\n\n/* ============================================================================\n * 6. 消息流、时间胶囊、系统条、多选栏 & 气泡（bubbleStyle === 'heshe'）\n * ============================================================================ */\nhtml[data-fs-heshe=\"on\"] .f-message-panel-wrapper,\nhtml[data-fs-heshe=\"on\"] .f-message-panel-wrapper .msg-list-panel,\nhtml[data-fs-heshe=\"on\"] .f-message-panel-wrapper .msg-list-panel-inner {\n  background-color: var(--fs-he-chat-bg) !important;\n  color: var(--fs-he-text-1);\n}\n\n/* 仅当气泡风格为合社（heshe）时覆盖聊天消息气泡 */\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-bubble=\"heshe\"] .msg-item-wrapper .i-arrow {\n  display: none !important;\n}\n\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-bubble=\"heshe\"] .msg-item-wrapper-others .msg,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-bubble=\"heshe\"] .msg-item-wrapper-card .msg,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-bubble=\"heshe\"] .msg-chatBoard.msg {\n  background-color: var(--fs-he-bubble-other-bg) !important;\n  border: var(--he-border-width, 1px) solid var(--fs-he-bubble-other-border) !important;\n  border-radius: var(--fs-he-radius-bubble) !important;\n  color: var(--fs-he-bubble-other-text) !important;\n  box-shadow: var(--fs-he-shadow-card);\n  transition: border-color 150ms ease, box-shadow 150ms ease, background-color 150ms ease;\n}\n\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-bubble=\"heshe\"] .msg-item-wrapper-mine .msg,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-bubble=\"heshe\"] .msg-item-wrapper-service .msg {\n  background-color: var(--fs-he-bubble-mine-bg) !important;\n  border: var(--he-border-width, 1px) solid var(--fs-he-bubble-mine-border) !important;\n  border-radius: var(--fs-he-radius-bubble) !important;\n  color: var(--fs-he-bubble-mine-text) !important;\n  box-shadow: var(--fs-he-shadow-card);\n  transition: border-color 150ms ease, box-shadow 150ms ease, background-color 150ms ease;\n}\n\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-bubble=\"heshe\"][data-he-texture=\"porcelain\"] .msg-item-wrapper-others .msg,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-bubble=\"heshe\"][data-he-texture=\"porcelain\"] .msg-item-wrapper-mine .msg,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-bubble=\"heshe\"][data-he-texture=\"porcelain\"] .msg-item-wrapper-service .msg {\n  box-shadow: var(--he-surface-highlight), var(--fs-he-shadow-card);\n}\n\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-bubble=\"heshe\"] .msg-item-wrapper .msg .msg-text {\n  background-color: transparent !important;\n  border: none !important;\n  box-shadow: none !important;\n}\n\n/* 大表情气泡始终保持透明无框 */\nhtml[data-fs-heshe=\"on\"] .msg-item-wrapper .msg.msg-emotion {\n  background-color: transparent !important;\n  border-color: transparent !important;\n  box-shadow: none !important;\n}\n\n/* 引用块（独立 ::before 直竖条，避免圆角缝隙） */\nhtml[data-fs-heshe=\"on\"] .f-qx-window .msg-list-panel .msg-quote,\nhtml[data-fs-heshe=\"on\"] .f-message-panel-wrapper .msg-quote {\n  position: relative !important;\n  overflow: hidden !important;\n  background-color: var(--fs-he-quote-bg) !important;\n  border: 1px solid var(--fs-he-border-1) !important;\n  border-radius: var(--fs-he-radius-ctrl) !important;\n  padding: 6px 10px 6px 13px !important;\n  margin-bottom: 6px !important;\n  color: var(--fs-he-text-2) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-window .msg-list-panel .msg-quote::before,\nhtml[data-fs-heshe=\"on\"] .f-message-panel-wrapper .msg-quote::before {\n  content: \"\" !important;\n  position: absolute !important;\n  left: 0 !important;\n  top: 0 !important;\n  bottom: 0 !important;\n  width: 2.5px !important;\n  background-color: rgba(var(--fs-he-accent-rgb), 0.65) !important;\n  pointer-events: none !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-window .msg-list-panel .msg-quote .sender,\nhtml[data-fs-heshe=\"on\"] .f-message-panel-wrapper .msg-quote .sender {\n  color: var(--fs-he-text-2) !important;\n  font-weight: 500;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-window .msg-list-panel .msg-quote .title,\nhtml[data-fs-heshe=\"on\"] .f-qx-window .msg-list-panel .msg-quote .text,\nhtml[data-fs-heshe=\"on\"] .f-qx-window .msg-list-panel .msg-quote p,\nhtml[data-fs-heshe=\"on\"] .f-message-panel-wrapper .msg-quote .title,\nhtml[data-fs-heshe=\"on\"] .f-message-panel-wrapper .msg-quote p {\n  color: var(--fs-he-text-3) !important;\n}\n\n/* 气泡链接 */\nhtml[data-fs-heshe=\"on\"] .f-message-panel-wrapper .msg a,\nhtml[data-fs-heshe=\"on\"] .f-message-panel-wrapper .msg-text a,\nhtml[data-fs-heshe=\"on\"] .f-message-panel-wrapper .msg-mix a,\nhtml[data-fs-heshe=\"on\"] .f-qx-window .msg-list-panel .msg-quote a {\n  color: var(--fs-he-link) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-message-panel-wrapper .msg a:hover,\nhtml[data-fs-heshe=\"on\"] .f-message-panel-wrapper .msg-text a:hover,\nhtml[data-fs-heshe=\"on\"] .f-message-panel-wrapper .msg-mix a:hover {\n  color: var(--fs-he-link-hover) !important;\n  text-decoration: underline;\n}\n\n/* AI 来源标签 & 扩展卡片 */\nhtml[data-fs-heshe=\"on\"] .msg-item-wrapper .msg-source-label,\nhtml[data-fs-heshe=\"on\"] .msg-source-label,\nhtml[data-fs-heshe=\"on\"] .f-message-panel-wrapper .text-extra-card {\n  background-color: var(--fs-he-surface-bg) !important;\n  border: 1px solid var(--fs-he-border-2) !important;\n  color: var(--fs-he-text-3) !important;\n}\n\n/* 时间胶囊 & 新消息分割线 & 回到底部按钮 */\nhtml[data-fs-heshe=\"on\"] .f-message-panel-wrapper .msg-time .time-wrapper {\n  background-color: var(--fs-he-hover-bg) !important;\n  border: 1px solid transparent !important;\n  color: var(--fs-he-text-3) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-message-panel-wrapper .new-message-line:before {\n  background: linear-gradient(\n    to right,\n    transparent 0%,\n    var(--fs-he-border-2) 15%,\n    var(--fs-he-border-2) 85%,\n    transparent 100%\n  ) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-message-panel-wrapper .new-message-line .tip {\n  background-color: var(--fs-he-canvas-bg) !important;\n  color: var(--fs-he-text-3) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-msg-list-tip-bottom.f-qx-msg-list-tip-bottom-scroll {\n  background-color: var(--fs-he-elevated-bg) !important;\n  border: var(--he-border-width, 1px) solid var(--fs-he-border-2) !important;\n  box-shadow: var(--fs-he-shadow-pop) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-msg-list-tip-bottom.f-qx-msg-list-tip-bottom-scroll:hover {\n  border-color: var(--he-ink) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-msg-list-tip-bottom.f-qx-msg-list-tip-bottom-scroll .fx-icon-order-bottom::before {\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-msg-list-tip:not(.f-qx-msg-list-tip-bottom-scroll) {\n  background-color: var(--he-primary) !important;\n  color: var(--fs-he-on-accent) !important;\n}\n\n/* 系统提示条 */\nhtml[data-fs-heshe=\"on\"] .msg-item-wrapper-system {\n  color: var(--fs-he-text-3) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .msg-item-wrapper-system .msg,\nhtml[data-fs-heshe=\"on\"] .msg-item-wrapper-system .msg.msg-sysLinkMessage,\nhtml[data-fs-heshe=\"on\"] .msg-item-wrapper-system .msg.msg-systemPrompt {\n  background-color: var(--fs-he-hover-bg) !important;\n  border: 1px solid transparent !important;\n  border-radius: var(--fs-he-radius-ctrl) !important;\n  color: var(--fs-he-text-2) !important;\n  box-shadow: none !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .msg-item-wrapper-system .edit-revoke-message,\nhtml[data-fs-heshe=\"on\"] .msg-item-wrapper-system .msg a {\n  color: var(--fs-he-link) !important;\n}\n\n/* 多选消息与操作栏 */\nhtml[data-fs-heshe=\"on\"] .msg-item-wrapper .select-below-message,\nhtml[data-fs-heshe=\"on\"] .select-below-message {\n  background: var(--fs-he-elevated-bg) !important;\n  border: var(--he-border-width, 1px) solid var(--fs-he-border-2) !important;\n  color: var(--fs-he-text-1) !important;\n  box-shadow: var(--fs-he-shadow-pop) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-window .msg-list-panel .msg-item-wrapper.msg-item-wrapper-selected,\nhtml[data-fs-heshe=\"on\"] .f-message-panel-wrapper .msg-item-wrapper.msg-item-wrapper-selected,\nhtml[data-fs-heshe=\"on\"] .msg-item-wrapper.msg-item-wrapper-selected::before,\nhtml[data-fs-heshe=\"on\"] .msg-item-wrapper.msg-item-wrapper-selected::after,\nhtml[data-fs-heshe=\"on\"] .msg-item-wrapper.msg-item-wrapper-state-selected::before,\nhtml[data-fs-heshe=\"on\"] .msg-item-wrapper.msg-item-wrapper-state-selected::after {\n  background: transparent !important;\n  box-shadow: none !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .msg-list-wrapper-state-select .msg-item-wrapper-selected:hover,\nhtml[data-fs-heshe=\"on\"] .msg-list-wrapper-state-select-new .msg-item-wrapper-selected:hover {\n  background: var(--fs-he-hover-bg) !important;\n  border-radius: var(--fs-he-radius-ctrl);\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-window .msg-list-panel .msg-item-wrapper.msg-item-wrapper-state-selected,\nhtml[data-fs-heshe=\"on\"] .f-message-panel-wrapper .msg-item-wrapper.msg-item-wrapper-state-selected,\nhtml[data-fs-heshe=\"on\"] .msg-list-wrapper-state-select .msg-item-wrapper-state-selected,\nhtml[data-fs-heshe=\"on\"] .msg-list-wrapper-state-select-new .msg-item-wrapper-state-selected {\n  background: var(--fs-he-active-bg) !important;\n  border-radius: var(--fs-he-radius-ctrl);\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-window .multi-select-action-wrapper,\nhtml[data-fs-heshe=\"on\"] .f-qx-window .j-multi-select-action-wrapper,\nhtml[data-fs-heshe=\"on\"] .f-qx-window .j-multi-select-action-wrapper-new,\nhtml[data-fs-heshe=\"on\"] .f-qx-window .j-multi-select-action-wrapper-new > div,\nhtml[data-fs-heshe=\"on\"] .multi-select-action-wrapper,\nhtml[data-fs-heshe=\"on\"] .j-multi-select-action-wrapper-new,\nhtml[data-fs-heshe=\"on\"] .j-multi-select-action-wrapper-new > div {\n  background: var(--fs-he-surface-bg) !important;\n  border-color: var(--fs-he-border-1) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .multi-select-action-wrapper li,\nhtml[data-fs-heshe=\"on\"] .j-multi-select-action-wrapper-new li,\nhtml[data-fs-heshe=\"on\"] .j-multi-select-action-wrapper-new button,\nhtml[data-fs-heshe=\"on\"] .j-multi-select-action-wrapper-new span {\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .multi-select-action-wrapper li:hover,\nhtml[data-fs-heshe=\"on\"] .j-multi-select-action-wrapper-new li:hover,\nhtml[data-fs-heshe=\"on\"] .j-multi-select-action-wrapper-new button:hover {\n  background: var(--fs-he-hover-bg) !important;\n  color: var(--he-ink) !important;\n}\n\n/* ============================================================================\n * 7. 业务卡片、文档卡片、服务号模板卡片 & AI Markdown 卡片\n * ============================================================================ */\nhtml[data-fs-heshe=\"on\"] .msg-item-wrapper .msg-igt,\nhtml[data-fs-heshe=\"on\"] .msg-item-wrapper .msg-ugt,\nhtml[data-fs-heshe=\"on\"] .msg-item-wrapper .msg-igt-meeting,\nhtml[data-fs-heshe=\"on\"] .msg-item-wrapper .msg-eNews,\nhtml[data-fs-heshe=\"on\"] .msg-item-wrapper .msg-document,\nhtml[data-fs-heshe=\"on\"] .msg-item-wrapper-mine .msg-document,\nhtml[data-fs-heshe=\"on\"] .msg-item-wrapper-others .msg-document,\nhtml[data-fs-heshe=\"on\"] .msg-item-wrapper .msg-location,\nhtml[data-fs-heshe=\"on\"] .msg-item-wrapper .msg-customTemplate,\nhtml[data-fs-heshe=\"on\"] .msg-item-wrapper .msg-openTemplate,\nhtml[data-fs-heshe=\"on\"] .msg-item-wrapper .msg-openImageTextCard,\nhtml[data-fs-heshe=\"on\"] .msg-item-wrapper .msg-media,\nhtml[data-fs-heshe=\"on\"] .msg-item-wrapper .msg-rtc,\nhtml[data-fs-heshe=\"on\"] .msg-item-wrapper .msg-fackText {\n  background: var(--fs-he-bubble-other-bg) !important;\n  background-color: var(--fs-he-bubble-other-bg) !important;\n  border: var(--he-border-width, 1px) solid var(--fs-he-bubble-other-border) !important;\n  border-radius: var(--fs-he-radius-card) !important;\n  color: var(--fs-he-text-1) !important;\n  box-shadow: var(--fs-he-shadow-card);\n  overflow: hidden;\n}\n\nhtml[data-fs-heshe=\"on\"] .msg-document-item .content .info-container .title,\nhtml[data-fs-heshe=\"on\"] .msg-document .msg-document-item .title,\nhtml[data-fs-heshe=\"on\"] .msg-igt .title,\nhtml[data-fs-heshe=\"on\"] .msg-ugt .title,\nhtml[data-fs-heshe=\"on\"] .msg-igt .work-notice-title,\nhtml[data-fs-heshe=\"on\"] .msg-ugt .work-notice-title,\nhtml[data-fs-heshe=\"on\"] .msg-media-item .header,\nhtml[data-fs-heshe=\"on\"] .msg-media-item .header a,\nhtml[data-fs-heshe=\"on\"] .open-text-card-wrapper h3,\nhtml[data-fs-heshe=\"on\"] .open-image-text-card-wrapper h3,\nhtml[data-fs-heshe=\"on\"] .open-single-image-text-card-wrapper .card-item .title,\nhtml[data-fs-heshe=\"on\"] .open-text-card-wrapper .first,\nhtml[data-fs-heshe=\"on\"] .open-text-card-wrapper .infos .value {\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .msg-igt .con,\nhtml[data-fs-heshe=\"on\"] .msg-ugt .con,\nhtml[data-fs-heshe=\"on\"] .msg-igt .con .col,\nhtml[data-fs-heshe=\"on\"] .msg-ugt .con .col,\nhtml[data-fs-heshe=\"on\"] .msg-ugt .msg-ugt-desc .col,\nhtml[data-fs-heshe=\"on\"] .msg-igt .work-notice-body,\nhtml[data-fs-heshe=\"on\"] .msg-ugt .work-notice-body,\nhtml[data-fs-heshe=\"on\"] .msg-igt .data span,\nhtml[data-fs-heshe=\"on\"] .msg-ugt .data span,\nhtml[data-fs-heshe=\"on\"] .msg-igt-meeting .msg-card-body {\n  color: var(--fs-he-text-2) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .msg-document .size,\nhtml[data-fs-heshe=\"on\"] .msg-document-item .content .info-container .size,\nhtml[data-fs-heshe=\"on\"] .msg-document-item .content .fileinfo,\nhtml[data-fs-heshe=\"on\"] .msg-document-failure-time,\nhtml[data-fs-heshe=\"on\"] .msg-document-item .download-container .download-speed,\nhtml[data-fs-heshe=\"on\"] .msg-igt .footer span,\nhtml[data-fs-heshe=\"on\"] .msg-ugt .footer span,\nhtml[data-fs-heshe=\"on\"] .msg-igt .data label,\nhtml[data-fs-heshe=\"on\"] .msg-ugt .data label,\nhtml[data-fs-heshe=\"on\"] .open-text-card-wrapper .time,\nhtml[data-fs-heshe=\"on\"] .open-text-card-wrapper .remark,\nhtml[data-fs-heshe=\"on\"] .open-text-card-wrapper label,\nhtml[data-fs-heshe=\"on\"] .open-text-card-wrapper .infos .label,\nhtml[data-fs-heshe=\"on\"] .open-single-image-text-card-wrapper .card-item .summary {\n  color: var(--fs-he-text-3) !important;\n}\n\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-document .size,\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-document-item .content .info-container .size,\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-document-item .content .fileinfo,\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-document-failure-time,\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-document .msg-document-failure-time {\n  color: var(--fs-he-bubble-meta, var(--he-text-secondary, #c2c8ce)) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .msg-document-item .download-container .btn,\nhtml[data-fs-heshe=\"on\"] .msg-document-item .upload-status-wrapper .action-wrapper span,\nhtml[data-fs-heshe=\"on\"] .msg-igt .interaction .button,\nhtml[data-fs-heshe=\"on\"] .msg-ugt .interaction .button {\n  color: var(--fs-he-link) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .msg-document-item .upload-status-wrapper .progress-outer,\nhtml[data-fs-heshe=\"on\"] .msg-document-item .download-container .download-progress {\n  background-color: var(--fs-he-surface-bg) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .msg-igt .footer,\nhtml[data-fs-heshe=\"on\"] .msg-ugt .footer,\nhtml[data-fs-heshe=\"on\"] .msg-igt-meeting .msg-card-footer,\nhtml[data-fs-heshe=\"on\"] .open-text-card-wrapper .ft,\nhtml[data-fs-heshe=\"on\"] .open-image-text-card-wrapper .card-item .ft {\n  background: var(--fs-he-footer-tint) !important;\n  border-top: 1px solid var(--fs-he-border-1) !important;\n  color: var(--fs-he-text-2) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .open-text-card-wrapper .ft:hover,\nhtml[data-fs-heshe=\"on\"] .open-image-text-card-wrapper .card-item .ft:hover {\n  background: var(--fs-he-hover-bg) !important;\n}\n\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .open-text-card-wrapper .ft:after,\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .open-image-text-card-wrapper .card-item .ft:after {\n  filter: invert(0.65) brightness(1.35);\n  opacity: 0.72;\n}\n\n/* 暗色模式下服务端下发的深黑/深灰行内文字提亮 */\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color:#181c25\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color: #181c25\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color: rgb(24, 28, 37)\"],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color:#000\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color: #000\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color: rgb(0, 0, 0)\"],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color:#333\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color: #333\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color: rgb(51, 51, 51)\"],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color:#091e42\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color:#172b4d\" i] {\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color:#42526e\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color:#505f79\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color:#545861\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color:#666\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color: #666\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color: rgb(102, 102, 102)\"] {\n  color: var(--fs-he-text-2) !important;\n}\n\n/* 暗色模式下行内警示红/青文字提亮至 WCAG AA（>= 4.5:1） */\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color:#c0392b\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color: #c0392b\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color: rgb(192, 57, 43)\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color:rgb(192,57,43)\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg span[style*=\"color:#c0392b\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg span[style*=\"color: rgb(192, 57, 43)\" i] {\n  color: #ffb0a2 !important;\n}\n\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color:#16a085\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color: #16a085\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color: rgb(22, 160, 133)\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color:rgb(22,160,133)\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg span[style*=\"color:#16a085\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg span[style*=\"color: rgb(22, 160, 133)\" i] {\n  color: #6ee2ca !important;\n}\n\n/* 暗色模式下富文本语义强调色提亮（适配深色气泡） */\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color:#ef4444\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color: #ef4444\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color: rgb(239, 68, 68)\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color:rgb(239,68,68)\" i] {\n  color: #fca5a5 !important;\n}\n\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color:#f97316\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color: #f97316\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color: rgb(249, 115, 22)\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color:rgb(249,115,22)\" i] {\n  color: #fdba74 !important;\n}\n\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color:#d97706\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color: #d97706\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color: rgb(217, 119, 6)\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color:rgb(217,119,6)\" i] {\n  color: #fcd34d !important;\n}\n\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color:#10b981\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color: #10b981\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color: rgb(16, 185, 129)\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color:rgb(16,185,129)\" i] {\n  color: #6ee7b7 !important;\n}\n\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color:#3b82f6\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color: #3b82f6\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color: rgb(59, 130, 246)\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color:rgb(59,130,246)\" i] {\n  color: #93c5fd !important;\n}\n\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color:#8b5cf6\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color: #8b5cf6\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color: rgb(139, 92, 246)\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .msg-item-wrapper .msg [style*=\"color:rgb(139,92,246)\" i] {\n  color: #c4b5fd !important;\n}\n\n/* AI / Markdown 卡片 */\nhtml[data-fs-heshe=\"on\"] .gradient-border-content,\nhtml[data-fs-heshe=\"on\"] .msg-rtc .gradient-border-content,\nhtml[data-fs-heshe=\"on\"] .msg-rtc .rtc-item,\nhtml[data-fs-heshe=\"on\"] .msg-rtc .msg-rtc-item {\n  background-color: var(--fs-he-bubble-other-bg) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\n/* 我方发送的富文本 / RTC 气泡与常规我方气泡保持一致 */\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-bubble=\"heshe\"] .msg-item-wrapper-mine .msg.msg-rtc,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-bubble=\"heshe\"] .msg-item-wrapper-mine .msg.msg-fackText,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-bubble=\"heshe\"] .msg-item-wrapper-mine .msg-rtc .gradient-border-content,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-bubble=\"heshe\"] .msg-item-wrapper-mine .msg-rtc .rtc-item,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-bubble=\"heshe\"] .msg-item-wrapper-mine .msg-rtc .msg-rtc-item {\n  background: var(--fs-he-bubble-mine-bg) !important;\n  background-color: var(--fs-he-bubble-mine-bg) !important;\n  color: var(--fs-he-bubble-mine-text) !important;\n}\n\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-bubble=\"heshe\"] .msg-item-wrapper-mine .msg.msg-rtc,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-bubble=\"heshe\"] .msg-item-wrapper-mine .msg.msg-fackText {\n  border-color: var(--fs-he-bubble-mine-border) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .msg-rtc .line {\n  background-color: var(--fs-he-border-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .msg-rtc .body {\n  border-bottom-color: var(--fs-he-border-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .msg-rtc .header,\nhtml[data-fs-heshe=\"on\"] .msg-rtc .footer,\nhtml[data-fs-heshe=\"on\"] .msg-rtc .fxeditor-render-doc,\nhtml[data-fs-heshe=\"on\"] .msg-rtc .richdoc_table,\nhtml[data-fs-heshe=\"on\"] .msg-rtc .richdoc_table table,\nhtml[data-fs-heshe=\"on\"] .msg-rtc .richdoc_table tr,\nhtml[data-fs-heshe=\"on\"] .msg-rtc .richdoc_table td {\n  background-color: transparent !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .msg-rtc .suggestions-area .suggestion-item {\n  background-color: var(--fs-he-surface-bg) !important;\n  border: var(--he-border-width, 1px) solid var(--fs-he-border-2) !important;\n  border-radius: var(--fs-he-radius-ctrl) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .msg-rtc .suggestions-area .suggestion-item:hover {\n  background-color: var(--fs-he-hover-bg) !important;\n  border-color: var(--he-ink) !important;\n  color: var(--he-ink) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .markdown-render,\nhtml[data-fs-heshe=\"on\"] .markdown-render__content,\nhtml[data-fs-heshe=\"on\"] .paasbiz-markdown-render {\n  background-color: transparent !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .paasbiz-markdown-render strong,\nhtml[data-fs-heshe=\"on\"] .paasbiz-markdown-render b,\nhtml[data-fs-heshe=\"on\"] .paasbiz-markdown-render h1,\nhtml[data-fs-heshe=\"on\"] .paasbiz-markdown-render h2,\nhtml[data-fs-heshe=\"on\"] .paasbiz-markdown-render h3,\nhtml[data-fs-heshe=\"on\"] .paasbiz-markdown-render h4,\nhtml[data-fs-heshe=\"on\"] .paasbiz-markdown-render p,\nhtml[data-fs-heshe=\"on\"] .paasbiz-markdown-render li {\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .paasbiz-markdown-render h1 {\n  font-size: 18px !important;\n  line-height: 1.4 !important;\n  font-weight: 700 !important;\n  margin: 2px 0 6px !important;\n  padding: 0 !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .paasbiz-markdown-render h2 {\n  font-size: 16px !important;\n  line-height: 1.42 !important;\n  font-weight: 700 !important;\n  margin: 2px 0 5px !important;\n  padding: 0 !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .paasbiz-markdown-render h3 {\n  font-size: 14.5px !important;\n  line-height: 1.45 !important;\n  font-weight: 600 !important;\n  margin: 2px 0 4px !important;\n  padding: 0 !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .paasbiz-markdown-render ol,\nhtml[data-fs-heshe=\"on\"] .paasbiz-markdown-render ul {\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .paasbiz-markdown-render li::marker {\n  color: var(--fs-he-text-2) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .msg-rtc a,\nhtml[data-fs-heshe=\"on\"] .paasbiz-markdown-render a {\n  color: var(--fs-he-link) !important;\n  text-decoration: underline !important;\n  text-underline-offset: 2px;\n}\n\nhtml[data-fs-heshe=\"on\"] .paasbiz-markdown-render pre,\nhtml[data-fs-heshe=\"on\"] .paasbiz-markdown-render code,\nhtml[data-fs-heshe=\"on\"] .paasbiz-markdown-render .hljs {\n  background-color: var(--fs-he-canvas-bg) !important;\n  border-color: var(--fs-he-border-2) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .paasbiz-markdown-render code:not(pre code) {\n  padding: 1px 5px !important;\n  border-radius: 4px !important;\n  font-size: 12.5px !important;\n  background-color: var(--fs-he-quote-bg) !important;\n  border: 1px solid var(--fs-he-border-1) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .paasbiz-markdown-render pre {\n  background-color: var(--fs-he-chat-bg) !important;\n  border: 1px solid var(--fs-he-border-1) !important;\n  border-radius: var(--fs-he-radius-ctrl) !important;\n  padding: 10px 12px !important;\n  margin: 6px 0 2px !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .paasbiz-markdown-render pre code,\nhtml[data-fs-heshe=\"on\"] .paasbiz-markdown-render pre .hljs {\n  background-color: transparent !important;\n  border: none !important;\n  padding: 0 !important;\n  font-size: 12.5px !important;\n  line-height: 1.55 !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .paasbiz-markdown-render table th {\n  background-color: var(--fs-he-surface-bg) !important;\n  border-color: var(--fs-he-border-2) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .paasbiz-markdown-render table td {\n  border-color: var(--fs-he-border-2) !important;\n  color: var(--fs-he-text-2) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .paasbiz-markdown-render blockquote {\n  font-size: 13.5px !important;\n  font-weight: 400 !important;\n  line-height: 1.55 !important;\n  padding: 5px 10px !important;\n  margin: 4px 0 6px !important;\n  border-radius: 0 var(--fs-he-radius-ctrl) var(--fs-he-radius-ctrl) 0 !important;\n  background-color: var(--fs-he-quote-bg) !important;\n  border-left: 3px solid var(--he-primary) !important;\n  color: var(--fs-he-text-2) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .paasbiz-markdown-render blockquote p {\n  font-size: inherit !important;\n  font-weight: inherit !important;\n  line-height: inherit !important;\n  color: var(--fs-he-text-2) !important;\n  margin: 0 !important;\n}\n\n/* ============================================================================\n * 8. 输入框、Tiptap 编辑器、引用回复条、快捷指令条 & 禁言遮罩\n * ============================================================================ */\nhtml[data-fs-heshe=\"on\"] .f-qx-window .msg-reply-board {\n  background-color: var(--fs-he-surface-bg) !important;\n  border-bottom: var(--he-border-width, 1px) solid var(--fs-he-border-1) !important;\n  color: var(--fs-he-text-2) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-send-wrapper,\nhtml[data-fs-heshe=\"on\"] .f-qx-send-wrapper.private-state,\nhtml[data-fs-heshe=\"on\"] .f-qx-send-wrapper .toolbar,\nhtml[data-fs-heshe=\"on\"] .f-qx-send-wrapper .textarea,\nhtml[data-fs-heshe=\"on\"] .f-qx-send-wrapper .textarea-shim,\nhtml[data-fs-heshe=\"on\"] .f-qx-send-wrapper .j-tiptap-editor,\nhtml[data-fs-heshe=\"on\"] .f-qx-send-wrapper .qx-tiptap-editor,\nhtml[data-fs-heshe=\"on\"] .f-qx-chat-sendbox-top-wrapper {\n  background-color: var(--fs-he-chrome-bg) !important;\n  border-color: var(--fs-he-border-1) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-send-wrapper {\n  border-top: var(--he-border-width, 1px) solid var(--fs-he-border-1) !important;\n  border-radius: 0 0 var(--fs-he-radius-card) var(--fs-he-radius-card) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-send-wrapper .toolbar {\n  border-bottom: 1px solid var(--fs-he-border-1);\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-send-wrapper .toolbar span::before,\nhtml[data-fs-heshe=\"on\"] .f-qx-send-wrapper .toolbar .item::before {\n  color: var(--fs-he-text-2) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-send-wrapper .toolbar span:hover::before,\nhtml[data-fs-heshe=\"on\"] .f-qx-send-wrapper .toolbar .item:hover::before {\n  color: var(--he-ink) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-send-wrapper .toolbar .sub-menu-wrapper,\nhtml[data-fs-heshe=\"on\"] .f-qx-send-wrapper .send-hotkey-wrapper {\n  background-color: var(--fs-he-elevated-bg) !important;\n  border: var(--he-border-width, 1px) solid var(--fs-he-border-2) !important;\n  border-radius: var(--fs-he-radius-card) !important;\n  color: var(--fs-he-text-1) !important;\n  box-shadow: var(--fs-he-shadow-pop) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-send-wrapper .toolbar .sub-menu-wrapper li,\nhtml[data-fs-heshe=\"on\"] .f-qx-send-wrapper .send-hotkey-wrapper li,\nhtml[data-fs-heshe=\"on\"] .f-qx-send-wrapper .send-hotkey-wrapper li label,\nhtml[data-fs-heshe=\"on\"] .f-qx-send-wrapper .send-hotkey-wrapper li span {\n  background-color: transparent !important;\n  border-color: var(--fs-he-border-1) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-send-wrapper .toolbar .sub-menu-wrapper li:hover,\nhtml[data-fs-heshe=\"on\"] .f-qx-send-wrapper .send-hotkey-wrapper li:hover {\n  background-color: var(--fs-he-hover-bg) !important;\n  color: var(--he-ink) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-send-wrapper .send-hotkey-wrapper li.state-active {\n  color: var(--he-ink) !important;\n  font-weight: 500;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-send-wrapper textarea,\nhtml[data-fs-heshe=\"on\"] .f-qx-send-wrapper [contenteditable=\"true\"] {\n  background-color: transparent !important;\n  color: var(--fs-he-text-1) !important;\n  caret-color: var(--he-ink);\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-send-wrapper .btn-send {\n  background-color: var(--fs-he-elevated-bg) !important;\n  border: var(--he-border-width, 1px) solid var(--fs-he-border-strong) !important;\n  border-radius: var(--fs-he-radius-ctrl) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-send-wrapper .btn-send:hover {\n  border-color: var(--he-ink) !important;\n  color: var(--he-ink) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-send-wrapper .btn-send-active {\n  background-color: var(--he-primary) !important;\n  border-color: var(--he-primary-border, var(--he-primary)) !important;\n  color: var(--fs-he-on-accent) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-send-wrapper .switch-send-hotkey .fx-icon-arrow-down {\n  border-left-color: var(--fs-he-border-2) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-send-wrapper .switch-send-hotkey .fx-icon-arrow-down::before {\n  color: var(--fs-he-text-2) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-send-wrapper .disabled-mask,\nhtml[data-fs-heshe=\"on\"] .f-qx-chat-wrapper .disabled-mask,\nhtml[data-fs-heshe=\"on\"] .f-qx-window-disabled .disabled-mask {\n  background-color: var(--fs-he-mask-bg) !important;\n  backdrop-filter: blur(2px) !important;\n  -webkit-backdrop-filter: blur(2px) !important;\n  border-radius: inherit !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-send-wrapper .disabled-mask .text,\nhtml[data-fs-heshe=\"on\"] .f-qx-chat-wrapper .disabled-mask .text,\nhtml[data-fs-heshe=\"on\"] .f-qx-window-disabled .disabled-mask .text {\n  background-color: var(--fs-he-elevated-bg) !important;\n  border: var(--he-border-width, 1px) solid var(--fs-he-border-2) !important;\n  color: var(--fs-he-text-2) !important;\n  box-shadow: var(--fs-he-shadow-pop) !important;\n  padding: 0 14px !important;\n}\n\n/* 快捷指令条 */\nhtml[data-fs-heshe=\"on\"] .f-qx-custom-quick-tools {\n  background-color: transparent !important;\n  border-color: var(--fs-he-border-1) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-custom-quick-tools .custom-btn,\nhtml[data-fs-heshe=\"on\"] .f-qx-custom-quick-tools .expansion {\n  background-color: var(--fs-he-surface-bg) !important;\n  border: var(--he-border-width, 1px) solid var(--fs-he-border-2) !important;\n  border-radius: var(--fs-he-radius-ctrl) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-custom-quick-tools .custom-btn:hover,\nhtml[data-fs-heshe=\"on\"] .f-qx-custom-quick-tools .expansion:hover {\n  background-color: var(--fs-he-elevated-bg) !important;\n  border-color: var(--he-ink) !important;\n  color: var(--he-ink) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-custom-quick-tools .expansion::before,\nhtml[data-fs-heshe=\"on\"] .f-qx-custom-quick-tools .expansion i::before,\nhtml[data-fs-heshe=\"on\"] .f-qx-custom-quick-tools .expansion svg {\n  color: var(--fs-he-text-1) !important;\n  fill: currentColor;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-custom-quick-tools-wrapper .manage-container .manage-box {\n  background-color: var(--fs-he-elevated-bg) !important;\n  border: var(--he-border-width, 1px) solid var(--fs-he-border-2) !important;\n  border-radius: var(--fs-he-radius-card) !important;\n  color: var(--fs-he-text-1) !important;\n  box-shadow: var(--fs-he-shadow-pop) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-custom-quick-tools-wrapper .manage-container .manage-box .packUp-btns li,\nhtml[data-fs-heshe=\"on\"] .f-qx-custom-quick-tools-wrapper .manage-container .manage-box .add li {\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-custom-quick-tools-wrapper .manage-container .manage-box .packUp-btns li:hover,\nhtml[data-fs-heshe=\"on\"] .f-qx-custom-quick-tools-wrapper .manage-container .manage-box .add li:hover,\nhtml[data-fs-heshe=\"on\"] .f-qx-custom-quick-tools-wrapper .manage-container .manage-box .set {\n  color: var(--he-ink) !important;\n}\n\n/* ============================================================================\n * 9. 右键菜单、@ 面板、成员名片、转发弹窗 & 群抽屉\n * ============================================================================ */\nhtml[data-fs-heshe=\"on\"] body .f-g-right-click-container .container,\nhtml[data-fs-heshe=\"on\"] body .f-g-right-click-sub-container .container,\nhtml[data-fs-heshe=\"on\"] .f-g-right-click-container .container,\nhtml[data-fs-heshe=\"on\"] .f-g-right-click-sub-container .container {\n  background: var(--fs-he-elevated-bg) !important;\n  border: var(--he-border-width, 1px) solid var(--fs-he-border-2) !important;\n  border-radius: var(--fs-he-radius-card) !important;\n  color: var(--fs-he-text-1) !important;\n  box-shadow: var(--fs-he-shadow-pop) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] body .f-g-right-click-container .container ul,\nhtml[data-fs-heshe=\"on\"] body .f-g-right-click-sub-container .container ul {\n  background: transparent !important;\n  border-bottom-color: var(--fs-he-border-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] body .f-g-right-click-container .container li,\nhtml[data-fs-heshe=\"on\"] body .f-g-right-click-sub-container .container li {\n  background: transparent !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] body .f-g-right-click-container .container li:hover,\nhtml[data-fs-heshe=\"on\"] body .f-g-right-click-sub-container .container li:hover {\n  background: var(--fs-he-hover-bg) !important;\n  color: var(--he-ink) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] body .f-g-right-click-container .container .disabled,\nhtml[data-fs-heshe=\"on\"] body .f-g-right-click-sub-container .container .disabled {\n  color: var(--fs-he-text-4) !important;\n}\n\n/* @ 面板 & AI Bot 浮层 */\nhtml[data-fs-heshe=\"on\"] .f-qx-at-panel,\nhtml[data-fs-heshe=\"on\"] .f-qx-pop-list-panel-wrapper,\nhtml[data-fs-heshe=\"on\"] .qx-pop-doc-list-panel-wrapper,\nhtml[data-fs-heshe=\"on\"] .qx-ai-bot-wrapper {\n  background-color: var(--fs-he-elevated-bg) !important;\n  border: var(--he-border-width, 1px) solid var(--fs-he-border-2) !important;\n  border-radius: var(--fs-he-radius-card) !important;\n  color: var(--fs-he-text-1) !important;\n  box-shadow: var(--fs-he-shadow-pop) !important;\n}\n\n/* 成员名片 & 转发弹窗 */\nhtml[data-fs-heshe=\"on\"] .f-qx-card-panel,\nhtml[data-fs-heshe=\"on\"] .forward-dialog,\nhtml[data-fs-heshe=\"on\"] .forward-dialog .dialog-hd {\n  background-color: var(--fs-he-elevated-bg) !important;\n  border: var(--he-border-width, 1px) solid var(--fs-he-border-2) !important;\n  border-radius: var(--fs-he-radius-card) !important;\n  color: var(--fs-he-text-1) !important;\n  box-shadow: var(--fs-he-shadow-pop) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-card-panel .employee .name,\nhtml[data-fs-heshe=\"on\"] .f-qx-card-panel .employee .name .all-name,\nhtml[data-fs-heshe=\"on\"] .f-qx-card-panel dd {\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-card-panel .employee .title,\nhtml[data-fs-heshe=\"on\"] .f-qx-card-panel dt {\n  color: var(--fs-he-text-3) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-card-panel .ft {\n  background-color: transparent !important;\n  border-top: 1px solid var(--fs-he-border-1);\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-card-panel .ft .btn-chat {\n  background-color: var(--he-primary) !important;\n  border-radius: var(--fs-he-radius-ctrl) !important;\n  color: var(--fs-he-on-accent) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-card-panel .ft .btn-info,\nhtml[data-fs-heshe=\"on\"] .f-qx-card-panel .ft .btn-add-external-contacts {\n  background-color: var(--fs-he-surface-bg) !important;\n  border: var(--he-border-width, 1px) solid var(--fs-he-border-2) !important;\n  border-radius: var(--fs-he-radius-ctrl) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\n/* 群成员、文件、图片、公告、任务、投票抽屉 */\nhtml[data-fs-heshe=\"on\"] .f-participant-panel .f-qx-participant-list li,\nhtml[data-fs-heshe=\"on\"] .f-participant-panel .f-qx-aiBot-list li {\n  background-color: transparent !important;\n  color: var(--fs-he-text-1) !important;\n  border-radius: var(--fs-he-radius-ctrl);\n}\n\nhtml[data-fs-heshe=\"on\"] .f-participant-panel .f-qx-participant-list li:hover,\nhtml[data-fs-heshe=\"on\"] .f-participant-panel .f-qx-aiBot-list li:hover {\n  background-color: var(--fs-he-hover-bg) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-participant-panel .name {\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-participant-panel .f-qx-participant-list-entname,\nhtml[data-fs-heshe=\"on\"] .f-participant-panel .f-qx-participant-list-groupname,\nhtml[data-fs-heshe=\"on\"] .f-qx-pop-list-wrapper h3 {\n  background-color: var(--fs-he-surface-bg) !important;\n  border-top: 1px solid var(--fs-he-border-1);\n  border-bottom: 1px solid var(--fs-he-border-1);\n  color: var(--fs-he-text-2) !important;\n}\n\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .f-qx-pop-list-wrapper h3 i {\n  filter: invert(0.75);\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-pop-list-panel-wrapper,\nhtml[data-fs-heshe=\"on\"] .qx-pop-document-list-panel-wrapper,\nhtml[data-fs-heshe=\"on\"] .f-qx-pop-list-panel,\nhtml[data-fs-heshe=\"on\"] .f-qx-picture-list-wrapper {\n  background-color: var(--fs-he-canvas-bg) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-pop-list-wrapper li {\n  background-color: transparent !important;\n  border-bottom-color: var(--fs-he-border-1) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-pop-list-wrapper li:hover {\n  background-color: var(--fs-he-hover-bg) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-document-list-wrapper .name,\nhtml[data-fs-heshe=\"on\"] .f-qx-notice-list-wrapper .title,\nhtml[data-fs-heshe=\"on\"] .f-qx-vote-list-wrapper .title,\nhtml[data-fs-heshe=\"on\"] .f-qx-mission-list-wrapper .title,\nhtml[data-fs-heshe=\"on\"] .f-qx-schedule-list-wrapper .title,\nhtml[data-fs-heshe=\"on\"] .f-qx-pop-list-wrapper .name,\nhtml[data-fs-heshe=\"on\"] .f-qx-pop-list-wrapper .title {\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .f-qx-document-list-wrapper .size,\nhtml[data-fs-heshe=\"on\"] .f-qx-document-list-wrapper .failure-time,\nhtml[data-fs-heshe=\"on\"] .f-qx-document-list-wrapper .user-name,\nhtml[data-fs-heshe=\"on\"] .f-qx-pop-list-wrapper .action a,\nhtml[data-fs-heshe=\"on\"] .f-qx-pop-list-panel-wrapper .res-loading {\n  color: var(--fs-he-text-3) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .qx-pop-document-list-panel-wrapper .f-qx-document-search-wrapper {\n  background-color: var(--fs-he-surface-bg) !important;\n  border-bottom: var(--he-border-width, 1px) solid var(--fs-he-border-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .qx-pop-document-list-panel-wrapper .f-qx-document-search-wrapper input {\n  background-color: transparent !important;\n  color: var(--fs-he-text-1) !important;\n  caret-color: var(--he-ink) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .fs-vote-dialog,\nhtml[data-fs-heshe=\"on\"] .f-qx-vote-list-wrapper .vote,\nhtml[data-fs-heshe=\"on\"] .f-qx-picture-list-wrapper .pic-actions,\nhtml[data-fs-heshe=\"on\"] .qx-picture-multi-select {\n  background-color: var(--fs-he-surface-bg) !important;\n  border: var(--he-border-width, 1px) solid var(--fs-he-border-1) !important;\n  border-radius: var(--fs-he-radius-card) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\n/* ============================================================================\n * 10. 表情面板（.emoticon-panel）\n * ============================================================================ */\nhtml[data-fs-heshe=\"on\"] .fs-emoji-cookie,\nhtml[data-fs-heshe=\"on\"] .emoticon-panel,\nhtml[data-fs-heshe=\"on\"] .media-maker-emoji-popover {\n  background-color: var(--fs-he-elevated-bg) !important;\n  border: var(--he-border-width, 1px) solid var(--fs-he-border-2) !important;\n  border-radius: var(--fs-he-radius-card) !important;\n  color: var(--fs-he-text-1) !important;\n  box-shadow: var(--fs-he-shadow-pop) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .emoticon-panel .emoticon,\nhtml[data-fs-heshe=\"on\"] .emoticon-panel .emoticon-bee,\nhtml[data-fs-heshe=\"on\"] .emoticon-panel .emoticon-bonus {\n  border: 1px solid transparent !important;\n  border-radius: var(--fs-he-radius-ctrl);\n}\n\nhtml[data-fs-heshe=\"on\"] .emoticon-panel .emoticon:hover,\nhtml[data-fs-heshe=\"on\"] .emoticon-panel .emoticon-bee:hover,\nhtml[data-fs-heshe=\"on\"] .emoticon-panel .emoticon-bonus:hover,\nhtml[data-fs-heshe=\"on\"] .fs-emoji-cookie .cookie-items .item:hover {\n  border-color: var(--fs-he-border-2) !important;\n  background-color: var(--fs-he-hover-bg) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .emoticon-panel .emoticon-dots .emoticon-dot i {\n  background: var(--fs-he-border-strong) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .emoticon-panel .emoticon-dots .emoticon-dot.active i {\n  background: var(--he-primary) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .emoticon-panel .emoticons-tab {\n  background: var(--fs-he-surface-bg) !important;\n  border-top: 1px solid var(--fs-he-border-1) !important;\n  color: var(--fs-he-text-3) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .emoticon-panel .emoticons-tab li {\n  color: var(--fs-he-text-3) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .emoticon-panel .emoticons-tab li:hover {\n  background-color: var(--fs-he-hover-bg) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .emoticon-panel .emoticons-tab li.state-active,\nhtml[data-fs-heshe=\"on\"] .emoticon-panel .emoticons-tab li.active {\n  background: var(--fs-he-elevated-bg) !important;\n  border-left: 1px solid var(--fs-he-border-1) !important;\n  border-right: 1px solid var(--fs-he-border-1) !important;\n  color: var(--fs-he-text-1) !important;\n  font-weight: 500;\n}\n\nhtml[data-fs-heshe=\"on\"] .emoticon-panel .i-arrow-otter i.i-arrow-inner {\n  background: var(--fs-he-surface-bg) !important;\n  border-right: 1px solid var(--fs-he-border-2);\n  border-bottom: 1px solid var(--fs-he-border-2);\n  box-shadow: none !important;\n}\n\n/* ============================================================================\n * 11. 暗色专属开关：大表情浅雾垫层（stickerFog） & 截图降亮（mediaDim）\n * ============================================================================ */\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"][data-fs-heshe-sticker-fog=\"on\"] .msg.msg-emotion img,\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"][data-fs-heshe-sticker-fog=\"on\"] .msg-emotion .emotion-img {\n  background-color: rgba(255, 255, 255, 0.08);\n  border: 1px solid rgba(255, 255, 255, 0.08);\n  border-radius: 10px;\n  padding: 5px;\n  box-sizing: border-box;\n}\n\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"][data-fs-heshe-sticker-fog=\"on\"] .j-emoticon-panel.emoticon-panel .emoticon-bee img,\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"][data-fs-heshe-sticker-fog=\"on\"] .j-emoticon-panel.emoticon-panel .emoticon-bonus img,\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"][data-fs-heshe-sticker-fog=\"on\"] .j-emoticon-panel.emoticon-panel .emoticon-custom img,\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"][data-fs-heshe-sticker-fog=\"on\"] .j-emoticon-panel.emoticon-panel .emoticons-custom img,\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"][data-fs-heshe-sticker-fog=\"on\"] .emoticon-panel .emoticon-bee img,\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"][data-fs-heshe-sticker-fog=\"on\"] .emoticon-panel .emoticon-bonus img,\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"][data-fs-heshe-sticker-fog=\"on\"] .emoticon-panel .emoticon-custom img,\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"][data-fs-heshe-sticker-fog=\"on\"] .emoticon-panel .emoticons-custom img {\n  background: radial-gradient(circle, rgba(255, 255, 255, 0.24) 0%, rgba(255, 255, 255, 0.12) 72%, rgba(255, 255, 255, 0.04) 100%);\n  border: 1px solid rgba(255, 255, 255, 0.14);\n  border-radius: 8px;\n  padding: 4px;\n  box-sizing: border-box;\n  filter: drop-shadow(0 0 2px rgba(255, 255, 255, 0.18));\n}\n\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"][data-fs-heshe-sticker-fog=\"on\"] .j-emoticon-panel.emoticon-panel .emoticons-tab img,\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"][data-fs-heshe-sticker-fog=\"on\"] .j-emoticon-panel.emoticon-panel li.emoticon > img,\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"][data-fs-heshe-sticker-fog=\"on\"] .emoticon-panel li.emoticon img,\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"][data-fs-heshe-sticker-fog=\"on\"] .emoticon-panel img[src*=\"/cookie/\"],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"][data-fs-heshe-sticker-fog=\"on\"] .j-emoticon-panel.emoticon-panel .emoticon > img.emoji,\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"][data-fs-heshe-sticker-fog=\"on\"] .j-emoticon-panel.emoticon-panel .emoticon img[src*=\"emoji\"],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"][data-fs-heshe-sticker-fog=\"on\"] .j-emoticon-panel.emoticon-panel [class*=\"sprite\"] img {\n  background: none !important;\n  border: none !important;\n  padding: 0 !important;\n  filter: none !important;\n}\n\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"][data-fs-heshe-media-dim=\"on\"] .msg-image .img-thumb,\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"][data-fs-heshe-media-dim=\"on\"] .msg-mix .img-thumb,\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"][data-fs-heshe-media-dim=\"on\"] .msg-quote img.picture,\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"][data-fs-heshe-media-dim=\"on\"] .f-qx-picture-list-wrapper .pic-item img,\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"][data-fs-heshe-media-dim=\"on\"] .f-merged-message-page .message-content img:not(.emoji):not(.emoji-cookie),\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"][data-fs-heshe-media-dim=\"on\"] .fxeditor-render-doc img:not(.extension_fxeditor_emoji):not([data-type=\"emoji\"]),\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"][data-fs-heshe-media-dim=\"on\"] .flow-markdown-body img,\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"][data-fs-heshe-media-dim=\"on\"] .paasbiz-markdown-render img {\n  filter: brightness(0.84) contrast(1.04) !important;\n  transition: filter 0.18s ease !important;\n}\n\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"][data-fs-heshe-media-dim=\"on\"] .msg-image .img-thumb:hover,\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"][data-fs-heshe-media-dim=\"on\"] .msg-mix .img-thumb:hover,\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"][data-fs-heshe-media-dim=\"on\"] .msg-quote img.picture:hover,\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"][data-fs-heshe-media-dim=\"on\"] .f-qx-picture-list-wrapper .pic-item img:hover,\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"][data-fs-heshe-media-dim=\"on\"] .f-merged-message-page .message-content img:hover,\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"][data-fs-heshe-media-dim=\"on\"] .fxeditor-render-doc img:hover,\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"][data-fs-heshe-media-dim=\"on\"] .flow-markdown-body img:hover,\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"][data-fs-heshe-media-dim=\"on\"] .paasbiz-markdown-render img:hover,\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"][data-fs-heshe-media-dim=\"on\"] .el-image-viewer__img,\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"][data-fs-heshe-media-dim=\"on\"] .lg-image,\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"][data-fs-heshe-media-dim=\"on\"] .preview-image img {\n  filter: brightness(1) contrast(1) !important;\n}\n\n/* ============================================================================\n * 12. 本地字体替换（正文字体 / 代码字体 + 等宽数字，严格避开图标字体）\n * ============================================================================ */\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-body-font=\"on\"] body,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-body-font=\"on\"] .fx-g-topnav-container,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-body-font=\"on\"] .top-header-wrap,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-body-font=\"on\"] .fx-top-header-wrap,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-body-font=\"on\"] .fx-g-nheader,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-body-font=\"on\"] .header-wrap,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-body-font=\"on\"] .f-qx-container-new,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-body-font=\"on\"] .f-qx-wrapper,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-body-font=\"on\"] .f-qx-window,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-body-font=\"on\"] .f-qx-window-wrapper,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-body-font=\"on\"] .f-qx-window-header,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-body-font=\"on\"] .f-qx-session-list-wrapper,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-body-font=\"on\"] .msg,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-body-font=\"on\"] .msg-text,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-body-font=\"on\"] .msg-mix,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-body-font=\"on\"] .msg-text pre.pre,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-body-font=\"on\"] .msg-rtc,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-body-font=\"on\"] .paasbiz-markdown-render,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-body-font=\"on\"] .markdown-render,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-body-font=\"on\"] .f-qx-send-wrapper textarea,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-body-font=\"on\"] .f-qx-send-wrapper [contenteditable=\"true\"],\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-body-font=\"on\"] .fs-dev-qx-wysiwyg,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-body-font=\"on\"] .fs-qixin-pinned-dock,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-body-font=\"on\"] .fs-pin-preview,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-body-font=\"on\"] .fs-pin-popover,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-body-font=\"on\"] .fs-pin-editor,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-body-font=\"on\"] .f-qx-card-panel,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-body-font=\"on\"] .f-qx-pop-list-panel-wrapper,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-body-font=\"on\"] .f-qx-at-panel,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-body-font=\"on\"] .f-qx-search-board,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-body-font=\"on\"] .forward-dialog,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-body-font=\"on\"] .emoticon-panel,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-body-font=\"on\"] .f-g-right-click-container .container,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-body-font=\"on\"] .el-popover,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-body-font=\"on\"] .el-select-dropdown,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-body-font=\"on\"] .el-dialog,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-body-font=\"on\"] input,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-body-font=\"on\"] textarea,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-body-font=\"on\"] select,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-body-font=\"on\"] .f-qx-container-new button:not([class*=\"icon\"]):not(.iconfont):not([class*=\"fs-dev-qx-\"]),\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-body-font=\"on\"] .fx-g-topnav-container button:not([class*=\"icon\"]):not(.iconfont),\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-body-font=\"on\"] .el-dialog button:not([class*=\"icon\"]):not(.iconfont),\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-body-font=\"on\"] .el-popover button:not([class*=\"icon\"]):not(.iconfont) {\n  font-family: var(--fs-he-font-body, var(--he-font-body)) !important;\n  -webkit-font-smoothing: antialiased;\n  -moz-osx-font-smoothing: grayscale;\n}\n\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-mono-font=\"on\"] code,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-mono-font=\"on\"] kbd,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-mono-font=\"on\"] samp,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-mono-font=\"on\"] .paasbiz-markdown-render pre,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-mono-font=\"on\"] .paasbiz-markdown-render pre code,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-mono-font=\"on\"] .paasbiz-markdown-render code,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-mono-font=\"on\"] .paasbiz-markdown-render .hljs,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-mono-font=\"on\"] .flow-markdown-body pre,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-mono-font=\"on\"] .flow-markdown-body code,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-mono-font=\"on\"] .fs-dev-qx-wysiwyg code,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-mono-font=\"on\"] .fs-dev-qx-wysiwyg pre,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-mono-font=\"on\"] .fs-dev-qx-wysiwyg pre code,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-mono-font=\"on\"] .ProseMirror code,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-mono-font=\"on\"] .ProseMirror pre,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-mono-font=\"on\"] .ProseMirror pre code,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-mono-font=\"on\"] .fs-dev-id-pill,\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-mono-font=\"on\"] .fs-dev-lookup-pill {\n  font-family: var(--fs-he-font-mono, var(--he-font-mono)) !important;\n  font-variant-numeric: tabular-nums;\n}\n\nhtml[data-fs-heshe=\"on\"] .msg-time,\nhtml[data-fs-heshe=\"on\"] .sent-time,\nhtml[data-fs-heshe=\"on\"] .f-qx-session-list-wrapper .time,\nhtml[data-fs-heshe=\"on\"] .badge-number,\nhtml[data-fs-heshe=\"on\"] .el-badge__content,\nhtml[data-fs-heshe=\"on\"] .f-qx-search-bar .result-count {\n  font-variant-numeric: tabular-nums;\n}\n\n\n/* ============================================================================\n * 纷享合社主题 — 待办 / CRM / 工作台样式表\n * 所有规则严格限定在 html[data-fs-heshe=\"on\"] 作用域下；\n * 关闭总开关后移除该属性与行内变量即可完全恢复原生外观。\n * 严禁覆盖图标字体（i / [class*=\"icon\"] / .iconfont / [class*=\"ico-\"]）。\n * ============================================================================ */\n\n/* ============================================================================\n * 1. 纷享全局品牌色 / 中性色变量强绑定\n * 纷享在页面启动后（晚于 document-start）会向 <html> 行内写入橙色默认变量，\n * 这里通过作者样式表 !important 抢回控制权。\n * ============================================================================ */\nhtml[data-fs-heshe=\"on\"] {\n  --color-primary00: var(--fs-he-primary00) !important;\n  --color-primary01: var(--fs-he-primary01) !important;\n  --color-primary02: var(--fs-he-primary02) !important;\n  --color-primary03: var(--fs-he-primary03) !important;\n  --color-primary04: var(--fs-he-primary04) !important;\n  --color-primary05: var(--fs-he-primary05) !important;\n  --color-primary06: var(--fs-he-primary06) !important;\n  --color-primary07: var(--fs-he-primary07) !important;\n  --color-primary08: var(--fs-he-primary08) !important;\n  --color-primary09: var(--fs-he-primary09) !important;\n  --color-primary10: var(--fs-he-primary10) !important;\n\n  --color-primary00-rgb: var(--fs-he-primary00-rgb) !important;\n  --color-primary01-rgb: var(--fs-he-primary01-rgb) !important;\n  --color-primary02-rgb: var(--fs-he-primary02-rgb) !important;\n  --color-primary03-rgb: var(--fs-he-primary03-rgb) !important;\n  --color-primary04-rgb: var(--fs-he-primary04-rgb) !important;\n  --color-primary05-rgb: var(--fs-he-primary05-rgb) !important;\n  --color-primary06-rgb: var(--fs-he-primary06-rgb) !important;\n  --color-primary07-rgb: var(--fs-he-primary07-rgb) !important;\n  --color-primary08-rgb: var(--fs-he-primary08-rgb) !important;\n  --color-primary09-rgb: var(--fs-he-primary09-rgb) !important;\n  --color-primary10-rgb: var(--fs-he-primary10-rgb) !important;\n\n  --fds-g-color-brand-0: var(--fs-he-fds-brand-0) !important;\n  --fds-g-color-brand-1: var(--fs-he-fds-brand-1) !important;\n  --fds-g-color-brand-2: var(--fs-he-fds-brand-2) !important;\n  --fds-g-color-brand-3: var(--fs-he-fds-brand-3) !important;\n  --fds-g-color-brand-4: var(--fs-he-fds-brand-4) !important;\n  --fds-g-color-brand-5: var(--fs-he-fds-brand-5) !important;\n  --fds-g-color-brand-6: var(--fs-he-fds-brand-6) !important;\n  --fds-g-color-brand-7: var(--fs-he-fds-brand-7) !important;\n  --fds-g-color-brand-8: var(--fs-he-fds-brand-8) !important;\n  --fds-g-color-brand-9: var(--fs-he-fds-brand-9) !important;\n  --fds-g-color-brand-10: var(--fs-he-fds-brand-10) !important;\n  --fds-g-color-brand-11: var(--fs-he-fds-brand-11) !important;\n  --fds-g-color-brand-6-rgb: var(--fs-he-fds-brand-6-rgb) !important;\n\n  --color-neutrals01: var(--fs-he-neutrals01) !important;\n  --color-neutrals02: var(--fs-he-neutrals02) !important;\n  --color-neutrals03: var(--fs-he-neutrals03) !important;\n  --color-neutrals04: var(--fs-he-neutrals04) !important;\n  --color-neutrals05: var(--fs-he-neutrals05) !important;\n  --color-neutrals06: var(--fs-he-neutrals06) !important;\n  --color-neutrals07: var(--fs-he-neutrals07) !important;\n  --color-neutrals08: var(--fs-he-neutrals08) !important;\n  --color-neutrals09: var(--fs-he-neutrals09) !important;\n  --color-neutrals10: var(--fs-he-neutrals10) !important;\n  --color-neutrals11: var(--fs-he-neutrals11) !important;\n  --color-neutrals12: var(--fs-he-neutrals12) !important;\n  --color-neutrals13: var(--fs-he-neutrals13) !important;\n  --color-neutrals14: var(--fs-he-neutrals14) !important;\n  --color-neutrals15: var(--fs-he-neutrals15) !important;\n  --color-neutrals16: var(--fs-he-neutrals16) !important;\n  --color-neutrals17: var(--fs-he-neutrals17) !important;\n  --color-neutrals18: var(--fs-he-neutrals18) !important;\n  --color-neutrals19: var(--fs-he-neutrals19) !important;\n\n  --color-neutrals01-rgb: var(--fs-he-neutrals01-rgb) !important;\n  --color-neutrals02-rgb: var(--fs-he-neutrals02-rgb) !important;\n  --color-neutrals03-rgb: var(--fs-he-neutrals03-rgb) !important;\n  --color-neutrals04-rgb: var(--fs-he-neutrals04-rgb) !important;\n  --color-neutrals05-rgb: var(--fs-he-neutrals05-rgb) !important;\n  --color-neutrals06-rgb: var(--fs-he-neutrals06-rgb) !important;\n  --color-neutrals07-rgb: var(--fs-he-neutrals07-rgb) !important;\n  --color-neutrals08-rgb: var(--fs-he-neutrals08-rgb) !important;\n  --color-neutrals09-rgb: var(--fs-he-neutrals09-rgb) !important;\n  --color-neutrals10-rgb: var(--fs-he-neutrals10-rgb) !important;\n  --color-neutrals11-rgb: var(--fs-he-neutrals11-rgb) !important;\n  --color-neutrals12-rgb: var(--fs-he-neutrals12-rgb) !important;\n  --color-neutrals13-rgb: var(--fs-he-neutrals13-rgb) !important;\n  --color-neutrals14-rgb: var(--fs-he-neutrals14-rgb) !important;\n  --color-neutrals15-rgb: var(--fs-he-neutrals15-rgb) !important;\n  --color-neutrals16-rgb: var(--fs-he-neutrals16-rgb) !important;\n  --color-neutrals17-rgb: var(--fs-he-neutrals17-rgb) !important;\n  --color-neutrals18-rgb: var(--fs-he-neutrals18-rgb) !important;\n  --color-neutrals19-rgb: var(--fs-he-neutrals19-rgb) !important;\n\n  --fx-company-main-bg: var(--fs-he-desk-bg) !important;\n  --fx-company-main-detail-bg: var(--fs-he-desk-bg) !important;\n  --fx-company-main-nav-fore-color: var(--fs-he-text-1) !important;\n  --fx-company-main-menu-selected-bg-color: var(--fs-he-nav-selected-rgb) !important;\n}\n\n/* ============================================================================\n * 2. 待办界面（全局 #remind* 与 CRM 内 #paasapp/remind/*）\n * ============================================================================ */\nhtml[data-fs-heshe=\"on\"] .fx-main-remind,\nhtml[data-fs-heshe=\"on\"] .remind-base {\n  background-color: var(--fs-he-desk-bg) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .remind-menu.remind-base__aside {\n  background-color: var(--fs-he-sidebar-bg) !important;\n  border-right: var(--he-border-width, 1px) solid var(--fs-he-border-1) !important;\n  border-radius: var(--fs-he-radius-card) !important;\n  box-shadow: var(--fs-he-shadow-card) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"paper\"] .remind-menu.remind-base__aside {\n  background-image: var(--fs-he-paper-grain-bg) !important;\n  background-repeat: repeat !important;\n  background-size: 160px 160px !important;\n}\n\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] .remind-menu.remind-base__aside,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] .remind-view-content.remind-base__content {\n  backdrop-filter: var(--he-backdrop) !important;\n  -webkit-backdrop-filter: var(--he-backdrop) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .remind-menu .remind-menu-tree.el-menu,\nhtml[data-fs-heshe=\"on\"] .remind-menu .el-menu--inline,\nhtml[data-fs-heshe=\"on\"] .remind-menu .el-submenu,\nhtml[data-fs-heshe=\"on\"] .remind-menu .el-menu-item {\n  background: transparent !important;\n  background-color: transparent !important;\n  border-right: none !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .remind-menu .remind-menu_title,\nhtml[data-fs-heshe=\"on\"] .remind-menu .remind-header__back {\n  color: var(--fs-he-text-1) !important;\n  border-bottom: var(--he-border-width, 1px) solid var(--fs-he-border-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .remind-menu .remind-header__back__text,\nhtml[data-fs-heshe=\"on\"] .remind-menu .remind-header__back i::before {\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .remind-menu .remind-header__back:hover .remind-header__back__text,\nhtml[data-fs-heshe=\"on\"] .remind-menu .remind-header__back:hover i::before {\n  color: var(--he-ink) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .remind-menu .fx-icon-set,\nhtml[data-fs-heshe=\"on\"] .remind-menu .fx-icon-set::before {\n  color: var(--fs-he-text-2) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .remind-menu .fx-icon-set:hover,\nhtml[data-fs-heshe=\"on\"] .remind-menu .fx-icon-set:hover::before {\n  color: var(--he-ink) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .remind-menu .el-submenu__title,\nhtml[data-fs-heshe=\"on\"] .remind-menu .el-menu-item,\nhtml[data-fs-heshe=\"on\"] .remind-menu a.remind-menu-item {\n  color: var(--fs-he-text-2) !important;\n  border-radius: var(--fs-he-radius-ctrl) !important;\n  transition: background-color 140ms ease, color 140ms ease;\n}\n\nhtml[data-fs-heshe=\"on\"] .remind-menu .el-submenu__icon-arrow {\n  color: var(--fs-he-text-3) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .remind-menu .el-submenu__title:hover,\nhtml[data-fs-heshe=\"on\"] .remind-menu .el-menu-item:hover,\nhtml[data-fs-heshe=\"on\"] .remind-menu a.remind-menu-item:hover {\n  background-color: var(--fs-he-hover-bg) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .remind-menu .el-menu-item.is-active,\nhtml[data-fs-heshe=\"on\"] .remind-menu a.remind-menu-item.active,\nhtml[data-fs-heshe=\"on\"] .remind-menu .el-menu-item.is-active > a.remind-menu-item {\n  background-color: var(--fs-he-active-bg) !important;\n  color: var(--he-ink) !important;\n  font-weight: 600 !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .remind-menu .el-menu-item.is-active > a.remind-menu-item {\n  background-color: transparent !important;\n}\n\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"seal\"] .remind-menu .el-menu-item.is-active,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"seal\"] .remind-menu a.remind-menu-item.active {\n  box-shadow: inset 3px 0 0 var(--he-primary) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .remind-menu .badge.undeal {\n  background-color: var(--fs-he-badge-undeal-bg) !important;\n  border: 1px solid var(--fs-he-badge-undeal-border) !important;\n  color: var(--fs-he-badge-undeal-fg) !important;\n  border-radius: 999px !important;\n}\n\n/* 右侧待办主体卡片 */\nhtml[data-fs-heshe=\"on\"] .remind-view-content.remind-base__content {\n  background-color: var(--fs-he-surface-bg) !important;\n  border: var(--he-border-width, 1px) solid var(--fs-he-border-1) !important;\n  border-radius: var(--fs-he-radius-card) !important;\n  box-shadow: var(--fs-he-shadow-card) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"seal\"] .remind-view-content.remind-base__content {\n  border-top: 3px solid var(--he-primary) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .remind-base .remind_common_view_wrapper,\nhtml[data-fs-heshe=\"on\"] .remind-base .remind_common_main_view_wrapper,\nhtml[data-fs-heshe=\"on\"] .remind-base .workflow-remind-container,\nhtml[data-fs-heshe=\"on\"] .remind-base .bpm-remind-container,\nhtml[data-fs-heshe=\"on\"] .remind-base [class*=\"-remind-container\"],\nhtml[data-fs-heshe=\"on\"] .remind-base .remind-loaded,\nhtml[data-fs-heshe=\"on\"] .remind-base .remind-content,\nhtml[data-fs-heshe=\"on\"] .remind-base .remind-list {\n  background-color: transparent !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .remind-base .remind_common_title_wrapper {\n  color: var(--fs-he-text-1) !important;\n  background-color: transparent !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .remind-base .remind-list-tabs {\n  background-color: transparent !important;\n  border-color: var(--fs-he-border-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .remind-base .tab-label-count_pending {\n  background-color: var(--fs-he-badge-bg) !important;\n  color: var(--fs-he-badge-fg) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .remind-base .el-radio-button__inner {\n  background-color: var(--fs-he-surface-bg) !important;\n  border-color: var(--fs-he-border-2) !important;\n  color: var(--fs-he-text-2) !important;\n  box-shadow: none !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .remind-base .el-radio-button__inner:hover {\n  color: var(--he-ink) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .remind-base .el-radio-button.is-active .el-radio-button__inner {\n  background-color: var(--fs-he-active-bg) !important;\n  border-color: var(--he-primary) !important;\n  color: var(--he-ink) !important;\n  box-shadow: -1px 0 0 0 var(--he-primary) !important;\n}\n\n/* ============================================================================\n * 3. CRM 壳层、首页 BI 看板、对象列表与共享 .crm-table\n * ============================================================================ */\nhtml[data-fs-heshe=\"on\"] .appframework-area,\nhtml[data-fs-heshe=\"on\"] .appframework-main-area,\nhtml[data-fs-heshe=\"on\"] .appframework-main-bottom-area,\nhtml[data-fs-heshe=\"on\"] .paasapp-index,\nhtml[data-fs-heshe=\"on\"] .paasapp-list {\n  background-color: var(--fs-he-desk-bg) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\n/* CRM 左侧导航 */\nhtml[data-fs-heshe=\"on\"] .appframework-left-area {\n  background-color: var(--fs-he-sidebar-bg) !important;\n  border-right: var(--he-border-width, 1px) solid var(--fs-he-border-1) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"paper\"] .appframework-left-area {\n  background-image: var(--fs-he-paper-grain-bg) !important;\n  background-repeat: repeat !important;\n  background-size: 160px 160px !important;\n}\n\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] .appframework-left-area {\n  backdrop-filter: var(--he-backdrop) !important;\n  -webkit-backdrop-filter: var(--he-backdrop) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .appframework-left-area .crm-main-con-new-ui,\nhtml[data-fs-heshe=\"on\"] .appframework-left-area .crm-aside,\nhtml[data-fs-heshe=\"on\"] .appframework-left-area .crm-aside .hover-wrap,\nhtml[data-fs-heshe=\"on\"] .appframework-left-area .crm-aside .tab-con,\nhtml[data-fs-heshe=\"on\"] .appframework-left-area .crm-aside .tab-item,\nhtml[data-fs-heshe=\"on\"] .appframework-left-area .crm-aside .list-menu {\n  background: transparent !important;\n  background-color: transparent !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .crm-aside .crm-aside-sort,\nhtml[data-fs-heshe=\"on\"] .crm-aside .crm-aside-sort .el-dropdown-selfdefine {\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .crm-aside input.search-ipt {\n  background-color: var(--fs-he-input-bg) !important;\n  border: var(--he-border-width, 1px) solid var(--fs-he-border-2) !important;\n  border-radius: var(--fs-he-radius-ctrl) !important;\n  color: var(--fs-he-text-1) !important;\n  caret-color: var(--he-ink) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .crm-aside input.search-ipt::placeholder {\n  color: var(--fs-he-text-3) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .crm-aside input.search-ipt:focus {\n  border-color: var(--he-ink) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .crm-aside .aside-item-url,\nhtml[data-fs-heshe=\"on\"] .crm-aside .list-menu li {\n  color: var(--fs-he-text-1) !important;\n  border-radius: var(--fs-he-radius-ctrl) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .crm-aside .aside-item-url:hover {\n  background-color: var(--fs-he-hover-bg) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .crm-aside .aside-item-url.cur {\n  background-color: var(--fs-he-active-bg) !important;\n  color: var(--he-ink) !important;\n  font-weight: 600 !important;\n}\n\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"seal\"] .crm-aside .aside-item-url.cur {\n  box-shadow: inset 3px 0 0 var(--he-primary) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .crm-aside .total-todo.undo {\n  background-color: var(--fs-he-badge-undeal-bg) !important;\n  border: 1px solid var(--fs-he-badge-undeal-border) !important;\n  color: var(--fs-he-badge-undeal-fg) !important;\n}\n\n/* CRM 首页 & BI 看板 */\nhtml[data-fs-heshe=\"on\"] .paasapp-index .el-tabs__header {\n  background-color: var(--fs-he-chrome-bg) !important;\n  border: var(--he-border-width, 1px) solid var(--fs-he-border-1) !important;\n  border-radius: var(--fs-he-radius-card) !important;\n  padding-left: 12px !important;\n  padding-right: 12px !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .paasapp-index .crm-bi-globalfilter,\nhtml[data-fs-heshe=\"on\"] .paasapp-index .bi-card-box,\nhtml[data-fs-heshe=\"on\"] .paasapp-index .bi-beecraft-common-card {\n  background-color: var(--fs-he-surface-bg) !important;\n  border: var(--he-border-width, 1px) solid var(--fs-he-border-1) !important;\n  border-radius: var(--fs-he-radius-card) !important;\n  box-shadow: var(--fs-he-shadow-card) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] .paasapp-index .el-tabs__header,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] .paasapp-index .crm-bi-globalfilter,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] .paasapp-index .bi-card-box,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] .paasapp-index .bi-beecraft-common-card {\n  backdrop-filter: var(--he-backdrop) !important;\n  -webkit-backdrop-filter: var(--he-backdrop) !important;\n}\n\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"seal\"] .paasapp-index .bi-card-box,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"seal\"] .paasapp-index .bi-beecraft-common-card {\n  border-top: 3px solid var(--he-primary) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .paasapp-index .bi-employee-filter-box,\nhtml[data-fs-heshe=\"on\"] .paasapp-index .bi-date-range-panel {\n  background-color: var(--fs-he-input-bg) !important;\n  border: var(--he-border-width, 1px) solid var(--fs-he-border-2) !important;\n  border-radius: var(--fs-he-radius-ctrl) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .paasapp-index .employee-item {\n  background-color: var(--fs-he-hover-bg) !important;\n  color: var(--fs-he-text-1) !important;\n  border-radius: var(--fs-he-radius-ctrl) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .paasapp-index .crm-bi-globalfilter .name,\nhtml[data-fs-heshe=\"on\"] .paasapp-index .crm-bi-globalfilter .employee-name {\n  color: var(--fs-he-text-2) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .paasapp-index .crm-bi-globalfilter .employee-item span {\n  background-color: transparent !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .paasapp-index .bi-card-material {\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .paasapp-index .bi-card-operator-icons,\nhtml[data-fs-heshe=\"on\"] .paasapp-index .bi-card-operator-icons span::before {\n  color: var(--fs-he-text-2) !important;\n}\n\n/* 暗色模式下反转 BI <canvas> 图表保证文字和折线清晰可读 */\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .bi-component-chart canvas,\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .ui-xkcharts canvas {\n  filter: invert(0.88) hue-rotate(180deg) saturate(1.15) !important;\n}\n\n/* CRM 对象列表外框卡片 */\nhtml[data-fs-heshe=\"on\"] .paasapp-list .cs-running-component,\nhtml[data-fs-heshe=\"on\"] .paasapp-list .component-shared-style {\n  background-color: var(--fs-he-surface-bg) !important;\n  border: var(--he-border-width, 1px) solid var(--fs-he-border-1) !important;\n  border-radius: var(--fs-he-radius-card) !important;\n  box-shadow: var(--fs-he-shadow-card) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] .paasapp-list .cs-running-component,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] .paasapp-list .component-shared-style {\n  backdrop-filter: var(--he-backdrop) !important;\n  -webkit-backdrop-filter: var(--he-backdrop) !important;\n}\n\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"seal\"] .paasapp-list .cs-running-component {\n  border-top: 3px solid var(--he-primary) !important;\n}\n\n/* 共享 .crm-table（同时服务待办与 CRM 对象列表） */\nhtml[data-fs-heshe=\"on\"] .crm-table .dt-caption,\nhtml[data-fs-heshe=\"on\"] .crm-table .dt-term-batch,\nhtml[data-fs-heshe=\"on\"] .crm-table .dt-page {\n  background-color: transparent !important;\n  color: var(--fs-he-text-1) !important;\n  border-color: var(--fs-he-border-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .crm-table .dt-caption {\n  border-bottom: var(--he-border-width, 1px) solid var(--fs-he-border-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .crm-table .dt-term-batch {\n  color: var(--fs-he-text-2) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .crm-table .dt-page {\n  color: var(--fs-he-text-2) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .crm-table .crm-btn.crm-btn-primary,\nhtml[data-fs-heshe=\"on\"] .crm-table .crm-btn.obtn20 {\n  background-color: var(--he-primary) !important;\n  border-color: var(--he-primary-border, var(--he-primary)) !important;\n  color: var(--fs-he-on-accent) !important;\n  border-radius: var(--fs-he-radius-ctrl) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .crm-table .crm-btn:not(.crm-btn-primary):not(.obtn20) {\n  background-color: var(--fs-he-surface-bg) !important;\n  border-color: var(--fs-he-border-2) !important;\n  color: var(--fs-he-text-1) !important;\n  border-radius: var(--fs-he-radius-ctrl) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .crm-table .crm-btn:not(.crm-btn-primary):not(.obtn20):hover {\n  border-color: var(--he-ink) !important;\n  color: var(--he-ink) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .crm-table .crm-btn.cur {\n  background-color: var(--fs-he-active-bg) !important;\n  border-color: var(--he-primary) !important;\n  color: var(--he-ink) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .crm-table .crm-w-select,\nhtml[data-fs-heshe=\"on\"] .crm-table .crm-w-table-search,\nhtml[data-fs-heshe=\"on\"] .crm-table input.j-select-input,\nhtml[data-fs-heshe=\"on\"] .crm-table input.dt-ipt {\n  background-color: var(--fs-he-input-bg) !important;\n  border-color: var(--fs-he-border-2) !important;\n  color: var(--fs-he-text-1) !important;\n  caret-color: var(--he-ink) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .crm-table .crm-w-table-search .s-line {\n  background-color: var(--fs-he-border-2) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .crm-table .crm-w-table-search .dt-sc-ico::before,\nhtml[data-fs-heshe=\"on\"] .crm-table .dt-control-btns span::before {\n  color: var(--fs-he-text-2) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .crm-table .dt-control-btns span:hover::before {\n  color: var(--he-ink) !important;\n}\n\n/* 表头使用不透明实底，防止瓷釉模式下横向滚动时透字；仅着色底边避免透明边框显形 */\nhtml[data-fs-heshe=\"on\"] .crm-table .header {\n  background-color: var(--fs-he-chrome-solid) !important;\n  color: var(--fs-he-text-2) !important;\n  border-bottom-color: var(--fs-he-border-2) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .crm-table table.j-header-fixed,\nhtml[data-fs-heshe=\"on\"] .crm-table table.j-header-tb,\nhtml[data-fs-heshe=\"on\"] .crm-table table th,\nhtml[data-fs-heshe=\"on\"] .crm-table .header .tb-cell {\n  background-color: var(--fs-he-chrome-solid) !important;\n  color: var(--fs-he-text-2) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .crm-table .header .ico-th.ico-lock {\n  background-color: transparent !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .crm-table .dt-main,\nhtml[data-fs-heshe=\"on\"] .crm-table .dt-main table.tb:not(.j-header-tb) {\n  background-color: var(--fs-he-surface-bg) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\n/* 左冻结表体使用不透明实底，防止瓷釉模式下横向滚动透出右侧列文字 */\nhtml[data-fs-heshe=\"on\"] .crm-table .dt-main table:not(.tb):not(.j-header-fixed),\nhtml[data-fs-heshe=\"on\"] .crm-table .dt-main table:not(.tb):not(.j-header-fixed) tbody td {\n  background-color: var(--fs-he-surface-solid) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .crm-table tbody td {\n  border-bottom-color: var(--fs-he-border-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .crm-table tbody td:not(.td-name),\nhtml[data-fs-heshe=\"on\"] .crm-table tbody td:not(.td-name) .tb-cell {\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .crm-table tbody tr:hover td,\nhtml[data-fs-heshe=\"on\"] .crm-table tbody tr.hover td {\n  background-color: var(--fs-he-hover-bg) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .crm-table .dt-main table:not(.tb):not(.j-header-fixed) tbody tr:hover td,\nhtml[data-fs-heshe=\"on\"] .crm-table .dt-main table:not(.tb):not(.j-header-fixed) tbody tr.hover td {\n  background-color: var(--fs-he-hover-solid) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .crm-table tbody tr.selected td,\nhtml[data-fs-heshe=\"on\"] .crm-table tbody tr.cur td {\n  background-color: var(--fs-he-active-bg) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .crm-table .dt-main table:not(.tb):not(.j-header-fixed) tbody tr.selected td,\nhtml[data-fs-heshe=\"on\"] .crm-table .dt-main table:not(.tb):not(.j-header-fixed) tbody tr.cur td {\n  background-color: var(--fs-he-active-solid) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .crm-table tbody td.td-name .tb-cell,\nhtml[data-fs-heshe=\"on\"] .crm-table tbody td.td-name .tb-cell .luo-id-text-wrap,\nhtml[data-fs-heshe=\"on\"] .crm-table tbody a:not(.luo-id-link):not(.j-icon-newtab) {\n  color: var(--fs-he-link) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .crm-table tbody td.td-name .tb-cell:hover,\nhtml[data-fs-heshe=\"on\"] .crm-table tbody td.td-name .tb-cell:hover .luo-id-text-wrap,\nhtml[data-fs-heshe=\"on\"] .crm-table tbody a:not(.luo-id-link):not(.j-icon-newtab):hover {\n  color: var(--fs-he-link-hover) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .crm-table tbody td.td-name .tb-cell:hover .luo-id-text-wrap,\nhtml[data-fs-heshe=\"on\"] .crm-table tbody td.td-name .tb-cell:not(.luo-id-cell-flex):hover,\nhtml[data-fs-heshe=\"on\"] .crm-table tbody a:not(.luo-id-link):not(.j-icon-newtab):hover {\n  text-decoration: underline !important;\n  text-underline-offset: 2px;\n}\n\nhtml[data-fs-heshe=\"on\"] .crm-table .j-icon-newtab,\nhtml[data-fs-heshe=\"on\"] .crm-table .j-icon-newtab::before {\n  color: var(--fs-he-text-3) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .crm-table .j-icon-newtab:hover,\nhtml[data-fs-heshe=\"on\"] .crm-table .j-icon-newtab:hover::before {\n  color: var(--he-ink) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .crm-table .checkbox-item {\n  background-color: var(--fs-he-input-bg) !important;\n  border-color: var(--fs-he-border-strong) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .crm-table .checkbox-item.checked,\nhtml[data-fs-heshe=\"on\"] .crm-table .checkbox-item.checkbox-item-checked,\nhtml[data-fs-heshe=\"on\"] .crm-table .checkbox-item.is-checked {\n  background-color: var(--he-primary) !important;\n  border-color: var(--he-primary) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .crm-table .crm-table-emp__avatar {\n  background-color: var(--fs-he-hover-bg) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .crm-table .crm-table-emp__name {\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .crm-table .dt-page .el-icon-arrow-left,\nhtml[data-fs-heshe=\"on\"] .crm-table .dt-page .el-icon-arrow-right {\n  background-color: var(--fs-he-surface-bg) !important;\n  border: var(--he-border-width, 1px) solid var(--fs-he-border-2) !important;\n  color: var(--fs-he-text-2) !important;\n  border-radius: var(--fs-he-radius-ctrl) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .crm-table .dt-page .el-icon-arrow-left.disable,\nhtml[data-fs-heshe=\"on\"] .crm-table .dt-page .el-icon-arrow-right.disable {\n  color: var(--fs-he-text-4) !important;\n  border-color: var(--fs-he-border-1) !important;\n}\n\n/* ============================================================================\n * 4. CRM 对象详情抽屉\n * ============================================================================ */\nhtml[data-fs-heshe=\"on\"] .detail-dialog-v3 .el-dialog,\nhtml[data-fs-heshe=\"on\"] .faci-detail,\nhtml[data-fs-heshe=\"on\"] .fx-object-detail {\n  background-color: var(--fs-he-desk-bg) !important;\n  color: var(--fs-he-text-1) !important;\n  box-shadow: var(--fs-he-shadow-pop) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .fx-object-detail-headinfo,\nhtml[data-fs-heshe=\"on\"] .fx-od-headinfo {\n  background-color: var(--fs-he-topbar-bg) !important;\n  border-bottom: var(--he-border-width, 1px) solid var(--fs-he-border-1) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .fx-od-headinfo_dataname {\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .fx-od-headinfo_objname {\n  background-color: var(--he-primary) !important;\n  color: var(--fs-he-on-accent) !important;\n  border-radius: var(--fs-he-radius-ctrl) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .fx-od-headinfo_line {\n  background-color: var(--fs-he-border-2) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .fx-od-topinfo,\nhtml[data-fs-heshe=\"on\"] .faci-detail .f-cmpt-tabs-v2,\nhtml[data-fs-heshe=\"on\"] .faci-detail-workflow {\n  background-color: var(--fs-he-surface-bg) !important;\n  border: var(--he-border-width, 1px) solid var(--fs-he-border-1) !important;\n  border-radius: var(--fs-he-radius-card) !important;\n  box-shadow: var(--fs-he-shadow-card) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] .fx-object-detail-headinfo,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] .fx-od-topinfo,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] .faci-detail .f-cmpt-tabs-v2,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] .faci-detail-workflow {\n  backdrop-filter: var(--he-backdrop) !important;\n  -webkit-backdrop-filter: var(--he-backdrop) !important;\n}\n\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"seal\"] .fx-od-topinfo,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"seal\"] .faci-detail .f-cmpt-tabs-v2,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"seal\"] .faci-detail-workflow {\n  border-top: 3px solid var(--he-primary) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .faci-detail .f-cmpt-tab_pane_v2,\nhtml[data-fs-heshe=\"on\"] .faci-detail .fx-od-form-component,\nhtml[data-fs-heshe=\"on\"] .faci-detail-workflow .xxvui-fl-layout {\n  background: transparent !important;\n  background-color: transparent !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .faci-detail .faci-field-display_label {\n  color: var(--fs-he-text-2) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .faci-detail .faci-field-display_value {\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .faci-detail .p-border-bottom {\n  border-bottom-color: var(--fs-he-border-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .faci-detail .fc_head {\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .faci-detail .fc_down-arrow {\n  background-color: var(--fs-he-hover-bg) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .faci-detail .faci-field-display_a,\nhtml[data-fs-heshe=\"on\"] .faci-detail a {\n  color: var(--fs-he-link) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .faci-detail .faci-field-display_a:hover,\nhtml[data-fs-heshe=\"on\"] .faci-detail a:hover {\n  color: var(--fs-he-link-hover) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .faci-detail .fc_auto-btn--active {\n  background-color: var(--fs-he-active-bg) !important;\n  color: var(--he-ink) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .faci-detail-workflow .section-container,\nhtml[data-fs-heshe=\"on\"] .faci-detail-workflow .section-header {\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .faci-detail-workflow .task-content.gray-box {\n  background-color: var(--fs-he-quote-bg) !important;\n  border: 1px solid var(--fs-he-border-1) !important;\n  border-radius: var(--fs-he-radius-ctrl) !important;\n  color: var(--fs-he-text-2) !important;\n}\n\n/* ============================================================================\n * 5. 工作界面（#stream / #w_page_container）\n * ============================================================================ */\nhtml[data-fs-heshe=\"on\"] #w_page_container,\nhtml[data-fs-heshe=\"on\"] .w-g-page-container,\nhtml[data-fs-heshe=\"on\"] .w-main-content {\n  background-color: transparent !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] #w_page_container .w-g-nav {\n  background-color: var(--fs-he-sidebar-bg) !important;\n  border: var(--he-border-width, 1px) solid var(--fs-he-border-1) !important;\n  border-radius: var(--fs-he-radius-card) !important;\n  box-shadow: var(--fs-he-shadow-card) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"paper\"] #w_page_container .w-g-nav {\n  background-image: var(--fs-he-paper-grain-bg) !important;\n  background-repeat: repeat !important;\n  background-size: 160px 160px !important;\n}\n\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] #w_page_container .w-g-nav,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] #w_page_container .w-publish.work-card2025,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] #w_page_container .w-g-feedlist.work-card2025,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"porcelain\"] #w_page_container .w-g-side .w-g-section {\n  backdrop-filter: var(--he-backdrop) !important;\n  -webkit-backdrop-filter: var(--he-backdrop) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] #w_page_container .w-g-work-nav .work-nav-inner-title {\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] #w_page_container .w-g-work-nav li {\n  background-color: transparent !important;\n  border-radius: var(--fs-he-radius-ctrl) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] #w_page_container .w-g-work-nav li a {\n  color: var(--fs-he-text-2) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] #w_page_container .w-g-work-nav li a:hover {\n  background-color: var(--fs-he-hover-bg) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] #w_page_container .w-g-work-nav li.cur-icon,\nhtml[data-fs-heshe=\"on\"] #w_page_container .w-g-work-nav li:has(> a.cur) {\n  background-color: var(--fs-he-active-bg) !important;\n}\n\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"seal\"] #w_page_container .w-g-work-nav li.cur-icon,\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"seal\"] #w_page_container .w-g-work-nav li:has(> a.cur) {\n  box-shadow: inset 3px 0 0 var(--he-primary) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] #w_page_container .w-g-work-nav li a.cur,\nhtml[data-fs-heshe=\"on\"] #w_page_container .w-g-work-nav li a.cur span::before {\n  color: var(--he-ink) !important;\n  font-weight: 600 !important;\n}\n\n/* 发布框 */\nhtml[data-fs-heshe=\"on\"] #w_page_container .w-publish.work-card2025 {\n  background-color: var(--fs-he-surface-bg) !important;\n  border: var(--he-border-width, 1px) solid var(--fs-he-border-1) !important;\n  border-radius: var(--fs-he-radius-card) !important;\n  box-shadow: var(--fs-he-shadow-card) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"][data-he-texture=\"seal\"] #w_page_container .w-publish.work-card2025 {\n  border-top: 3px solid var(--he-primary) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] #w_page_container .publish-tab-trigger-wrapper {\n  background-color: transparent !important;\n  border-bottom: var(--he-border-width, 1px) solid var(--fs-he-border-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] #w_page_container .ui-tab-item a {\n  color: var(--fs-he-text-2) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] #w_page_container .ui-tab-item a:hover {\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] #w_page_container .ui-tab-item-current a {\n  color: var(--he-ink) !important;\n  font-weight: 600 !important;\n}\n\nhtml[data-fs-heshe=\"on\"] #w_page_container .xv-asynccomp-publish-mini {\n  background-color: var(--fs-he-input-bg) !important;\n  border: var(--he-border-width, 1px) solid var(--fs-he-border-2) !important;\n  border-radius: var(--fs-he-radius-ctrl) !important;\n  color: var(--fs-he-text-2) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] #w_page_container .xv-asynccomp-publish-mini .input-empty-btn {\n  background-color: var(--he-primary) !important;\n  color: var(--fs-he-on-accent) !important;\n  border-radius: var(--fs-he-radius-ctrl) !important;\n}\n\n/* 动态信息流 */\nhtml[data-fs-heshe=\"on\"] #w_page_container .w-g-feedlist.work-card2025 {\n  background-color: var(--fs-he-surface-bg) !important;\n  border: var(--he-border-width, 1px) solid var(--fs-he-border-1) !important;\n  border-radius: var(--fs-he-radius-card) !important;\n  box-shadow: var(--fs-he-shadow-card) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] #w_page_container .w-g-filter-bar {\n  background-color: transparent !important;\n  border-bottom: var(--he-border-width, 1px) solid var(--fs-he-border-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] #w_page_container .w-g-filter-bar .w-tab li {\n  color: var(--fs-he-text-2) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] #w_page_container .w-g-filter-bar .w-tab li.state-active {\n  color: var(--he-ink) !important;\n  font-weight: 600 !important;\n}\n\nhtml[data-fs-heshe=\"on\"] #w_page_container .w-g-filter-bar .btn-filter {\n  color: var(--fs-he-link) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] #w_page_container .w-g-feedlist .xxvui-fl-layout {\n  background-color: transparent !important;\n  border-bottom: 1px solid var(--fs-he-border-1) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] #w_page_container .fl_feed_card_profile_name,\nhtml[data-fs-heshe=\"on\"] #w_page_container .fl_action_feed_redirect,\nhtml[data-fs-heshe=\"on\"] #w_page_container .fl_action_unfold_feed,\nhtml[data-fs-heshe=\"on\"] #w_page_container .fxeditor-render-docfold a {\n  color: var(--fs-he-link) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] #w_page_container .fl_feed_card_profile_department,\nhtml[data-fs-heshe=\"on\"] #w_page_container .fl_feed_card_profile_time,\nhtml[data-fs-heshe=\"on\"] #w_page_container .fl_feed_card_profile_connect_line,\nhtml[data-fs-heshe=\"on\"] #w_page_container .fl_feed_card_profile_source,\nhtml[data-fs-heshe=\"on\"] #w_page_container .fl_feed_card_profile_range {\n  color: var(--fs-he-text-3) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] #w_page_container .fl_feed_card_profile .text,\nhtml[data-fs-heshe=\"on\"] #w_page_container .xxvui-fl-status .text {\n  color: var(--he-seal-text) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] #w_page_container .fl_cmpt_simple_content_text,\nhtml[data-fs-heshe=\"on\"] #w_page_container .fxeditor-render-docfold,\nhtml[data-fs-heshe=\"on\"] #w_page_container .fxeditor-render-doc,\nhtml[data-fs-heshe=\"on\"] #w_page_container .fxeditor-render-doc-con,\nhtml[data-fs-heshe=\"on\"] #w_page_container .fxeditor-render-doc strong:not([style*=\"color\"]),\nhtml[data-fs-heshe=\"on\"] #w_page_container .fxeditor-render-doc b:not([style*=\"color\"]),\nhtml[data-fs-heshe=\"on\"] #w_page_container .fxeditor-render-doc h1:not([style*=\"color\"]),\nhtml[data-fs-heshe=\"on\"] #w_page_container .fxeditor-render-doc h2:not([style*=\"color\"]),\nhtml[data-fs-heshe=\"on\"] #w_page_container .fxeditor-render-doc h3:not([style*=\"color\"]),\nhtml[data-fs-heshe=\"on\"] #w_page_container .fxeditor-render-doc h4:not([style*=\"color\"]) {\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] #w_page_container .fl_cmpt_long_content_label,\nhtml[data-fs-heshe=\"on\"] #w_page_container .fl_cmpt_long_content_label .text,\nhtml[data-fs-heshe=\"on\"] #w_page_container .fl_cmpt_short_content_label,\nhtml[data-fs-heshe=\"on\"] #w_page_container .fl_cmpt_short_content_label .text {\n  color: var(--fs-he-text-2) !important;\n}\n\n/* 暗色模式下信息流正文内嵌深黑/深灰行内文字提亮（保留红色等预警强调色） */\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] #w_page_container .w-g-feedlist [style*=\"color:#181c25\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] #w_page_container .w-g-feedlist [style*=\"color: #181c25\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] #w_page_container .w-g-feedlist [style*=\"color: rgb(24, 28, 37)\"],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] #w_page_container .w-g-feedlist [style*=\"color:#000\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] #w_page_container .w-g-feedlist [style*=\"color: #000\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] #w_page_container .w-g-feedlist [style*=\"color: rgb(0, 0, 0)\"],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] #w_page_container .w-g-feedlist [style*=\"color:#333\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] #w_page_container .w-g-feedlist [style*=\"color: #333\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] #w_page_container .w-g-feedlist [style*=\"color: rgb(51, 51, 51)\"] {\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] #w_page_container .w-g-feedlist [style*=\"color:#666\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] #w_page_container .w-g-feedlist [style*=\"color: #666\" i],\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] #w_page_container .w-g-feedlist [style*=\"color: rgb(102, 102, 102)\"] {\n  color: var(--fs-he-text-2) !important;\n}\n\n/* 位置卡片与附件条 */\nhtml[data-fs-heshe=\"on\"] #w_page_container .fl_cmpt_xt_text_element,\nhtml[data-fs-heshe=\"on\"] #w_page_container .feed-location,\nhtml[data-fs-heshe=\"on\"] #w_page_container .richdoc_file_item_info {\n  background-color: var(--fs-he-quote-bg) !important;\n  border: 1px solid var(--fs-he-border-1) !important;\n  border-radius: var(--fs-he-radius-ctrl) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] #w_page_container .feed-location-fn-equipment {\n  color: var(--fs-he-link) !important;\n}\n\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"][data-fs-heshe-media-dim=\"on\"] #w_page_container .feed-location-fn-map,\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"][data-fs-heshe-media-dim=\"on\"] #w_page_container .fxeditor-render-docfold img:not(.extension_fxeditor_emoji):not([data-type=\"emoji\"]) {\n  filter: brightness(0.84) contrast(1.04) !important;\n  transition: filter 0.18s ease !important;\n}\n\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"][data-fs-heshe-media-dim=\"on\"] #w_page_container .feed-location-fn-map:hover,\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"][data-fs-heshe-media-dim=\"on\"] #w_page_container .fxeditor-render-docfold img:hover {\n  filter: brightness(1) contrast(1) !important;\n}\n\n/* 底部操作栏 */\nhtml[data-fs-heshe=\"on\"] #w_page_container .fs-feed-card-actionbar {\n  border-top: 1px solid var(--fs-he-border-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] #w_page_container .fs-feed-card-actionbar .fl_fs-feed-card-actionbar-action-btn,\nhtml[data-fs-heshe=\"on\"] #w_page_container .fs-feed-card-actionbar .fl_fs-feed-card-actionbar-action-btn i::before {\n  color: var(--fs-he-text-2) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] #w_page_container .fs-feed-card-actionbar .fl_fs-feed-card-actionbar-action-btn:hover,\nhtml[data-fs-heshe=\"on\"] #w_page_container .fs-feed-card-actionbar .fl_fs-feed-card-actionbar-action-btn:hover i::before {\n  color: var(--he-ink) !important;\n}\n\n/* 右侧小组件（星标同事 / 公告 / 日程） */\nhtml[data-fs-heshe=\"on\"] #w_page_container .w-g-side .w-g-section {\n  background-color: var(--fs-he-surface-bg) !important;\n  border: var(--he-border-width, 1px) solid var(--fs-he-border-1) !important;\n  border-radius: var(--fs-he-radius-card) !important;\n  box-shadow: var(--fs-he-shadow-card) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] #w_page_container .w-asterisk-colleague .title,\nhtml[data-fs-heshe=\"on\"] #w_page_container .w-announcements .title,\nhtml[data-fs-heshe=\"on\"] #w_page_container .w-mini-calendar .mini-calendar__header-left {\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] #w_page_container .w-asterisk-colleague a,\nhtml[data-fs-heshe=\"on\"] #w_page_container .w-announcements .el-link--standard {\n  color: var(--fs-he-link) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] #w_page_container .w-announcements .work_announce_time {\n  color: var(--he-ink) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] #w_page_container .w-announcements .work_announce_title {\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] #w_page_container .w-announcements dd:hover .work_announce_title {\n  color: var(--he-ink) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] #w_page_container .w-mini-calendar .mini-calendar__datanav-date,\nhtml[data-fs-heshe=\"on\"] #w_page_container .w-mini-calendar .mini-calendar__datanav-arrow {\n  color: var(--fs-he-text-2) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] #w_page_container .w-mini-calendar .mini-calendar__day-empty-text,\nhtml[data-fs-heshe=\"on\"] #w_page_container .w-mini-calendar .mini-calendar__day-footer,\nhtml[data-fs-heshe=\"on\"] #w_page_container .w-mini-calendar .mini-calendar__datanav-today.is-disabled {\n  color: var(--fs-he-text-3) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] #w_page_container .w-mini-calendar .mini-calendar__day-empty-icon::before {\n  color: var(--fs-he-text-4) !important;\n}\n\n/* ============================================================================\n * 6. 共享 Element UI / FX 控件、通用浮层、暗色水印柔化与字体延伸\n * ============================================================================ */\n/* Tabs */\nhtml[data-fs-heshe=\"on\"] :is(.remind-base, .fx-main-remind, .appframework-area, .detail-dialog-v3, .faci-detail, #w_page_container) .el-tabs__item {\n  color: var(--fs-he-text-2) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] :is(.remind-base, .fx-main-remind, .appframework-area, .detail-dialog-v3, .faci-detail, #w_page_container) .el-tabs__item:hover {\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] :is(.remind-base, .fx-main-remind, .appframework-area, .detail-dialog-v3, .faci-detail, #w_page_container) .el-tabs__item.is-active {\n  color: var(--he-ink) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] :is(.remind-base, .fx-main-remind, .appframework-area, .detail-dialog-v3, .faci-detail, #w_page_container) .el-tabs__active-bar {\n  background-color: var(--he-primary) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] :is(.remind-base, .fx-main-remind, .appframework-area, .detail-dialog-v3, .faci-detail, #w_page_container) .el-tabs__nav-wrap::after {\n  background-color: var(--fs-he-border-1) !important;\n}\n\n/* Buttons */\nhtml[data-fs-heshe=\"on\"] :is(.remind-base, .fx-main-remind, .appframework-area, .detail-dialog-v3, .faci-detail, #w_page_container) .el-button--primary:not(.is-plain) {\n  background-color: var(--he-primary) !important;\n  border-color: var(--he-primary-border, var(--he-primary)) !important;\n  color: var(--fs-he-on-accent) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] :is(.remind-base, .fx-main-remind, .appframework-area, .detail-dialog-v3, .faci-detail, #w_page_container) .el-button--default,\nhtml[data-fs-heshe=\"on\"] :is(.remind-base, .fx-main-remind, .appframework-area, .detail-dialog-v3, .faci-detail, #w_page_container) .el-button.is-plain {\n  background-color: var(--fs-he-surface-bg) !important;\n  border-color: var(--fs-he-border-2) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] :is(.remind-base, .fx-main-remind, .appframework-area, .detail-dialog-v3, .faci-detail, #w_page_container) .el-button--default:hover,\nhtml[data-fs-heshe=\"on\"] :is(.remind-base, .fx-main-remind, .appframework-area, .detail-dialog-v3, .faci-detail, #w_page_container) .el-button.is-plain:hover {\n  border-color: var(--he-ink) !important;\n  color: var(--he-ink) !important;\n}\n\n/* Inputs & Switches & Loading */\nhtml[data-fs-heshe=\"on\"] :is(.remind-base, .fx-main-remind, .appframework-area, .detail-dialog-v3, .faci-detail, #w_page_container) .el-input__inner,\nhtml[data-fs-heshe=\"on\"] :is(.remind-base, .fx-main-remind, .appframework-area, .detail-dialog-v3, .faci-detail, #w_page_container) .el-textarea__inner {\n  background-color: var(--fs-he-input-bg) !important;\n  border-color: var(--fs-he-border-2) !important;\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] :is(.remind-base, .fx-main-remind, .appframework-area, .detail-dialog-v3, .faci-detail, #w_page_container) .el-input__inner:focus,\nhtml[data-fs-heshe=\"on\"] :is(.remind-base, .fx-main-remind, .appframework-area, .detail-dialog-v3, .faci-detail, #w_page_container) .el-textarea__inner:focus {\n  border-color: var(--he-ink) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] :is(.remind-base, .fx-main-remind, .appframework-area, .detail-dialog-v3, .faci-detail, #w_page_container) .el-switch.is-checked .el-switch__core {\n  background-color: var(--he-primary) !important;\n  border-color: var(--he-primary) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] :is(.remind-base, .fx-main-remind, .appframework-area, .detail-dialog-v3, .faci-detail, #w_page_container) .el-loading-mask {\n  background-color: var(--fs-he-mask-bg) !important;\n}\n\n/* 挂载在 body 下的通用浮层与弹窗 */\nhtml[data-fs-heshe=\"on\"] .el-dropdown-menu,\nhtml[data-fs-heshe=\"on\"] .el-select-dropdown,\nhtml[data-fs-heshe=\"on\"] .el-picker-panel,\nhtml[data-fs-heshe=\"on\"] .el-cascader__dropdown,\nhtml[data-fs-heshe=\"on\"] .el-popover.fx-popover,\nhtml[data-fs-heshe=\"on\"] .crm-w-select-pop,\nhtml[data-fs-heshe=\"on\"] .crm-pop-list,\nhtml[data-fs-heshe=\"on\"] .el-dialog.fx-dialog:not(.is-sliderpanel),\nhtml[data-fs-heshe=\"on\"] .crm-dialog {\n  background-color: var(--fs-he-elevated-bg) !important;\n  border: var(--he-border-width, 1px) solid var(--fs-he-border-2) !important;\n  border-radius: var(--fs-he-radius-card) !important;\n  color: var(--fs-he-text-1) !important;\n  box-shadow: var(--fs-he-shadow-pop) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .el-dropdown-menu__item,\nhtml[data-fs-heshe=\"on\"] .el-select-dropdown__item,\nhtml[data-fs-heshe=\"on\"] .crm-w-select-pop li,\nhtml[data-fs-heshe=\"on\"] .crm-pop-list li {\n  color: var(--fs-he-text-1) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .el-dropdown-menu__item:hover,\nhtml[data-fs-heshe=\"on\"] .el-select-dropdown__item:hover,\nhtml[data-fs-heshe=\"on\"] .el-select-dropdown__item.hover,\nhtml[data-fs-heshe=\"on\"] .crm-w-select-pop li:hover,\nhtml[data-fs-heshe=\"on\"] .crm-pop-list li:hover {\n  background-color: var(--fs-he-hover-bg) !important;\n  color: var(--he-ink) !important;\n}\n\nhtml[data-fs-heshe=\"on\"] .el-dropdown-menu__item.selected,\nhtml[data-fs-heshe=\"on\"] .el-select-dropdown__item.selected,\nhtml[data-fs-heshe=\"on\"] .crm-w-select-pop li.selected,\nhtml[data-fs-heshe=\"on\"] .crm-pop-list li.selected {\n  background-color: var(--fs-he-active-bg) !important;\n  color: var(--he-ink) !important;\n  font-weight: 600 !important;\n}\n\n/* 暗色模式水印柔化 */\nhtml[data-fs-heshe=\"on\"][data-he-mode=\"dark\"] .water-mark-bg {\n  filter: invert(1);\n  opacity: 0.32;\n}\n\n/* 正文字体延伸（严格避开图标字体）与等宽数字 */\nhtml[data-fs-heshe=\"on\"][data-fs-heshe-body-font=\"on\"] :is(.remind-base, .appframework-area, .detail-dialog-v3, .faci-detail, #w_page_container) button:not([class*=\"icon\"]):not(.iconfont):not([class*=\"ico-\"]) {\n  font-family: var(--fs-he-font-body, var(--he-font-body)) !important;\n  -webkit-font-smoothing: antialiased;\n  -moz-osx-font-smoothing: grayscale;\n}\n\nhtml[data-fs-heshe=\"on\"] .crm-table .dt-page,\nhtml[data-fs-heshe=\"on\"] .work_announce_time,\nhtml[data-fs-heshe=\"on\"] .mini-calendar__datanav-date {\n  font-variant-numeric: tabular-nums;\n}\n";

  /* eslint-env browser */
  /* global __heRequire, __FS_HESHE_CSS__, GM_getValue, GM_setValue, GM_addValueChangeListener, GM_registerMenuCommand, GM_addStyle */

  // ----------------------------------------------------------------------------
  // 0. 依赖模块与常量定义（由 build-heshe-theme.mjs 打包注入）
  // ----------------------------------------------------------------------------
  const {
    parseColor,
    mixColorsOklab,
    withAlpha,
    readableOn,
    ensureContrast,
    compositeOver,
  } = __heRequire('color');
  const {
    STATIC_PALETTES,
    SOLAR_TERM_THEMES,
    SOLAR_PALETTES_BY_SEASON,
    FESTIVAL_PALETTES,
    EASTER_PALETTES,
  } = __heRequire('presets');
  const { createThemeManager } = __heRequire('manager');
  const { bindAtmosphere } = __heRequire('atmosphere');

  const BOOT_SNAPSHOT_KEY = 'fs-heshe-theme-boot';
  const PREFS_CACHE_KEY = 'fs-heshe-prefs-cache';
  const TOPBAR_HOST_ID = 'fs-heshe-topbar-host';
  const ATMOSPHERE_CANVAS_ID = 'fs-heshe-atmosphere';
  const FALLBACK_STYLE_ID = 'fs-heshe-theme-style';
  const FONT_STYLE_ID = 'fs-heshe-font-style';

  const GM_KEYS = Object.freeze({
    mode: 'fs-heshe-mode',
    texture: 'fs-heshe-texture',
    palette: 'fs-heshe-palette',
    motion: 'fs-heshe-motion',
    prefs: 'fs-heshe-prefs',
  });

  const DEFAULT_PREFS = Object.freeze({
    enabled: true,
    bubbleStyle: 'heshe',      // 'heshe' | 'native'
    stickerFog: true,          // 仅暗色模式生效
    mediaDim: false,           // 仅暗色模式生效
    bodyFont: 'lxgw-wenkai',   // 'lxgw-wenkai' | 'noto-sans' | 'noto-serif' | 'native' | 'custom'
    monoFont: 'maple-mono',    // 'maple-mono' | 'jetbrains-mono' | 'cascadia' | 'native' | 'custom'
    customBodyFont: '',
    customMonoFont: '',
    hideQixinTitle: true,      // 隐藏左侧「企信」标题栏（36px）
    showTopbarTrigger: true,
  });

  const VALID_MODES = ['light', 'dark', 'auto'];
  const VALID_TEXTURES = ['paper', 'porcelain', 'seal'];
  const VALID_MOTIONS = ['off', 'subtle', 'ambient'];
  const VALID_BUBBLE_STYLES = ['heshe', 'native'];
  const VALID_BODY_FONTS = ['lxgw-wenkai', 'noto-sans', 'noto-serif', 'native', 'custom'];
  const VALID_MONO_FONTS = ['maple-mono', 'jetbrains-mono', 'cascadia', 'native', 'custom'];

  const BODY_ALIAS_FAMILIES = [
    'Microsoft YaHei',
    'PingFang SC',
    'Hiragino Sans GB',
    'Hiragino Sans GB W3',
    'Noto Sans SC',
    'Helvetica Neue',
    'Arial',
    'Tahoma',
  ];

  const PAPER_GRAIN_LIGHT =
    'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'160\' height=\'160\'%3E%3Cfilter id=\'n\'%3E%3CfeTurbulence type=\'fractalNoise\' baseFrequency=\'0.85\' numOctaves=\'3\' stitchTiles=\'stitch\'/%3E%3C/filter%3E%3Crect width=\'160\' height=\'160\' filter=\'url(%23n)\' opacity=\'0.032\'/%3E%3C/svg%3E")';
  const PAPER_GRAIN_DARK =
    'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'160\' height=\'160\'%3E%3Cfilter id=\'n\'%3E%3CfeTurbulence type=\'fractalNoise\' baseFrequency=\'0.85\' numOctaves=\'3\' stitchTiles=\'stitch\'/%3E%3C/filter%3E%3Crect width=\'160\' height=\'160\' filter=\'url(%23n)\' opacity=\'0.026\'/%3E%3C/svg%3E")';

  const MANAGED_ATTRS = [
    'data-fs-heshe',
    'data-fs-heshe-bubble',
    'data-fs-heshe-sticker-fog',
    'data-fs-heshe-media-dim',
    'data-fs-heshe-font',
    'data-fs-heshe-body-font',
    'data-fs-heshe-mono-font',
    'data-fs-heshe-hide-qx-title',
    'data-he-mode',
    'data-he-color-mode',
    'data-he-texture',
    'data-he-tone',
    'data-he-motion',
    'data-he-palette',
    'data-he-palette-setting',
    'data-he-theme',
    'data-he-theme-setting',
    'data-he-deep-dark',
    'data-he-preview',
  ];

  const isTopWindow = (() => {
    try {
      return window === window.top;
    } catch {
      return false;
    }
  })();

  // ----------------------------------------------------------------------------
  // 1. 通用工具函数
  // ----------------------------------------------------------------------------
  function readJsonStorage(key) {
    try {
      if (typeof localStorage === 'undefined') return null;
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return null;
    }
  }

  function writeJsonStorage(key, value) {
    try {
      if (typeof localStorage === 'undefined') return;
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // 隐私模式或存储受限环境静默忽略
    }
  }

  function normalizePrefs(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    return {
      enabled: src.enabled === undefined ? DEFAULT_PREFS.enabled : Boolean(src.enabled),
      bubbleStyle: VALID_BUBBLE_STYLES.includes(src.bubbleStyle)
        ? src.bubbleStyle
        : DEFAULT_PREFS.bubbleStyle,
      stickerFog: src.stickerFog === undefined ? DEFAULT_PREFS.stickerFog : Boolean(src.stickerFog),
      mediaDim: src.mediaDim === undefined ? DEFAULT_PREFS.mediaDim : Boolean(src.mediaDim),
      bodyFont: VALID_BODY_FONTS.includes(src.bodyFont) ? src.bodyFont : DEFAULT_PREFS.bodyFont,
      monoFont: VALID_MONO_FONTS.includes(src.monoFont) ? src.monoFont : DEFAULT_PREFS.monoFont,
      customBodyFont:
        typeof src.customBodyFont === 'string'
          ? src.customBodyFont.trim().slice(0, 80)
          : DEFAULT_PREFS.customBodyFont,
      customMonoFont:
        typeof src.customMonoFont === 'string'
          ? src.customMonoFont.trim().slice(0, 80)
          : DEFAULT_PREFS.customMonoFont,
      hideQixinTitle:
        src.hideQixinTitle === undefined
          ? DEFAULT_PREFS.hideQixinTitle
          : Boolean(src.hideQixinTitle),
      showTopbarTrigger:
        src.showTopbarTrigger === undefined
          ? DEFAULT_PREFS.showTopbarTrigger
          : Boolean(src.showTopbarTrigger),
    };
  }

  function sanitizeCssFontName(name) {
    if (typeof name !== 'string') return '';
    return name.replace(/["'\\;{}\r\n<>]/g, '').trim();
  }

  function buildFontFaceRule(family, src, { weight = '100 900', style = 'normal', sizeAdjust = '' } = {}) {
    const adjustDecl = sizeAdjust ? ` size-adjust: ${sizeAdjust};` : '';
    return `@font-face { font-family: "${family}"; src: ${src}; font-weight: ${weight}; font-style: ${style};${adjustDecl} font-display: swap; }`;
  }

  function resolveFontConfig(prefs) {
    if (!prefs || !prefs.enabled) {
      return { bodyActive: false, monoActive: false, bodyStack: '', monoStack: '', css: '' };
    }

    const rules = [];
    let bodyActive = false;
    let bodyStack = '';
    let monoActive = false;
    let monoStack = '';

    if (prefs.bodyFont === 'lxgw-wenkai') {
      bodyActive = true;
      // 方案 A：普通版霞鹜文楷 Regular 偏细，将正文 400~500 映射到 Medium，省略 600~900 让粗体在 Medium 上合成以保持层级
      const faces = [
        {
          weight: '100 350',
          src: 'local("LXGW WenKai"), local("LXGWWenKai-Regular"), local("霞鹜文楷")',
        },
        {
          weight: '400 500',
          src: 'local("LXGW WenKai Medium"), local("LXGWWenKai-Medium"), local("霞鹜文楷 Medium")',
        },
      ];
      for (const family of ['FSHeSheBody', ...BODY_ALIAS_FAMILIES]) {
        for (const face of faces) {
          rules.push(buildFontFaceRule(family, face.src, { weight: face.weight, sizeAdjust: '105%' }));
        }
      }
      bodyStack = '"FSHeSheBody", "LXGW WenKai", "霞鹜文楷", "PingFang SC", "Microsoft YaHei", sans-serif';
    } else if (prefs.bodyFont === 'noto-sans') {
      bodyActive = true;
      const src = 'local("Noto Sans SC"), local("Source Han Sans SC")';
      for (const family of BODY_ALIAS_FAMILIES) {
        if (family.toLowerCase() === 'noto sans sc') continue;
        rules.push(buildFontFaceRule(family, src, { weight: '100 900' }));
      }
      bodyStack = '"Noto Sans SC", "Source Han Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif';
    } else if (prefs.bodyFont === 'noto-serif') {
      bodyActive = true;
      const src = 'local("Noto Serif SC"), local("Source Han Serif SC")';
      for (const family of BODY_ALIAS_FAMILIES) {
        rules.push(buildFontFaceRule(family, src, { weight: '100 900' }));
      }
      bodyStack = '"Noto Serif SC", "Source Han Serif SC", "Songti SC", Georgia, serif';
    } else if (prefs.bodyFont === 'custom') {
      const clean = sanitizeCssFontName(prefs.customBodyFont);
      if (clean) {
        bodyActive = true;
        const src = `local("${clean}")`;
        const lower = clean.toLowerCase();
        rules.push(buildFontFaceRule('FSHeSheBody', src, { weight: '100 900' }));
        for (const family of BODY_ALIAS_FAMILIES) {
          if (family.toLowerCase() === lower) continue;
          rules.push(buildFontFaceRule(family, src, { weight: '100 900' }));
        }
        bodyStack = `"FSHeSheBody", "${clean}", "PingFang SC", "Microsoft YaHei", sans-serif`;
      }
    }

    if (prefs.monoFont === 'maple-mono') {
      monoActive = true;
      const faces = [
        { weight: '300', style: 'normal', src: 'local("Maple Mono NF CN Light"), local("MapleMono-NF-CN-Light")' },
        { weight: '400', style: 'normal', src: 'local("Maple Mono NF CN Regular"), local("MapleMono-NF-CN-Regular"), local("Maple Mono NF CN")' },
        { weight: '400', style: 'italic', src: 'local("Maple Mono NF CN Italic"), local("MapleMono-NF-CN-Italic")' },
        { weight: '500', style: 'normal', src: 'local("Maple Mono NF CN Medium"), local("MapleMono-NF-CN-Medium")' },
        { weight: '600', style: 'normal', src: 'local("Maple Mono NF CN SemiBold"), local("MapleMono-NF-CN-SemiBold")' },
        { weight: '700 900', style: 'normal', src: 'local("Maple Mono NF CN Bold"), local("MapleMono-NF-CN-Bold")' },
        { weight: '700 900', style: 'italic', src: 'local("Maple Mono NF CN Bold Italic"), local("MapleMono-NF-CN-BoldItalic")' },
      ];
      for (const face of faces) {
        rules.push(buildFontFaceRule('FSHeSheMono', face.src, { weight: face.weight, style: face.style }));
      }
      monoStack = '"FSHeSheMono", "Maple Mono NF CN", "Maple Mono Normal NF CN", "JetBrains Mono", Consolas, monospace';
    } else if (prefs.monoFont === 'jetbrains-mono') {
      monoActive = true;
      const faces = [
        { weight: '400', style: 'normal', src: 'local("JetBrains Mono Regular"), local("JetBrainsMono-Regular"), local("JetBrains Mono")' },
        { weight: '400', style: 'italic', src: 'local("JetBrains Mono Italic"), local("JetBrainsMono-Italic")' },
        { weight: '500', style: 'normal', src: 'local("JetBrains Mono Medium"), local("JetBrainsMono-Medium")' },
        { weight: '600', style: 'normal', src: 'local("JetBrains Mono SemiBold"), local("JetBrainsMono-SemiBold")' },
        { weight: '700 900', style: 'normal', src: 'local("JetBrains Mono Bold"), local("JetBrainsMono-Bold")' },
        { weight: '700 900', style: 'italic', src: 'local("JetBrains Mono Bold Italic"), local("JetBrainsMono-BoldItalic")' },
      ];
      for (const face of faces) {
        rules.push(buildFontFaceRule('FSHeSheMono', face.src, { weight: face.weight, style: face.style }));
      }
      monoStack = '"FSHeSheMono", "JetBrains Mono", Consolas, monospace';
    } else if (prefs.monoFont === 'cascadia') {
      monoActive = true;
      monoStack = '"Cascadia Code", "Cascadia Mono", Consolas, monospace';
    } else if (prefs.monoFont === 'custom') {
      const clean = sanitizeCssFontName(prefs.customMonoFont);
      if (clean) {
        monoActive = true;
        monoStack = `"${clean}", ui-monospace, Consolas, monospace`;
      }
    }

    return {
      bodyActive,
      monoActive,
      bodyStack,
      monoStack,
      css: rules.join('\n'),
    };
  }

  function formatRgb(color) {
    const { r, g, b } = parseColor(color);
    return `${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}`;
  }

  function injectStylesheet() {
    if (typeof GM_addStyle === 'function') {
      try {
        return GM_addStyle(__FS_HESHE_CSS__);
      } catch {
        // 回退为手动 style 标签注入
      }
    }
    const doc = document;
    if (!doc || typeof doc.createElement !== 'function') return null;
    const existing = typeof doc.getElementById === 'function' ? doc.getElementById(FALLBACK_STYLE_ID) : null;
    if (existing) return existing;
    const style = doc.createElement('style');
    style.id = FALLBACK_STYLE_ID;
    style.textContent = __FS_HESHE_CSS__;
    const parent = doc.head || doc.documentElement;
    if (parent && typeof parent.appendChild === 'function') {
      parent.appendChild(style);
    }
    return style;
  }

  // ----------------------------------------------------------------------------
  // 2. 运行时 DOM 状态同步器 & 首屏防闪烁（anti-FOUC）
  // ----------------------------------------------------------------------------
  const appliedVarKeys = new Set();
  let currentPrefs = normalizePrefs(readJsonStorage(PREFS_CACHE_KEY));
  let lastRenderedState = null;
  let fontStyleEl = null;
  let lastFontCss = null;

  function syncFontStylesheet(css) {
    const doc = document;
    if (!doc || typeof doc.createElement !== 'function') return;
    const existing =
      fontStyleEl && fontStyleEl.isConnected
        ? fontStyleEl
        : typeof doc.getElementById === 'function'
          ? doc.getElementById(FONT_STYLE_ID)
          : null;
    if (existing && lastFontCss === css) {
      fontStyleEl = existing;
      return;
    }
    if (!css) {
      if (existing) {
        existing.textContent = '';
        fontStyleEl = existing;
      }
      lastFontCss = '';
      return;
    }
    const style = existing || doc.createElement('style');
    if (!existing) {
      style.id = FONT_STYLE_ID;
      const parent = doc.head || doc.documentElement;
      if (parent && typeof parent.appendChild === 'function') {
        parent.appendChild(style);
      }
    }
    style.textContent = css;
    fontStyleEl = style;
    lastFontCss = css;
  }

  function applyFontVars(root, fontCfg) {
    if (!root || !root.style) return;
    if (fontCfg.bodyActive && fontCfg.bodyStack) {
      root.style.setProperty('--fs-he-font-body', fontCfg.bodyStack);
      root.style.setProperty('--he-font-body', fontCfg.bodyStack);
      appliedVarKeys.add('--fs-he-font-body');
      appliedVarKeys.add('--he-font-body');
    } else {
      root.style.removeProperty('--fs-he-font-body');
      appliedVarKeys.delete('--fs-he-font-body');
    }
    if (fontCfg.monoActive && fontCfg.monoStack) {
      root.style.setProperty('--fs-he-font-mono', fontCfg.monoStack);
      root.style.setProperty('--he-font-mono', fontCfg.monoStack);
      appliedVarKeys.add('--fs-he-font-mono');
      appliedVarKeys.add('--he-font-mono');
    } else {
      root.style.removeProperty('--fs-he-font-mono');
      appliedVarKeys.delete('--fs-he-font-mono');
    }
  }

  function applyAttrsForPrefs(root, prefs) {
    const fontCfg = resolveFontConfig(prefs);
    root.setAttribute('data-fs-heshe', 'on');
    root.setAttribute('data-fs-heshe-bubble', prefs.bubbleStyle);
    root.setAttribute('data-fs-heshe-sticker-fog', prefs.stickerFog ? 'on' : 'off');
    root.setAttribute('data-fs-heshe-media-dim', prefs.mediaDim ? 'on' : 'off');
    root.removeAttribute('data-fs-heshe-font');
    root.setAttribute('data-fs-heshe-body-font', fontCfg.bodyActive ? 'on' : 'off');
    root.setAttribute('data-fs-heshe-mono-font', fontCfg.monoActive ? 'on' : 'off');
    root.setAttribute('data-fs-heshe-hide-qx-title', prefs.hideQixinTitle ? 'on' : 'off');
    syncFontStylesheet(fontCfg.css);
    applyFontVars(root, fontCfg);
    return fontCfg;
  }

  function clearDomOverrides() {
    const root = document.documentElement;
    syncFontStylesheet('');
    if (!root) return;
    for (const attr of MANAGED_ATTRS) {
      root.removeAttribute(attr);
    }
    if (root.style) {
      for (const key of appliedVarKeys) {
        root.style.removeProperty(key);
      }
      root.style.colorScheme = '';
    }
    appliedVarKeys.clear();
  }

  function applyBootSnapshotSync() {
    injectStylesheet();
    const root = document.documentElement;
    if (!root) return;

    const cachedPrefs = readJsonStorage(PREFS_CACHE_KEY);
    if (cachedPrefs) {
      currentPrefs = normalizePrefs(cachedPrefs);
    }
    if (!currentPrefs.enabled) {
      clearDomOverrides();
      return;
    }

    const boot = readJsonStorage(BOOT_SNAPSHOT_KEY);
    if (boot && boot.enabled !== false) {
      if (boot.m) {
        root.setAttribute('data-he-mode', boot.m);
        if (root.style) root.style.colorScheme = boot.m;
      }
      if (boot.c) root.setAttribute('data-he-color-mode', boot.c);
      if (boot.t) root.setAttribute('data-he-texture', boot.t);
      if (boot.p) {
        root.setAttribute('data-he-palette', boot.p);
        root.setAttribute('data-he-theme', boot.p);
      }
      if (boot.o) root.setAttribute('data-he-motion', boot.o);
      if (boot.d) root.setAttribute('data-he-deep-dark', 'true');

      if (boot.v && typeof boot.v === 'object' && root.style) {
        for (const [k, v] of Object.entries(boot.v)) {
          if (typeof v === 'string' && v.length > 0) {
            root.style.setProperty(k, v);
            appliedVarKeys.add(k);
          }
        }
      }
    }

    // 必须在恢复缓存变量之后写入字体变量与 @font-face，避免首帧被默认字体栈覆盖
    applyAttrsForPrefs(root, currentPrefs);
  }

  // 必须在 document-start 同步执行，抢在首帧绘制前恢复属性与缓存变量
  applyBootSnapshotSync();

  // ----------------------------------------------------------------------------
  // 3. 三轴语义变量派生（deriveTokens：明/暗 × 三境质感 × 全色板）
  // ----------------------------------------------------------------------------
  function buildBrandAndNeutralBridge({
    isDark,
    isSeal,
    baseGround,
    basePanel,
    baseSurface,
    sidebarSolid,
    deskBg,
    elevatedSolid,
    text1,
    swatch,
    accent,
  }) {
    const out = {};
    const accentRgb = formatRgb(accent);

    // 19 阶中性色（暗色沿用既有梯阶，浅色由表面色向墨色线性过渡）
    const darkSteps = [0.12, 0.18, 0.24, 0.31, 0.38, 0.44, 0.51, 0.57, 0.64, 0.71, 0.78, 0.84, 0.89, 0.94];
    const neutrals = [
      baseSurface,
      isDark ? sidebarSolid : isSeal ? '#F7F7F5' : basePanel,
      isDark ? baseGround : deskBg,
      elevatedSolid,
    ];
    for (let i = 0; i < 14; i += 1) {
      const t = isDark ? darkSteps[i] : 0.08 + ((0.88 - 0.08) * i) / 13;
      neutrals.push(mixColorsOklab(baseSurface, text1, t));
    }
    neutrals.push(text1);

    for (let i = 0; i < neutrals.length; i += 1) {
      const idx = String(i + 1).padStart(2, '0');
      out[`--fs-he-neutrals${idx}`] = neutrals[i];
      out[`--fs-he-neutrals${idx}-rgb`] = formatRgb(neutrals[i]);
    }

    // 11 阶 --color-primary00..10 与 12 阶 --fds-g-color-brand-0..11 桥接变量
    let primaryList;
    let primaryRgbSrc;
    let fdsBrand;

    if (isDark) {
      const p00Solid = mixColorsOklab(baseGround, accent, 0.08);
      const p01Solid = mixColorsOklab(baseGround, accent, 0.14);
      const p02Solid = mixColorsOklab(baseGround, accent, 0.22);
      primaryList = [
        withAlpha(accent, 0.08),
        withAlpha(accent, 0.14),
        withAlpha(accent, 0.22),
        mixColorsOklab(baseGround, accent, 0.42),
        mixColorsOklab(baseGround, accent, 0.65),
        mixColorsOklab(accent, '#ffffff', 0.16),
        accent,
        mixColorsOklab(accent, '#000000', 0.14),
        mixColorsOklab(accent, '#ffffff', 0.34),
        mixColorsOklab(accent, '#ffffff', 0.56),
        mixColorsOklab(accent, '#ffffff', 0.78),
      ];
      primaryRgbSrc = [
        p00Solid,
        p01Solid,
        p02Solid,
        primaryList[3],
        primaryList[4],
        primaryList[5],
        accent,
        primaryList[7],
        primaryList[8],
        primaryList[9],
        primaryList[10],
      ];
      fdsBrand = [
        withAlpha(accent, 0.08),
        withAlpha(accent, 0.14),
        withAlpha(accent, 0.22),
        mixColorsOklab(baseGround, accent, 0.4),
        mixColorsOklab(baseGround, accent, 0.6),
        mixColorsOklab(baseGround, accent, 0.8),
        accent,
        mixColorsOklab(accent, '#ffffff', 0.14),
        mixColorsOklab(accent, '#ffffff', 0.28),
        mixColorsOklab(accent, '#ffffff', 0.42),
        mixColorsOklab(accent, '#ffffff', 0.56),
        mixColorsOklab(accent, '#ffffff', 0.7),
      ];
    } else {
      primaryList = [
        mixColorsOklab(baseSurface, swatch, 0.05),
        mixColorsOklab(baseSurface, swatch, 0.11),
        mixColorsOklab(baseSurface, swatch, 0.22),
        mixColorsOklab(baseSurface, swatch, 0.4),
        mixColorsOklab(baseSurface, swatch, 0.6),
        mixColorsOklab(baseSurface, swatch, 0.8),
        accent,
        mixColorsOklab(accent, '#000000', 0.14),
        mixColorsOklab(accent, '#000000', 0.28),
        mixColorsOklab(accent, '#000000', 0.42),
        mixColorsOklab(accent, '#000000', 0.56),
      ];
      primaryRgbSrc = primaryList;
      fdsBrand = [
        mixColorsOklab(baseSurface, swatch, 0.06),
        mixColorsOklab(baseSurface, swatch, 0.12),
        mixColorsOklab(baseSurface, swatch, 0.24),
        mixColorsOklab(baseSurface, swatch, 0.42),
        mixColorsOklab(baseSurface, swatch, 0.62),
        mixColorsOklab(baseSurface, swatch, 0.82),
        accent,
        mixColorsOklab(accent, '#000000', 0.12),
        mixColorsOklab(accent, '#000000', 0.24),
        mixColorsOklab(accent, '#000000', 0.36),
        mixColorsOklab(accent, '#000000', 0.48),
        mixColorsOklab(accent, '#000000', 0.6),
      ];
    }

    for (let i = 0; i < primaryList.length; i += 1) {
      const idx = String(i).padStart(2, '0');
      out[`--fs-he-primary${idx}`] = primaryList[i];
      out[`--fs-he-primary${idx}-rgb`] = formatRgb(primaryRgbSrc[i]);
    }
    for (let i = 0; i < fdsBrand.length; i += 1) {
      out[`--fs-he-fds-brand-${i}`] = fdsBrand[i];
    }
    out['--fs-he-fds-brand-6-rgb'] = accentRgb;

    return { bridge: out, neutrals, primaryList, primaryRgbSrc };
  }

  function deriveQixinTokens({ isDark, texture, palette, tokens }) {
    const isSeal = texture === 'seal';
    const isPorcelain = texture === 'porcelain';
    const isPaper = texture === 'paper';

    const swatch = palette.swatch || palette.fill || '#72B2BE';
    const accent = palette.fill || swatch;
    const ink = palette.ink || accent;
    const accentRgb = formatRgb(accent);

    const baseGround = tokens['--he-bg'] || (isDark ? '#151514' : '#ECEAE3');
    const rawPanel = tokens['--he-panel-base-bg'] || (isDark ? '#1F1F1D' : '#FAF9F5');
    const rawSurface = tokens['--he-surface-base-bg'] || (isDark ? '#242321' : '#FCFCF9');
    const rawHeader = tokens['--he-header-base-bg'] || (isDark ? '#1A1A19' : '#F3F1EB');

    const basePanel = isSeal
      ? rawPanel
      : mixColorsOklab(rawPanel, swatch, isDark ? 0.055 : 0.025);
    const baseSurface = isSeal
      ? rawSurface
      : mixColorsOklab(rawSurface, swatch, isDark ? 0.065 : 0.025);
    const baseHeader = isSeal
      ? rawHeader
      : mixColorsOklab(rawHeader, swatch, isDark ? 0.07 : 0.035);

    const text1 = tokens['--he-text'] || (isDark ? '#EDE7DC' : '#231F1A');
    const text2 = tokens['--he-text-secondary'] || (isDark ? '#A39B8F' : '#665F54');
    const text3 = mixColorsOklab(text2, baseSurface, isDark ? 0.28 : 0.25);
    const text4 = mixColorsOklab(text2, baseSurface, isDark ? 0.5 : 0.48);

    const border1 = tokens['--he-border'];
    const border2 = isSeal
      ? tokens['--he-border-strong']
      : withAlpha(text1, isDark ? 0.16 : 0.18);
    const borderStrong = tokens['--he-border-strong'];
    const onAccent = readableOn(accent, '#1c1917', '#ffffff');

    const radiusBubble = isSeal ? '3px' : isPorcelain ? '14px' : '10px';
    const radiusCard = isSeal ? '3px' : isPorcelain ? '14px' : '10px';
    const radiusCtrl = isSeal ? '2px' : isPorcelain ? '10px' : '6px';

    const paperGrain = isPaper ? (isDark ? PAPER_GRAIN_DARK : PAPER_GRAIN_LIGHT) : 'none';

    if (isDark) {
      const deskBg = baseGround;
      const chatBg = isPorcelain
        ? withAlpha(basePanel, 0.84)
        : mixColorsOklab(baseGround, basePanel, 0.72);
      const surfaceBg = isPorcelain ? withAlpha(baseSurface, 0.82) : baseSurface;
      const chromeBg = surfaceBg;
      const navBg = mixColorsOklab(baseGround, '#000000', isSeal ? 0.24 : 0.28);
      const topbarSolid = mixColorsOklab(baseGround, '#000000', isSeal ? 0.1 : 0.14);
      const topbarBg = isPorcelain ? withAlpha(baseHeader, 0.84) : topbarSolid;
      const sidebarSolid = mixColorsOklab(baseGround, basePanel, 0.62);
      const sidebarBg = isPorcelain ? withAlpha(basePanel, 0.78) : sidebarSolid;
      const elevatedSolid = mixColorsOklab(baseSurface, '#ffffff', isSeal ? 0.055 : 0.065);
      const elevatedBg = isPorcelain ? withAlpha(elevatedSolid, 0.9) : elevatedSolid;
      const inputBg = mixColorsOklab(baseGround, baseSurface, 0.45);

      const bubbleOtherBg = mixColorsOklab(chatBg, '#ffffff', isSeal ? 0.065 : 0.075);
      const bubbleOtherBorder = isSeal ? withAlpha(text1, 0.34) : withAlpha(text1, 0.12);
      const bubbleOtherText = ensureContrast(text1, bubbleOtherBg, 7.0);

      const bubbleMineBg = mixColorsOklab(chatBg, accent, isSeal ? 0.20 : 0.24);
      const bubbleMineBorder = isSeal ? withAlpha(accent, 0.65) : withAlpha(accent, 0.38);
      const bubbleMineText = ensureContrast(
        mixColorsOklab(text1, '#ffffff', 0.25),
        bubbleMineBg,
        6.0
      );

      const stickyBg = isSeal ? withAlpha(text1, 0.055) : withAlpha(swatch, 0.08);
      const activeBg = isSeal ? withAlpha(accent, 0.18) : withAlpha(accent, 0.2);
      const hoverBg = withAlpha(text1, 0.065);
      const quoteBg = 'rgba(0, 0, 0, 0.24)';
      const linkSeed = mixColorsOklab('#69A9FF', swatch, 0.18);
      const link = ensureContrast(linkSeed, bubbleOtherBg, 5.0);
      const linkHover = ensureContrast(mixColorsOklab(link, '#ffffff', 0.22), bubbleOtherBg, 6.2);
      const navInk = ensureContrast(mixColorsOklab(text2, navBg, 0.1), navBg, 4.5);
      const navInkActive = ensureContrast(text1, navBg, 7.0);
      const navSelectedRgb = formatRgb(elevatedSolid);
      const elevEffective = isPorcelain ? compositeOver(elevatedBg, baseGround) : elevatedSolid;
      const hoverOnElev = compositeOver(hoverBg, elevEffective);
      const pickerMuted = ensureContrast(ensureContrast(text2, elevEffective, 4.75), hoverOnElev, 4.75);
      const bubbleMeta = ensureContrast(ensureContrast(text2, bubbleOtherBg, 4.75), bubbleMineBg, 4.75);

      const { bridge, neutrals, primaryList, primaryRgbSrc } = buildBrandAndNeutralBridge({
        isDark: true,
        isSeal,
        baseGround,
        basePanel,
        baseSurface,
        sidebarSolid,
        deskBg,
        elevatedSolid,
        text1,
        swatch,
        accent,
      });

      const neutralLegacy = {};
      for (let i = 0; i < neutrals.length; i += 1) {
        const idx = String(i + 1).padStart(2, '0');
        neutralLegacy[`--color-neutrals${idx}`] = neutrals[i];
        neutralLegacy[`--color-neutrals${idx}-rgb`] = formatRgb(neutrals[i]);
      }

      return {
        '--fs-he-nav-bg': navBg,
        '--fs-he-nav-ink': navInk,
        '--fs-he-nav-ink-active': navInkActive,
        '--fs-he-nav-selected-rgb': navSelectedRgb,
        '--fs-he-topbar-bg': topbarBg,
        '--fs-he-sidebar-bg': sidebarBg,
        '--fs-he-desk-bg': deskBg,
        '--fs-he-chat-bg': chatBg,
        '--fs-he-chrome-bg': chromeBg,
        '--fs-he-canvas-bg': chatBg,
        '--fs-he-surface-bg': surfaceBg,
        '--fs-he-surface-solid': baseSurface,
        '--fs-he-chrome-solid': baseSurface,
        '--fs-he-hover-solid': compositeOver(hoverBg, baseSurface),
        '--fs-he-active-solid': compositeOver(activeBg, baseSurface),
        '--fs-he-elevated-bg': elevatedBg,
        '--fs-he-input-bg': inputBg,
        '--fs-he-hover-bg': hoverBg,
        '--fs-he-text-1': text1,
        '--fs-he-text-2': text2,
        '--fs-he-text-3': text3,
        '--fs-he-text-4': text4,
        '--fs-he-picker-muted': pickerMuted,
        '--fs-he-bubble-meta': bubbleMeta,
        '--fs-he-border-1': border1,
        '--fs-he-border-2': border2,
        '--fs-he-border-strong': borderStrong,
        '--fs-he-bubble-other-bg': bubbleOtherBg,
        '--fs-he-bubble-other-border': bubbleOtherBorder,
        '--fs-he-bubble-other-text': bubbleOtherText,
        '--fs-he-bubble-mine-bg': bubbleMineBg,
        '--fs-he-bubble-mine-border': bubbleMineBorder,
        '--fs-he-bubble-mine-text': bubbleMineText,
        '--fs-he-sticky-bg': stickyBg,
        '--fs-he-active-bg': activeBg,
        '--fs-he-quote-bg': quoteBg,
        '--fs-he-link': link,
        '--fs-he-link-hover': linkHover,
        '--fs-he-accent-rgb': accentRgb,
        '--fs-he-on-accent': onAccent,
        '--fs-he-selection-bg': withAlpha(accent, 0.56),
        '--fs-he-selection-fg': readableOn(compositeOver(withAlpha(accent, 0.56), baseGround), '#141413', '#ffffff'),
        '--fs-he-badge-bg': '#cf4f3c',
        '--fs-he-badge-fg': '#fff5f3',
        '--fs-he-badge-undeal-bg': '#2b1b1d',
        '--fs-he-badge-undeal-border': 'rgba(235, 110, 90, 0.52)',
        '--fs-he-badge-undeal-fg': '#ff9c86',
        '--fs-he-highlight-bg': 'rgba(255, 193, 7, 0.28)',
        '--fs-he-highlight-fg': '#ffe082',
        '--fs-he-footer-tint': 'rgba(0, 0, 0, 0.22)',
        '--fs-he-mask-bg': withAlpha(baseSurface, 0.78),
        '--fs-he-paper-grain-bg': paperGrain,
        '--fs-he-scrollbar-thumb': tokens['--he-scrollbar-thumb'],
        '--fs-he-scrollbar-thumb-hover': tokens['--he-scrollbar-thumb-hover'],
        '--fs-he-shadow-pop': tokens['--he-shadow-lg'],
        '--fs-he-shadow-card': tokens['--he-shadow-sm'],
        '--fs-he-radius-bubble': radiusBubble,
        '--fs-he-radius-card': radiusCard,
        '--fs-he-radius-ctrl': radiusCtrl,

        ...bridge,
        ...neutralLegacy,

        '--color-primary01': primaryList[1],
        '--color-primary01-rgb': formatRgb(primaryRgbSrc[1]),
        '--color-primary02': primaryList[2],
        '--color-primary03': primaryList[3],
        '--color-primary04': primaryList[4],
        '--color-primary05': primaryList[5],
        '--color-primary06': primaryList[6],
        '--color-primary06-rgb': accentRgb,
        '--color-primary07': primaryList[7],
        '--color-primary08': primaryList[8],
        '--color-primary09': primaryList[9],
        '--color-primary10': primaryList[10],
      };
    }

    // 浅色模式
    const deskBg = isSeal ? baseGround : mixColorsOklab(baseGround, rawPanel, 0.35);
    const chatBg = isSeal
      ? '#FFFFFF'
      : isPorcelain
        ? withAlpha(mixColorsOklab(rawSurface, '#FFFFFF', 0.3), 0.88)
        : mixColorsOklab(rawSurface, swatch, 0.015);
    const chromeSolid = isSeal ? '#FFFFFF' : mixColorsOklab(rawSurface, baseHeader, 0.45);
    const chromeBg = isSeal
      ? '#FFFFFF'
      : isPorcelain
        ? withAlpha(baseSurface, 0.82)
        : chromeSolid;
    const navBg = isSeal ? '#FFFFFF' : mixColorsOklab(baseHeader, baseGround, 0.35);
    const topbarBg = isPorcelain ? withAlpha(baseHeader, 0.82) : baseHeader;
    const sidebarBg = isPorcelain ? withAlpha(basePanel, 0.76) : basePanel;
    const surfaceBg = isPorcelain ? withAlpha(baseSurface, 0.82) : baseSurface;
    const elevatedSolid = isSeal
      ? '#FFFFFF'
      : mixColorsOklab(baseSurface, '#FFFFFF', 0.45);
    const elevatedBg = isPorcelain ? withAlpha('#FFFFFF', 0.9) : elevatedSolid;
    const inputBg = isSeal ? '#FFFFFF' : mixColorsOklab(baseSurface, '#FFFFFF', 0.6);

    const bubbleOtherBg = isSeal ? '#F4F4F2' : mixColorsOklab(rawSurface, baseHeader, 0.85);
    const bubbleOtherBorder = isSeal ? tokens['--he-border-strong'] : withAlpha(text1, 0.10);
    const bubbleOtherText = ensureContrast(text1, bubbleOtherBg, 7.0);

    const bubbleMineBg = isSeal
      ? mixColorsOklab('#FFFFFF', ink, 0.10)
      : mixColorsOklab('#FFFFFF', swatch, 0.14);
    const bubbleMineBorder = isSeal
      ? withAlpha(ink, 0.45)
      : withAlpha(swatch, 0.24);
    const bubbleMineText = ensureContrast(text1, bubbleMineBg, 6.0);

    const stickyBg = isSeal ? 'rgba(20, 20, 19, 0.045)' : mixColorsOklab(basePanel, swatch, 0.08);
    const activeBg = isSeal ? withAlpha(ink, 0.12) : withAlpha(swatch, 0.16);
    const hoverBg = withAlpha(text1, 0.05);
    const quoteBg = withAlpha(text1, 0.045);
    const linkSeed = mixColorsOklab('#1964D8', swatch, 0.22);
    const link = ensureContrast(linkSeed, bubbleOtherBg, 4.6);
    const linkHover = ensureContrast(mixColorsOklab(link, '#000000', 0.2), bubbleOtherBg, 5.5);
    const navInk = text2;
    const navInkActive = ensureContrast(ink, navBg, 4.6);
    const navSelectedRgb = formatRgb(mixColorsOklab(baseHeader, swatch, 0.18));
    const elevEffective = isPorcelain ? compositeOver(elevatedBg, baseGround) : elevatedSolid;
    const hoverOnElev = compositeOver(hoverBg, elevEffective);
    const pickerMuted = ensureContrast(ensureContrast(text2, elevEffective, 4.75), hoverOnElev, 4.75);
    const bubbleMeta = ensureContrast(ensureContrast(text2, bubbleOtherBg, 4.75), bubbleMineBg, 4.75);

    const { bridge } = buildBrandAndNeutralBridge({
      isDark: false,
      isSeal,
      baseGround,
      basePanel,
      baseSurface,
      sidebarSolid: basePanel,
      deskBg,
      elevatedSolid,
      text1,
      swatch,
      accent,
    });

    return {
      '--fs-he-nav-bg': navBg,
      '--fs-he-nav-ink': navInk,
      '--fs-he-nav-ink-active': navInkActive,
      '--fs-he-nav-selected-rgb': navSelectedRgb,
      '--fs-he-topbar-bg': topbarBg,
      '--fs-he-sidebar-bg': sidebarBg,
      '--fs-he-desk-bg': deskBg,
      '--fs-he-chat-bg': chatBg,
      '--fs-he-chrome-bg': chromeBg,
      '--fs-he-canvas-bg': chatBg,
      '--fs-he-surface-bg': surfaceBg,
      '--fs-he-surface-solid': baseSurface,
      '--fs-he-chrome-solid': chromeSolid,
      '--fs-he-hover-solid': compositeOver(hoverBg, baseSurface),
      '--fs-he-active-solid': compositeOver(activeBg, baseSurface),
      '--fs-he-elevated-bg': elevatedBg,
      '--fs-he-input-bg': inputBg,
      '--fs-he-hover-bg': hoverBg,
      '--fs-he-text-1': text1,
      '--fs-he-text-2': text2,
      '--fs-he-text-3': text3,
      '--fs-he-text-4': text4,
      '--fs-he-picker-muted': pickerMuted,
      '--fs-he-bubble-meta': bubbleMeta,
      '--fs-he-border-1': border1,
      '--fs-he-border-2': border2,
      '--fs-he-border-strong': borderStrong,
      '--fs-he-bubble-other-bg': bubbleOtherBg,
      '--fs-he-bubble-other-border': bubbleOtherBorder,
      '--fs-he-bubble-other-text': bubbleOtherText,
      '--fs-he-bubble-mine-bg': bubbleMineBg,
      '--fs-he-bubble-mine-border': bubbleMineBorder,
      '--fs-he-bubble-mine-text': bubbleMineText,
      '--fs-he-sticky-bg': stickyBg,
      '--fs-he-active-bg': activeBg,
      '--fs-he-quote-bg': quoteBg,
      '--fs-he-link': link,
      '--fs-he-link-hover': linkHover,
      '--fs-he-accent-rgb': formatRgb(ink),
      '--fs-he-on-accent': onAccent,
      '--fs-he-selection-bg': withAlpha(swatch, 0.34),
      '--fs-he-selection-fg': text1,
      '--fs-he-badge-bg': '#c84232',
      '--fs-he-badge-fg': '#ffffff',
      '--fs-he-badge-undeal-bg': '#fff1ee',
      '--fs-he-badge-undeal-border': 'rgba(200, 66, 50, 0.42)',
      '--fs-he-badge-undeal-fg': '#b03425',
      '--fs-he-highlight-bg': 'rgba(245, 158, 11, 0.24)',
      '--fs-he-highlight-fg': '#78350f',
      '--fs-he-footer-tint': withAlpha(text1, 0.035),
      '--fs-he-mask-bg': withAlpha(baseSurface, 0.78),
      '--fs-he-paper-grain-bg': paperGrain,
      '--fs-he-scrollbar-thumb': tokens['--he-scrollbar-thumb'],
      '--fs-he-scrollbar-thumb-hover': tokens['--he-scrollbar-thumb-hover'],
      '--fs-he-shadow-pop': tokens['--he-shadow-lg'],
      '--fs-he-shadow-card': tokens['--he-shadow-sm'],
      '--fs-he-radius-bubble': radiusBubble,
      '--fs-he-radius-card': radiusCard,
      '--fs-he-radius-ctrl': radiusCtrl,
      ...bridge,
    };
  }

  // ----------------------------------------------------------------------------
  // 4. GM 存储适配与跨标签页实时同步
  // ----------------------------------------------------------------------------
  let isApplyingRemote = false;

  const gmStorageAdapter = {
    get(key, defaultValue = null) {
      try {
        if (typeof GM_getValue === 'function') {
          const val = GM_getValue(key, defaultValue);
          return val === undefined ? defaultValue : val;
        }
      } catch {
        // ignore
      }
      return defaultValue;
    },
    set(key, value) {
      if (isApplyingRemote) return;
      try {
        if (typeof GM_setValue === 'function') {
          GM_setValue(key, value);
        }
      } catch {
        // ignore
      }
    },
    remove(key) {
      if (isApplyingRemote) return;
      try {
        if (typeof GM_setValue === 'function') {
          GM_setValue(key, undefined);
        }
      } catch {
        // ignore
      }
    },
  };

  function readInitialPrefs() {
    const fromGm = gmStorageAdapter.get(GM_KEYS.prefs, null);
    const resolved = normalizePrefs(fromGm || readJsonStorage(PREFS_CACHE_KEY) || DEFAULT_PREFS);
    writeJsonStorage(PREFS_CACHE_KEY, resolved);
    return resolved;
  }

  // 虚拟 DOM target：使 manager 专注于状态与 Token 计算，真实 DOM 写入统一受 enabled 总开关管控
  function createVirtualTarget() {
    const attrs = new Map();
    const vars = new Map();
    return {
      setAttribute(k, v) {
        attrs.set(k, String(v));
      },
      removeAttribute(k) {
        attrs.delete(k);
      },
      getAttribute(k) {
        return attrs.has(k) ? attrs.get(k) : null;
      },
      style: {
        colorScheme: '',
        setProperty(k, v) {
          vars.set(k, String(v));
        },
        removeProperty(k) {
          vars.delete(k);
        },
      },
    };
  }

  const virtualTarget = createVirtualTarget();

  const manager = createThemeManager({
    defaultMode: 'auto',
    defaultTexture: 'paper',
    defaultPalette: 'auto',
    defaultMotion: 'off',
    autoIncludeFestivals: true,
    syncTabs: false,
    autoRefreshOnDayChange: true,
    storage: gmStorageAdapter,
    storageKeys: {
      mode: GM_KEYS.mode,
      texture: GM_KEYS.texture,
      palette: GM_KEYS.palette,
      motion: GM_KEYS.motion,
    },
    bootSnapshotKey: null,
    target: virtualTarget,
    varPrefix: 'he-',
    injectCssVars: false,
    syncDarkClass: false,
    deriveTokens: deriveQixinTokens,
  });

  // ----------------------------------------------------------------------------
  // 5. 真实 DOM 应用、首屏快照持久化与天象画布生命周期
  // ----------------------------------------------------------------------------
  let atmosphereBinding = null;
  let atmosphereCanvas = null;

  function teardownAtmosphere() {
    if (atmosphereBinding) {
      try {
        atmosphereBinding.destroy();
      } catch {
        // ignore
      }
      atmosphereBinding = null;
    }
    if (atmosphereCanvas && atmosphereCanvas.parentNode) {
      atmosphereCanvas.parentNode.removeChild(atmosphereCanvas);
    }
    atmosphereCanvas = null;
  }

  function syncAtmosphere(state, prefs) {
    if (!isTopWindow || !prefs.enabled || state.motion === 'off') {
      teardownAtmosphere();
      return;
    }
    if (!document.body || typeof document.createElement !== 'function') {
      return;
    }
    if (!atmosphereCanvas) {
      const existing = typeof document.getElementById === 'function'
        ? document.getElementById(ATMOSPHERE_CANVAS_ID)
        : null;
      atmosphereCanvas = existing || document.createElement('canvas');
      atmosphereCanvas.id = ATMOSPHERE_CANVAS_ID;
      atmosphereCanvas.setAttribute('aria-hidden', 'true');
      if (!atmosphereCanvas.parentNode) {
        document.body.appendChild(atmosphereCanvas);
      }
    }
    if (!atmosphereBinding) {
      atmosphereBinding = bindAtmosphere(manager, atmosphereCanvas, {
        enabled: true,
        respectReducedMotion: true,
      });
    }
  }

  function writeBootSnapshot(state, prefs) {
    if (!prefs.enabled) {
      writeJsonStorage(BOOT_SNAPSHOT_KEY, { enabled: false });
      return;
    }
    if (state.previewPaletteId || state.isTransient) return;
    writeJsonStorage(BOOT_SNAPSHOT_KEY, {
      enabled: true,
      m: state.resolvedMode,
      c: state.mode,
      t: state.texture,
      p: state.activePalette.cssId,
      o: state.motion,
      d: Boolean(state.isDark && state.activePalette.deepDark),
      v: state.tokens,
    });
  }

  function applyDomState(state, prefs) {
    lastRenderedState = state;
    const root = document.documentElement;
    if (!root) return;

    if (!prefs.enabled) {
      clearDomOverrides();
      teardownAtmosphere();
      writeBootSnapshot(state, prefs);
      syncPickerUi(state, prefs);
      return;
    }

    root.setAttribute('data-he-mode', state.resolvedMode);
    root.setAttribute('data-he-color-mode', state.mode);
    root.setAttribute('data-he-texture', state.texture);
    root.setAttribute('data-he-tone', state.tone);
    root.setAttribute('data-he-motion', state.motion);
    root.setAttribute('data-he-palette', state.activePalette.cssId);
    root.setAttribute('data-he-palette-setting', state.paletteId);
    root.setAttribute('data-he-theme', state.activePalette.cssId);
    root.setAttribute('data-he-theme-setting', state.paletteId);

    if (state.isDark && state.activePalette.deepDark) {
      root.setAttribute('data-he-deep-dark', 'true');
    } else {
      root.removeAttribute('data-he-deep-dark');
    }

    if (state.previewPaletteId) {
      root.setAttribute('data-he-preview', state.previewPaletteId);
    } else {
      root.removeAttribute('data-he-preview');
    }

    const fontCfg = resolveFontConfig(prefs);
    const nextTokens = { ...state.tokens };
    if (fontCfg.bodyActive && fontCfg.bodyStack) {
      nextTokens['--fs-he-font-body'] = fontCfg.bodyStack;
      nextTokens['--he-font-body'] = fontCfg.bodyStack;
    }
    if (fontCfg.monoActive && fontCfg.monoStack) {
      nextTokens['--fs-he-font-mono'] = fontCfg.monoStack;
      nextTokens['--he-font-mono'] = fontCfg.monoStack;
    }

    if (root.style) {
      root.style.colorScheme = state.resolvedMode;
      const nextKeys = new Set(Object.keys(nextTokens));
      for (const oldKey of appliedVarKeys) {
        if (!nextKeys.has(oldKey)) {
          root.style.removeProperty(oldKey);
        }
      }
      for (const [k, v] of Object.entries(nextTokens)) {
        root.style.setProperty(k, v);
      }
      appliedVarKeys.clear();
      for (const k of nextKeys) appliedVarKeys.add(k);
    }

    // 在主题 token 写入后同步字体属性与 @font-face，避免 --he-font-body / --he-font-mono 被默认值覆盖
    applyAttrsForPrefs(root, prefs);

    writeBootSnapshot(state, prefs);
    syncAtmosphere(state, prefs);
    syncPickerUi(state, prefs);
  }

  function updatePrefs(patch, { persist = true } = {}) {
    const next = normalizePrefs({ ...currentPrefs, ...patch });
    const prevShowTrigger = currentPrefs.showTopbarTrigger;
    currentPrefs = next;
    writeJsonStorage(PREFS_CACHE_KEY, next);
    if (persist && !isApplyingRemote) {
      gmStorageAdapter.set(GM_KEYS.prefs, next);
    }
    const state = manager.getState();
    applyDomState(state, next);
    if (isTopWindow && prevShowTrigger !== next.showTopbarTrigger) {
      if (next.showTopbarTrigger) {
        ensureTopbarMounted();
      } else {
        unmountTopbar();
      }
    }
    return next;
  }

  // ----------------------------------------------------------------------------
  // 6. 顶栏 Shadow DOM 主题选择器（仅顶层窗口）
  // ----------------------------------------------------------------------------
  const ICON_SEAL =
    '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4" class="swatch-core" fill="currentColor" stroke="none"/></svg>';

  const PICKER_CSS = `
  :host {
    display: inline-flex;
    align-items: center;
    margin-right: 8px;
    font-family: var(--he-font-body, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif);
    flex-shrink: 0;
  }
  * { box-sizing: border-box; }
  .trigger {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 30px;
    height: 30px;
    padding: 0;
    border-radius: var(--he-radius-sm, 8px);
    border: 1px solid transparent;
    background: transparent;
    color: var(--fs-he-picker-muted, var(--he-text-secondary, #4f5562));
    cursor: pointer;
    transition: background-color 0.16s ease, border-color 0.16s ease, color 0.16s ease;
  }
  .trigger:hover,
  .trigger.active {
    background: var(--fs-he-hover-bg, rgba(0, 0, 0, 0.06));
    border-color: var(--he-border-strong, rgba(0, 0, 0, 0.16));
    color: var(--fs-he-text-1, var(--he-text, #1f2329));
  }
  .trigger .swatch-core {
    color: var(--he-primary, #72B2BE);
  }
  .trigger.disabled .swatch-core {
    color: #9ca3af;
  }
  .popover {
    position: fixed;
    top: 52px;
    right: 16px;
    width: min(304px, calc(100vw - 24px));
    max-height: calc(100vh - 68px);
    overflow-y: auto;
    padding: 12px;
    border-radius: var(--he-radius-md, 12px);
    background: var(--fs-he-elevated-bg, var(--he-panel-bg, #ffffff));
    backdrop-filter: var(--he-backdrop, none);
    -webkit-backdrop-filter: var(--he-backdrop, none);
    border: var(--he-border-width, 1px) solid var(--fs-he-border-2, var(--he-border, rgba(0, 0, 0, 0.12)));
    box-shadow: var(--he-surface-highlight, 0 0 0 0 transparent), var(--he-shadow-lg, 0 12px 32px rgba(0, 0, 0, 0.2));
    color: var(--fs-he-text-1, var(--he-text, #1f2329));
    display: flex;
    flex-direction: column;
    gap: 9px;
    z-index: 99999;
    font-size: 12px;
    line-height: 1.4;
  }
  .popover[hidden] { display: none; }
  .popover::-webkit-scrollbar { width: 5px; }
  .popover::-webkit-scrollbar-thumb {
    background: var(--he-scrollbar-thumb, rgba(0, 0, 0, 0.18));
    border-radius: 999px;
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .head-title {
    font-size: 13px;
    font-weight: 600;
    color: var(--fs-he-text-1, #1f2329);
  }
  .head-meta {
    font-size: 11px;
    color: var(--he-ink, var(--he-primary, #2e6f7d));
    max-width: 170px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .sep {
    height: 1px;
    background: var(--fs-he-border-1, var(--he-border, rgba(0, 0, 0, 0.08)));
  }
  .section-label {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 11px;
    color: var(--fs-he-picker-muted, var(--he-text-secondary, #4f5562));
    margin-bottom: 4px;
  }
  .seg {
    display: flex;
    gap: 3px;
    padding: 2px;
    border-radius: var(--he-radius-sm, 8px);
    background: var(--fs-he-hover-bg, rgba(0, 0, 0, 0.05));
  }
  .seg-btn {
    flex: 1;
    border: 1px solid transparent;
    background: transparent;
    color: var(--fs-he-picker-muted, var(--he-text-secondary, #4f5562));
    border-radius: calc(var(--he-radius-sm, 8px) - 2px);
    padding: 4px 6px;
    font: inherit;
    font-size: 12px;
    cursor: pointer;
    transition: background-color 0.14s ease, color 0.14s ease, border-color 0.14s ease;
  }
  .seg-btn:hover {
    background: var(--fs-he-hover-bg, rgba(0, 0, 0, 0.06));
  }
  .seg-btn.active {
    background: var(--fs-he-surface-bg, #ffffff);
    color: var(--he-ink, var(--he-primary, #2e6f7d));
    border-color: var(--fs-he-border-1, rgba(0, 0, 0, 0.1));
    font-weight: 600;
    box-shadow: var(--he-shadow-sm, 0 1px 2px rgba(0, 0, 0, 0.08));
  }
  .auto-btn {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 6px 8px;
    border-radius: var(--he-radius-sm, 8px);
    border: 1px solid var(--fs-he-border-1, rgba(0, 0, 0, 0.09));
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
    text-align: left;
    transition: background-color 0.14s ease, border-color 0.14s ease;
  }
  .auto-btn:hover { background: var(--fs-he-hover-bg, rgba(0, 0, 0, 0.05)); }
  .auto-btn.active {
    border-color: var(--he-ink, var(--he-primary, #2e6f7d));
    background: var(--he-primary-soft, rgba(114, 178, 190, 0.14));
    font-weight: 600;
  }
  .swatch-grid-4 {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 5px;
  }
  .swatch-grid-3 {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 4px;
  }
  .swatch-grid-2 {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 5px;
  }
  .pal-btn {
    display: flex;
    align-items: center;
    gap: 5px;
    padding: 5px 6px;
    border-radius: var(--he-radius-sm, 7px);
    border: 1px solid transparent;
    background: var(--fs-he-hover-bg, rgba(0, 0, 0, 0.035));
    color: inherit;
    font: inherit;
    font-size: 11px;
    cursor: pointer;
    overflow: hidden;
    transition: background-color 0.14s ease, border-color 0.14s ease;
  }
  .pal-btn:hover {
    border-color: var(--fs-he-border-strong, rgba(0, 0, 0, 0.22));
  }
  .pal-btn.active {
    border-color: var(--he-ink, var(--he-primary, #2e6f7d));
    background: var(--he-primary-soft, rgba(114, 178, 190, 0.15));
    font-weight: 600;
  }
  .pal-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .dot {
    width: 11px;
    height: 11px;
    border-radius: 50%;
    flex-shrink: 0;
    border: none;
    box-shadow: inset 0 0 0 1px var(--he-border-strong, rgba(0, 0, 0, 0.18));
  }
  .solar-toggle {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    padding: 4px 2px;
    border: none;
    background: transparent;
    color: var(--fs-he-picker-muted, #4f5562);
    font: inherit;
    font-size: 11px;
    cursor: pointer;
  }
  .solar-toggle:hover { color: var(--fs-he-text-1, #1f2329); }
  .solar-meta {
    display: inline-flex;
    align-items: center;
    gap: 3px;
  }
  .solar-caret {
    font-size: 14px;
    line-height: 1;
    display: inline-block;
    transform: translateY(-0.5px);
  }
  .solar-drawer { display: flex; flex-direction: column; gap: 6px; margin-top: 4px; }
  .solar-drawer[hidden] { display: none; }
  .season-tag {
    font-size: 10px;
    color: var(--fs-he-picker-muted, #4f5562);
    margin-bottom: 2px;
  }
  .switch-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    width: 100%;
    padding: 4px 2px;
    border: none;
    background: transparent;
    color: inherit;
    font: inherit;
    font-size: 12px;
    cursor: pointer;
    text-align: left;
  }
  .switch-row:hover { opacity: 0.9; }
  .switch-label {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }
  .tag-dark {
    font-size: 10px;
    padding: 0 4px;
    border-radius: 3px;
    background: var(--fs-he-hover-bg, rgba(0, 0, 0, 0.06));
    color: var(--fs-he-picker-muted, #4f5562);
  }
  .pill {
    position: relative;
    width: 30px;
    height: 17px;
    border-radius: 999px;
    background: var(--he-border-strong, rgba(0, 0, 0, 0.22));
    transition: background-color 0.16s ease;
    flex-shrink: 0;
  }
  .pill::after {
    content: "";
    position: absolute;
    top: 2px;
    left: 2px;
    width: 13px;
    height: 13px;
    border-radius: 50%;
    background: #ffffff;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.22);
    transition: transform 0.16s ease;
  }
  .switch-row[aria-checked="true"] .pill {
    background: var(--he-primary, #2e6f7d);
  }
  .switch-row[aria-checked="true"] .pill::after {
    transform: translateX(13px);
  }
  .inline-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .inline-row .seg { width: 136px; flex-shrink: 0; }
  .inline-row .seg-btn { padding: 3px 4px; font-size: 11px; }
  .font-select {
    width: 146px;
    flex-shrink: 0;
    padding: 4px 8px;
    border-radius: var(--he-radius-sm, 8px);
    border: 1px solid var(--fs-he-border-2, var(--he-border, rgba(0, 0, 0, 0.16)));
    background: var(--fs-he-input-bg, var(--fs-he-surface-bg, #ffffff));
    color: var(--fs-he-text-1, var(--he-text, #1f2329));
    font: inherit;
    font-size: 11px;
    cursor: pointer;
    outline: none;
    transition: border-color 0.14s ease;
  }
  .font-select:hover,
  .font-select:focus {
    border-color: var(--he-ink, var(--he-primary, #2e6f7d));
  }
  .font-select option {
    background: var(--fs-he-elevated-bg, var(--fs-he-surface-bg, #ffffff));
    color: var(--fs-he-text-1, var(--he-text, #1f2329));
  }
  .font-custom-wrap {
    margin-top: -4px;
  }
  .font-custom-wrap[hidden] {
    display: none;
  }
  .font-custom-input {
    width: 100%;
    padding: 5px 8px;
    border-radius: var(--he-radius-sm, 8px);
    border: 1px solid var(--fs-he-border-2, var(--he-border, rgba(0, 0, 0, 0.16)));
    background: var(--fs-he-input-bg, var(--fs-he-surface-bg, #ffffff));
    color: var(--fs-he-text-1, var(--he-text, #1f2329));
    font: inherit;
    font-size: 11px;
    outline: none;
    transition: border-color 0.14s ease;
  }
  .font-custom-input::placeholder {
    color: var(--fs-he-picker-muted, var(--he-text-secondary, #6b7280));
  }
  .font-custom-input:focus {
    border-color: var(--he-ink, var(--he-primary, #2e6f7d));
  }
  .hint {
    font-size: 10px;
    color: var(--fs-he-picker-muted, #4f5562);
    text-align: center;
  }
  `;

  let pickerHost = null;
  let pickerShadow = null;
  let pickerOpen = false;
  let solarExpanded = false;
  let mountObserver = null;
  let globalListenersBound = false;

  function findTopbarInsertAnchor(doc) {
    const selectors = [
      '.fx-g-topnav-container .top-header-wrap > .avatar-box',
      '.top-header-wrap > .avatar-box',
      '.fx-top-header-wrap > .avatar-box',
      '.fx-g-topnav-container .avatar-box',
      '.top-header-wrap .avatar-box',
    ];
    for (const sel of selectors) {
      const node = doc.querySelector(sel);
      if (node && node.parentElement && !node.closest('.popover, [aria-hidden="true"]')) {
        return { parent: node.parentElement, before: node };
      }
    }
    return null;
  }

  function positionPopover() {
    if (!pickerShadow) return;
    const trigger = pickerShadow.querySelector('.trigger');
    const popover = pickerShadow.querySelector('.popover');
    if (!trigger || !popover) return;
    const rect = trigger.getBoundingClientRect();
    const top = Math.max(8, Math.round(rect.bottom + 8));
    const right = Math.max(12, Math.round(window.innerWidth - rect.right));
    popover.style.top = `${top}px`;
    popover.style.right = `${right}px`;
    popover.style.maxHeight = `${Math.max(220, window.innerHeight - top - 16)}px`;
  }

  function setPickerOpen(nextOpen) {
    if (!pickerShadow) return;
    pickerOpen = Boolean(nextOpen);
    const trigger = pickerShadow.querySelector('.trigger');
    const popover = pickerShadow.querySelector('.popover');
    if (popover) popover.hidden = !pickerOpen;
    if (trigger) {
      trigger.classList.toggle('active', pickerOpen);
      trigger.setAttribute('aria-expanded', String(pickerOpen));
    }
    if (pickerOpen) {
      positionPopover();
      syncPickerUi(lastRenderedState || manager.getState(), currentPrefs);
    } else {
      manager.clearPreview();
    }
  }

  function makePaletteButton(item, labelText) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pal-btn';
    btn.setAttribute('data-palette-id', item.id);
    btn.title = item.note ? `${item.name} · ${item.note}` : item.name;
    const dot = document.createElement('span');
    dot.className = 'dot';
    dot.style.background = item.displaySwatch || item.swatch || item.light?.fill || '#888';
    const label = document.createElement('span');
    label.className = 'pal-name';
    label.textContent = labelText || item.name;
    btn.append(dot, label);
    return btn;
  }

  function buildPickerDom(shadow) {
    shadow.innerHTML = `
      <style>${PICKER_CSS}</style>
      <button type="button" class="trigger" aria-haspopup="dialog" aria-expanded="false" title="纷享合社主题（点击打开 · Shift+点击切换明暗）" aria-label="纷享合社主题">
        ${ICON_SEAL}
      </button>
      <div class="popover" role="dialog" aria-label="纷享合社主题设置" hidden>
        <div class="head">
          <span class="head-title">合社主题</span>
          <span class="head-meta" data-role="meta"></span>
        </div>
        <button type="button" class="switch-row" role="switch" data-pref="enabled" aria-checked="true">
          <span>启用合社主题</span><span class="pill" aria-hidden="true"></span>
        </button>
        <div class="sep"></div>
        <div>
          <div class="section-label"><span>明暗</span></div>
          <div class="seg" data-group="mode">
            <button type="button" class="seg-btn" data-mode="light">浅色</button>
            <button type="button" class="seg-btn" data-mode="dark">深色</button>
            <button type="button" class="seg-btn" data-mode="auto">跟随系统</button>
          </div>
        </div>
        <div>
          <div class="section-label"><span>三境质感</span></div>
          <div class="seg" data-group="texture">
            <button type="button" class="seg-btn" data-texture="paper">宣笺</button>
            <button type="button" class="seg-btn" data-texture="porcelain">瓷釉</button>
            <button type="button" class="seg-btn" data-texture="seal">墨印</button>
          </div>
        </div>
        <div>
          <div class="section-label"><span>天象动效</span></div>
          <div class="seg" data-group="motion">
            <button type="button" class="seg-btn" data-motion="off">关闭</button>
            <button type="button" class="seg-btn" data-motion="subtle">轻盈</button>
            <button type="button" class="seg-btn" data-motion="ambient">悠然</button>
          </div>
        </div>
        <div class="sep"></div>
        <div>
          <div class="section-label"><span>四时与传统色</span></div>
          <button type="button" class="auto-btn" data-palette-id="auto">
            <span class="dot" data-role="auto-dot"></span>
            <span data-role="auto-label">四时流转</span>
          </button>
          <div class="swatch-grid-4" data-role="static-grid" style="margin-top:6px;"></div>
        </div>
        <div>
          <button type="button" class="solar-toggle" data-role="solar-toggle" aria-expanded="false">
            <span>二十四节气</span>
            <span class="solar-meta"><span data-role="solar-locked"></span><span class="solar-caret" data-role="solar-caret" aria-hidden="true">▾</span></span>
          </button>
          <div class="solar-drawer" data-role="solar-drawer" hidden></div>
        </div>
        <div>
          <div class="section-label"><span>岁时节令</span></div>
          <div class="swatch-grid-2" data-role="festival-grid"></div>
        </div>
        <div>
          <div class="section-label"><span>隐藏秘色</span></div>
          <div class="swatch-grid-2" data-role="easter-grid"></div>
        </div>
        <div class="sep"></div>
        <div class="inline-row">
          <span>气泡风格</span>
          <div class="seg" data-group="bubbleStyle">
            <button type="button" class="seg-btn" data-bubble="heshe">合社</button>
            <button type="button" class="seg-btn" data-bubble="native">原生</button>
          </div>
        </div>
        <div class="inline-row">
          <span>正文字体</span>
          <select class="font-select" data-font-select="bodyFont" aria-label="正文字体">
            <option value="lxgw-wenkai">霞鹜文楷</option>
            <option value="noto-sans">思源黑体</option>
            <option value="noto-serif">思源宋体</option>
            <option value="native">系统原生</option>
            <option value="custom">自定义…</option>
          </select>
        </div>
        <div class="font-custom-wrap" data-custom-wrap="bodyFont" hidden>
          <input type="text" class="font-custom-input" data-custom-input="bodyFont" placeholder="输入本机正文字体名，回车生效" maxlength="80" aria-label="自定义正文字体名">
        </div>
        <div class="inline-row">
          <span>代码字体</span>
          <select class="font-select" data-font-select="monoFont" aria-label="代码字体">
            <option value="maple-mono">Maple Mono NF CN</option>
            <option value="jetbrains-mono">JetBrains Mono</option>
            <option value="cascadia">Cascadia Code</option>
            <option value="native">系统等宽</option>
            <option value="custom">自定义…</option>
          </select>
        </div>
        <div class="font-custom-wrap" data-custom-wrap="monoFont" hidden>
          <input type="text" class="font-custom-input" data-custom-input="monoFont" placeholder="输入本机等宽字体名，回车生效" maxlength="80" aria-label="自定义代码字体名">
        </div>
        <button type="button" class="switch-row" role="switch" data-pref="stickerFog" aria-checked="true">
          <span class="switch-label">大表情浅雾垫层 <span class="tag-dark">仅暗色</span></span>
          <span class="pill" aria-hidden="true"></span>
        </button>
        <button type="button" class="switch-row" role="switch" data-pref="mediaDim" aria-checked="false">
          <span class="switch-label">截图降亮护眼 <span class="tag-dark">仅暗色</span></span>
          <span class="pill" aria-hidden="true"></span>
        </button>
        <button type="button" class="switch-row" role="switch" data-pref="hideQixinTitle" aria-checked="true">
          <span>隐藏「企信」标题栏</span>
          <span class="pill" aria-hidden="true"></span>
        </button>
        <button type="button" class="switch-row" role="switch" data-pref="showTopbarTrigger" aria-checked="true">
          <span>显示顶栏按钮</span>
          <span class="pill" aria-hidden="true"></span>
        </button>
        <div class="hint">Shift + 点击顶栏图标可快捷切换明暗</div>
      </div>
    `;

    // 渲染静态传统八色
    const staticGrid = shadow.querySelector('[data-role="static-grid"]');
    for (const item of STATIC_PALETTES) {
      staticGrid.appendChild(makePaletteButton(item, item.name));
    }

    // 渲染二十四节气四季分组抽屉
    const solarDrawer = shadow.querySelector('[data-role="solar-drawer"]');
    for (const group of SOLAR_PALETTES_BY_SEASON) {
      const block = document.createElement('div');
      const tag = document.createElement('div');
      tag.className = 'season-tag';
      tag.textContent = `${group.season}季`;
      const grid = document.createElement('div');
      grid.className = 'swatch-grid-3';
      for (const item of group.items) {
        grid.appendChild(makePaletteButton(item, item.term));
      }
      block.append(tag, grid);
      solarDrawer.appendChild(block);
    }

    // 渲染四大岁时节令
    const festGrid = shadow.querySelector('[data-role="festival-grid"]');
    for (const item of FESTIVAL_PALETTES) {
      festGrid.appendChild(makePaletteButton(item, item.name.split('·')[0]));
    }

    // 渲染两款隐藏秘色
    const easterGrid = shadow.querySelector('[data-role="easter-grid"]');
    for (const item of EASTER_PALETTES) {
      easterGrid.appendChild(makePaletteButton(item, item.name.split('·')[0]));
    }

    // 事件绑定
    const trigger = shadow.querySelector('.trigger');
    const popover = shadow.querySelector('.popover');

    trigger.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.shiftKey) {
        const isDarkNow = currentPrefs.enabled && manager.getState().isDark;
        if (!currentPrefs.enabled) {
          updatePrefs({ enabled: true });
        }
        manager.setMode(isDarkNow ? 'light' : 'dark');
        return;
      }
      setPickerOpen(!pickerOpen);
    });

    popover.addEventListener('click', (e) => {
      e.stopPropagation();
      const target = e.target;

      const modeBtn = target.closest('[data-mode]');
      if (modeBtn) {
        manager.setMode(modeBtn.getAttribute('data-mode'));
        return;
      }
      const texBtn = target.closest('[data-texture]');
      if (texBtn) {
        manager.setTexture(texBtn.getAttribute('data-texture'));
        return;
      }
      const motionBtn = target.closest('[data-motion]');
      if (motionBtn) {
        manager.setMotion(motionBtn.getAttribute('data-motion'));
        return;
      }
      const bubbleBtn = target.closest('[data-bubble]');
      if (bubbleBtn) {
        updatePrefs({ bubbleStyle: bubbleBtn.getAttribute('data-bubble') });
        return;
      }
      const prefRow = target.closest('[data-pref]');
      if (prefRow) {
        const key = prefRow.getAttribute('data-pref');
        updatePrefs({ [key]: !currentPrefs[key] });
        return;
      }
      const palBtn = target.closest('[data-palette-id]');
      if (palBtn) {
        manager.setPalette(palBtn.getAttribute('data-palette-id'));
        return;
      }
      const solarToggle = target.closest('[data-role="solar-toggle"]');
      if (solarToggle) {
        solarExpanded = !solarExpanded;
        solarDrawer.hidden = !solarExpanded;
        solarToggle.setAttribute('aria-expanded', String(solarExpanded));
        syncPickerUi(lastRenderedState || manager.getState(), currentPrefs);
      }
    });

    popover.addEventListener('change', (e) => {
      const sel = e.target.closest('[data-font-select]');
      if (sel) {
        const key = sel.getAttribute('data-font-select');
        updatePrefs({ [key]: sel.value });
        return;
      }
      const input = e.target.closest('[data-custom-input]');
      if (input) {
        const key = input.getAttribute('data-custom-input');
        const prefKey = key === 'bodyFont' ? 'customBodyFont' : 'customMonoFont';
        updatePrefs({ [prefKey]: input.value.trim() });
      }
    });

    popover.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      const input = e.target.closest('[data-custom-input]');
      if (!input) return;
      e.preventDefault();
      const key = input.getAttribute('data-custom-input');
      const prefKey = key === 'bodyFont' ? 'customBodyFont' : 'customMonoFont';
      updatePrefs({ [prefKey]: input.value.trim() });
    });

    popover.addEventListener('mouseover', (e) => {
      if (!currentPrefs.enabled) return;
      const palBtn = e.target.closest('[data-palette-id]');
      if (palBtn) {
        manager.setPreview(palBtn.getAttribute('data-palette-id'));
      }
    });

    popover.addEventListener('mouseleave', () => {
      manager.clearPreview();
    });
  }

  function syncPickerUi(state, prefs) {
    if (!pickerShadow || !state) return;
    const trigger = pickerShadow.querySelector('.trigger');
    if (trigger) {
      trigger.classList.toggle('disabled', !prefs.enabled);
    }
    const meta = pickerShadow.querySelector('[data-role="meta"]');
    if (meta) {
      meta.textContent = prefs.enabled
        ? `${state.activePalette.name}${state.activePalette.phenology ? ' · ' + state.activePalette.phenology : ''}`
        : '已停用';
    }
    const autoBtn = pickerShadow.querySelector('.auto-btn');
    const autoDot = pickerShadow.querySelector('[data-role="auto-dot"]');
    const autoLabel = pickerShadow.querySelector('[data-role="auto-label"]');
    const autoPal = state.autoPalette;
    const termPhrase = autoPal && autoPal.phenology ? autoPal.phenology : '';
    if (autoDot) autoDot.style.background = 'linear-gradient(135deg, #7AAED6 0%, #E9C358 100%)';
    if (autoLabel) autoLabel.textContent = termPhrase ? `四时流转 · ${termPhrase}` : '四时流转';
    if (autoBtn) {
      autoBtn.title = autoPal
        ? `${autoPal.name}${termPhrase ? ' · ' + termPhrase : ''}`
        : '四时流转';
    }

    const solarLocked = pickerShadow.querySelector('[data-role="solar-locked"]');
    const solarCaret = pickerShadow.querySelector('[data-role="solar-caret"]');
    if (solarLocked) {
      solarLocked.textContent = state.paletteId.startsWith('solar-')
        ? state.savedPalette.solarTerm || ''
        : '';
    }
    if (solarCaret) {
      solarCaret.textContent = solarExpanded ? '▴' : '▾';
    }

    for (const btn of pickerShadow.querySelectorAll('[data-mode]')) {
      btn.classList.toggle('active', btn.getAttribute('data-mode') === state.mode);
    }
    for (const btn of pickerShadow.querySelectorAll('[data-texture]')) {
      btn.classList.toggle('active', btn.getAttribute('data-texture') === state.texture);
    }
    for (const btn of pickerShadow.querySelectorAll('[data-motion]')) {
      btn.classList.toggle('active', btn.getAttribute('data-motion') === state.motion);
    }
    for (const btn of pickerShadow.querySelectorAll('[data-bubble]')) {
      btn.classList.toggle('active', btn.getAttribute('data-bubble') === prefs.bubbleStyle);
    }
    for (const sel of pickerShadow.querySelectorAll('[data-font-select]')) {
      const key = sel.getAttribute('data-font-select');
      sel.value = prefs[key];
      const wrap = pickerShadow.querySelector(`[data-custom-wrap="${key}"]`);
      if (wrap) wrap.hidden = prefs[key] !== 'custom';
      const input = pickerShadow.querySelector(`[data-custom-input="${key}"]`);
      if (input && pickerShadow.activeElement !== input) {
        const prefKey = key === 'bodyFont' ? 'customBodyFont' : 'customMonoFont';
        input.value = prefs[prefKey] || '';
      }
    }
    for (const btn of pickerShadow.querySelectorAll('[data-palette-id]')) {
      btn.classList.toggle('active', btn.getAttribute('data-palette-id') === state.paletteId);
    }
    for (const row of pickerShadow.querySelectorAll('[data-pref]')) {
      const key = row.getAttribute('data-pref');
      row.setAttribute('aria-checked', String(Boolean(prefs[key])));
    }
  }

  function disconnectMountObserver() {
    if (mountObserver) {
      mountObserver.disconnect();
      mountObserver = null;
    }
  }

  function bindGlobalPickerListeners() {
    if (globalListenersBound) return;
    globalListenersBound = true;
    document.addEventListener('click', (e) => {
      if (!pickerOpen || !pickerHost) return;
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
      if (!path.includes(pickerHost)) {
        setPickerOpen(false);
      }
    });
    document.addEventListener('keydown', (e) => {
      if (pickerOpen && e.key === 'Escape') {
        setPickerOpen(false);
      }
    });
    window.addEventListener('resize', () => {
      if (pickerOpen) positionPopover();
    });
  }

  function mountTopbarTrigger() {
    if (!isTopWindow || !currentPrefs.showTopbarTrigger) return false;
    if (pickerHost && pickerHost.isConnected) return true;

    const existing = document.getElementById(TOPBAR_HOST_ID);
    if (existing) {
      pickerHost = existing;
      pickerShadow = existing.shadowRoot || null;
      return true;
    }

    const anchor = findTopbarInsertAnchor(document);
    if (!anchor) return false;

    const host = document.createElement('div');
    host.id = TOPBAR_HOST_ID;
    const shadow = host.attachShadow({ mode: 'open' });
    buildPickerDom(shadow);
    anchor.parent.insertBefore(host, anchor.before);

    pickerHost = host;
    pickerShadow = shadow;
    bindGlobalPickerListeners();
    syncPickerUi(lastRenderedState || manager.getState(), currentPrefs);
    disconnectMountObserver();
    return true;
  }

  function unmountTopbar() {
    setPickerOpen(false);
    disconnectMountObserver();
    if (pickerHost && pickerHost.parentNode) {
      pickerHost.parentNode.removeChild(pickerHost);
    }
    pickerHost = null;
    pickerShadow = null;
  }

  function ensureTopbarMounted() {
    if (!isTopWindow || !currentPrefs.showTopbarTrigger) return;
    if (mountTopbarTrigger()) return;
    if (mountObserver || typeof MutationObserver !== 'function') return;
    const root = document.body || document.documentElement;
    if (!root) return;
    mountObserver = new MutationObserver(() => {
      if (mountTopbarTrigger()) {
        disconnectMountObserver();
      }
    });
    mountObserver.observe(root, { childList: true, subtree: true });
  }

  // ----------------------------------------------------------------------------
  // 7. 油猴菜单命令（仅顶层窗口）
  // ----------------------------------------------------------------------------
  function registerMenuCommands() {
    if (!isTopWindow || typeof GM_registerMenuCommand !== 'function') return;

    GM_registerMenuCommand('切换合社主题开关', () => {
      updatePrefs({ enabled: !currentPrefs.enabled });
    });

    GM_registerMenuCommand('切换明暗（浅色 / 深色）', () => {
      const isDarkNow = currentPrefs.enabled && manager.getState().isDark;
      if (!currentPrefs.enabled) updatePrefs({ enabled: true });
      manager.setMode(isDarkNow ? 'light' : 'dark');
    });

    GM_registerMenuCommand('切换质感（宣笺 / 瓷釉 / 墨印）', () => {
      const cur = manager.getState().texture;
      const next = VALID_TEXTURES[(VALID_TEXTURES.indexOf(cur) + 1) % VALID_TEXTURES.length];
      manager.setTexture(next);
    });

    GM_registerMenuCommand('切换天象（关闭 / 轻盈 / 悠然）', () => {
      const cur = manager.getState().motion;
      const next = VALID_MOTIONS[(VALID_MOTIONS.indexOf(cur) + 1) % VALID_MOTIONS.length];
      manager.setMotion(next);
    });

    GM_registerMenuCommand('显示 / 隐藏顶栏主题按钮', () => {
      updatePrefs({ showTopbarTrigger: !currentPrefs.showTopbarTrigger });
    });

    GM_registerMenuCommand('打开合社主题面板', () => {
      if (!currentPrefs.showTopbarTrigger) {
        updatePrefs({ showTopbarTrigger: true });
      }
      ensureTopbarMounted();
      setPickerOpen(true);
    });

    GM_registerMenuCommand('恢复默认设置', () => {
      manager.setMode('auto');
      manager.setTexture('paper');
      manager.setPalette('auto');
      manager.setMotion('off');
      updatePrefs({ ...DEFAULT_PREFS });
    });
  }

  // ----------------------------------------------------------------------------
  // 8. 跨标签页实时同步监听
  // ----------------------------------------------------------------------------
  function bindCrossTabSync() {
    if (typeof GM_addValueChangeListener !== 'function') return;

    const onValueChange = (getCurrent, applyFn) => (_name, _oldValue, newValue) => {
      if (isApplyingRemote) return;
      if (newValue === getCurrent()) return;
      isApplyingRemote = true;
      try {
        applyFn(newValue);
      } finally {
        isApplyingRemote = false;
      }
    };

    GM_addValueChangeListener(
      GM_KEYS.mode,
      onValueChange(
        () => manager.getState().mode,
        (val) => {
          if (VALID_MODES.includes(val)) manager.setMode(val, { persist: false });
        }
      )
    );

    GM_addValueChangeListener(
      GM_KEYS.texture,
      onValueChange(
        () => manager.getState().texture,
        (val) => {
          if (VALID_TEXTURES.includes(val)) manager.setTexture(val, { persist: false });
        }
      )
    );

    GM_addValueChangeListener(
      GM_KEYS.palette,
      onValueChange(
        () => manager.getState().paletteId,
        (val) => {
          manager.setPalette(val || 'auto', { persist: false });
        }
      )
    );

    GM_addValueChangeListener(
      GM_KEYS.motion,
      onValueChange(
        () => manager.getState().motion,
        (val) => {
          if (VALID_MOTIONS.includes(val)) manager.setMotion(val, { persist: false });
        }
      )
    );

    GM_addValueChangeListener(GM_KEYS.prefs, (_name, _oldValue, newValue) => {
      if (isApplyingRemote) return;
      const normalized = normalizePrefs(newValue || DEFAULT_PREFS);
      if (JSON.stringify(normalized) === JSON.stringify(currentPrefs)) return;
      isApplyingRemote = true;
      try {
        updatePrefs(normalized, { persist: false });
      } finally {
        isApplyingRemote = false;
      }
    });
  }

  // ----------------------------------------------------------------------------
  // 9. 启动流程
  // ----------------------------------------------------------------------------
  currentPrefs = readInitialPrefs();
  manager.subscribe((state) => applyDomState(state, currentPrefs));
  manager.init();
  bindCrossTabSync();

  const onReady = () => {
    syncAtmosphere(manager.getState(), currentPrefs);
    if (isTopWindow) {
      registerMenuCommands();
      ensureTopbarMounted();
      window.addEventListener('hashchange', () => {
        if (currentPrefs.showTopbarTrigger && (!pickerHost || !pickerHost.isConnected)) {
          ensureTopbarMounted();
        }
      });
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', onReady, { once: true });
  } else {
    onReady();
  }
})();
