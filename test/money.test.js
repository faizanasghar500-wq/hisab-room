const assert = require("assert");
const { parseAmount: P, splitEqual: S, toPaisa, balances, settle } = require("../lib/money.js");
let pass = 0, fail = 0;
function t(name, f) { try { f(); pass++; console.log("PASS", name); } catch (e) { fail++; console.log("FAIL", name, "-", e.message); } }
const ok = (s, v, o) => { const r = P(s, o); assert.ok(r.ok, s + " -> " + JSON.stringify(r)); assert.strictEqual(r.paisa, v, s); };
const no = (s, c, o) => { const r = P(s, o); assert.ok(!r.ok, s + " should fail"); if (c) assert.strictEqual(r.code, c, s); };

t("plain integer", () => ok("160", 16000));
t("sum 160+50", () => ok("160+50", 21000));
t("thousands 1,000", () => ok("1,000", 100000));
t("big grouped 12,345,678.50 rejected as over max", () => no("12,345,678.50", "toobig"));
t("decimals 10.5 and 10.55", () => { ok("10.5", 1050); ok("10.55", 1055); });
t("float trap 0.1+0.2 is exactly 0.30", () => ok("0.1+0.2", 30));
t("float trap 1.15 exact", () => ok("1.15", 115));
t("spaces and mixed", () => ok(" 1,000 + 250.25 ", 125025));
t("subtract", () => ok("100-30", 7000));
t("multiply 2*50", () => ok("2*50", 10000));
t("brackets (10+5)*2", () => ok("(10+5)*2", 3000));
t("Urdu digits", () => ok("\u0661\u0666\u0660+\u0665\u0660", 21000));
t("max exactly 10,000,000 ok", () => ok("10000000", 1000000000));
t("over max rejected", () => no("10000001", "toobig"));
t("max configurable", () => { no("600", "toobig", { maxPaisa: 50000 }); ok("500", 50000, { maxPaisa: 50000 }); });
t("empty", () => { no("", "empty"); no("   ", "empty"); no(null, "empty"); });
t("zero", () => no("0", "zero"));
t("negative result", () => no("10-20", "negative"));
t("negative literal", () => no("-5", null));
t("3 decimals rejected", () => no("1.234", "precision"));
t("letters rejected", () => no("12abc", "badchar"));
t("script rejected", () => no("alert(1)", "badchar"));
t("Infinity/NaN text rejected", () => { no("Infinity"); no("NaN"); });
t("malformed: 5++5, 5+, *5, (5, 5)", () => { ["5++5", "5+", "*5", "(5", "5)", "()", "5..5", ".5", "5."].forEach(x => no(x)); });
t("loose commas rejected", () => { ["1,00", "1,0000", ",100", "1,,000", "12,34"].forEach(x => no(x)); });
t("huge number rejected, no NaN", () => { const r = P("9".repeat(400)); assert.ok(!r.ok); });
t("deep brackets rejected", () => no("((((((1))))))"));
t("split exact: 100.00 / 3", () => { const a = S(10000, 3); assert.deepStrictEqual(a, [3334, 3333, 3333]); assert.strictEqual(a.reduce((x, y) => x + y), 10000); });
t("split sums for many n/amounts", () => { for (let n = 1; n <= 12; n++) for (let p = 1; p < 2000; p += 7) assert.strictEqual(S(p, n).reduce((x, y) => x + y, 0), p); });
t("split rejects bad input", () => { assert.throws(() => S(1.5, 2)); assert.throws(() => S(100, 0)); assert.throws(() => S(-1, 2)); });
t("toPaisa of legacy floats", () => { assert.strictEqual(toPaisa(160.5), 16050); assert.strictEqual(toPaisa(1.15), 115); assert.strictEqual(toPaisa(0.29), 29); });
t("space between digits rejected (not silently joined)", () => { no("160 50", "space"); no("1 000", "space"); ok("160 + 50", 21000); });

// ---- Balances ----
const A = { id: "a", name: "Ali", join: "2026-01-01" }, B = { id: "b", name: "Bilal", join: "2026-01-01" }, C = { id: "c", name: "Danish", join: "2026-02-01" };
const net = (members, expenses, opts) => balances(members, expenses, opts).rows.map(r => r.v);
const exp = (by, amt, date, more) => Object.assign({ by, amt, date }, more);

t("someone who moved in later does not share earlier costs", () => assert.deepStrictEqual(net([A, B, C], [exp("a", 100, "2026-01-15")]), [5000, -5000, 0]));
t("someone who left does not share later costs", () => assert.deepStrictEqual(net([A, Object.assign({ leave: "2026-01-31" }, B), C], [exp("a", 90, "2026-02-10")]), [4500, 0, -4500]));
t("expense for some people only", () => assert.deepStrictEqual(net([A, B, C], [exp("a", 30, "2026-02-10", { for: ["b", "c"] })]), [3000, -1500, -1500]));
t("a payment settles a debt", () => assert.deepStrictEqual(net([A, B], [exp("a", 100, "2026-01-15"), exp("b", 50, "2026-01-16", { type: "pay", to: "a" })]), [0, 0]));
t("odd paisa are never lost", () => assert.deepStrictEqual(net([A, B, C], [exp("a", 100, "2026-02-10")]), [6666, -3333, -3333]));
t("deleted, unknown and broken entries are ignored", () => assert.deepStrictEqual(net([A, B], [exp("a", 100, "2026-01-15", { del: true }), exp("x", 100, "2026-01-15"), exp("a", -5, "2026-01-15"), exp("a", "abc", "2026-01-15"), exp("constructor", 5, "2026-01-15")]), [0, 0]));
t("date filter leaves out the carried-over balance", () => {
  const list = [exp("a", 100, "2026-01-15"), exp("a", 20, "2026-02-15")], opening = { a: 700, b: -700 };
  assert.deepStrictEqual(net([A, B], list, { opening }), [6700, -6700]);
  assert.deepStrictEqual(net([A, B], list, { opening, from: "2026-02-01" }), [1000, -1000]);
});
t("totals and categories", () => {
  const r = balances([A, B], [exp("a", 100, "2026-01-15", { cat: "food" }), exp("b", 40, "2026-01-16")]);
  assert.strictEqual(r.tot, 14000); assert.deepStrictEqual(r.cats, { food: 10000, other: 4000 });
  assert.deepStrictEqual(r.rows.map(x => [x.paid, x.sh]), [[10000, 7000], [4000, 7000]]);
});
t("who pays whom", () => assert.deepStrictEqual(settle([{ n: "Ali", id: "a", v: 6666 }, { n: "Bilal", id: "b", v: -3333 }, { n: "Danish", id: "c", v: -3333 }]).map(p => p.from + ">" + p.to + " " + p.v), ["Bilal>Ali 3333", "Danish>Ali 3333"]));
t("500 made-up rooms: balances add up to zero and the payments clear them", () => {
  let seed = 7; const rnd = n => (seed = (seed * 48271) % 2147483647) % n;
  for (let k = 0; k < 500; k++) {
    const people = Array.from({ length: 2 + rnd(6) }, (_, i) => ({ id: "p" + i, name: "P" + i, join: "2026-01-0" + (1 + rnd(5)) }));
    const list = Array.from({ length: rnd(20) }, () => exp("p" + rnd(people.length), (1 + rnd(999999)) / 100, "2026-01-0" + (1 + rnd(9))));
    const rows = balances(people, list).rows, left = {};
    rows.forEach(r => left[r.m.id] = r.v);
    assert.strictEqual(rows.reduce((s, r) => s + r.v, 0), 0);
    const pay = settle(rows.map(r => ({ n: r.m.name, id: r.m.id, v: r.v })));
    pay.forEach(p => { left[p.fid] += p.v; left[p.tid] -= p.v; });
    assert.ok(Object.values(left).every(v => v === 0)); assert.ok(pay.length < people.length);
  }
});
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
