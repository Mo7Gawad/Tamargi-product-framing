/* Tamargi prototype — clinical hand-offs across tabs (window.TamargiClinicalSync, UMD; pure parts tested in node).
   Loaded right after patient-store.js on the clinical screens. It keeps no store of its own: everything goes through
   TamargiStore (appointments, patients, households) and TamargiStore.kv (the visit draft "tamargi.visit.<appt>").
   - ?appt=last / ?p=last in the address are replaced by the last created id (TamargiStore.resolve) at load,
     so every module of the page and every link it builds carries the real id.
   - The nurse's readings are kept in the visit draft (draft.vitals), so the doctor's day, the visit and the
     patient file of any tab show them; hydrateVitals() puts them back on TamargiData.vitals.
   - household(): the family of a patient (holder, members, relation) and who to call for a child. */
(function (root) {
  "use strict";
  var ID = /^[A-Za-z0-9][\w-]{0,63}$/, DATE = /^\d{4}-\d{2}-\d{2}$/, KEYN = /^[A-Za-z][A-Za-z0-9]{0,23}$/;
  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function fin(v) { return typeof v === "number" && isFinite(v); }

  /* "?org=nile&appt=last" + {appt: "x-a-1"} -> "?org=nile&appt=x-a-1"; a null value removes the parameter */
  function rewriteSearch(search, map) {
    var s = String(search || "").replace(/^\?/, ""), parts = s ? s.split("&") : [], out = [];
    parts.forEach(function (kv) {
      var i = kv.indexOf("="), k = i < 0 ? kv : kv.slice(0, i);
      if (own(map, k)) { if (map[k] != null) out.push(k + "=" + encodeURIComponent(map[k])); }
      else if (kv) out.push(kv);
    });
    return out.length ? "?" + out.join("&") : "";
  }
  /* which "last" parameters a search holds -> {appt: "appt", p: "patient"} subset */
  var PARAMS = { appt: "appt", p: "patient", inv: "invoice" };
  function lastParams(search) {
    var out = {}, s = String(search || "");
    Object.keys(PARAMS).forEach(function (k) { if (new RegExp("[?&]" + k + "=last(&|$)").test(s)) out[k] = PARAMS[k]; });
    return out;
  }
  /* -> the new search string (unchanged when nothing says "last") */
  function resolveSearch(search, store, fallbacks) {
    var want = lastParams(search), map = {}, any = false;
    Object.keys(want).forEach(function (k) {
      var id = store && store.resolve ? store.resolve("last", want[k], (fallbacks && fallbacks[k]) || null) : null;
      map[k] = id && ID.test(id) ? id : null; any = true;
    });
    return any ? rewriteSearch(search, map) : String(search || "");
  }
  function resolveUrl(fallbacks) {
    if (!root.location || !root.history || !root.history.replaceState) return;
    var s = root.location.search, n = resolveSearch(s, root.TamargiStore, fallbacks);
    if (n !== s) { try { root.history.replaceState(root.history.state, "", root.location.pathname + n + root.location.hash); } catch (e) { /* file:// in some browsers */ } }
  }

  /* ---------- vitals row: only numbers, [num, num] pairs, short codes and a note ---------- */
  function cleanVitals(row) {
    if (!row || typeof row !== "object" || row instanceof Array) return null;
    if (!ID.test(row.patient || "") || !DATE.test(row.date || "")) return null;
    var o = { patient: row.patient, date: row.date };
    if (ID.test(row.appointment || "")) o.appointment = row.appointment;
    if (ID.test(row.org || "")) o.org = row.org;
    if (ID.test(row.by || "")) o.by = row.by;
    if (fin(row.at)) o.at = row.at;
    if (row.note && typeof row.note === "object" && typeof row.note.ar === "string") o.note = { ar: row.note.ar.slice(0, 1000), en: String(row.note.en || row.note.ar).slice(0, 1000) };
    Object.keys(row).forEach(function (k) {
      if (own(o, k) || k === "id" || k === "note" || !KEYN.test(k)) return;
      var v = row[k];
      if (fin(v)) o[k] = v;
      else if (v instanceof Array && v.length === 2 && fin(v[0]) && fin(v[1])) o[k] = [v[0], v[1]];
      else if (typeof v === "string" && /^[\w+./-]{1,12}$/.test(v)) o[k] = v;
    });
    return o;
  }
  function draftKey(apptId) { return "tamargi.visit." + apptId; }
  function saveVitals(kv, apptId, row) {
    if (!kv || !ID.test(apptId || "")) return false;
    var c = cleanVitals(row); if (!c) return false;
    c.appointment = apptId;
    var cur = kv.get(draftKey(apptId)); if (!cur || typeof cur !== "object" || cur instanceof Array) cur = {};
    cur.vitals = c;
    return kv.set(draftKey(apptId), cur) !== false;
  }
  function storedVitals(kv, apptId) {
    if (!kv || !ID.test(apptId || "")) return null;
    var d = kv.get(draftKey(apptId));
    return d && typeof d === "object" ? cleanVitals(d.vitals) : null;
  }
  /* put the readings saved in any tab back on D.vitals: a stored reading replaces the row of that appointment
     (rows added here are marked .synced; a row written by this page is marked .local by the page) */
  function hydrateVitals(D, kv, appts) {
    if (!D || !D.vitals || !kv) return 0;
    var n = 0;
    (appts || []).forEach(function (a) {
      if (!a || !ID.test(a.id || "")) return;
      var v = storedVitals(kv, a.id); if (!v || v.patient !== a.patient) return;
      var cur = D.vitals.filter(function (x) { return x.appointment === a.id; })[0];
      if (cur && cur.at === v.at && (cur.synced || cur.local)) return;   /* already the same reading */
      if (cur) D.vitals.splice(D.vitals.indexOf(cur), 1);
      v.id = "v-sync-" + a.id; v.org = v.org || a.org; v.synced = true;
      D.vitals.push(v); n++;
    });
    return n;
  }

  /* ---------- family of a patient ---------- */
  /* the first k names, a compound name ("عبد الله", "أبو بكر") counting as one */
  function firstNames(s, k) {
    var w = String(s || "").split(/\s+/).filter(Boolean), out = [];
    for (var i = 0; i < w.length && out.length < (k || 2); i++) { if (i + 1 < w.length && /^(عبد|أبو|ابو|Abd|Abdel|Abdul|Abu)$/i.test(w[i])) { out.push(w[i] + " " + w[i + 1]); i++; } else out.push(w[i]); }
    return out.join(" ");
  }
  /* first name + father's name, keeping compound names whole ("محمد عبد الله", "Ahmed Abdel Fattah") */
  var COMPOUND = /^(عبد|عبدال|أبو|ابو|Abd|Abdel|Abdul|Abu|El|Al)$/i;
  function shortName(s) {
    var w = String(s || "").split(/\s+/).filter(Boolean);
    if (w.length > 1 && COMPOUND.test(w[0])) w = [w[0] + " " + w[1]].concat(w.slice(2));
    var out = w.slice(0, 2);
    if (w.length > 2 && COMPOUND.test(w[1])) out.push(w[2]);
    return out.join(" ");
  }
  function household(D, pid) {
    var p = D && D.patient ? D.patient(pid) : null; if (!p) return null;
    var hh = p.household && D.household ? D.household(p.household) : null;
    var primary = hh ? D.patient(hh.primary) : null;
    var members = hh ? hh.members.map(function (m) { return { patient: D.patient(m.patient), rel: m.rel }; }).filter(function (m) { return m.patient; }) : [];
    var rel = p.rel || (primary && primary.id === p.id ? "self" : null);
    var via = p.noMobile || !p.mobile ? (p.contactVia && D.patient(p.contactVia)) || (primary && primary.id !== p.id ? primary : null) : null;
    var phone = via ? via.phone || (hh && D.formatMobile ? D.formatMobile(hh.mobile) : "") : p.phone || "";
    return { household: hh, primary: primary, members: members, rel: rel, self: p, contact: { patient: via || p, phone: phone, via: !!via } };
  }
  /* "ابن محمد عبدالله" / "Son of Mohamed Abdallah" (null for the holder or a patient with no family) */
  function relPhrase(D, pid, lang) {
    var h = household(D, pid); if (!h || !h.primary || h.primary.id === pid || !h.rel || h.rel === "self") return null;
    var r = D.relName ? D.relName(h.rel, h.self.sex) : { ar: h.rel, en: h.rel };
    return lang === "en" ? r.en + " of " + shortName(h.primary.en) : r.ar + " " + shortName(h.primary.ar);
  }
  /* who gets the calls and WhatsApp messages for this patient: own mobile, else the family's holder.
     -> {patient, name, first, phone, mother, rel, via} (mother = the contact is a woman, for the wording) */
  function guardianOf(D, pid, lang) {
    var h = household(D, pid); if (!h) return null;
    var c = h.contact.patient, nm = c ? (lang === "en" ? c.en : c.ar) : "";
    if (!h.contact.via && h.self.guardian && (h.self.child || h.self.noMobile)) {
      var g = h.self.guardian, txt = String((lang === "en" ? g.en : g.ar) || "").replace(/\s*\((الأم|الأب|mother|father)\)\s*/i, "");
      return { patient: null, name: txt, first: txt.split(" ")[0], phone: h.contact.phone, mother: /الأم|mother/i.test((g.ar || "") + " " + (g.en || "")), rel: null, via: false };
    }
    return { patient: c, name: nm, first: firstNames(nm, 1), phone: h.contact.phone, mother: !!c && c.sex === "F", rel: h.rel, via: h.contact.via };
  }
  /* the line a printout adds for a child or a patient without a mobile: "للتواصل: محمد عبدالله (الأب) 0100 000 0101" */
  function contactLine(D, pid, lang) {
    var p = D.patient(pid); if (!p || !(p.child || p.noMobile || !p.mobile)) return null;
    var g = guardianOf(D, pid, lang); if (!g || !g.phone || !g.via) return null;
    var h = household(D, pid), mine = h && g.patient && h.primary && g.patient.id === h.primary.id ? h.rel : null, who = "";
    if (mine === "son" || mine === "daughter") who = g.mother ? (lang === "en" ? "mother" : "الأم") : (lang === "en" ? "father" : "الأب");
    else if (mine === "spouse") who = lang === "en" ? (g.mother ? "wife" : "husband") : (g.mother ? "الزوجة" : "الزوج");
    else if (mine === "father" || mine === "mother") who = lang === "en" ? (g.mother ? "daughter" : "son") : (g.mother ? "البنت" : "الابن");
    else who = lang === "en" ? "account holder" : "صاحب الرقم";
    return { label: lang === "en" ? "Contact" : "للتواصل", name: g.name, who: who, phone: g.phone,
      text: g.name + " (" + who + ") " + g.phone };
  }

  /* adds the family chip to a banner made by Tamargi.patientBanner (skipped when the banner already has one) */
  function bannerChip(sec, D, pid, lang) {
    if (!sec || !sec.querySelector || sec.querySelector("[data-hh-chip]")) return null;
    /* who sees the family (role matrix): not the cashier; the nurse only the parents of a child */
    var role = root.Tamargi && root.Tamargi.ctx ? root.Tamargi.ctx.role : null, pp = D && D.patient ? D.patient(pid) : null;
    if (role === "cashier" || (role === "nurse" && !(pp && pp.child))) return null;
    var txt = relPhrase(D, pid, lang); if (!txt) return null;
    var facts = sec.querySelector(".t-banner-facts"); if (!facts) return null;
    var c = root.document.createElement("span"); c.className = "t-chip plain"; c.setAttribute("data-hh-chip", "");
    c.textContent = txt; facts.appendChild(c);
    return c;
  }

  /* a Storage-like view over TamargiStore.kv (JSON in, JSON out) for older helpers that take a storage object,
     e.g. TamargiVisitTools.labStore: lab orders then follow the patient into every tab */
  function kvStorage(kv) {
    return {
      getItem: function (k) { var v = kv.get(k); return v == null ? null : JSON.stringify(v); },
      setItem: function (k, s) { try { kv.set(k, JSON.parse(s)); } catch (e) { /* not JSON: ignored */ } },
      removeItem: function (k) { kv.del(k); }
    };
  }
  function sharedStorage() {
    var S = root.TamargiStore;
    if (S && S.kv) return kvStorage(S.kv);
    try { return root.sessionStorage; } catch (e) { return null; }
  }

  /* lab results entered at the desk (TamargiStore.kv "tamargi.labPatch" values) join TamargiData.labs, so the patient file,
     the trends and the periodic-test reminders of every tab show them; returns how many values were added */
  function applyLabResults(D, kv) {
    if (!D || !D.labs || !kv || !kv.get) return 0;
    for (var i = D.labs.length - 1; i >= 0; i--) if (D.labs[i].desk) D.labs.splice(i, 1);
    var patch = null, extra = null;
    try { patch = kv.get("tamargi.labPatch"); extra = kv.get("tamargi.labOrders"); } catch (e) { return 0; }
    if (!patch || typeof patch !== "object") return 0;
    var orders = (D.labOrders || []).concat(extra instanceof Array ? extra : []), n = 0;
    Object.keys(patch).forEach(function (oid) {
      var o = orders.filter(function (x) { return x && x.id === oid; })[0]; if (!o || !D.patient(o.patient)) return;
      var po = patch[oid]; if (!po || typeof po !== "object") return;
      Object.keys(po).forEach(function (tid) {
        var x = po[tid]; if (!x || !x.values || typeof x.values !== "object" || (x.status !== "ready" && x.status !== "reviewed")) return;
        var date = /^\d{4}-\d{2}-\d{2}$/.test(x.reviewedAt || x.readyAt || "") ? (x.reviewedAt || x.readyAt) : D.today;
        Object.keys(x.values).forEach(function (k) {
          var v = parseFloat(x.values[k]); if (k === "text" || !isFinite(v)) return;
          D.labs.push({ id: "desk-" + oid + "-" + k, org: o.org, patient: o.patient, date: date, test: k, value: v, unit: (D.labUnits || {})[k] || "", desk: true, status: x.status });
          n++;
        });
      });
    });
    return n;
  }

  /* the raw visit draft of an appointment (every tab), or null */
  function rawDraft(apptId) {
    if (!ID.test(apptId || "")) return null;
    var st = sharedStorage(); if (!st) return null;
    try { var d = JSON.parse(st.getItem(draftKey(apptId)) || "null"); return d && typeof d === "object" && !(d instanceof Array) ? d : null; } catch (e) { return null; }
  }
  function putDraft(apptId, d) {
    if (!ID.test(apptId || "") || !d || typeof d !== "object") return false;
    var st = sharedStorage(); if (!st) return false;
    try { st.setItem(draftKey(apptId), JSON.stringify(d)); return true; } catch (e) { return false; }
  }

  var API = { rewriteSearch: rewriteSearch, lastParams: lastParams, resolveSearch: resolveSearch, resolveUrl: resolveUrl,
    cleanVitals: cleanVitals, saveVitals: saveVitals, storedVitals: storedVitals, hydrateVitals: hydrateVitals, applyLabResults: applyLabResults, draftKey: draftKey,
    household: household, relPhrase: relPhrase, bannerChip: bannerChip, kvStorage: kvStorage, sharedStorage: sharedStorage, rawDraft: rawDraft, putDraft: putDraft, guardianOf: guardianOf, contactLine: contactLine };
  root.TamargiClinicalSync = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  if (root.location && root.document) resolveUrl();
})(typeof window !== "undefined" ? window : globalThis);
