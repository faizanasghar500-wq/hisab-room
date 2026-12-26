// Demo mode: open index.html?demo to try the app without a Firebase project.
// This file takes the place of the few Firebase calls the app uses and keeps a
// sample room in memory. Nothing is sent or saved; reloading starts again.
(function () {
  "use strict";
  if (!/[?&]demo\b/.test(location.search)) return;

  var docs = {}, watchers = [], nextId = 1, lastTime = 0;
  var NOW = {}, REMOVE = {}; // stand for serverTimestamp() and FieldValue.delete()

  function timestamp(ms) { return { toMillis: function () { return ms; } }; }
  function now() { lastTime = Math.max(lastTime + 1, Date.now()); return timestamp(lastTime); }
  function plain(x) { return x && x.toMillis ? x.toMillis() : x; }

  function write(path, data, keepOld) {
    var out = Object.assign({}, keepOld ? docs[path] : {});
    Object.keys(data).forEach(function (key) {
      if (data[key] === REMOVE) delete out[key];
      else out[key] = data[key] === NOW ? now() : data[key];
    });
    docs[path] = out;
  }
  function changed() { watchers.slice().forEach(function (run) { run(); }); return Promise.resolve(); }
  function snapshot(path) {
    return { id: path.split("/").pop(), exists: path in docs, data: function () { return Object.assign({}, docs[path]); } };
  }
  function watch(read, callback) {
    function run() { callback(read()); }
    watchers.push(run);
    setTimeout(function () { if (watchers.indexOf(run) >= 0) run(); }, 0);
    return function () { watchers = watchers.filter(function (w) { return w !== run; }); };
  }

  function doc(path) {
    return {
      id: path.split("/").pop(),
      get: function () { return Promise.resolve(snapshot(path)); },
      set: function (data) { write(path, data, false); return changed(); },
      update: function (data) { write(path, data, true); return changed(); },
      delete: function () { delete docs[path]; return changed(); },
      onSnapshot: function (callback) { return watch(function () { return snapshot(path); }, callback); }
    };
  }
  // The app only asks for "field > value", newest first, and the first n results.
  function collection(path, filters, newestBy, count) {
    function read() {
      var found = Object.keys(docs).filter(function (p) {
        return p.indexOf(path + "/") === 0 && p.indexOf("/", path.length + 1) < 0 &&
          filters.every(function (f) { return plain(docs[p][f.field]) > plain(f.value); });
      });
      if (newestBy) found.sort(function (a, b) { return plain(docs[b][newestBy]) - plain(docs[a][newestBy]); });
      return { docs: found.slice(0, count).map(snapshot) };
    }
    return {
      where: function (field, op, value) { return collection(path, filters.concat({ field: field, value: value }), newestBy, count); },
      orderBy: function (field) { return collection(path, filters, field, count); },
      limit: function (n) { return collection(path, filters, newestBy, n); },
      onSnapshot: function (callback) { return watch(read, callback); },
      doc: function (id) { return doc(path + "/" + (id || "new" + nextId++)); },
      add: function (data) { return doc(path + "/new" + nextId++).set(data); }
    };
  }

  var db = {
    enablePersistence: function () { return Promise.resolve(); },
    doc: doc,
    collection: function (path) { return collection(path, []); },
    batch: function () {
      var writes = [];
      return {
        set: function (ref, data) { writes.push(function () { return ref.set(data); }); },
        commit: function () { return Promise.all(writes.map(function (w) { return w(); })); }
      };
    }
  };

  var tellApp = function () {};
  var user = { uid: "ali", displayName: "Ali", delete: function () { return Promise.resolve(); } };
  var auth = {
    currentUser: user,
    onAuthStateChanged: function (callback) { tellApp = callback; setTimeout(function () { callback(user); }, 0); },
    signInWithPopup: function () { tellApp(user); return Promise.resolve(); },
    signOut: function () { tellApp(null); return Promise.resolve(); }
  };

  window.firebase = { initializeApp: function () {}, auth: function () { return auth; }, firestore: function () { return db; } };
  window.firebase.auth.GoogleAuthProvider = function () {};
  window.firebase.firestore.FieldValue = { serverTimestamp: function () { return NOW; }, delete: function () { return REMOVE; } };
  window.HR_CFG = Object.assign({}, window.HR_CFG, { apiKey: "demo" });

  // ---- Sample room: three flatmates, one of them moved in later ----
  function daysAgo(n) { var d = new Date(); d.setDate(d.getDate() - n); return d; }
  function dayNumber(d) { return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); }
  function put(path, data) { docs["rooms/demo" + (path ? "/" + path : "")] = data; }
  function member(id, name, joined) {
    put("members/" + id, { name: name, joinTs: timestamp(daysAgo(joined).getTime()), leave: "", removed: false, tok: "" });
  }
  function entry(id, ago, data) {
    put("expenses/" + id, Object.assign({ note: "", dd: dayNumber(daysAgo(ago)), ts: timestamp(daysAgo(ago).getTime()) }, data));
  }

  docs["users/ali"] = { rid: "demo" };
  put("", { name: "Flat 12", admin: "ali", inv: "demo", v: 1, created: daysAgo(40).getTime() });
  member("ali", "Ali", 40);
  member("bilal", "Bilal", 40);
  member("danish", "Danish", 12);
  entry("e1", 20, { by: "ali", amt: 30000, cat: "rent", note: "Rent" });
  entry("e2", 9, { by: "bilal", amt: 4265.5, cat: "bills", note: "Electricity" });
  entry("e3", 5, { by: "danish", amt: 2360, cat: "food", note: "Groceries" });
  entry("e4", 2, { by: "ali", amt: 1500, cat: "food", note: "Dinner", for: ["ali", "danish"] });
  entry("e5", 1, { by: "bilal", to: "ali", type: "pay", amt: 10000 });
  put("requests/r1", { type: "edit", exp: "e3", by: "danish", amt: 2460, note: "Groceries", why: "Forgot the milk", st: "p", ts: daysAgo(1).getTime() });
  put("log/l1", { ts: daysAgo(12).getTime(), who: "Danish", k: "l_join", a: [] });
  put("log/l2", { ts: daysAgo(9).getTime(), who: "Bilal", k: "l_add", a: ["4,265.5"] });
  put("log/l3", { ts: daysAgo(5).getTime(), who: "Danish", k: "l_add", a: ["2,360"] });
  put("log/l4", { ts: daysAgo(2).getTime(), who: "Ali", k: "l_add", a: ["1,500"] });
  put("gchat/c1", { from: "bilal", text: "Electricity bill is paid.", ts: timestamp(daysAgo(9).getTime()) });
  put("gchat/c2", { from: "danish", text: "Thanks, I will buy the groceries.", ts: timestamp(daysAgo(8).getTime()) });

  var style = document.createElement("style");
  style.textContent = "#demo{height:26px;line-height:26px;text-align:center;font-size:.75rem;background:#18202f;color:#fff}" +
    "#app{height:calc(100% - 26px)}@media print{#demo{display:none}}";
  document.head.appendChild(style);
  var bar = document.createElement("div");
  bar.id = "demo";
  bar.lang = "en";
  bar.dir = "ltr";
  bar.textContent = "Demo with sample data. Nothing is saved.";
  document.body.insertBefore(bar, document.body.firstChild);
})();
