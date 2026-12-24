// Alerts worked out on the server for a published loop: the same tag limits, block rules and calculated field (ƒx)
// alerts the Studio checks in Publish view, so they fire with nobody looking at the screen. Alert routing (teams,
// who gets e-mails, routing rules, per-alert e-mail off, quiet time) comes from the loop's own Plant & Configuration
// settings (DOC.eng.teams, DOC.route), as the Studio's Alerts setup saves them.
//
// The formula parser, the calculated tags (DOC.calc) and the statistical tests are copied from app/studio.html
// (27l-anim-data.js, 27v-calc-tags.js, 27h-eng-stats.js). When those change in the Studio, copy them again.
// Kept out on purpose (the Studio still does these on screen): per-component limits (production booking), the
// "alert basis" checks per tag (st: Nelson / drift / forecast / stuck, which never e-mail), and tickets.
//
// createAlertRuntime(layout) keeps the values history of one loop version between checks:
//   rt.setValues({ id: { v, at } }, { id: error }, now)   newest readings from the plant database
//   rt.check(now) → { alerts: Map(key → alert), unknown: Set(key) }   what is in alarm now; unknown = could not be read
//   rt.mail(alert, 'start' | 'worse' | 'clear') → { to, subject, text, teams } | null   who is told, by the routing
//   rt.repeatMin(key), rt.emailWorthy(alert)
import { readFileSync } from 'node:fs'

/** Default sizes of the Studio's equipment (EQ[type].w / h), for "which area box is this machine in". */
const SIZES = JSON.parse(readFileSync(new URL('../schema/equipment-sizes.json', import.meta.url), 'utf8'))
export const SEVN = ['Normal', 'Advisory', 'Warning', 'Critical']
const HIST_MS = 3700 * 1000
const HIST_MAX = 3600

const toNum = (v) => {
  if (v == null || v === '') return null
  if (typeof v === 'boolean') return v ? 1 : 0
  const n = typeof v === 'number' ? v : Number(String(v).trim())
  return Number.isFinite(n) ? n : null
}
const toTs = (at) => {
  if (!at) return null
  const t = Date.parse(String(at).replace(' ', 'T'))
  return Number.isFinite(t) ? t : null
}

export function createAlertRuntime (layout) {
  /* ---------- the loop, as the Studio saved it ({ DOC, REG }) ---------- */
  const DOC = layout && layout.DOC && typeof layout.DOC === 'object' ? layout.DOC : {}
  DOC.blocks = Array.isArray(DOC.blocks) ? DOC.blocks : []
  DOC.streams = Array.isArray(DOC.streams) ? DOC.streams : []
  for (const b of DOC.blocks) {
    b.tags = Array.isArray(b.tags) ? b.tags : []
    b.props = b.props && typeof b.props === 'object' ? b.props : {}
    b.rules = Array.isArray(b.rules) ? b.rules : []
  }
  const REG = layout && layout.REG && typeof layout.REG === 'object' ? layout.REG : {}
  const VAL = {} // id → { v, ts, h: [{ t, v }] }
  const UNKNOWN = new Set() // tags whose reading failed this time (their alerts stay as they were)
  let CUR = new Map() // the last check's alerts (equipment running state reads it)

  const B = (id) => (id ? DOC.blocks.find((b) => b.id === id) : null)
  const fmtN = (v, d) => (v == null || !isFinite(v) ? '—' : Number(v).toLocaleString('en-US', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }))
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
  const tagIsText = (t) => !!t && ((t.txt != null && t.txt !== '') || !!t.states)
  const CT_HELP = new Proxy({}, { get: (o, k) => [String(k) + '(…)', ''] })
  function val (id) {
    const V = VAL[id]
    return V && V.v != null && isFinite(V.v) ? V.v : null
  }
  function tagTxt (id) {
    const t = REG[id]
    if (!t) return '—'
    if (t.states) {
      const s = t.states[Math.round(val(id))]
      if (s != null) return s
    }
    return `${fmtN(val(id), t.d)} ${t.unit || ''}`.trim()
  }
  function push (id, v, ts, now) {
    const V = (VAL[id] = VAL[id] || { v: null, ts: null, h: [] })
    V.v = v
    V.ts = ts
    if (v != null && isFinite(v) && (!V.h.length || now - V.h[V.h.length - 1].t >= 900)) V.h.push({ t: now, v })
    while (V.h.length && (now - V.h[0].t > HIST_MS || V.h.length > HIST_MAX)) V.h.shift()
  }

  /* ======== copied from app/studio.html: formula parser (27l-anim-data.js) ======== */
const AD_FN = ['min', 'max', 'abs', 'round', 'if', 'avg', 'rate', 'sqrt'];
function adTok(s) {
  const out = [],
    re = /\s*(?:(\d+(?:\.\d+)?(?:e[+-]?\d+)?)|([A-Za-z_]\w*)|(>=|<=|==|!=|&&|\|\||[-+*/^(),<>!%]))/gy;
  let m,
    i = 0;
  s = String(s || '');
  while (i < s.length) {
    re.lastIndex = i;
    m = re.exec(s);
    if (!m) {
      if (/^\s*$/.test(s.slice(i))) break;
      throw new Error('Not understood near "' + s.slice(i, i + 8) + '"');
    }
    i = re.lastIndex;
    if (m[1]) out.push({ n: +m[1] });
    else if (m[2]) out.push({ id: m[2] });
    else out.push({ op: m[3] });
  }
  return out;
}
/* precedence climbing → a small tree */
function adParse(src) {
  const T = adTok(src);
  let p = 0;
  const peek = () => T[p],
    eat = o => {
      if (T[p] && T[p].op === o) return p++, true;
      return false;
    };
  const BIN = [['||'], ['&&'], ['==', '!='], ['<', '>', '<=', '>='], ['+', '-'], ['*', '/', '%'], ['^']];
  function prim() {
    const t = T[p++];
    if (!t) throw new Error('Formula ends too early');
    if ('n' in t) return { n: t.n };
    if (t.op === '(') {
      const e = expr(0);
      if (!eat(')')) throw new Error('Missing )');
      return e;
    }
    if (t.op === '-') return { u: '-', a: prim() };
    if (t.op === '!') return { u: '!', a: prim() };
    if (t.id) {
      const k = t.id.toLowerCase();
      if (T[p] && T[p].op === '(') {
        if (!AD_FN.includes(k)) throw new Error('Unknown function ' + t.id);
        p++;
        const args = [];
        if (!eat(')')) {
          do args.push(expr(0));
          while (eat(','));
          if (!eat(')')) throw new Error('Missing ) after ' + t.id);
        }
        return { f: k, args };
      }
      if (/^[ABCD]$/i.test(t.id)) return { v: t.id.toUpperCase() };
      throw new Error('Use A, B, C or D for tags (found ' + t.id + ')');
    }
    throw new Error('Not understood: ' + (t.op || ''));
  }
  function expr(lv) {
    if (lv >= BIN.length) return prim();
    let a = expr(lv + 1);
    for (;;) {
      const t = peek();
      if (!t || !t.op || !BIN[lv].includes(t.op)) return a;
      p++;
      a = { b: t.op, a, c: expr(lv === BIN.length - 1 ? lv : lv + 1) };
    }
  }
  const e = expr(0);
  if (p < T.length) throw new Error('Extra text in the formula');
  return e;
}
const AD_PARSED = new Map();
function adCompile(src) {
  if (AD_PARSED.has(src)) return AD_PARSED.get(src);
  let r;
  try {
    r = { tree: adParse(src) };
  } catch (e) {
    r = { err: e.message };
  }
  AD_PARSED.set(src, r);
  return r;
}
/* history per block + variable, for avg(X, sec) and rate(X, sec) */
const AD_HIST = {};
function adHistPush(key, v) {
  const h = (AD_HIST[key] = AD_HIST[key] || []),
    now = Date.now();
  if (!h.length || now - h[h.length - 1].t >= 900) h.push({ t: now, v });
  while (h.length && now - h[0].t > 3700 * 1000) h.shift();
  return h;
}
function adEval(n, env) {
  if ('n' in n) return n.n;
  if (n.v) return env.vals[n.v];
  if (n.u) {
    const a = adEval(n.a, env);
    return a == null ? null : n.u === '-' ? -a : a ? 0 : 1;
  }
  if (n.b) {
    const a = adEval(n.a, env),
      c = adEval(n.c, env);
    if (n.b === '&&') return a && c ? 1 : 0;
    if (n.b === '||') return a || c ? 1 : 0;
    if (a == null || c == null) return null;
    switch (n.b) {
      case '+': return a + c;
      case '-': return a - c;
      case '*': return a * c;
      case '/': return c === 0 ? null : a / c;
      case '%': return c === 0 ? null : a % c;
      case '^': return Math.pow(a, c);
      case '<': return a < c ? 1 : 0;
      case '>': return a > c ? 1 : 0;
      case '<=': return a <= c ? 1 : 0;
      case '>=': return a >= c ? 1 : 0;
      case '==': return a === c ? 1 : 0;
      case '!=': return a !== c ? 1 : 0;
    }
  }
  if (n.f) {
    const A = n.args;
    if (n.f === 'if') {
      const c = adEval(A[0], env);
      return c == null ? null : adEval(c ? A[1] : A[2], env);
    }
    if (n.f === 'avg' || n.f === 'rate') {
      if (!A[0] || !A[0].v) return null;
      const sec = A[1] ? adEval(A[1], env) : 300,
        h = (AD_HIST[env.key + ':' + A[0].v] || []).filter(x => Date.now() - x.t <= sec * 1000 && x.v != null);
      if (n.f === 'avg') return h.length ? h.reduce((s, x) => s + x.v, 0) / h.length : null;
      if (h.length < 2) return null;
      const dt = (h[h.length - 1].t - h[0].t) / 3600000;
      return dt < 30 / 3600 ? null : (h[h.length - 1].v - h[0].v) / dt; // change per hour
    }
    const xs = A.map(a => adEval(a, env));
    if (xs.some(x => x == null)) return null;
    if (n.f === 'min') return Math.min(...xs);
    if (n.f === 'max') return Math.max(...xs);
    if (n.f === 'abs') return Math.abs(xs[0]);
    if (n.f === 'sqrt') return xs[0] < 0 ? null : Math.sqrt(xs[0]);
    if (n.f === 'round') return Math.round(xs[0] * Math.pow(10, xs[1] || 0)) / Math.pow(10, xs[1] || 0);
  }
  return null;
}


  /* ======== copied from app/studio.html: calculated tags (27v-calc-tags.js) ======== */
const CT_FUNCS = {
  maths: ['ABS', 'SQRT', 'EXP', 'LN', 'LOG10', 'LOG', 'POW', 'ROUND', 'CLAMP', 'SIGN', 'SIN', 'COS', 'TAN', 'ASIN', 'ACOS', 'ATAN', 'ATAN2', 'MIN', 'MAX', 'IF'],
  time: ['AVG', 'SD', 'SUM', 'COUNT', 'RATE', 'PREV', 'SINCE'],
  group: ['AVGOF', 'SUMOF', 'MINOF', 'MAXOF', 'COUNTOF', 'COUNTIF'],
};
const CT_ALL = new Set([...CT_FUNCS.maths, ...CT_FUNCS.time, ...CT_FUNCS.group]);
const CT_CONST = { PI: Math.PI, E: Math.E, SIGMA_SB: 5.670374e-8 };
/* ---------- tokens (with positions for line / column errors) ---------- */
function ctLex(src) {
  const T = [];
  let i = 0;
  const s = String(src || '');
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (c === '/' && s[i + 1] === '/') {
      while (i < s.length && s[i] !== '\n') i++;
      continue;
    }
    const st = i;
    if (c === '[') {
      // [Equip].[Tag]  or  [Tag]
      const a = s.indexOf(']', i);
      if (a < 0) throw ctErr('missing ] — a tag name must end with ]', st, s.length - st, s);
      const p1 = s.slice(i + 1, a).trim();
      i = a + 1;
      if (s[i] === '.' && s[i + 1] === '[') {
        const b = s.indexOf(']', i + 2);
        if (b < 0) throw ctErr('missing ] after the tag name', i, s.length - i, s);
        const p2 = s.slice(i + 2, b).trim();
        i = b + 1;
        T.push({ k: 'ref', eq: p1, tag: p2, p: st, e: i });
      } else T.push({ k: 'ref', eq: null, tag: p1, p: st, e: i });
      continue;
    }
    const num = /^(\d+(?:\.\d+)?(?:e[+-]?\d+)?|\.\d+)(ms|s|m|h|d)?(?![\w])/i.exec(s.slice(i));
    if (num) {
      const u = (num[2] || '').toLowerCase();
      const v = +num[1] * ({ ms: 0.001, s: 1, m: 60, h: 3600, d: 86400 }[u] || 1);
      T.push({ k: 'num', v, time: !!u, p: st, e: i + num[0].length });
      i += num[0].length;
      continue;
    }
    const id = /^[A-Za-z_]\w*/.exec(s.slice(i));
    if (id) {
      const w = id[0],
        W = w.toUpperCase();
      i += w.length;
      if (W === 'AND' || W === 'OR' || W === 'NOT') T.push({ k: 'op', v: W === 'AND' ? '&&' : W === 'OR' ? '||' : '!', p: st, e: i });
      else if (W === 'LET') T.push({ k: 'let', p: st, e: i });
      else if (W === 'TRUE' || W === 'FALSE') T.push({ k: 'num', v: W === 'TRUE' ? 1 : 0, p: st, e: i });
      else T.push({ k: 'id', v: w, p: st, e: i });
      continue;
    }
    const op = /^(<=|>=|<>|!=|==|&&|\|\||[-+*/^%(),;=<>!])/.exec(s.slice(i));
    if (op) {
      let v = op[0];
      if (v === '!=' ) v = '<>';
      if (v === '==') v = '=';
      T.push({ k: 'op', v, p: st, e: i + op[0].length });
      i += op[0].length;
      continue;
    }
    throw ctErr(`"${c}" is not understood here`, st, 1, s);
  }
  return T;
}
function ctLC(s, p) {
  const a = String(s).slice(0, p).split('\n');
  return { line: a.length, col: a[a.length - 1].length + 1 };
}
function ctErr(msg, p, len, src, fix) {
  const e = new Error(msg);
  Object.assign(e, ctLC(src, p), { p, len: Math.max(1, len || 1), fix });
  return e;
}

/* ---------- parser → tree ---------- */
function ctParse(src) {
  const T = ctLex(src);
  let i = 0;
  const pk = () => T[i],
    isop = v => T[i] && T[i].k === 'op' && T[i].v === v,
    end = () => (T.length ? T[T.length - 1].e : 0);
  const need = (v, what, open) => {
    if (isop(v)) return T[i++];
    const at = T[i] ? T[i].p : end();
    throw ctErr(`missing ${v}${what ? ' ' + what : ''}`, at, 1, src, v === ')' && open ? { kind: 'insert', at, text: ')' } : null);
  };
  const LV = [['||'], ['&&'], ['=', '<>'], ['<', '>', '<=', '>='], ['+', '-'], ['*', '/', '%']];
  function prim() {
    const t = T[i];
    if (!t) throw ctErr('the formula ends too early', end(), 1, src);
    i++;
    if (t.k === 'num') return { n: t.v, time: t.time, p: t.p, e: t.e };
    if (t.k === 'ref') return { ref: t, p: t.p, e: t.e };
    if (t.k === 'op' && t.v === '(') {
      const first = expr(0);
      if (isop(',')) {
        const items = [first];
        while (isop(',')) i++, items.push(expr(0));
        need(')', '', t);
        return { list: items, p: t.p, e: T[i - 1].e };
      }
      need(')', `for the ( at line ${ctLC(src, t.p).line}, col ${ctLC(src, t.p).col}`, t);
      return first;
    }
    if (t.k === 'op' && (t.v === '-' || t.v === '+' || t.v === '!')) {
      const a = unary();
      return t.v === '+' ? a : { u: t.v, a, p: t.p, e: a.e };
    }
    if (t.k === 'id') {
      const W = t.v.toUpperCase();
      if (isop('(')) {
        if (!CT_ALL.has(W)) {
          const sug = ctNear(W, [...CT_ALL]);
          throw ctErr(`unknown function ${t.v}${sug ? ` — did you mean ${sug}?` : ''}`, t.p, t.v.length, src, sug ? { kind: 'replace', p: t.p, len: t.v.length, text: sug } : null);
        }
        const o = T[i++];
        const args = [];
        if (!isop(')')) {
          do args.push(expr(0));
          while (isop(',') && ++i);
        }
        need(')', `to close ${W}(`, o);
        return { f: W, args, p: t.p, e: T[i - 1].e };
      }
      if (W in CT_CONST) return { n: CT_CONST[W], p: t.p, e: t.e };
      return { v: t.v, p: t.p, e: t.e };
    }
    throw ctErr(`"${t.v || t.k}" is not expected here`, t.p, (t.e || t.p + 1) - t.p, src);
  }
  function unary() {
    let a = prim();
    while (isop('^')) {
      i++;
      const b = unary();
      a = { b: '^', a, c: b, p: a.p, e: b.e };
    }
    return a;
  }
  function expr(lv) {
    if (lv >= LV.length) return unary();
    let a = expr(lv + 1);
    while (T[i] && T[i].k === 'op' && LV[lv].includes(T[i].v)) {
      const op = T[i++].v;
      const c = expr(lv + 1);
      a = { b: op, a, c, p: a.p, e: c.e };
    }
    return a;
  }
  const lets = [];
  while (T[i] && T[i].k === 'let') {
    const L = T[i++];
    const nm = T[i];
    if (!nm || nm.k !== 'id') throw ctErr('LET needs a name, e.g. LET dT1 = …', L.e, 1, src);
    i++;
    if (!isop('=')) throw ctErr(`missing = after LET ${nm.v}`, T[i] ? T[i].p : end(), 1, src);
    i++;
    const ex = expr(0);
    if (!isop(';')) throw ctErr(`missing ; at the end of LET ${nm.v}`, ex.e, 1, src, { kind: 'insert', at: ex.e, text: ';' });
    i++;
    lets.push({ name: nm.v, ex, p: nm.p });
  }
  if (!T[i]) throw ctErr(lets.length ? 'after the LET steps, write the result, e.g. dT1 - dT2' : 'write a formula', end(), 1, src);
  const out = expr(0);
  if (T[i]) {
    const t = T[i];
    throw ctErr(t.k === 'op' && t.v === ')' ? 'one ) too many' : `"${t.v || t.k}" is not expected here — missing an operator?`, t.p, (t.e || t.p + 1) - t.p, src, t.k === 'op' && t.v === ')' ? { kind: 'replace', p: t.p, len: 1, text: '' } : null);
  }
  return { lets, out };
}
function ctNear(w, list) {
  const lev = (a, b) => {
    a = a.toLowerCase();
    b = b.toLowerCase();
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  };
  let best = null,
    bd = 1e9;
  for (const x of list) {
    const d = lev(w, x);
    if (d < bd) (bd = d), (best = x);
  }
  return best && bd <= Math.max(2, Math.round(w.length / 3)) ? best : null;
}

/* ---------- tags of equipment ---------- */
function ctTagName(id) {
  const t = REG[id];
  return (t && (t.short || t.desc)) || id.split('.').slice(1).join('.') || id;
}
function ctEquipTags(b) {
  return (b && b.tags ? b.tags.map(t => t.id) : []).filter(id => REG[id] && !(REG[id].calc && REG[id].calcOf === b.id && false));
}
function ctFindTag(b, name) {
  const ids = ctEquipTags(b),
    n = String(name).trim().toLowerCase();
  return (
    ids.find(id => id.toLowerCase() === n) ||
    ids.find(id => id.split('.').slice(1).join('.').toLowerCase() === n) ||
    ids.find(id => (REG[id].short || '').toLowerCase() === n) ||
    ids.find(id => (REG[id].desc || '').toLowerCase() === n) ||
    null
  );
}
function ctBlockByName(n) {
  n = String(n).trim().toLowerCase();
  return DOC.blocks.find(b => (b.name || '').toLowerCase() === n) || null;
}
/* resolve every [..].[..] of a tree for one calc (and "this" equipment); collects reference errors */
function ctResolve(tree, C, thisB, src, errs) {
  const sel = (C.equip || []).map(B).filter(Boolean);
  const walk = n => {
    if (!n || typeof n !== 'object') return;
    if (n.ref) {
      const r = n.ref;
      const eqs = r.eq === '*' ? sel : r.eq == null ? (thisB ? [thisB] : sel) : r.eq.toLowerCase() === 'this' ? (thisB ? [thisB] : []) : [ctBlockByName(r.eq)].filter(Boolean);
      if (r.eq && r.eq !== '*' && r.eq.toLowerCase() !== 'this' && !eqs.length) {
        const sug = ctNear(r.eq, sel.map(b => b.name));
        errs.push(ctErr(`[${r.eq}] is not one of the selected equipment`, r.p + 1, r.eq.length, src, sug ? { kind: 'replace', p: r.p + 1, len: r.eq.length, text: sug } : null));
        return;
      }
      if (r.eq && r.eq !== '*' && r.eq.toLowerCase() !== 'this' && !sel.includes(eqs[0])) {
        errs.push(ctErr(`[${r.eq}] is not selected in Equipment — add it there first`, r.p + 1, r.eq.length, src, { kind: 'addEquip', id: eqs[0].id }));
      }
      if (r.eq && r.eq.toLowerCase() === 'this' && C.mode !== 'each') errs.push(ctErr('[this] works only with "Each equipment of a type"', r.p + 1, 4, src));
      const ids = [];
      for (const b of eqs) {
        const id = ctFindTag(b, r.tag);
        if (id) ids.push(id);
        else if (r.eq !== '*') {
          const sug = ctNear(r.tag, ctEquipTags(b).map(ctTagName));
          errs.push(ctErr(`${b.name} has no tag [${r.tag}]`, r.e - r.tag.length - 1, r.tag.length, src, sug ? { kind: 'replace', p: r.e - r.tag.length - 1, len: r.tag.length, text: sug } : null));
        }
      }
      if (r.eq === '*') {
        if (!ids.length) errs.push(ctErr(`none of the selected equipment has a tag [${r.tag}]`, r.e - r.tag.length - 1, r.tag.length, src));
        n.ids = ids;
        n.group = true;
      } else n.id = ids[0] || null;
      return;
    }
    for (const k of ['a', 'c', 'ex', 'out']) if (n[k]) walk(n[k]);
    if (n.args) n.args.forEach(walk);
    if (n.list) n.list.forEach(walk);
  };
  walk(tree.out);
  tree.lets.forEach(l => walk(l.ex));
  /* names used must be LET names; functions get their argument checks */
  const names = new Set();
  const chk = (n, scope) => {
    if (!n || typeof n !== 'object') return;
    if (n.v != null && !n.f) {
      if (!scope.has(n.v)) {
        const sug = ctNear(n.v, [...scope, ...Object.keys(CT_CONST)]);
        errs.push(ctErr(`"${n.v}" is not defined — use [Equipment].[Tag] for a tag, or LET ${n.v} = … first`, n.p, n.v.length, src, sug ? { kind: 'replace', p: n.p, len: n.v.length, text: sug } : null));
      }
    }
    if (n.f) {
      const A = n.args,
        timed = A[1] && A[1].time;
      const W = n.f;
      const argErr = m => errs.push(ctErr(`${W}: ${m}`, n.p, W.length, src));
      if (['AVG', 'SD', 'SUM', 'COUNT', 'RATE'].includes(W)) {
        if (A.length !== 2) argErr(`needs a tag and a time window, e.g. ${CT_HELP[W][0]}`);
        else if (!A[1].time) argErr('the window needs a unit — 30s, 5m, 1h …');
      }
      if ((W === 'MIN' || W === 'MAX') && A.length < 1) argErr('needs at least one value');
      if ((W === 'MIN' || W === 'MAX') && A.length === 2 && A[1].time) n.win = true;
      if (W === 'IF' && A.length !== 3) argErr('needs 3 parts: IF(condition, value when true, value when false)');
      if (['ABS', 'SQRT', 'EXP', 'LN', 'LOG10', 'SIGN', 'SIN', 'COS', 'TAN', 'ASIN', 'ACOS', 'ATAN', 'PREV', 'SINCE'].includes(W) && A.length !== 1) argErr('needs exactly one value');
      if (['POW', 'ATAN2', 'LOG'].includes(W) && A.length !== 2) argErr('needs two values');
      if (W === 'CLAMP' && A.length !== 3) argErr('needs 3 values: CLAMP(x, lo, hi)');
      if (CT_FUNCS.group.includes(W) && A.length !== 1) argErr(`needs one group, e.g. ${CT_HELP[W][0]}`);
      if (W === 'PREV' && A[0] && !A[0].ref) argErr('works on a tag, e.g. PREV([MX-1].[Total water])');
      if (timed && !['AVG', 'SD', 'SUM', 'COUNT', 'RATE', 'MIN', 'MAX'].includes(W)) argErr('a time window is not used here');
    }
    for (const k of ['a', 'c']) if (n[k]) chk(n[k], scope);
    if (n.args) n.args.forEach(a => chk(a, scope));
    if (n.list) n.list.forEach(a => chk(a, scope));
  };
  tree.lets.forEach(l => {
    chk(l.ex, names);
    names.add(l.name);
  });
  chk(tree.out, names);
}

/* ---------- evaluation (values are numbers, or arrays for groups) ---------- */
const CT_STATE = {}; // per calc instance: { buf: {nodeKey: [{t,v}]}, since: {}, steps: [] }
/* v10.4 — history mode: the formula is worked out at a past time t from the inputs' history (27w) */
let CT_AT = null; // { t, hist: { id: [{t, v}] sorted } }
function ctV(id) {
  if (!CT_AT) return val(id);
  const h = CT_AT.hist[id];
  if (!h || !h.length) return null;
  let lo = 0, hi = h.length - 1, k = -1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    if (h[m].t <= CT_AT.t) (k = m), (lo = m + 1);
    else hi = m - 1;
  }
  return k < 0 || CT_AT.t - h[k].t > (CT_AT.stale || 600000) ? null : h[k].v;
}
function ctHist(id, sec) {
  if (CT_AT) {
    const h = CT_AT.hist[id] || [];
    return h.filter(x => x.t <= CT_AT.t && CT_AT.t - x.t <= sec * 1000 && x.v != null && isFinite(x.v));
  }
  const V = VAL[id],
    now = Date.now();
  if (!V) return [];
  const h = (V.h || []).filter(x => now - x.t <= sec * 1000 && x.v != null && isFinite(x.v));
  return h.length ? h : V.v != null && isFinite(V.v) ? [{ t: now, v: V.v }] : [];
}
function ctWin(fn, pts, sec) {
  const vs = pts.map(x => x.v);
  if (!vs.length) return null;
  if (fn === 'AVG') return vs.reduce((a, b) => a + b, 0) / vs.length;
  if (fn === 'SUM') return vs.reduce((a, b) => a + b, 0);
  if (fn === 'COUNT') return vs.length;
  if (fn === 'MIN') return Math.min(...vs);
  if (fn === 'MAX') return Math.max(...vs);
  if (fn === 'SD') {
    if (vs.length < 2) return 0;
    const m = vs.reduce((a, b) => a + b, 0) / vs.length;
    return Math.sqrt(vs.reduce((a, b) => a + (b - m) * (b - m), 0) / (vs.length - 1));
  }
  if (fn === 'RATE') {
    if (pts.length < 2) return null;
    const dt = (pts[pts.length - 1].t - pts[0].t) / 3600000;
    return dt > 0 ? (pts[pts.length - 1].v - pts[0].v) / dt : null;
  }
  return null;
}
function ctEval(n, env) {
  const ev = x => ctEval(x, env);
  const map2 = (a, c, f) => {
    if (a == null || c == null) return null;
    if (Array.isArray(a) || Array.isArray(c)) {
      const L = Math.max(Array.isArray(a) ? a.length : 1, Array.isArray(c) ? c.length : 1);
      return Array.from({ length: L }, (_, i) => {
        const x = Array.isArray(a) ? a[i] : a,
          y = Array.isArray(c) ? c[i] : c;
        return x == null || y == null ? null : f(x, y);
      });
    }
    return f(a, c);
  };
  const map1 = (a, f) => (a == null ? null : Array.isArray(a) ? a.map(x => (x == null ? null : f(x))) : f(a));
  if ('n' in n) return n.n;
  if (n.ref) {
    if (n.group) return n.ids.map(id => (ctV(id) != null && isFinite(ctV(id)) ? ctV(id) : null));
    if (!n.id) return null;
    const v = ctV(n.id);
    return v != null && isFinite(v) ? v : null;
  }
  if (n.v != null) return env.vars[n.v] ?? null;
  if (n.list) return n.list.map(ev).flat();
  if (n.u) {
    const a = ev(n.a);
    return map1(a, x => (n.u === '-' ? -x : x ? 0 : 1));
  }
  if (n.b) {
    if (n.b === '&&' || n.b === '||') {
      const a = ev(n.a),
        c = ev(n.c);
      return map2(a, c, (x, y) => (n.b === '&&' ? (x && y ? 1 : 0) : x || y ? 1 : 0));
    }
    const a = ev(n.a),
      c = ev(n.c);
    return map2(a, c, (x, y) => {
      switch (n.b) {
        case '+': return x + y;
        case '-': return x - y;
        case '*': return x * y;
        case '/':
          if (y === 0) return env.warn(n, 'division by zero'), null;
          return x / y;
        case '%': return y === 0 ? null : x % y;
        case '^': return Math.pow(x, y);
        case '<': return x < y ? 1 : 0;
        case '>': return x > y ? 1 : 0;
        case '<=': return x <= y ? 1 : 0;
        case '>=': return x >= y ? 1 : 0;
        case '=': return Math.abs(x - y) < 1e-9 ? 1 : 0;
        case '<>': return Math.abs(x - y) >= 1e-9 ? 1 : 0;
      }
      return null;
    });
  }
  if (n.f) {
    const F = n.f,
      A = n.args;
    /* time-window functions */
    if (['AVG', 'SD', 'SUM', 'COUNT', 'RATE'].includes(F) || ((F === 'MIN' || F === 'MAX') && n.win)) {
      const sec = A[1].n;
      const x = A[0];
      if (x.ref) return x.group ? x.ids.map(id => ctWin(F, ctHist(id, sec), sec)) : x.id ? ctWin(F, ctHist(x.id, sec), sec) : null;
      // window over an expression: keep its own samples
      const key = 'b' + n.p;
      const buf = (env.st.buf[key] = env.st.buf[key] || []),
        now = CT_AT ? CT_AT.t : Date.now(),
        v = ev(x);
      if (v != null && !Array.isArray(v) && (!buf.length || now - buf[buf.length - 1].t >= 900)) buf.push({ t: now, v });
      while (buf.length && now - buf[0].t > Math.max(sec, 3600) * 1000) buf.shift();
      return ctWin(F, buf.filter(p => now - p.t <= sec * 1000), sec);
    }
    if (F === 'PREV') {
      const x = A[0];
      if (!x.id) return null;
      const h = (VAL[x.id] && VAL[x.id].h) || [];
      return h.length > 1 ? h[h.length - 2].v : null;
    }
    if (F === 'SINCE') {
      const key = 's' + n.p,
        c = ev(A[0]),
        now = Date.now();
      if (c) env.st.since[key] = now;
      const t = env.st.since[key];
      return t ? (now - t) / 1000 : null;
    }
    if (F === 'IF') {
      const c = ev(A[0]);
      if (c == null) return null;
      if (Array.isArray(c)) {
        const a = ev(A[1]),
          b = ev(A[2]);
        return c.map((x, i) => (x == null ? null : x ? (Array.isArray(a) ? a[i] : a) : Array.isArray(b) ? b[i] : b));
      }
      return c ? ev(A[1]) : ev(A[2]);
    }
    const xs = A.map(ev);
    if (CT_FUNCS.group.includes(F)) {
      const g = (Array.isArray(xs[0]) ? xs[0] : [xs[0]]).filter(v => v != null);
      if (F === 'COUNTOF') return g.length;
      if (F === 'COUNTIF') return g.filter(v => v).length;
      if (!g.length) return null;
      if (F === 'AVGOF') return g.reduce((a, b) => a + b, 0) / g.length;
      if (F === 'SUMOF') return g.reduce((a, b) => a + b, 0);
      if (F === 'MINOF') return Math.min(...g);
      if (F === 'MAXOF') return Math.max(...g);
    }
    if (F === 'MIN' || F === 'MAX') {
      const all = xs.flat().filter(v => v != null);
      return all.length ? (F === 'MIN' ? Math.min(...all) : Math.max(...all)) : null;
    }
    if (xs.some(v => v == null)) return null;
    const [a, b, c] = xs;
    const one = f => map1(a, f);
    switch (F) {
      case 'ABS': return one(Math.abs);
      case 'SQRT': return one(x => (x < 0 ? (env.warn(n, 'SQRT of a negative number'), null) : Math.sqrt(x)));
      case 'EXP': return one(Math.exp);
      case 'LN': return one(x => (x <= 0 ? (env.warn(n, `LN of ${fmtN(x, 3)} (0 or negative) — check the inputs, e.g. ΔT ≤ 0`), null) : Math.log(x)));
      case 'LOG10': return one(x => (x <= 0 ? (env.warn(n, 'LOG10 of 0 or a negative number'), null) : Math.log10(x)));
      case 'LOG': return map2(a, b, (x, y) => (x <= 0 || y <= 0 || y === 1 ? (env.warn(n, 'LOG needs positive values and a base other than 1'), null) : Math.log(x) / Math.log(y)));
      case 'POW': return map2(a, b, Math.pow);
      case 'ROUND': return map2(a, b ?? 0, (x, y) => Math.round(x * Math.pow(10, y)) / Math.pow(10, y));
      case 'CLAMP': return map1(a, x => Math.min(Math.max(x, b), c));
      case 'SIGN': return one(Math.sign);
      case 'SIN': return one(Math.sin);
      case 'COS': return one(Math.cos);
      case 'TAN': return one(Math.tan);
      case 'ASIN': return one(Math.asin);
      case 'ACOS': return one(Math.acos);
      case 'ATAN': return one(Math.atan);
      case 'ATAN2': return map2(a, b, Math.atan2);
    }
  }
  return null;
}
/* compile one formula for one instance: { tree, errs[] } (cached by text + equipment + mode) */
const CT_COMP = new Map();
function ctCompile(C, thisB) {
  const key = [C.expr, (C.equip || []).join(','), C.mode, thisB ? thisB.id : '', DOC.blocks.length, Object.keys(REG).length].join('|');
  if (CT_COMP.has(key)) return CT_COMP.get(key);
  let r;
  try {
    const tree = ctParse(C.expr || '');
    const errs = [];
    ctResolve(tree, C, thisB, C.expr || '', errs);
    r = { tree, errs };
  } catch (e) {
    r = { tree: null, errs: [e] };
  }
  if (CT_COMP.size > 200) CT_COMP.clear();
  CT_COMP.set(key, r);
  return r;
}
function ctRun(C, thisB, stKey) {
  const cp = ctCompile(C, thisB);
  if (!cp.tree || cp.errs.length) return { v: null, errs: cp.errs, steps: [], warns: [] };
  const st = (CT_STATE[stKey] = CT_STATE[stKey] || { buf: {}, since: {} });
  const warns = [];
  const env = { vars: {}, st, warn: (n, m) => warns.push(ctErr(m, n.p, (n.e || n.p + 1) - n.p, C.expr)) };
  const steps = [];
  for (const L of cp.tree.lets) {
    const v = ctEval(L.ex, env);
    env.vars[L.name] = v;
    steps.push([L.name, v]);
  }
  let v = ctEval(cp.tree.out, env);
  if (Array.isArray(v)) {
    warns.push(ctErr('the result is a group — wrap it in AVGOF / MAXOF / SUMOF …', cp.tree.out.p, 1, C.expr));
    v = null;
  }
  return { v: v != null && isFinite(v) ? v : null, errs: [], steps, warns };
}

  /* ======== copied from app/studio.html: statistical tests (27h-eng-stats.js) ======== */
const ENG_STAT = {
  sig: { name: 'out of control (±σ)', v: 3, v2: 60 },
  trend: { name: 'trending (rising / falling)', v: 6 },
  roc: { name: 'changing faster than', v: 1, v2: 60 },
  spc: { name: 'control-chart rules (SPC)', v: 1, v2: 300 },
  ewma: { name: 'EWMA drift', v: 0.2, v2: 300 },
  cusum: { name: 'CUSUM shift', v: 5, v2: 300 },
  predict: { name: 'will cross a limit', v: null, v2: 30, v3: 60 },
  rel: { name: 'relationship broken', v: 3, v2: 300 },
  t2: { name: 'multivariate anomaly (T²)', v: null, v2: 300 },
};
Object.assign(ENG_STAT, {
  avgabove: { name: 'average of last N min above', v: null, v2: 15 },
  avgbelow: { name: 'average of last N min below', v: null, v2: 15 },
  maxabove: { name: 'highest in last N min above', v: null, v2: 15 },
  minbelow: { name: 'lowest in last N min below', v: null, v2: 15 },
  delta: { name: 'changed by more than', v: null, v2: 15 },
  count: { name: 'above X more than K times in N min', v: null, v2: 60, v3: 3 },
  stuck: { name: 'not changing for', v: 10 },
  nodata: { name: 'no new data for', v: 10 },
});
const ENG_MAX = 3600;
const ENG_BUF = {}; // 'rule|var' → [{t, v}]
function engBuf(r, k, id, v, now) {
  const key = r.id + '|' + k;
  let b = ENG_BUF[key];
  if (!b) {
    b = ENG_BUF[key] = [];
    const h = id && VAL[id] && VAL[id].h;
    if (h && h.length) h.slice(-300).forEach(p => p && p.v != null && isFinite(p.v) && b.push({ t: p.t, v: +p.v }));
  }
  const last = b[b.length - 1],
    ts = id && VAL[id] && VAL[id].ts;
  const fresh = ts ? b._ts !== ts : true;
  if (v != null && isFinite(v) && fresh && (!last || now - last.t >= 950)) {
    b._ts = ts;
    b.push({ t: now, v });
    if (b.length > ENG_MAX) b.splice(0, b.length - ENG_MAX);
  }
  return b;
}
function engStatTest(c, b, v) {
  if (v == null || !isFinite(v)) return null;
  if (c.op === 'sig') {
    const n = Math.max(10, Math.min(ENG_MAX, +c.v2 || 60)),
      k = +c.v || 3,
      w = b.slice(-n - 1, -1);
    if (w.length < 10) return false; // not enough readings yet
    const m = w.reduce((s, p) => s + p.v, 0) / w.length,
      sd = Math.sqrt(w.reduce((s, p) => s + (p.v - m) ** 2, 0) / (w.length - 1));
    if (!(sd > 0)) return false;
    c._st = { m, sd };
    return Math.abs(v - m) > k * sd;
  }
  if (c.op === 'trend') {
    const n = Math.max(3, Math.min(50, +c.v || 6));
    const s = [];
    for (let i = b.length - 1; i >= 0 && s.length < n; i--) if (!s.length || b[i].v !== s[s.length - 1]) s.push(b[i].v); // readings that changed
    if (s.length < n) return false;
    let up = true,
      dn = true;
    for (let i = 0; i < n - 1; i++) {
      if (!(s[i] > s[i + 1])) up = false;
      if (!(s[i] < s[i + 1])) dn = false;
    }
    c._st = { dir: up ? 'rising' : dn ? 'falling' : '' };
    return up || dn;
  }
  if (c.op === 'roc') {
    const win = Math.max(10, Math.min(3600, +c.v2 || 60)) * 1000,
      now = b.length ? b[b.length - 1].t : Date.now(),
      old = b.find(p => p.t >= now - win);
    if (!old || now - old.t < win * 0.5) return false;
    const rate = ((v - old.v) / (now - old.t)) * 60000;
    c._st = { rate };
    return Math.abs(rate) > Math.abs(+c.v || 0);
  }
  /* over a time window (minutes) */
  const now = Date.now();
  const inWin = m => b.filter(p => now - p.t <= m * 60000);
  if (['avgabove', 'avgbelow', 'maxabove', 'minbelow'].includes(c.op)) {
    if (c.v == null || c.v === '') return (c._st = { wait: 'set the value' }), false;
    const w = inWin(+c.v2 > 0 ? +c.v2 : 15).map(p => p.v);
    if (!w.length) return (c._st = { wait: 'no readings in the window yet' }), false;
    const a = c.op.startsWith('avg') ? w.reduce((x, y) => x + y, 0) / w.length : c.op === 'maxabove' ? Math.max(...w) : Math.min(...w);
    c._st = { agg: a, n: w.length };
    return c.op === 'avgabove' || c.op === 'maxabove' ? a > +c.v : a < +c.v;
  }
  if (c.op === 'delta') {
    if (c.v == null || c.v === '') return (c._st = { wait: 'set the change' }), false;
    const m = +c.v2 > 0 ? +c.v2 : 15,
      old = b.find(p => now - p.t <= m * 60000);
    if (!old || now - old.t < m * 60000 * 0.5) return (c._st = { wait: 'collecting the window' }), false;
    c._st = { d: v - old.v };
    return Math.abs(v - old.v) > Math.abs(+c.v);
  }
  if (c.op === 'count') {
    if (c.v == null || c.v === '') return (c._st = { wait: 'set the value' }), false;
    const w = inWin(+c.v2 > 0 ? +c.v2 : 60);
    let n = 0;
    for (let i = 0; i < w.length; i++) if (w[i].v > +c.v && (i === 0 || w[i - 1].v <= +c.v)) n++; // separate excursions
    c._st = { cnt: n };
    return n > (+c.v3 >= 0 ? +c.v3 : 3);
  }
  if (c.op === 'stuck') {
    const m = +c.v > 0 ? +c.v : 10,
      w = b.filter(p => now - p.t <= m * 60000);
    const span = b.length ? now - b[0].t : 0;
    if (span < m * 60000) return (c._st = { wait: 'watching for ' + m + ' min' }), false;
    const same = w.every(p => p.v === v);
    c._st = { same };
    return same;
  }
  if (c.op === 'spc' || c.op === 'ewma' || c.op === 'cusum') {
    const keep = c.op === 'spc' ? 15 : c.op === 'ewma' ? 50 : 100;
    const n = Math.max(30, Math.min(ENG_MAX, +c.v2 || 300));
    const base = b.slice(-(n + keep), -keep);
    if (base.length < 30) return (c._st = { wait: `learning ${base.length}/30` }), false;
    const { m, sd } = engMS(base.map(p => p.v));
    if (!(sd > 0)) return (c._st = { wait: 'no variation' }), false;
    const xs = b.slice(-keep).map(p => p.v),
      z = xs.map(x => (x - m) / sd);
    if (c.op === 'spc') {
      const hit = engNelson(z, +c.v === 2);
      c._st = { m, sd, rule: hit };
      return !!hit;
    }
    if (c.op === 'ewma') {
      const lam = clamp(+c.v || 0.2, 0.05, 1);
      let e = m;
      xs.forEach(x => (e = lam * x + (1 - lam) * e));
      const lim = 3 * sd * Math.sqrt(lam / (2 - lam));
      c._st = { m, sd, e, lim };
      return Math.abs(e - m) > lim;
    }
    const h = +c.v > 0 ? +c.v : 5;
    let hi = 0,
      lo = 0;
    z.forEach(q => ((hi = Math.max(0, hi + q - 0.5)), (lo = Math.max(0, lo - q - 0.5))));
    c._st = { m, sd, hi, lo };
    return hi > h || lo > h;
  }
  if (c.op === 'predict') {
    const n = Math.max(10, Math.min(ENG_MAX, +c.v3 || 60)),
      w = b.slice(-n);
    if (w.length < 10 || c.v == null || c.v === '') return (c._st = { wait: c.v == null || c.v === '' ? 'set the limit' : `learning ${w.length}/10` }), false;
    const t0 = w[0].t,
      X = w.map(p => (p.t - t0) / 60000),
      Y = w.map(p => p.v);
    const f = engFit(X, Y);
    if (!f) return false;
    const L = +c.v,
      nowX = X[X.length - 1],
      cur = f.a + f.b * nowX;
    const eta = f.b !== 0 ? (L - cur) / f.b : Infinity; // minutes from now
    const already = (f.b > 0 && cur >= L) || (f.b < 0 && cur <= L);
    c._st = { slope: f.b, r2: f.r2, eta: eta > 0 ? eta : null };
    return f.r2 >= 0.5 && !already && eta > 0 && eta <= (+c.v2 > 0 ? +c.v2 : 30);
  }
  return null;
}
/* ---------- maths ---------- */
function engMS(a) {
  const m = a.reduce((s, x) => s + x, 0) / a.length;
  return { m, sd: Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, a.length - 1)) };
}
function engFit(X, Y) {
  const n = X.length,
    mx = X.reduce((s, x) => s + x, 0) / n,
    my = Y.reduce((s, y) => s + y, 0) / n;
  let sxx = 0,
    sxy = 0,
    syy = 0;
  for (let i = 0; i < n; i++) (sxx += (X[i] - mx) ** 2), (sxy += (X[i] - mx) * (Y[i] - my)), (syy += (Y[i] - my) ** 2);
  if (!(sxx > 0)) return null;
  const b = sxy / sxx;
  return { a: my - b * mx, b, r2: syy > 0 ? (sxy * sxy) / (sxx * syy) : 0, r: syy > 0 ? sxy / Math.sqrt(sxx * syy) : 0 };
}
/* Nelson rules on z-scores (oldest first). Western Electric = rules 1, 2 (here 8 in a row as WE), 5, 6. */
function engNelson(z, all) {
  const N = z.length,
    last = k => z.slice(-k);
  const side = a => a.every(q => q > 0) || a.every(q => q < 0);
  if (Math.abs(z[N - 1]) > 3) return '1 · beyond 3σ';
  if (N >= 9 && side(last(9))) return '2 · 9 on one side of the mean';
  if (!all && N >= 8 && side(last(8))) return '2 · 8 on one side of the mean';
  const nOf = (k, need, lim) => {
    const a = last(k);
    return a.filter(q => q > lim).length >= need || a.filter(q => q < -lim).length >= need;
  };
  if (N >= 3 && nOf(3, 2, 2)) return '5 · 2 of 3 beyond 2σ';
  if (N >= 5 && nOf(5, 4, 1)) return '6 · 4 of 5 beyond 1σ';
  if (!all) return '';
  if (N >= 6) {
    const a = last(6);
    let up = true,
      dn = true;
    for (let i = 1; i < 6; i++) (up = up && a[i] > a[i - 1]), (dn = dn && a[i] < a[i - 1]);
    if (up || dn) return '3 · 6 rising or falling';
  }
  if (N >= 14) {
    const a = last(14);
    let alt = true;
    for (let i = 2; i < 14; i++) alt = alt && (a[i] - a[i - 1]) * (a[i - 1] - a[i - 2]) < 0;
    if (alt) return '4 · 14 alternating up and down';
  }
  if (N >= 15 && last(15).every(q => Math.abs(q) < 1)) return '7 · 15 within 1σ (too steady — check the sensor)';
  if (N >= 8 && last(8).every(q => Math.abs(q) > 1)) return '8 · 8 beyond 1σ on both sides';
  return '';
}
/* joint readings of several variables (relationship, T²) */
const ENG_JB = {};
const ENG_ST0 = {};
function engJoint(r, key, ks, V, now) {
  const b = (ENG_JB[r.id + '|' + key] = ENG_JB[r.id + '|' + key] || []);
  const vals = ks.map(k => V[k]);
  if (vals.some(x => x == null || !isFinite(x))) return b;
  const stamp = ks.map(k => (r.vars && r.vars[k] && VAL[r.vars[k]] && VAL[r.vars[k]].ts) || '').join('|');
  const last = b[b.length - 1];
  if ((!stamp.replace(/\|/g, '') || b._ts !== stamp) && (!last || now - last.t >= 950)) {
    b._ts = stamp;
    b.push({ t: now, x: vals });
    if (b.length > ENG_MAX) b.splice(0, b.length - ENG_MAX);
  }
  return b;
}
function engInv(M) {
  const n = M.length,
    A = M.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let k = i + 1; k < n; k++) if (Math.abs(A[k][i]) > Math.abs(A[p][i])) p = k;
    [A[i], A[p]] = [A[p], A[i]];
    const d = A[i][i];
    if (Math.abs(d) < 1e-12) return null;
    for (let j = 0; j < 2 * n; j++) A[i][j] /= d;
    for (let k = 0; k < n; k++)
      if (k !== i) {
        const f = A[k][i];
        for (let j = 0; j < 2 * n; j++) A[k][j] -= f * A[i][j];
      }
  }
  return A.map(row => row.slice(n));
}
const ENG_CHI99 = { 2: 9.21, 3: 11.34, 4: 13.28, 5: 15.09 };
function engJointTest(r, c, V, now) {
  if (c.op === 'rel') {
    const y = c.l,
      x = c.l2;
    if (!x || x === y) return (c._st = { wait: 'choose the other variable' }), false;
    const b = engJoint(r, 'rel:' + y + ':' + x, [x, y], V, now);
    const n = Math.max(30, Math.min(ENG_MAX, +c.v2 || 300)),
      base = b.slice(-(n + 30), -30);
    if (base.length < 30) return (c._st = { wait: `learning ${base.length}/30` }), false;
    const f = engFit(base.map(p => p.x[0]), base.map(p => p.x[1]));
    if (!f || Math.abs(f.r) < 0.3) return (c._st = { wait: `no clear link learned (r = ${f ? f.r.toFixed(2) : '—'})`, r: f && f.r }), false;
    const res = base.map(p => p.x[1] - (f.a + f.b * p.x[0])),
      sd = engMS(res).sd;
    const cur = b.slice(-3),
      z = cur.map(p => (p.x[1] - (f.a + f.b * p.x[0])) / (sd || 1));
    const k = +c.v > 0 ? +c.v : 3;
    c._st = { r: f.r, z: z[z.length - 1], exp: f.a + f.b * V[x] };
    return sd > 0 && z.length === 3 && z.every(q => Math.abs(q) > k); // 3 readings in a row off the learned line
  }
  if (c.op === 't2') {
    const ks = ['A', 'B', 'C', 'D'].filter(k => r.vars && r.vars[k] && REG[r.vars[k]]);
    if (ks.length < 2) return (c._st = { wait: 'needs 2 or more variables (A–D)' }), false;
    const b = engJoint(r, 't2', ks, V, now);
    const n = Math.max(30, Math.min(ENG_MAX, +c.v2 || 300)),
      base = b.slice(-(n + 30), -30),
      p = ks.length;
    if (base.length < Math.max(30, p * 10)) return (c._st = { wait: `learning ${base.length}/${Math.max(30, p * 10)}` }), false;
    const mu = ks.map((_, i) => base.reduce((s, q) => s + q.x[i], 0) / base.length);
    const S = ks.map((_, i) => ks.map((_, j) => base.reduce((s, q) => s + (q.x[i] - mu[i]) * (q.x[j] - mu[j]), 0) / (base.length - 1)));
    S.forEach((row, i) => (row[i] += 1e-9 + Math.abs(row[i]) * 1e-6)); // keep it invertible
    const Si = engInv(S);
    if (!Si) return (c._st = { wait: 'variables move exactly together' }), false;
    const d = ks.map((k, i) => V[k] - mu[i]);
    let t2 = 0;
    for (let i = 0; i < p; i++) for (let j = 0; j < p; j++) t2 += d[i] * Si[i][j] * d[j];
    const lim = +c.v > 0 ? +c.v : ENG_CHI99[p] || 13.28;
    const zs = ks.map((k, i) => Math.abs(d[i]) / Math.sqrt(S[i][i] || 1));
    const top = ks[zs.indexOf(Math.max(...zs))];
    c._st = { t2, lim, top };
    return t2 > lim;
  }
  return null;
}


  /* ---------- calculated tags (DOC.calc): worked out after every read, as ctTick does ---------- */
  const ctDoc = () => (Array.isArray(DOC.calc) ? DOC.calc : [])
  function ctInstances (C) {
    if (C.mode === 'each') return (C.equip || []).map(B).filter(Boolean).map((b) => ({ id: `${b.name}.${C.id}`, b }))
    return [{ id: C.tagId || C.id, b: null }]
  }
  /** the tags a calculated tag reads */
  function ctRefs (C, thisB) {
    const cp = ctCompile(C, thisB)
    const ids = new Set()
    const walk = (n) => {
      if (!n || typeof n !== 'object') return
      if (n.ref) { if (n.id) ids.add(n.id); (n.ids || []).forEach((x) => ids.add(x)); return }
      for (const k of ['a', 'c', 'ex', 'out']) if (n[k]) walk(n[k])
      if (n.args) n.args.forEach(walk)
      if (n.list) n.list.forEach(walk)
    }
    if (cp.tree) { walk(cp.tree.out); cp.tree.lets.forEach((l) => walk(l.ex)) }
    return ids
  }

  /** The newest readings. values: { id: { v, at } }; errors: { id: message } (failed reads keep their alerts). */
  function setValues (values = {}, errors = {}, now = Date.now()) {
    UNKNOWN.clear()
    for (const id of Object.keys(REG)) {
      if (REG[id] && REG[id].calc) continue
      const x = values[id]
      if (x && typeof x === 'object') push(id, toNum(x.v), toTs(x.at), now)
      else if (errors[id]) UNKNOWN.add(id)
      else push(id, null, null, now) // not linked to the plant database: no value, no alert (the demo values stay in the browser)
    }
    for (let pass = 0; pass < 2; pass++) { // twice: a calculated tag may read another one
      for (const C of ctDoc()) {
        for (const I of ctInstances(C)) {
          const refs = ctRefs(C, I.b)
          if ([...refs].some((id) => UNKNOWN.has(id))) { UNKNOWN.add(I.id); continue }
          const r = ctRun(C, I.b, I.id)
          if (pass === 1) push(I.id, r.v, now, now)
          else if (VAL[I.id]) VAL[I.id].v = r.v
          else push(I.id, r.v, now, now)
        }
      }
    }
  }

  /* ---------- tag limits (tagSev, alValid, alBand: 01-core.js) ---------- */
  function alBand (t, sp) {
    if (!t || !t.alSp || t.alTol == null || !REG[t.alSp]) return null
    const v = sp !== undefined ? sp : val(t.alSp)
    return v == null || !(v > 0) ? null : { sp: v, tol: t.alTol }
  }
  const alValid = (t, v) => v == null || !t || ((t.alVmin == null || v >= t.alVmin) && (t.alVmax == null || v <= t.alVmax))
  function tagSev (id, v = val(id)) {
    const t = REG[id]
    if (!t || v == null) return 0
    if (!alValid(t, v)) return 0
    if ((t.hh != null && v >= t.hh) || (t.ll != null && v <= t.ll)) return 3
    const bd = alBand(t)
    if (bd) {
      const dv = Math.abs(v - bd.sp)
      return dv > bd.tol ? 2 : dv > bd.tol * 0.75 ? 1 : 0
    }
    if ((t.hi != null && v >= t.hi) || (t.lo != null && v <= t.lo)) return 2
    if ((t.hi != null && v >= t.typ + (t.hi - t.typ) * 0.75) || (t.lo != null && v <= t.typ - (t.typ - t.lo) * 0.75)) return 1
    return 0
  }
  function tagOwner (id) {
    for (const b of DOC.blocks) if (b.tags.some((t) => t.id === id)) return { b }
    for (const s of DOC.streams) if (s.tag === id) return { s }
    return null
  }

  /* ---------- equipment running (effRun, simplified: out of service, a Critical alarm, or its machine stopped) ---------- */
  function effRun (b, depth = 0) {
    if (!b || b.props.oos) return false
    for (const a of CUR.values()) if (a.blk === b.id && a.sev >= 3 && !a.key.startsWith('eng:')) return false
    if (depth > 4) return true
    if (b.props.partOf) {
      const pm = B(b.props.partOf)
      if (pm && !effRun(pm, depth + 1)) return false
    }
    return true
  }
  const isRun = (b) => b && !b.props.oos

  /* ---------- calculated field alerts (27g-eng-alerts.js + 27h statistics + 27zb "alert on") ---------- */
  const ENG_VARS = ['A', 'B', 'C', 'D']
  const ENG_ST = {} // rule id → { since }
  const engRules = () => (DOC.eng && Array.isArray(DOC.eng.rules) ? DOC.eng.rules : [])
  function engExprOk (x) {
    return /^[ABCD0-9+\-*/(). ]*$/.test(String(x || '').replace(/abs\(/g, '('))
  }
  function engCalc (r, V) {
    if (!r.calc || !r.calc.expr || !engExprOk(r.calc.expr)) return null
    const cp = adCompile(r.calc.expr)
    if (!cp || cp.err) return null
    const v = adEval(cp.tree, { vals: { A: V.A, B: V.B, C: V.C, D: V.D }, key: 'eng:' + r.id })
    return v != null && isFinite(v) ? v : null
  }
  function engEval0 (r) {
    const V = {}
    const now = Date.now()
    ENG_VARS.forEach((k) => {
      const id = r.vars && r.vars[k]
      V[k] = id && REG[id] ? val(id) : null
    })
    V.X = engCalc(r, V)
    const test = (c) => {
      const v = V[c.l]
      if (c.op === 'rel' || c.op === 't2') return engJointTest(r, c, V, now)
      if (c.op === 'nodata') {
        const id = c.l !== 'X' && r.vars && r.vars[c.l]
        const ts = id && VAL[id] && VAL[id].ts
        const st = (ENG_ST0[r.id + '|' + c.l] = ENG_ST0[r.id + '|' + c.l] || { since: now, v: undefined })
        if (v !== st.v || (ts && ts !== st.ts)) (st.v = v), (st.ts = ts), (st.since = ts || now)
        const age = (now - st.since) / 60000
        c._st = { age }
        return age > (+c.v > 0 ? +c.v : 10)
      }
      if (c.op === 'in') return v == null || !isFinite(v) ? null : v >= +c.v && v <= +c.v2
      if (c.op === '!=') return v == null || !isFinite(v) ? null : Math.abs(v - +c.v) >= 1e-9
      if (ENG_STAT[c.op]) return engStatTest(c, engBuf(r, c.l, c.l === 'X' ? null : r.vars && r.vars[c.l], v, now), v)
      if (v == null || !isFinite(v)) return null
      const t = +c.v
      return c.op === '<' ? v < t : c.op === '<=' ? v <= t : c.op === '>' ? v > t : c.op === '>=' ? v >= t : c.op === '=' ? Math.abs(v - t) < 1e-9 : c.op === 'out' ? v < t || v > +c.v2 : null
    }
    const rs = (r.conds || []).map(test)
    let ok = rs.length ? (r.join === 'or' ? rs.some((x) => x === true) : rs.every((x) => x === true)) : false
    const b = r.equip && B(r.equip)
    const running = !b || effRun(b)
    if (r.runOnly && !running) ok = false
    return { V, ok, running, missing: rs.some((x) => x === null) }
  }
  const ebBasis = (r) => r.basis || 'cond'
  const ebValue = (r, V) => (r.calc && r.calc.expr ? V.X : V.A)
  function engEval (r) {
    const ev = engEval0(r)
    const b = ebBasis(r)
    if (b === 'cond') return (r._sevNow = null), ev
    const v = ebValue(r, ev.V)
    const now = Date.now()
    const L = r.lim || {}
    let ok = false
    let sev = r.sev || 2
    if (v == null || !isFinite(v)) return Object.assign(ev, { ok: false, missing: true })
    const buf = engBuf(r, 'basis', null, v, now)
    if (b === 'lim') {
      const n = (k) => (L[k] != null && L[k] !== '' ? +L[k] : null)
      if ((n('ll') != null && v < n('ll')) || (n('hh') != null && v > n('hh'))) (ok = true), (sev = 3)
      else if ((n('lo') != null && v < n('lo')) || (n('hi') != null && v > n('hi'))) (ok = true), (sev = 2)
    } else if (b === 'spc') ok = engStatTest((r._ebc = r._ebc && r._ebc.op === 'spc' ? r._ebc : { op: 'spc', v: 1, v2: 300 }), buf, v) === true
    else if (b === 'drift') ok = engStatTest((r._ebc = r._ebc && r._ebc.op === 'ewma' ? r._ebc : { op: 'ewma', v: 0.2, v2: 300 }), buf, v) === true
    else if (b === 'fc') {
      for (const k of ['hi', 'lo']) {
        if (L[k] == null || L[k] === '') continue
        const c = (r['_fc' + k] = r['_fc' + k] || { op: 'predict', v2: 30, v3: 60 })
        c.v = +L[k]
        if (engStatTest(c, buf, v) === true) ok = true
      }
    } else if (b === 'stuck') {
      const s = (r._st0 = r._st0 && r._st0.v === v ? r._st0 : { v, since: now })
      ok = now - s.since > 15 * 60000
    }
    if (r.runOnly && !ev.running) ok = false
    r._sevNow = ok ? sev : null
    return Object.assign(ev, { ok, missing: false })
  }
  function engVarName (r, k) {
    if (k === 'X') return (r.calc && r.calc.name) || 'Calculation'
    const t = r.vars && r.vars[k] && REG[r.vars[k]]
    return t ? String(t.short || t.desc || k).replace(/^ƒx\s*/, '') : k
  }
  function engCondText (r) {
    const run = r.runOnly ? ' (while running)' : ''
    const b = ebBasis(r)
    if (b !== 'cond') {
      const n = r.calc && r.calc.expr ? (r.calc && r.calc.name) || 'Calculation' : engVarName(r, 'A')
      const L = r.lim || {}
      const f = (x) => (x == null || x === '' ? '—' : x)
      if (b === 'lim') return `${n} outside ${f(L.lo)} – ${f(L.hi)} (critical ${f(L.ll)} – ${f(L.hh)})${run}`
      if (b === 'spc') return `${n} breaks a Nelson rule${run}`
      if (b === 'drift') return `${n} drifting from its normal level${run}`
      if (b === 'fc') return `${n} will reach ${f(L.lo)} or ${f(L.hi)} within 30 min${run}`
      return `${n} not changing for 15 min${run}`
    }
    const nm = (k) => (k === 'X' ? (r.calc && r.calc.name) || 'Calc' : (r.vars && r.vars[k] && REG[r.vars[k]] && (REG[r.vars[k]].short || REG[r.vars[k]].desc)) || k)
    const one = (c) =>
      c.op === 'sig' ? `${nm(c.l)} outside mean ± ${c.v || 3}σ of last ${c.v2 || 60} readings`
        : c.op === 'trend' ? `${nm(c.l)} ${(c._st && c._st.dir) || 'rising/falling'} ${c.v || 6} readings in a row`
          : c.op === 'roc' ? `${nm(c.l)} changing faster than ${c.v} per min (over ${c.v2 || 60} s)`
            : c.op === 'spc' ? `${nm(c.l)} breaks a control-chart rule${c._st && c._st.rule ? ' (' + c._st.rule + ')' : ''} — ${+c.v === 2 ? 'Nelson 1–8' : 'Western Electric'}`
              : c.op === 'ewma' ? `${nm(c.l)} EWMA (λ ${c.v || 0.2}) outside its limits`
                : c.op === 'cusum' ? `${nm(c.l)} CUSUM shift beyond ${c.v || 5}σ`
                  : c.op === 'predict' ? `${nm(c.l)} will reach ${c.v} within ${c.v2 || 30} min${c._st && c._st.eta ? ' (in ~' + Math.round(c._st.eta) + ' min)' : ''}`
                    : c.op === 'rel' ? `${nm(c.l)} no longer follows ${nm(c.l2)}`
                      : c.op === 't2' ? `unusual combination of A–D (T²)${c._st && c._st.top ? ' — mostly ' + nm(c._st.top) : ''}`
                        : c.op === 'avgabove' || c.op === 'avgbelow' ? `${nm(c.l)} average of last ${c.v2 || 15} min ${c.op === 'avgabove' ? 'above' : 'below'} ${c.v}`
                          : c.op === 'maxabove' ? `${nm(c.l)} highest in last ${c.v2 || 15} min above ${c.v}`
                            : c.op === 'minbelow' ? `${nm(c.l)} lowest in last ${c.v2 || 15} min below ${c.v}`
                              : c.op === 'delta' ? `${nm(c.l)} changed by more than ${c.v} in ${c.v2 || 15} min`
                                : c.op === 'count' ? `${nm(c.l)} above ${c.v} more than ${c.v3 ?? 3} times in ${c.v2 || 60} min`
                                  : c.op === 'stuck' ? `${nm(c.l)} not changing for ${c.v || 10} min`
                                    : c.op === 'nodata' ? `${nm(c.l)} no new data for ${c.v || 10} min`
                                      : c.op === 'in' ? `${nm(c.l)} between ${c.v}–${c.v2}`
                                        : `${nm(c.l)} ${c.op === 'out' ? `outside ${c.v}–${c.v2}` : c.op === '!=' ? '≠ ' + c.v : c.op + ' ' + c.v}`
    return (r.conds || []).map(one).join(r.join === 'or' ? ' OR ' : ' AND ') + run + (r.dur ? ` for ${r.dur >= 60 ? r.dur / 60 + ' min' : r.dur + ' s'}` : '')
  }
  function engFmt (r, k, V) {
    if (k === 'X') return V.X == null ? '—' : `${fmtN(V.X, r.calc && r.calc.d != null ? r.calc.d : 1)}${r.calc && r.calc.unit ? ' ' + r.calc.unit : ''}`
    const id = r.vars && r.vars[k]
    const t = id && REG[id]
    return !t || V[k] == null ? '—' : `${fmtN(V[k], t.d)}${t.unit ? ' ' + t.unit : ''}`
  }
  const engMsg = (r, tpl, V) => String(tpl || '').replace(/\{([ABCDX])\}/g, (m, k) => engFmt(r, k, V))

  /* ---------- the check: evalAlerts + engTick, as a snapshot ---------- */
  const RULE_SINCE = {}
  function check (now = Date.now()) {
    const out = new Map()
    const unknown = new Set()
    const seen = new Set()
    const raise = (key, sev, info) => { if (sev > 0) out.set(key, Object.assign({ key, sev }, info)) }
    DOC.blocks.forEach((b) => {
      if (b.props.oos) return
      b.tags.forEach((bt) => {
        const t = REG[bt.id]
        if (!t) return
        const k = 'lim:' + t.id
        if (seen.has(k)) return
        seen.add(k)
        if (UNKNOWN.has(t.id)) { unknown.add(k); return }
        const v = val(t.id)
        const s = tagSev(t.id)
        const pres = t.role === 'bent' || t.role === 'coal'
        const hi = v > t.typ
        const lim = s >= 3 ? (hi ? t.hh : t.ll) : s === 2 ? (hi ? t.hi : t.lo) : null
        const msg = s === 1
          ? `${t.desc} approaching ${hi ? 'high' : 'low'} limit`
          : pres
            ? `${t.desc} ${fmtN(((v - t.typ) / t.typ) * 100, 1)}% vs prescription (${b.props.group})`
            : `${t.desc} ${hi ? 'high' : 'low'} — limit ${fmtN(lim, t.d)} ${t.unit}`
        if (!alValid(t, v)) {
          raise(k, 1, { kind: 'limit', tagId: t.id, blk: b.id, where: b.name, msg: `${t.desc}: not measuring (${fmtN(v, t.d)} ${t.unit || ''})`.trim(), val: v })
          return
        }
        const bd = s === 2 ? alBand(t) : null
        raise(k, s, { kind: 'limit', tagId: t.id, blk: b.id, where: b.name, msg: bd ? `${t.desc} ${v > bd.sp ? 'high' : 'low'} — set point ${fmtN(bd.sp, t.d)} ± ${bd.tol} ${t.unit || ''}`.trim() : msg, val: v })
      })
      b.rules.forEach((r) => {
        const t = REG[r.tag]
        if (!t) return
        const k = 'rule:' + r.id
        seen.add(k)
        if (UNKNOWN.has(r.tag)) { unknown.add(k); return }
        const v = val(r.tag)
        const c = v != null && (r.op === '>' ? v > +r.val : v < +r.val)
        RULE_SINCE[r.id] = c ? (RULE_SINCE[r.id] ?? now) : null
        const held = c && (now - RULE_SINCE[r.id]) / 1000 >= (+r.delay || 0) // the Studio counts r.delay in one-second checks
        raise(k, held ? +r.sev || 2 : 0, { kind: 'limit', tagId: r.tag, blk: b.id, where: b.name, msg: r.msg || `${t.desc} ${r.op} ${r.val} ${t.unit}`, val: v })
      })
    })
    DOC.streams.forEach((s) => {
      if (!s.tag || !REG[s.tag]) return
      const k = 'lim:' + s.tag
      if (seen.has(k)) return
      seen.add(k)
      if (UNKNOWN.has(s.tag)) { unknown.add(k); return }
      const t = REG[s.tag]
      const v = val(s.tag)
      raise(k, tagSev(s.tag), { kind: 'limit', tagId: s.tag, str: s.id, where: s.name, msg: `${t.desc} ${v > t.typ ? 'high' : 'low'}`, val: v })
    })
    CUR = out // equipment with a Critical alarm is not running (calculated field alerts "while running")
    for (const r of engRules()) {
      const k = 'eng:' + r.id
      const st = (ENG_ST[r.id] = ENG_ST[r.id] || { since: null })
      if (!r.on) { st.since = null; continue }
      if (ENG_VARS.some((x) => r.vars && r.vars[x] && UNKNOWN.has(r.vars[x]))) { unknown.add(k); continue }
      const ev = engEval(r)
      if (!ev.ok) { st.since = null; continue }
      if (st.since == null) st.since = now
      if (now - st.since < (+r.dur || 0) * 1000) continue
      const sev = ebBasis(r) === 'lim' && r._sevNow ? r._sevNow : +r.sev || 2
      const eq = B(r.equip)
      out.set(k, { key: k, sev, kind: 'eng', rule: r.id, blk: r.equip || null, where: (eq && eq.name) || 'Plant', name: r.name, msg: `${r.name} — ${engCondText(r)}`, val: ev.V.X != null ? ev.V.X : ev.V.A, vals: ev.V, since: st.since })
    }
    CUR = out
    return { alerts: out, unknown }
  }

  /* ---------- routing: who gets the e-mail (27y-alert-routing.js, 27z-alert-setup.js) ---------- */
  const RT_CATS = { quality: 'Quality', equipment: 'Equipment', process: 'Process' }
  const RT_KINDS = { limit: 'Limit alarm', eng: 'Calculated field alert', ticket: 'Ticket', external: 'Alert from another system' }
  function rtDoc () {
    const R = DOC.route && typeof DOC.route === 'object' ? DOC.route : {}
    return {
      rules: Array.isArray(R.rules) ? R.rules : [],
      zoneOff: R.zoneOff || {},
      cat: R.cat || {},
      mute: R.mute || {},
      repeat: R.repeat || {},
      set: Object.assign({ repeatMin: 30, cleared: false }, R.set || {})
    }
  }
  function rtTeams () {
    const T = DOC.eng && Array.isArray(DOC.eng.teams) ? DOC.eng.teams : []
    return T.map((t, i) => Object.assign({}, t, {
      id: t.id || 'tm' + i,
      on: t.on == null ? true : t.on,
      recips: Array.isArray(t.recips) ? t.recips : t.email ? String(t.email).split(/[,;\s]+/).filter(Boolean).map((e) => ({ name: '', email: e, on: true })) : []
    }))
  }
  const rtEmailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(e || '').trim())
  const rtTeamEmails = (t) => (t && t.on !== false ? (t.recips || []).filter((r) => r.on !== false && rtEmailOk(r.email)).map((r) => r.email.trim().toLowerCase()) : [])
  const rtTeamByName = (n) => rtTeams().find((t) => t.name === n || t.id === n)

  function dims (b) {
    const s = SIZES[b.type] || [80, 60]
    const w = b.w || s[0]
    const h = b.h || s[1]
    const r = (((b.rot || 0) % 360) + 360) % 360
    const sc = b.sc || 1
    return { W: (r % 180 ? h : w) * sc, H: (r % 180 ? w : h) * sc }
  }
  const afName = (z) => String((z && z.props && z.props.text) || (z && z.name) || 'Area').trim()
  const afZones = () => DOC.blocks.filter((b) => b.type === 'areaBox')
  const NOT_EQUIP = ['areaBox', 'junction', 'label', 'title', 'clock', 'legend', 'notice', 'note', 'textBox']
  function afMembers (z) {
    const d = dims(z)
    return DOC.blocks.filter((b) => {
      if (b === z || NOT_EQUIP.includes(b.type)) return false
      const e = dims(b)
      const cx = b.x + e.W / 2
      const cy = b.y + e.H / 2
      return cx >= z.x && cx <= z.x + d.W && cy >= z.y && cy <= z.y + d.H
    })
  }
  const rtZoneOf = (b) => (b ? afZones().find((z) => afMembers(z).includes(b)) || null : null)
  function rtCatOf (tagId) {
    const R = rtDoc()
    if (tagId && R.cat[tagId]) return R.cat[tagId]
    const t = tagId && REG[tagId]
    if (!t) return 'process'
    const s = `${t.id} ${t.desc || ''} ${t.short || ''} ${t.unit || ''}`.toLowerCase()
    if (t.lab || /moist|compact|gcs|green comp|perm|active clay|\bac\b|loi|vcm|bentonite|strength|afs|spall|inoculant|chemistry|carbon|silicon/.test(s)) return 'quality'
    if (/current|\bamps?\b|power|\bkw\b|motor|fault|trip|vibr|bearing|overload|inverter|lube|oil|hydraul|running|stopped|lamp|door/.test(s) || tagIsText(t)) return 'equipment'
    return 'process'
  }
  function rtInfo (a) {
    const key = a.key
    let kind = key.startsWith('eng:') ? 'eng' : key.startsWith('ext:') ? 'external' : 'limit'
    let b = a.blk ? B(a.blk) : null
    let tagId = a.tagId || null
    let name = ''
    if (kind === 'eng') {
      const r = engRules().find((x) => 'eng:' + x.id === key)
      if (r) {
        b = B(r.equip) || b
        name = r.name
        tagId = (r.vars && (r.vars.A || r.vars.B)) || null
      }
    } else if (key.startsWith('lim:')) {
      tagId = tagId || key.slice(4)
      if (!b) b = (tagOwner(tagId) || {}).b || null
      name = REG[tagId] ? REG[tagId].short || REG[tagId].desc || tagId : tagId
    } else if (kind === 'external') {
      if (!b && a.where) b = DOC.blocks.find((x) => x.name === a.where) || null
      name = a.name || a.msg || key.slice(4)
    }
    if (!name) name = a.name || (tagId && REG[tagId] ? REG[tagId].short || REG[tagId].desc || tagId : '') || a.msg || key
    const z = rtZoneOf(b)
    return { key, kind, b, tagId, cat: kind === 'eng' && !tagId ? 'process' : rtCatOf(tagId), zone: z, zoneId: z ? z.id : null, name, sev: a.sev || 0 }
  }
  function rtMatch (info, sev) {
    const R = rtDoc()
    const ok = (r) => r.on !== false && (!r.zone || r.zone === info.zoneId) && (!r.kind || r.kind === info.kind) && (+r.sev || 1) <= (sev ?? info.sev) && (!r.cat || r.cat === info.cat)
    const specific = R.rules.filter((r) => r.alert && r.alert === info.key && r.on !== false && (+r.sev || 1) <= (sev ?? info.sev))
    const rules = specific.length ? specific : R.rules.filter((r) => !r.alert && ok(r))
    const teams = [...new Set(rules.flatMap((r) => r.teams || []))].map(rtTeamByName).filter(Boolean)
    const emails = [...new Set(teams.flatMap(rtTeamEmails))]
    const muted = (info.zoneId && R.zoneOff[info.zoneId]) || R.mute[info.key]
    return { teams, emails: muted ? [] : emails, muted: !!muted }
  }
  const repeatMin = (key) => { const R = rtDoc(); const own = +R.repeat[key]; return own > 0 ? own : +R.set.repeatMin || 30 }
  /** plant rule (Studio M2): tags e-mail only when Critical (outside LL / HH); calculated field alerts whenever they fire */
  const emailWorthy = (a) => !!a && a.sev > 0 && (a.key.startsWith('eng:') || a.key.startsWith('ext:') ? true : a.sev >= 3)
  function whyLines (a, info) {
    if (a.key.startsWith('eng:')) {
      const r = engRules().find((x) => 'eng:' + x.id === a.key)
      if (!r) return ['Value     : —']
      const vals = ENG_VARS.filter((k) => r.vars && r.vars[k] && REG[r.vars[k]]).map((k) => `${REG[r.vars[k]].short || REG[r.vars[k]].desc || r.vars[k]} ${tagTxt(r.vars[k])}`)
      const L = [`Values    : ${vals.join(' · ') || '—'}`, `Condition : ${engCondText(r)}`]
      if (r.cause) L.push(`Cause     : ${r.cause}`)
      if (r.action) L.push(`Action    : ${r.action}`)
      return L
    }
    if (a.key.startsWith('ext:')) return a.val != null ? [`Value     : ${fmtN(a.val, 2)}`] : []
    const id = info.tagId
    const t = id && REG[id]
    if (!t) return ['Value     : —']
    const v = val(id)
    const lim = (hiK, loK) => (v != null && t[hiK] != null && v >= t[hiK] ? `above the limit (${t[hiK]}${t.unit ? ' ' + t.unit : ''})` : v != null && t[loK] != null && v <= t[loK] ? `below the limit (${t[loK]}${t.unit ? ' ' + t.unit : ''})` : '')
    const why = a.sev >= 3 ? lim('hh', 'll') || lim('hi', 'lo') : lim('hi', 'lo')
    return [`Value     : ${tagTxt(id)}${why ? ' — ' + why : ''}`]
  }
  /**
   * The e-mail for an alert ('start', 'worse' or 'clear'), one for all its recipients, or null when nobody is to be told.
   * A calculated field alert also goes to the teams named on the alert itself (with e-mail ticked), with their message.
   */
  function mail (a, what = 'start') {
    if (what !== 'clear' && !emailWorthy(a)) return null
    if (what === 'clear' && !rtDoc().set.cleared) return null
    const info = rtInfo(a)
    const m = rtMatch(info, a.sev)
    const to = new Set(m.emails)
    const teamNames = m.teams.map((t) => t.name)
    const notes = []
    if (a.key.startsWith('eng:') && what === 'start' && !m.muted) {
      const r = engRules().find((x) => 'eng:' + x.id === a.key)
      for (const tm of (r && r.teams) || []) {
        if (!(tm.ch || []).includes('email')) continue
        const emails = rtTeamEmails(rtTeamByName(tm.team))
        if (!emails.length) continue
        emails.forEach((e) => to.add(e))
        if (!teamNames.includes(tm.team)) teamNames.push(tm.team)
        if (tm.msg) notes.push(`Message   : ${engMsg(r, tm.msg, a.vals || {})} (${tm.team})`)
      }
    }
    if (!to.size) return null
    const sevN = SEVN[a.sev] || ''
    const zoneN = info.zone ? afName(info.zone) : ''
    const where = [zoneN, info.b ? info.b.name : a.where || ''].filter(Boolean).join(' · ')
    const zoneOnly = zoneN || where
    const name = info.name || a.msg || a.key
    const subject = (what === 'clear' ? `[Back to normal] ${name}` : `[${sevN}] ${name}`) + (zoneOnly ? ` — ${zoneOnly}` : '')
    const L = [
      subject,
      '',
      `Alert     : ${a.msg || name}`,
      `Where     : ${where || '—'}`,
      `Type      : ${RT_KINDS[info.kind] || info.kind} · ${RT_CATS[info.cat] || info.cat}`,
      `Severity  : ${sevN}`,
      ...whyLines(a, info),
      ...notes,
      `Time      : ${new Date().toLocaleString('en-GB')}`,
      `Sent to   : ${teamNames.join(', ')}`
    ]
    return { to: [...to], subject: subject.slice(0, 300), text: L.join('\n'), teams: teamNames, zone: zoneN || null }
  }
  /** Where an alert belongs, for the alert list (zone name, equipment name). */
  function placeOf (a) {
    const info = rtInfo(a)
    return { zone: info.zone ? afName(info.zone) : null, equipment: info.b ? info.b.name : a.where || null, name: info.name }
  }

  return { setValues, check, mail, placeOf, repeatMin, emailWorthy, tagCount: () => Object.keys(REG).length }
}
