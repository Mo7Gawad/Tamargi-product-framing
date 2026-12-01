/* =====================================================================
   Tamargi prototype — customer-account.js  (window.TamargiAccounts)
   D108: the customer account card used on every reception screen (quick register, appointment book,
   inbox side panel, queue). The mobile finds the CUSTOMER ACCOUNT (the responsible person); the card
   lists its patient files (relation to the customer, primary / secondary account, age, file no.).
   Replaces Tamargi.householdPicker on these screens with the same call shape:
     TamargiAccounts.picker(host, { org, mobile, role, onPick(patient, household), onAddMember(household|null, mobile),
                                    allowNewHousehold, newLabel }) -> the account's household view | null
   DOM only, text through textContent. Load after patient-store.js and shell.js.
   ===================================================================== */
(function (root) {
  "use strict";
  function ctx() { return (root.Tamargi && root.Tamargi.ctx) || { lang: "ar", role: "reception" }; }
  function en() { return ctx().lang === "en"; }
  function tx(ar, e) { return en() ? e : ar; }
  function T(r) { return r ? (en() ? r.en || r.ar : r.ar) : ""; }
  function n2(n) { var D = root.TamargiData; return D && D.fmt && D.fmt.num ? D.fmt.num(n, ctx().lang) : String(n); }
  function mk(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function icon(name) { try { return root.Tamargi && root.Tamargi.icon ? root.Tamargi.icon(name, "sm") : mk("span"); } catch (e) { return mk("span"); } }
  function patientsAr(n) { return n === 0 ? "مفيش ملفات مرضى لسه" : n === 1 ? "ملف مريض واحد" : n === 2 ? "ملفين مرضى" : n2(n) + " ملفات مرضى"; }

  /* inline "ask the caller for the date of birth" row (the customer, or the patient on his own number) */
  function verifyRow(li, accId, person) {
    var S = root.TamargiStore, old = li.querySelector(".t-hh-verify"); if (old) { old.remove(); return; }
    var box = mk("div", "t-hh-verify"), id = "t-ca-dob-" + person.id;
    var lab = mk("label", "t-label", tx("تاريخ ميلاد ", "Date of birth of ") + T(person)); lab.htmlFor = id;
    var inp = mk("input", "t-input"); inp.id = id; inp.type = "text"; inp.inputMode = "numeric"; inp.autocomplete = "off"; inp.placeholder = tx("يوم/شهر/سنة", "dd/mm/yyyy"); inp.dir = "ltr";
    var go = mk("button", "t-btn sm primary", tx("تحقّق", "Check")); go.type = "button";
    var out = mk("p", "t-hint"); out.setAttribute("role", "status");
    function check() {
      var r = S.verifyDob(accId, inp.value, Date.now(), person.id);
      if (r.ok) { out.className = "t-hint t-hh-ok"; out.textContent = "✓ " + tx("مطابق — اتأكدنا من الشخص", "Match — identity confirmed"); li.classList.add("is-verified"); return; }
      out.className = "t-error";
      if (r.code === "format") out.textContent = tx("اكتب التاريخ كده: ١٢/٣/١٩٧٤", "Type it like 12/3/1974");
      else if (r.locked) out.textContent = tx("٣ محاولات غلط — الرقم اتقفل ١٥ دقيقة. اتأكد ببطاقة الرقم القومي.", "3 wrong tries — locked for 15 minutes. Check the national ID card.");
      else out.textContent = tx("مش مطابق — فاضل " + n2(r.left) + " محاولة", "No match — " + r.left + " tries left");
    }
    go.addEventListener("click", check);
    inp.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); check(); } });
    var row = mk("div", "t-hh-verify-row"); row.appendChild(inp); row.appendChild(go);
    box.appendChild(lab); box.appendChild(row); box.appendChild(out); li.appendChild(box); inp.focus();
  }

  function picker(host, o) {
    o = o || {};
    var S = root.TamargiStore, D = root.TamargiData; if (!host || !D || !S) return null;
    while (host.firstChild) host.removeChild(host.firstChild);
    var c = ctx(), role = o.role || c.role, org = o.org || c.org;
    var f = S.findAccount ? S.findAccount(org, o.mobile) : null;
    var card = mk("section", "t-hh"); card.setAttribute("aria-label", tx("حساب العميل على الرقم", "Customer account on this number"));
    var head = mk("div", "t-hh-head"), num = S.formatMobile(o.mobile) || String(o.mobile || "");
    head.appendChild(icon("users"));
    var ht = mk("div", "t-hh-title");
    if (!f) {
      ht.appendChild(mk("b", null, tx("رقم جديد", "New number")));
      ht.appendChild(document.createTextNode(" ")); ht.appendChild(mk("span", "t-ltr t-muted", num));
      head.appendChild(ht); card.appendChild(head);
      card.appendChild(mk("p", "t-hint", tx("مفيش حساب عميل على الرقم ده. افتح حساب العميل الأول (اللي بيحجز وبيدفع)، وبعدين ضيف ملفات المرضى تحته.",
        "No customer account on this number yet. Open the customer account first (the person who books and pays), then add the patient files under it.")));
      if (o.allowNewHousehold !== false && o.onAddMember) {
        var nb = mk("button", "t-btn primary sm", o.newLabel ? T(o.newLabel) : tx("افتح حساب عميل", "Open a customer account")); nb.type = "button"; nb.setAttribute("data-ca-new", "");
        nb.addEventListener("click", function () { o.onAddMember(null, S.mobile(o.mobile)); });
        var na = mk("div", "t-hh-actions"); na.appendChild(nb); card.appendChild(na);
      }
      host.appendChild(card); return null;
    }
    var acc = f.account;
    ht.appendChild(mk("b", null, tx("حساب العميل: ", "Customer account: ") + T(acc)));
    ht.appendChild(document.createTextNode(" · "));
    ht.appendChild(mk("span", "t-ltr", S.formatMobile(acc.mobile)));
    ht.appendChild(document.createTextNode(" · " + (en() ? f.members.length + (f.members.length === 1 ? " patient file" : " patient files") : patientsAr(f.members.length))));
    head.appendChild(ht);
    var link = mk("a", "t-btn sm ghost t-end", tx("فتح الحساب", "Open account")); link.href = "patient-account.html?org=" + encodeURIComponent(acc.org) + "&acc=" + encodeURIComponent(acc.id);
    head.appendChild(link);
    card.appendChild(head);
    if (!acc.self) card.appendChild(mk("p", "t-hint", tx("العميل مش مريض عندنا: بيحجز ويدفع للمرضى اللي تحت حسابه.", "The customer is not a patient here: books and pays for the patients on this account.")));
    if (f.via === "member") card.appendChild(mk("p", "t-hint", tx("الرقم ده رقم " + T(f.person) + " الخاص، وملفه على حساب " + T(acc) + ".", "This is " + T(f.person) + "'s own number; the file is on " + T(acc) + "'s account.")));
    var list = mk("ul", "t-hh-list");
    /* the customer himself (not a patient): verify his date of birth on a phone call */
    if (!acc.self && f.via !== "member") {
      var hl = mk("li", "t-hh-row is-primary"), hw = mk("div", "t-hh-who");
      hw.appendChild(mk("span", "t-avatar sm", D.initials ? D.initials(acc, c.lang) : T(acc).charAt(0)));
      var hc = mk("div", "t-hh-col"); hc.appendChild(mk("div", "t-hh-name t-trunc", T(acc)));
      var hm = mk("div", "t-hh-meta"); hm.appendChild(mk("span", "t-hh-rel", tx("العميل", "Customer"))); hm.appendChild(mk("span", null, tx("مش مريض", "not a patient"))); hc.appendChild(hm);
      hw.appendChild(hc); hl.appendChild(hw);
      var ha = mk("div", "t-hh-actions"), hv = mk("button", "t-btn sm ghost", tx("تحقّق بتاريخ الميلاد", "Verify date of birth")); hv.type = "button";
      hv.addEventListener("click", function () { verifyRow(hl, acc.id, D.patient(acc.id)); });
      ha.appendChild(hv); hl.appendChild(ha); list.appendChild(hl);
    }
    f.members.forEach(function (m) {
      var p = S.project(m.patient, role) || m.patient, li = mk("li", "t-hh-row" + (m.rel === "self" ? " is-primary" : ""));
      var who = mk("div", "t-hh-who");
      who.appendChild(mk("span", "t-avatar sm", D.initials ? D.initials(m.patient, c.lang) : T(p).charAt(0)));
      var col = mk("div", "t-hh-col"), nm = mk("div", "t-hh-name t-trunc", T(p)); nm.title = T(p); col.appendChild(nm);
      var meta = mk("div", "t-hh-meta");
      meta.appendChild(mk("span", "t-hh-rel", m.rel === "self" ? tx("العميل نفسه", "The customer") : T(D.relName ? D.relName(m.rel, m.patient.sex) : { ar: m.rel, en: m.rel })));
      var age = D.ageOf(m.patient); if (age) meta.appendChild(mk("span", null, en() ? age.label.en : age.label.ar));
      if (p.fileNo) { var fn = mk("span"); fn.appendChild(document.createTextNode(tx("ملف ", "File "))); fn.appendChild(mk("b", "t-ltr", p.fileNo)); meta.appendChild(fn); }
      if (!m.primary) meta.appendChild(mk("span", "t-chip plain", tx("حساب إضافي", "Secondary account")));
      if (m.patient.provisional) meta.appendChild(mk("span", "t-chip plain late", tx("من الموقع — يتأكد", "From the website — confirm")));
      col.appendChild(meta); who.appendChild(col); li.appendChild(who);
      var act = mk("div", "t-hh-actions");
      if (o.onPick) {
        var pk = mk("button", "t-btn sm" + (m.rel === "self" ? " primary" : ""), tx("اختار", "Pick")); pk.type = "button";
        pk.setAttribute("aria-label", tx("اختار ", "Pick ") + T(p));
        pk.addEventListener("click", function () { o.onPick(m.patient, f.household); });
        act.appendChild(pk);
      }
      var vb = mk("button", "t-btn sm ghost", tx("تحقّق بتاريخ الميلاد", "Verify date of birth")); vb.type = "button";
      vb.addEventListener("click", function () { verifyRow(li, acc.id, m.patient); });
      act.appendChild(vb);
      li.appendChild(act); list.appendChild(li);
    });
    card.appendChild(list);
    if (o.onAddMember) {
      var add = mk("button", "t-btn sm", "+ " + tx("ملف مريض جديد على الحساب", "New patient file on this account")); add.type = "button"; add.setAttribute("data-ca-add", "");
      add.addEventListener("click", function () { o.onAddMember(f.household, acc.mobile); });
      var aa = mk("div", "t-hh-actions t-hh-foot"); aa.appendChild(add); card.appendChild(aa);
    }
    host.appendChild(card);
    return f.household;
  }

  root.TamargiAccounts = { picker: picker, verifyRow: verifyRow };
})(typeof window !== "undefined" ? window : globalThis);
