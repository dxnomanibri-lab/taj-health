/* محرك المعادلات الآمن — يحسب الحقول المحسوبة دون استخدام eval
 * أمثلة:  cash_after - cash_before + visa + transfer
 *         sv * rate * 18% / 9.5
 *         round(qty * price, 3)
 *         if(amount > 0, amount - buy, 0)
 */
(function () {
  'use strict';
  const T = (window.T = window.T || {});

  function tokenize(src) {
    const out = [];
    let i = 0;
    const s = String(src || '');
    while (i < s.length) {
      const c = s[i];
      if (/\s/.test(c)) { i++; continue; }
      if (/[0-9.]/.test(c)) {
        let j = i;
        while (j < s.length && /[0-9.]/.test(s[j])) j++;
        let num = parseFloat(s.slice(i, j));
        if (s[j] === '%') { num = num / 100; j++; }
        out.push({ t: 'num', v: num });
        i = j;
        continue;
      }
      if (c === '{') {
        const j = s.indexOf('}', i);
        if (j < 0) throw new Error('قوس { غير مغلق');
        out.push({ t: 'id', v: s.slice(i + 1, j).trim() });
        i = j + 1;
        continue;
      }
      if (/[A-Za-z_؀-ۿ$]/.test(c)) {
        let j = i;
        while (j < s.length && /[A-Za-z0-9_؀-ۿ$.]/.test(s[j])) j++;
        out.push({ t: 'id', v: s.slice(i, j).replace(/^\$/, '') });
        i = j;
        continue;
      }
      const two = s.slice(i, i + 2);
      if (['>=', '<=', '==', '!=', '&&', '||'].includes(two)) { out.push({ t: 'op', v: two }); i += 2; continue; }
      if ('+-*/()<>,^!'.includes(c)) { out.push({ t: 'op', v: c }); i++; continue; }
      if (c === '×') { out.push({ t: 'op', v: '*' }); i++; continue; }
      if (c === '÷') { out.push({ t: 'op', v: '/' }); i++; continue; }
      throw new Error('رمز غير معروف: ' + c);
    }
    return out;
  }

  const PREC = { '||': 1, '&&': 2, '==': 3, '!=': 3, '<': 4, '>': 4, '<=': 4, '>=': 4, '+': 5, '-': 5, '*': 6, '/': 6, '^': 7 };

  function parse(src) {
    const toks = tokenize(src);
    let p = 0;
    const peek = () => toks[p];
    const next = () => toks[p++];
    function primary() {
      const t = next();
      if (!t) throw new Error('معادلة ناقصة');
      if (t.t === 'num') return { k: 'num', v: t.v };
      if (t.t === 'id') {
        if (peek() && peek().v === '(') {
          next();
          const args = [];
          if (!(peek() && peek().v === ')')) {
            for (;;) {
              args.push(expr(0));
              if (peek() && peek().v === ',') { next(); continue; }
              break;
            }
          }
          if (!peek() || next().v !== ')') throw new Error('قوس ) مفقود');
          return { k: 'call', n: t.v.toLowerCase(), a: args };
        }
        return { k: 'id', n: t.v };
      }
      if (t.v === '(') {
        const e = expr(0);
        if (!peek() || next().v !== ')') throw new Error('قوس ) مفقود');
        return e;
      }
      if (t.v === '-') return { k: 'neg', e: primary() };
      if (t.v === '+') return primary();
      if (t.v === '!') return { k: 'not', e: primary() };
      throw new Error('رمز غير متوقع: ' + t.v);
    }
    function expr(minP) {
      let left = primary();
      for (;;) {
        const t = peek();
        if (!t || t.t !== 'op' || !(t.v in PREC) || PREC[t.v] <= minP - 1 || PREC[t.v] < minP) break;
        next();
        const right = expr(PREC[t.v] + (t.v === '^' ? 0 : 1));
        left = { k: 'bin', o: t.v, l: left, r: right };
      }
      return left;
    }
    const ast = expr(0);
    if (p < toks.length) throw new Error('رموز زائدة في المعادلة');
    return ast;
  }

  const FN = {
    round: (x, d) => (x == null ? null : T.U.round(x, d == null ? 0 : d)),
    abs: (x) => (x == null ? null : Math.abs(x)),
    min: (...a) => { const v = a.filter((x) => x != null); return v.length ? Math.min(...v) : null; },
    max: (...a) => { const v = a.filter((x) => x != null); return v.length ? Math.max(...v) : null; },
    sum: (...a) => a.reduce((s, x) => s + (x || 0), 0),
    avg: (...a) => { const v = a.filter((x) => x != null); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; },
    if: (c, a, b) => (c ? a : b),
    floor: (x) => (x == null ? null : Math.floor(x)),
    ceil: (x) => (x == null ? null : Math.ceil(x)),
    hours: (m) => (m == null ? null : m / 60),
  };

  function evalAst(n, env, used) {
    switch (n.k) {
      case 'num': return n.v;
      case 'id': {
        used && used.push(n.n);
        const v = env(n.n);
        return v == null || v === '' ? null : typeof v === 'number' ? v : T.U.toNum(v);
      }
      case 'neg': { const v = evalAst(n.e, env, used); return v == null ? null : -v; }
      case 'not': return evalAst(n.e, env, used) ? 0 : 1;
      case 'call': {
        const f = FN[n.n];
        if (!f) throw new Error('دالة غير معروفة: ' + n.n);
        return f(...n.a.map((a) => evalAst(a, env, used)));
      }
      case 'bin': {
        const a = evalAst(n.l, env, used), b = evalAst(n.r, env, used);
        const x = a || 0, y = b || 0;
        switch (n.o) {
          case '+': return x + y;
          case '-': return x - y;
          case '*': return x * y;
          case '/': return y === 0 ? null : x / y;
          case '^': return Math.pow(x, y);
          case '>': return x > y ? 1 : 0;
          case '<': return x < y ? 1 : 0;
          case '>=': return x >= y ? 1 : 0;
          case '<=': return x <= y ? 1 : 0;
          case '==': return x === y ? 1 : 0;
          case '!=': return x !== y ? 1 : 0;
          case '&&': return x && y ? 1 : 0;
          case '||': return x || y ? 1 : 0;
        }
      }
    }
    return null;
  }

  const cache = new Map();
  const F = {
    compile(src) {
      if (cache.has(src)) return cache.get(src);
      let c;
      try { c = { ast: parse(src), err: null }; } catch (e) { c = { ast: null, err: e.message }; }
      cache.set(src, c);
      return c;
    },
    /** يحسب المعادلة؛ يعيد null إذا كانت كل المدخلات المشار إليها فارغة */
    evaluate(src, env, opts) {
      const c = F.compile(src);
      if (c.err) return null;
      const used = [];
      const raw = typeof env === 'function' ? env : (k) => env[k];
      let anyValue = false;
      const look = (k) => {
        const v = raw(k);
        if (v != null && v !== '' && !(opts && opts.constants && k in opts.constants)) anyValue = true;
        return v;
      };
      let r;
      try { r = evalAst(c.ast, look, used); } catch (e) { return null; }
      if (!anyValue && used.length) return null;
      if (r == null || !isFinite(r)) return null;
      return r;
    },
    check(src) { return F.compile(src).err; },
    identifiers(src) {
      const c = F.compile(src);
      const out = [];
      (function walk(n) {
        if (!n) return;
        if (n.k === 'id') out.push(n.n);
        if (n.e) walk(n.e);
        if (n.l) { walk(n.l); walk(n.r); }
        if (n.a) n.a.forEach(walk);
      })(c.ast);
      return out;
    },
  };

  T.F = F;
})();
