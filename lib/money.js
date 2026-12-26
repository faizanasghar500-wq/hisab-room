// Hisab Room money helpers. All arithmetic is in integer paisa (1 PKR = 100 paisa).
// Works in the browser (window.HRMoney) and in Node (module.exports) so it can be tested.
(function (root) {
  "use strict";
  var MAX_PAISA_DEFAULT = 10000000 * 100; // PKR 10,000,000 per entry (configurable)

  // Parse "160+50", "1,000", "1,000.50 + 20", "100-30", "2*50", "(10+5)*2" into integer paisa.
  // Returns {ok:true, paisa:n} or {ok:false, code:"..."}. Never throws, never returns NaN.
  function parseAmount(input, opts) {
    var max = (opts && opts.maxPaisa) || MAX_PAISA_DEFAULT;
    if (input == null) return fail("empty");
    var s = String(input).trim();
    if (!s) return fail("empty");
    // Normalise Urdu/Arabic-Indic and Devanagari digits and the Arabic decimal/thousand marks.
    s = s.replace(/[\u0660-\u0669]/g, function (c) { return c.charCodeAt(0) - 0x660; })
         .replace(/[\u06F0-\u06F9]/g, function (c) { return c.charCodeAt(0) - 0x6F0; })
         .replace(/[\u0966-\u096F]/g, function (c) { return c.charCodeAt(0) - 0x966; })
         .replace(/\u066B/g, ".").replace(/\u066C/g, ",").replace(/[\u00D7]/g, "*").replace(/\u2212/g, "-");
    if (/[0-9.,]\s+[0-9.,]/.test(s)) return fail("space"); // "160 50" is ambiguous: refuse, never guess
    s = s.replace(/\s+/g, "");
    if (!/^[0-9.,+\-*()]+$/.test(s)) return fail("badchar");
    // Thousands separators: only allowed as proper groups (1,000 / 12,345,678.50), never loose commas.
    var bad = false;
    s = s.replace(/[0-9][0-9,]*(?:\.[0-9]*)?/g, function (tok) {
      var ip = tok.split(".")[0];
      if (ip.indexOf(",") >= 0 && !/^[0-9]{1,3}(,[0-9]{3})+$/.test(ip)) bad = true;
      return tok.replace(/,/g, "");
    });
    if (bad || s.indexOf(",") >= 0) return fail("badcomma");
    // Work in integer paisa: every literal becomes an integer number of paisa (exact decimal parse).
    var pos = 0, err = null, depth = 0;
    function lit() {
      var m = /^([0-9]+)(?:\.([0-9]*))?/.exec(s.slice(pos));
      if (!m) { err = err || "syntax"; return 0; }
      var frac = m[2] || "";
      if (frac.length > 2) { err = err || "precision"; return 0; }
      if (m[0].indexOf(".") >= 0 && !frac && /^[0-9]+\.$/.test(m[0])) { err = err || "syntax"; return 0; }
      pos += m[0].length;
      return +m[1] * 100 + +((frac + "00").slice(0, 2));
    }
    function atom() {
      if (s[pos] === "(") {
        pos++; depth++;
        if (depth > 5) { err = err || "syntax"; return 0; }
        var v = expr(); if (s[pos] !== ")") { err = err || "syntax"; return 0; } pos++; depth--; return v;
      }
      return lit();
    }
    // multiplication/division factor is a plain count, not money: "2*50" = 2 x 50.00 -> we keep paisa x count.
    function term() {
      var v = atom();
      while (!err && s[pos] === "*") {
        pos++;
        var save = pos, f = atom();
        // right side is a multiplier: convert paisa back to a number (must be a whole or 2-dp number)
        v = Math.round(v * f / 100);
        if (!isFinite(v) || Math.abs(v) > Number.MAX_SAFE_INTEGER) { err = err || "range"; return 0; }
        void save;
      }
      return v;
    }
    function expr() {
      var v = term();
      while (!err && (s[pos] === "+" || s[pos] === "-")) {
        var op = s[pos++], r = term();
        v = op === "+" ? v + r : v - r;
      }
      return v;
    }
    var total = expr();
    if (err) return fail(err);
    if (pos !== s.length) return fail("syntax");
    if (!isFinite(total) || Math.abs(total) > Number.MAX_SAFE_INTEGER) return fail("range");
    if (total <= 0) return fail(total < 0 ? "negative" : "zero");
    if (total > max) return fail("toobig");
    return { ok: true, paisa: total };
    function fail(code) { return { ok: false, code: code }; }
  }

  // Split `paisa` among `n` people so the shares add up EXACTLY. Remainder paisa go one each to the
  // first `r` people in the given (already sorted) order. Returns an array of n integers.
  function splitEqual(paisa, n) {
    if (!Number.isInteger(paisa) || paisa < 0) throw new Error("splitEqual: paisa must be a non-negative integer");
    if (!Number.isInteger(n) || n < 1) throw new Error("splitEqual: n must be a positive integer");
    var base = Math.floor(paisa / n), r = paisa - base * n, out = [];
    for (var i = 0; i < n; i++) out.push(base + (i < r ? 1 : 0));
    return out;
  }

  // Convert stored amounts (older records hold PKR as a float, e.g. 160.5) to integer paisa safely.
  function toPaisa(pkr) { return Math.round(Number(pkr) * 100); }
  function fromPaisa(p) { return p / 100; }

  // Balances of a room, in paisa. An expense is shared by the people listed in `for`, or else by
  // everyone who lived in the room on that date. A payment (type "pay") moves money from `by` to `to`.
  // opts: {from, to} limits the dates, {opening} holds balances carried over from a closed account.
  // Returns {rows: [{m: member, paid, sh: share, v: balance}], tot, cats}. v > 0 gets money, v < 0 owes.
  function balances(members, expenses, opts) {
    var o = opts || {}, opening = (!o.from && !o.to && o.opening) || {}, byId = Object.create(null), total = 0, cats = {};
    var rows = members.map(function (m) {
      return (byId[m.id] = { m: m, paid: 0, sh: 0, v: opening[m.id] || 0 });
    });
    expenses.forEach(function (e) {
      var amount = toPaisa(e.amt), payer = byId[e.by];
      if (e.del || !payer || !Number.isSafeInteger(amount) || amount <= 0) return;
      if ((o.from && e.date < o.from) || (o.to && e.date > o.to)) return;
      if (e.type === "pay") {
        if (byId[e.to]) { payer.v += amount; byId[e.to].v -= amount; }
        return;
      }
      var sharing = rows.filter(function (r) {
        return e.for ? e.for.indexOf(r.m.id) >= 0 : r.m.join <= e.date && (!r.m.leave || e.date <= r.m.leave);
      }).sort(function (a, b) { return a.m.id < b.m.id ? -1 : 1; });
      if (!sharing.length) return;
      total += amount; payer.paid += amount; payer.v += amount;
      cats[e.cat || "other"] = (cats[e.cat || "other"] || 0) + amount;
      splitEqual(amount, sharing.length).forEach(function (part, i) { sharing[i].sh += part; sharing[i].v -= part; });
    });
    return { rows: rows, tot: total, cats: cats };
  }

  // Who pays whom. `people` is a list of {n: name, id, v: balance in paisa}. The biggest debt goes to the
  // biggest credit first, so there are always fewer payments than people. Returns [{from, to, fid, tid, v}].
  function settle(people) {
    var bySize = function (a, b) { return b.v - a.v; }, payments = [], c = 0, d = 0;
    var credits = people.filter(function (x) { return x.v > 0; }).map(function (x) { return { n: x.n, id: x.id, v: x.v }; }).sort(bySize);
    var debts = people.filter(function (x) { return x.v < 0; }).map(function (x) { return { n: x.n, id: x.id, v: -x.v }; }).sort(bySize);
    while (c < credits.length && d < debts.length) {
      var v = Math.min(credits[c].v, debts[d].v);
      payments.push({ from: debts[d].n, to: credits[c].n, fid: debts[d].id, tid: credits[c].id, v: v });
      credits[c].v -= v; debts[d].v -= v;
      if (!credits[c].v) c++;
      if (!debts[d].v) d++;
    }
    return payments;
  }

  var api = { MAX_PAISA_DEFAULT: MAX_PAISA_DEFAULT, parseAmount: parseAmount, splitEqual: splitEqual, toPaisa: toPaisa, fromPaisa: fromPaisa, balances: balances, settle: settle };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.HRMoney = api;
})(typeof window !== "undefined" ? window : this);
