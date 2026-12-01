(function () {
  "use strict";

  const DB_NAME = "pikakirjoitin3";
  const DB_VERSION = 1;
  const STORE_NAME = "recentProjects";
  const FALLBACK_KEY = "pikakirjoitin3.recentProjects.v1";
  const DELETED_KEY = "pikakirjoitin3.deletedRecentProjects.v1";
  const MAX_RECENTS = 50;
  const DURATIONS = new Set([
    "whole", "half", "quarter", "eighth", "sixteenth", "thirty-second",
    "sixty-fourth", "one-hundred-twenty-eighth"
  ]);

  function validateScore(score) {
    const invalid = function () { throw new Error("Virheellinen Pikakirjoitin-projekti."); };
    if (Array.isArray(score) || !Array.isArray(score.notes)) invalid();

    const time = score.time == null ? [4, 4] : score.time;
    if (!Array.isArray(time) || time.length < 2) invalid();
    const beats = Number(time[0]);
    const beatType = Number(time[1]);
    if (!Number.isInteger(beats) || beats < 1 || beats > 128 ||
        ![1, 2, 4, 8, 16, 32, 64, 128].includes(beatType)) invalid();
    score.time = [beats, beatType];

    for (const entry of score.notes) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) invalid();
      const kind = entry.kind || "note";
      if (!["note", "rest"].includes(kind) || !DURATIONS.has(entry.duration)) invalid();
      if (kind === "note") {
        const pitch = /^([A-G])([#b]?)(-?\d+)$/.exec(String(entry.pitch || ""));
        if (!pitch || Number(pitch[3]) < -1 || Number(pitch[3]) > 9) invalid();
      }
      entry.kind = kind;
    }
  }

  function clonePlain(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function makeId() {
    try {
      if (crypto && typeof crypto.randomUUID === "function") return crypto.randomUUID();
    } catch (error) {}
    return "pk3-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
  }

  function normalizePayload(payload) {
    if (!payload || typeof payload !== "object" || !payload.score || typeof payload.score !== "object") {
      throw new Error("Virheellinen Pikakirjoitin-projekti.");
    }
    const copy = clonePlain(payload);
    validateScore(copy.score);
    copy.format = copy.format || "Pikakirjoitin3";
    copy.version = copy.version || "0.17.4";
    copy.projectId = String(copy.projectId || makeId());
    copy.savedAt = copy.savedAt || new Date().toISOString();
    copy.settings = copy.settings && typeof copy.settings === "object" ? copy.settings : {};
    return copy;
  }

  function recordFromPayload(payload) {
    const copy = normalizePayload(payload);
    const score = copy.score || {};
    const meta = score.metadata || {};
    const now = new Date().toISOString();
    copy.savedAt = now;
    return {
      id: copy.projectId,
      title: String(meta.title || copy.settings.title || "").trim(),
      composer: String(meta.composer || copy.settings.composer || "").trim(),
      updatedAt: now,
      payload: copy
    };
  }

  function openDb() {
    return new Promise(function (resolve, reject) {
      if (!window.indexedDB) {
        reject(new Error("IndexedDB ei ole käytettävissä."));
        return;
      }
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = function () {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
          store.createIndex("updatedAt", "updatedAt", { unique: false });
        }
      };
      request.onsuccess = function () { resolve(request.result); };
      request.onerror = function () { reject(request.error || new Error("IndexedDB:n avaaminen epäonnistui.")); };
    });
  }

  function idbRequest(request) {
    return new Promise(function (resolve, reject) {
      request.onsuccess = function () { resolve(request.result); };
      request.onerror = function () { reject(request.error || new Error("IndexedDB-operaatio epäonnistui.")); };
    });
  }

  async function withStore(mode, callback) {
    const db = await openDb();
    try {
      const tx = db.transaction(STORE_NAME, mode);
      const store = tx.objectStore(STORE_NAME);
      const done = new Promise(function (resolve, reject) {
        tx.oncomplete = resolve;
        tx.onerror = function () { reject(tx.error || new Error("IndexedDB-transaktio epäonnistui.")); };
        tx.onabort = function () { reject(tx.error || new Error("IndexedDB-transaktio keskeytyi.")); };
      });
      // Observe both failures immediately: a failed request also aborts its
      // transaction, and neither rejection should become unhandled.
      const results = await Promise.all([
        Promise.resolve().then(function () { return callback(store, tx); }),
        done
      ]);
      return results[0];
    } finally {
      db.close();
    }
  }

  function fallbackRead() {
    try {
      const raw = localStorage.getItem(FALLBACK_KEY);
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch (error) {
      return [];
    }
  }

  function fallbackWrite(list) {
    try {
      localStorage.setItem(FALLBACK_KEY, JSON.stringify(list.slice(0, MAX_RECENTS)));
      return true;
    } catch (error) {
      return false;
    }
  }

  function deletedIds() {
    try {
      const value = JSON.parse(localStorage.getItem(DELETED_KEY) || "[]");
      return new Set(Array.isArray(value) ? value.filter(function (id) {
        return typeof id === "string";
      }) : []);
    } catch (error) {
      return new Set();
    }
  }

  function setDeleted(id, deleted) {
    const ids = deletedIds();
    if (ids.has(id) === deleted) return true;
    if (deleted) ids.add(id);
    else ids.delete(id);
    try {
      if (ids.size) localStorage.setItem(DELETED_KEY, JSON.stringify(Array.from(ids)));
      else localStorage.removeItem(DELETED_KEY);
      return true;
    } catch (error) {
      return false;
    }
  }

  function newestRecords(records) {
    const byId = new Map();
    for (const record of records) {
      if (!record || !record.id || !record.payload) continue;
      const previous = byId.get(record.id);
      if (!previous || String(record.updatedAt || "") > String(previous.updatedAt || "")) {
        byId.set(record.id, record);
      }
    }
    return Array.from(byId.values()).sort(function (a, b) {
      return String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""));
    });
  }

  function visibleRecords(records) {
    const deleted = deletedIds();
    return newestRecords(records).filter(function (record) { return !deleted.has(record.id); });
  }

  async function list() {
    try {
      const records = await withStore("readonly", function (store) {
        return idbRequest(store.getAll());
      });
      // A fallback save must stay visible when IndexedDB becomes available again.
      return visibleRecords((records || []).concat(fallbackRead())).slice(0, MAX_RECENTS);
    } catch (error) {
      return visibleRecords(fallbackRead()).slice(0, MAX_RECENTS);
    }
  }

  async function save(payload) {
    const record = recordFromPayload(payload);
    try {
      await withStore("readwrite", async function (store) {
        // Apply pending offline deletions whenever the database accepts writes.
        deletedIds().forEach(function (id) { store.delete(id); });
        store.put(record);
        const all = newestRecords(await idbRequest(store.getAll()));
        all.slice(MAX_RECENTS).forEach(function (old) { store.delete(old.id); });
      });
      const fallback = fallbackRead();
      if (fallback.some(function (item) { return item && item.id === record.id; })) {
        fallbackWrite(fallback.filter(function (item) { return item && item.id !== record.id; }));
      }
    } catch (error) {
      let items = fallbackRead().filter(function (item) { return item && item.id !== record.id; });
      items.unshift(record);
      if (!fallbackWrite(items.slice(0, MAX_RECENTS))) throw error;
    }
    // Saving the same project again is an intentional restore. Do not expose
    // an older copy before the new data has been saved successfully.
    if (!setDeleted(record.id, false)) throw new Error("Tallennus viimeisimpiin epäonnistui.");
    return record;
  }

  async function remove(id) {
    const key = String(id || "");
    if (!key) return;
    let databaseError = null;
    try {
      await withStore("readwrite", function (store) {
        store.delete(key);
        return Promise.resolve();
      });
    } catch (error) {
      databaseError = error;
    }
    const fallback = fallbackRead();
    const hasFallback = fallback.some(function (item) { return item && item.id === key; });
    const fallbackRemoved = !hasFallback || fallbackWrite(fallback.filter(function (item) {
      return item && item.id !== key;
    }));
    if (databaseError || !fallbackRemoved) {
      // Keep a durable deletion marker until both storage backends can be
      // cleaned, so an inaccessible older copy cannot reappear on recovery.
      if (!setDeleted(key, true)) {
        throw databaseError || new Error("Projektin poistaminen epäonnistui.");
      }
    } else {
      setDeleted(key, false);
    }
  }

  async function get(id) {
    const key = String(id || "");
    if (!key) return null;
    try {
      const record = await withStore("readonly", function (store) {
        return idbRequest(store.get(key));
      });
      return visibleRecords([record].concat(fallbackRead().filter(function (item) {
        return item && item.id === key;
      })))[0] || null;
    } catch (error) {
      return visibleRecords(fallbackRead().filter(function (item) {
        return item && item.id === key;
      }))[0] || null;
    }
  }

  window.PikakirjoitinRecentProjects = {
    MAX_RECENTS: MAX_RECENTS,
    list: list,
    save: save,
    remove: remove,
    get: get,
    normalizePayload: normalizePayload,
    makeId: makeId
  };
})();
