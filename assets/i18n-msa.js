/* =====================================================================
   Tamargi prototype — i18n-msa.js  (window.TamargiMsa)
   Arabic varieties. The prototype's Arabic copy is written in Egyptian
   Arabic (the "eg" variety). When the formal variety ("msa", الفصحى) is
   active, this layer rewrites Egyptian text to Modern Standard Arabic at
   render time; the screens keep calling tt(ar, en) / data-en as before.

   Varieties (decided by the shell, assets/shell.js):
   - Clinic-team screens: الفصحى / مصري / English (default مصري).
   - Patient-facing screens (shell SCREENS meta `patient: true`): العربية /
     English only; their Arabic is always الفصحى.
   - Text sent to patients from a staff screen (WhatsApp / SMS bodies) is
     always formal: wrap it in [data-msa="force"] or pass it through
     TamargiMsa.patient(text) before it leaves the screen.

   translate(str), in this order:
   1. exact dictionary: the whole string (trimmed, whitespace collapsed);
   2. dictionary phrases: any dictionary key of two words or more found
      inside a longer string (word-bounded, longest first), so a source
      fragment like "تجربة مجانية: باقي" also matches "تجربة مجانية: باقي ١٢ يوم";
   3. phrase rules (RULES below): conservative, word-bounded colloquial
      words and phrases, only on the text the dictionary did not replace.
   Dictionaries live in assets/i18n/msa-<group>.js (GROUPS below), each
   registering globalThis.TamargiMsaDict["<group>"] = { "مصري": "فصحى" }.
   A value equal to its key marks a string as reviewed (already formal).

   DOM: setMode("off" | "force" | "page") — "page" rewrites the document,
   "force" only [data-msa="force"] regions. Text nodes, placeholder, title,
   aria-label, alt, button values and <title>; a MutationObserver follows
   re-renders (each node remembers its last output, so our own writes are
   skipped: no loops). Skipped: script/style/code/pre, the text (value) of a
   textarea (its placeholder is translated), typed input values,
   [contenteditable], .t-avatar / .lh-logo (initials), [data-no-msa] / [data-msa="off"].
   No inline script anywhere (pages with a strict CSP load this file too):
   the dictionaries signal "loaded" through assets/i18n/msa-ready.js.
   Dev: TamargiMsa.missing() lists the Arabic strings seen on the page that
   still read as colloquial; TamargiMsa.coverage() counts them.
   ===================================================================== */
(function (root) {
  "use strict";

  /* Dictionary groups: one file per group, assets/i18n/msa-<group>.js, each owned by one translator (its screens and
     shared assets); tools/i18n-extract.mjs reports per file and per group. All groups load together (one dictionary):
     a key two groups share must have one value, and a short key (1–2 words) must not rewrite a longer source string that
     lacks its own entry (tests/i18n-msa.test.js, node tools/i18n-extract.mjs --keys). */
  var GROUPS = {
    front: ["screens/reception-queue.html", "screens/patient-search.html", "screens/patient-quick-register.html", "screens/chat-inbox.html",
      "screens/sync-status.html", "screens/appointments-calendar.html", "screens/appointment-book.html", "screens/doctor-schedule.html",
      "gate.html", "feedback-admin.html", "assets/feedback-admin.js", "screens/logo-vote.html", "assets/messages-data.js", "assets/customer-account.js"],
    clinical: ["screens/doctor-home.html", "screens/nurse-vitals.html", "screens/patient-file.html", "screens/visit-note.html",
      "screens/specialty-tools.html", "screens/lab-orders.html", "screens/vaccination-card.html", "assets/demo-clinical.js", "assets/calculators.js",
      "assets/widgets.js", "assets/vitals-chart.js", "assets/visit-tools.js", "assets/vital-alerts.js", "assets/peds-dosing.js", "assets/clinical-sync.js"],
    rxbilling: ["screens/prescription-builder.html", "screens/rx-favourites.html", "screens/drug-directory.html", "assets/drug-directory.js",
      "assets/rx-safety.js", "screens/cashier-checkout.html", "screens/invoice-detail.html", "screens/patient-account.html", "screens/cash-close.html",
      "screens/packages-plans.html", "screens/insurance-billing.html", "screens/reports.html", "screens/commission-settlement.html",
      "assets/money.js", "assets/packages.js", "assets/owner-metrics.js"],
    admin: ["screens/owner-dashboard.html", "screens/onboarding-wizard.html", "screens/settings-clinic.html", "screens/services-prices.html",
      "screens/settings-users-roles.html", "screens/settings-letterhead.html", "screens/settings-templates.html", "screens/subscription-plan.html",
      "screens/org-branches.html", "screens/rooms.html", "screens/doctors-branches.html", "screens/stock.html", "screens/equipment.html"],
    platform: ["assets/shell.js", "index.html", "_screen-template.html", "assets/demo-data.js", "assets/patient-store.js", "assets/queue-logic.js",
      "assets/dob-input.js", "assets/schedule-rules.js", "assets/signup.js", "assets/qr.js",
      "screens/site-home.html", "screens/signup.html", "screens/signup-verify.html", "screens/signup-plan.html", "screens/checkout-paymob.html",
      "screens/checkout-instapay.html", "screens/payment-3ds.html", "screens/payment-result.html"],
    patient: ["screens/clinic-web-page.html", "assets/webchat.js", "screens/prescription-print.html", "screens/receipt-print.html",
      "screens/sick-leave-print.html", "screens/referral-letter.html", "screens/lab-request-print.html"]
  };

  /* ---------- text helpers ---------- */
  var L = "\\u0621-\\u063A\\u0640-\\u065F\\u0660-\\u0669\\u0670-\\u06D3";   /* Arabic letters, tatweel, marks, Arabic digits */
  var LETTER = new RegExp("[" + L + "]");
  var HAS_AR = /[ء-ي]/;
  function norm(s) { return String(s == null ? "" : s).replace(/[\s ‏‎]+/g, " ").trim(); }
  function isLetter(ch) { return !!ch && LETTER.test(ch); }
  /* the first word of a phrase that holds a letter ("(مفيش نت)" -> "مفيش", "👋 أنا" -> "أنا") */
  function firstToken(s) { var ws = s.split(" "); for (var i = 0; i < ws.length; i++) { var w = stripPunct(ws[i]); if (w) return w; } return ""; }
  function stripPunct(w) { return w.replace(/^[^ء-ي\w]+|[^ء-ي\w]+$/g, ""); }

  /* ---------- phrase rules (Egyptian -> formal), word-bounded; an optional "و" prefix is kept ----------
     Conservative on purpose: only words and phrases whose formal form does not depend on the sentence.
     Anything else is left for the dictionaries (and shows up in missing()). */
  var RULES = [
    /* multi-word first */
    ["مفيش حاجة", "لا يوجد شيء"], ["مافيش حاجة", "لا يوجد شيء"], ["كل حاجة", "كل شيء"], ["أي حاجة", "أي شيء"], ["اي حاجة", "أي شيء"],
    ["كل اللي", "كل ما"], ["اللي جاي", "القادم"], ["اللي جاية", "القادمة"], ["اللي فات", "الماضي"], ["اللي فاتت", "الماضية"],
    ["مش متاح", "غير متاح"], ["مش متاحة", "غير متاحة"], ["مش موجود", "غير موجود"], ["مش موجودة", "غير موجودة"], ["مش مسجل", "غير مسجل"],
    ["مش متسجل", "غير مسجل"], ["مش مسجلة", "غير مسجلة"], ["مش مدفوع", "غير مدفوع"], ["مش مدفوعة", "غير مدفوعة"], ["مش مطلوب", "غير مطلوب"],
    ["مش مكتمل", "غير مكتمل"], ["مش صحيح", "غير صحيح"], ["مش صح", "غير صحيح"], ["مش لازم", "ليس ضروريًا"], ["مش مفعّل", "غير مفعّل"], ["مش مفعل", "غير مفعل"],
    ["زي كده", "مثل ذلك"], ["بعد كده", "بعد ذلك"], ["قبل كده", "من قبل"],
    ["مش مقروء", "غير مقروء"], ["مش متصل", "غير متصل"], ["مش مربوط", "غير مربوط"], ["مش مسموح", "غير مسموح"],
    ["لو عايز", "إذا أردت"], ["لو عاوز", "إذا أردت"], ["لو عايزة", "إذا أردتِ"], ["لو حابب", "إذا أردت"], ["مرة تانية", "مرة أخرى"],
    ["يوم تاني", "يومًا آخر"], ["ميعاد تاني", "موعدًا آخر"], ["دكتور تاني", "طبيبًا آخر"], ["لحد ما", "حتى"], ["زي ما", "كما"],
    ["النهارده الصبح", "صباح اليوم"], ["بكرة الصبح", "صباح الغد"],
    ["في الميعاد", "في الموعد"], ["على طول", "مباشرة"],
    /* single words */
    ["مفيش", "لا يوجد"], ["مافيش", "لا يوجد"], ["دلوقتي", "الآن"], ["دلوقت", "الآن"], ["إزاي", "كيف"], ["ازاي", "كيف"], ["فين", "أين"],
    ["إمتى", "متى"], ["امتى", "متى"], ["مين", "من"], ["ليه", "لماذا"], ["كده", "هكذا"], ["كدا", "هكذا"], ["النهارده", "اليوم"], ["النهاردة", "اليوم"],
    ["إمبارح", "أمس"], ["امبارح", "أمس"], ["بكرة", "غدًا"], ["بكره", "غدًا"], ["إحنا", "نحن"], ["احنا", "نحن"], ["إنت", "أنت"], ["إنتي", "أنتِ"], ["انتي", "أنتِ"], ["إنتو", "أنتم"], ["انتو", "أنتم"],
    ["برضه", "أيضًا"], ["برضو", "أيضًا"], ["أيوه", "نعم"], ["ايوه", "نعم"], ["لأ", "لا"],
    ["كويس", "جيد"], ["كويسة", "جيدة"], ["أوي", "جدًا"], ["قوي قوي", "جدًا"], ["زي", "مثل"], ["الدكاترة", "الأطباء"], ["دكاترة", "أطباء"],
    ["بتاعك", "الخاص بك"], ["بتاعتك", "الخاصة بك"], ["بتاعنا", "الخاص بنا"], ["بتاعتنا", "الخاصة بنا"], ["بتاعه", "الخاص به"], ["بتاعها", "الخاص بها"],
    ["الفلوس", "المبالغ"], ["فلوس", "مبالغ"], ["اتنين", "اثنان"], ["تلاتة", "ثلاثة"], ["تلات", "ثلاث"], ["جوه", "داخل"], ["قدام", "أمام"],
    ["لحد", "حتى"], ["انت", "أنت"], ["بالظبط", "تمامًا"], ["بالضبط", "تمامًا"], ["دايمًا", "دائمًا"], ["دايما", "دائمًا"], ["ببلاش", "مجانًا"],
    ["هات", "أحضِر"], ["هاتي", "أحضِري"], ["بالليل", "مساءً"], ["الصبح", "صباحًا"], ["دوس", "اضغط"], ["القايمة", "القائمة"], ["قايمة", "قائمة"],
    ["دقايق", "دقائق"], ["سنين", "سنوات"], ["السنين", "السنوات"], ["نصايح", "نصائح"], ["رقم تاني", "رقم آخر"], ["فرد تاني", "فرد آخر"], ["حد تاني", "شخص آخر"], ["فرع تاني", "فرع آخر"],
    ["جرّب تاني", "حاول مرة أخرى"], ["جرب تاني", "حاول مرة أخرى"], ["كلّم الاستقبال", "تواصل مع الاستقبال"], ["كلم الاستقبال", "تواصل مع الاستقبال"],
    ["كلّم العيادة", "اتصل بالعيادة"], ["العيلة", "العائلة"], ["عيلة", "عائلة"], ["عيلات", "عائلات"], ["الموبايل", "المحمول"], ["موبايل", "محمول"],
    ["كاش", "نقدًا"], ["التليفون", "الهاتف"], ["تليفون", "هاتف"], ["الكود", "الرمز"], ["كود", "رمز"], ["الروشتة", "الوصفة الطبية"], ["روشتة", "وصفة طبية"],
    ["الروشتات", "الوصفات الطبية"], ["روشتات", "وصفات طبية"], ["المعمل", "المختبر"], ["معمل", "مختبر"], ["الخزنة", "الخزينة"], ["خزنة", "خزينة"],
    ["الكاشير", "أمين الصندوق"], ["أونلاين", "عبر الإنترنت"], ["الشات", "المحادثة"], ["لينك", "رابط"], ["اللينك", "الرابط"], ["زرار", "زر"], ["الزرار", "الزر"],
    ["اللوكيشن", "الموقع"], ["الجاي", "القادم"], ["الجاية", "القادمة"], ["الجايين", "القادمين"], ["الكارت", "البطاقة"], ["كارت", "بطاقة"], ["مدام", "السيدة"],
    ["الاتنين", "الاثنين"], ["التلات", "الثلاثاء"], ["الأربع", "الأربعاء"], ["التلاتاء", "الثلاثاء"],
    ["ماشي", "حسنًا"], ["الميعاد", "الموعد"], ["ميعاد", "موعد"], ["ميعادك", "موعدك"], ["ميعادها", "موعدها"], ["ميعاده", "موعده"],
    ["ابعت", "أرسل"], ["ابعتلنا", "أرسل إلينا"], ["اقفل", "أغلق"],
    /* runtime fragments seen in the browser sweep (joined to names and numbers) */
    ["اتقاس", "قِيس"], ["اتباعت", "بِيعت"], ["مجاش", "لم يحضر"], ["الأوضة", "الغرفة"], ["أوضة", "غرفة"], ["أوض", "غرف"], ["شغالة", "تعمل"],
    ["سخونية", "حرارة"], ["السخونية", "الحرارة"], ["الزور", "الحلق"], ["المرتب", "الراتب"], ["مستعجل", "عاجل"], ["مستعجلة", "عاجلة"],
    ["فاضي", "متاح"], ["فاضية", "متاحة"], ["خلص", "انتهى"]
  ];
  /* demonstratives after a definite noun: "الحجز ده" -> "هذا الحجز" */
  var DEM = [[/(^|[^ء-ي])(و?)(ال[ء-يً-ٟ]{2,}) (ده|دي|دول)(?![ء-ي])/g, function (m, pre, wa, noun, d) {
    return pre + wa + (d === "ده" ? "هذا " : d === "دي" ? "هذه " : "هؤلاء ") + noun;
  }]];
  /* one alternation, longest phrase first, so each word is rewritten once (no chains) */
  var RULE_MAP = Object.create(null);
  RULES.forEach(function (r) { if (!(r[0] in RULE_MAP)) RULE_MAP[r[0]] = r[1]; });
  var RULE_RE = new RegExp("(^|[^" + L + "])(و?)(" + Object.keys(RULE_MAP).sort(function (a, b) { return b.length - a.length; })
    .map(function (w) { return w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }).join("|") + ")(?![" + L + "])", "g");
  function ruleRep(m, pre, wa, w) { return pre + wa + RULE_MAP[w]; }
  var PLURAL = { "يوم": "أيام", "شهر": "أشهر", "أسبوع": "أسابيع" };
  function applyRules(s) {
    if (!HAS_AR.test(s)) return s;
    /* twice: two adjacent matches share the boundary character between them */
    s = s.replace(RULE_RE, ruleRep).replace(RULE_RE, ruleRep);
    DEM.forEach(function (d) { s = s.replace(d[0], d[1]); });
    /* counted nouns by the last two digits: 11–99 take the accusative singular ("١٤ يوم" -> "١٤ يومًا"), 3–10 the plural
       ("١٠٧ يوم" -> "١٠٧ أيام"); 100, 101, 102 keep the singular */
    s = s.replace(/(^|[^٠-٩\d])([٠-٩\d]{2,}) (يوم|شهر|أسبوع)(?![ء-ي])/g, function (m, pre, num, w) {
      var r = +num.replace(/[٠-٩]/g, function (c) { return c.charCodeAt(0) - 0x0660; }) % 100;
      return r >= 11 ? pre + num + " " + w + "ًا" : r >= 3 ? pre + num + " " + PLURAL[w] : m;
    });
    return s;
  }

  /* ---------- colloquial markers (what still reads as Egyptian after translation) ---------- */
  var MARK_WORDS = ("مش مفيش مافيش عايز عايزة عايزين عاوز عاوزة دلوقتي دلوقت إزاي ازاي فين ليه كده كدا اللي إللي بتاع بتاعة بتاعت بتوع حاجة حاجات ده دي دول " +
    "إنت انت إنتي انتي إحنا احنا عشان علشان برضه برضو أيوه ايوه لأ ماشي النهارده النهاردة بكرة بكره إمبارح امبارح يعني زي لسه لحد جوه قدام " +
    "تاني تانية تانيين بقى إيه ايه اتنين تلاتة خالص أوي فلوس شوية بس كمان مين إمتى امتى هنعمل هتعمل بيعمل معلش يلا خلّي خلي ميعاد الميعاد ميعادك " +
    "اختار ابعت ابعتلنا استنى كمّل اقفل شوف رجّع سيب اتأكد اتحفظ اتبعت اتسجل اتلغى اتحجز اتعمل اتدفع اتقفل اتغير اتضاف اتمسح اتنقل " +
    "اتقاس اتباعت مجاش أوضة الأوضة سخونية السخونية الزور فاضي فاضية الاتنين التلات مستني مستنية مستنيين لسة عندك؟ أهو اهو كدة دكاترة الدكاترة هتلاقي هتقدر تقدر؟ ينفع مينفعش مقدرش مقدرتش ماتنساش متنساش زيه زيها بتاعك بتاعتك بتاعنا").split(" ");
  var MARK_SET = {}; MARK_WORDS.forEach(function (w) { MARK_SET[w] = 1; });
  /* verb prefixes: present continuous ب+ي/ت/ن, future ه+ي/ت/ن, passive ات; with a list of formal words that look the same */
  var PREFIX_RE = /^(?:و|ف)?(?:بي|بت|بن|هي|هت|هن|بيت|هيت|هتت|ات)[ء-ي]{3,}$/;
  var PREFIX_OK = ("بيانات بيان بيانات بيانها بيانه بيت بيوت بيئة بين بينما بينهم بينها بيع البيع بيطري بيضاء بيض بنين بناء بنية بنك بنوك بنود بند بنت بنات بنفس بنسبة " +
    "بتاريخ بتوقيت بتكلفة بتحويل بتطبيق بتعديل بتسجيل بتأكيد بتفعيل بتنفيذ بنجاح بنفسك بنفسه بتقرير بتغيير بتحديد بتقديم بتسليم بتحليل بيومين بيوم بتصوير بتحديث " +
    "بنظام بنوع بنموذج بنقل بنفاد بتنسيق بتطعيم بتسعير بتقسيط بتحصيل بتجربة بتذكير بتجديد بيده بيدها بيانيًا بيولوجي بنزين بنادول بيتادين بيكربونات بنسلين البنسلين بنزوديازيبين بنزوديازيبينات بيسوبرولول بيريندوبريل بيشوب " +
    "هيئة هيكل هيا هنا هناك هنالك هندسة هندسي هند هنية هيموجلوبين هيدروكلوروثيازيد هيبارين هيستامين هيدرات هيدروكورتيزون هيدروكسي هيموفيليا هتمام هيالورونيك هيدروكسيزين " +
    "اتصال اتصل اتصلوا اتصالات اتجاه اتجاهات اتفاق اتفاقية اتباع اتخاذ اتحاد اتساع اتزان اتساق اتهام اتمام اتقان اتكال اتصالًا اتقاء فاتورتين").split(" ");
  /* nouns that only look like verbs: masdar تفعيل (بتسجيل), words ending in ة (بتكلفة), formal افتعل verbs of و-roots (اتصل، اتضح) */
  var FORMAL_LOOK = /^(?:و|ف)?(?:بت[ء-ي]{2}ي[ء-ي]$|ب[تني][ء-ي]+ة$|ب[تني][ء-ي]+ات$|(?:بيان|بيئ|اتصا|اتصل|اتجا|اتجه|اتفا|اتفق|اتحا|اتخا|اتخذ|اتبا|اتبع|اتسا|اتسع|اتسق|اتسم|اتضح|اتهم|اتقى|اتكأ|اتزا|اتما|اتقا))/;
  var PREFIX_OK_SET = {}; PREFIX_OK.forEach(function (w) { PREFIX_OK_SET[w] = 1; });
  function colloquialWords(s) {
    var out = [];
    /* formal phrases that share a word with Egyptian: "لا حاجة إلى" (no need) */
    s = String(s || "").replace(/(لا|في)\s+حاجة|حاجة\s+(إلى|الى|ل)/g, " ");
    String(s || "").split(/[^ء-يً-ٟـ؟?]+/).forEach(function (w) {
      if (!w) return;
      var bare = w.replace(/[ً-ٟـ]/g, "").replace(/[؟?]+$/, ""), q = w.replace(/[ً-ٟـ]/g, "");
      var base = bare.replace(/^و/, "");
      if (MARK_SET[bare] || MARK_SET[q] || (bare !== base && MARK_SET[base] && base.length > 2)) { out.push(w); return; }
      if (bare.length > 4 && /(ة|ات|ية)$/.test(bare)) return;   /* nouns: فاتورة، بيانات */
      if (PREFIX_RE.test(bare) && !PREFIX_OK_SET[bare] && !PREFIX_OK_SET[base] && !PREFIX_OK_SET[base.replace(/^ف/, "")] && !FORMAL_LOOK.test(bare)) out.push(w);
    });
    return out;
  }
  function isColloquial(s) { return colloquialWords(s).length > 0; }

  /* ---------- dictionaries ---------- */
  var DICT = root.TamargiMsaDict = root.TamargiMsaDict || {};
  var exact = Object.create(null), frag = Object.create(null), pats = [], vals = Object.create(null), builtSig = "";
  var PH = /\{[A-Za-z0-9_]+\}/g;
  function escRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
  /* a key with {placeholders} is a pattern for a whole line: "تجربة مجانية: باقي {n}" -> "الفترة التجريبية: يتبقى {n}" */
  function compilePattern(key, val) {
    var names = key.match(PH) || [], lits = key.split(PH);
    if (!HAS_AR.test(lits.join(""))) return null;
    var need = lits.slice().sort(function (a, b) { return b.length - a.length; })[0].trim();
    return { val: val, names: names, need: need, re: new RegExp("^" + lits.map(escRe).join("([\\s\\S]*?)") + "$") };
  }
  function build() {
    var sig = Object.keys(DICT).map(function (g) { return g + ":" + Object.keys(DICT[g] || {}).length; }).join("|");
    if (sig === builtSig) return;
    builtSig = sig; exact = Object.create(null); frag = Object.create(null); pats = []; vals = Object.create(null);
    Object.keys(DICT).forEach(function (g) {
      var d = DICT[g] || {};
      Object.keys(d).forEach(function (k) {
        var key = norm(k), val = String(d[k]);
        if (!key || !HAS_AR.test(key)) return;
        exact[key] = val;
        if (val.search(PH) < 0) vals[norm(val)] = 1;
        if (key.search(PH) > -1) { var p = compilePattern(key, val); if (p) pats.push(p); return; }
        /* phrases (two words or more) and single colloquial words also apply inside longer strings */
        if (key.indexOf(" ") > 0 || isColloquial(key)) { var t = firstToken(key); if (t) (frag[t] = frag[t] || []).push(key); }
      });
    });
    Object.keys(frag).forEach(function (t) { frag[t].sort(function (a, b) { return b.length - a.length; }); });
    pats.sort(function (a, b) { return b.need.length - a.need.length; });
  }

  /* one line: exact, then patterns, then dictionary phrases, then rules on the parts no phrase replaced */
  function translateLine(line, depth) {
    var m = /^(\s*)([\s\S]*?)(\s*)$/.exec(line), lead = m[1], core = m[2], trail = m[3];
    if (!HAS_AR.test(core)) return line;
    var n = norm(core);
    if (exact[n] != null) return lead + exact[n] + trail;
    if (vals[n]) return line;   /* already a formal translation: never translate it again */
    for (var pi = 0; pi < pats.length; pi++) {
      var P = pats[pi]; if (P.need && n.indexOf(P.need) < 0) continue;
      var pm = P.re.exec(n);
      if (pm) return lead + P.val.replace(PH, function (ph) { var x = P.names.indexOf(ph); return x < 0 ? ph : depth ? pm[x + 1] : translateLine(pm[x + 1], 1); }) + trail;
    }
    /* the words of the line with where they start; a phrase may begin with punctuation or an emoji before its first word */
    var words = [], wre = /\S+/g, wm;
    while ((wm = wre.exec(n))) { var w0 = stripPunct(wm[0]); if (w0) words.push({ at: wm.index, w: w0 }); }
    var out = "", raw = "", i = 0, len = n.length, wp = 0;
    while (i < len) {
      if (i === 0 || !isLetter(n.charAt(i)) || !isLetter(n.charAt(i - 1))) {
        while (wp < words.length && words[wp].at + words[wp].w.length <= i) wp++;
        var list = wp < words.length ? frag[words[wp].w] : null, hit = null;
        if (list) {
          for (var j = 0; j < list.length; j++) {
            var k = list[j], last = k.charAt(k.length - 1);   /* a key ending in tatweel ("لـ") joins the next word */
            if (n.substr(i, k.length) === k && !(last !== "ـ" && isLetter(last) && isLetter(n.charAt(i + k.length))) &&
                !(isLetter(k.charAt(0)) && i > 0 && isLetter(n.charAt(i - 1)))) { hit = k; break; }
          }
        }
        if (hit) { out += applyRules(raw) + exact[hit]; raw = ""; i += hit.length; continue; }
      }
      raw += n.charAt(i); i++;
    }
    out += applyRules(raw);
    return lead + out + trail;
  }
  function translate(str) {
    if (str == null) return str;
    var s = String(str);
    if (!HAS_AR.test(s)) return s;
    build();
    /* re-renders repeat the same strings: results are cached until a dictionary changes */
    if (memoSig !== builtSig || memo.size > 20000) { memo.clear(); memoSig = builtSig; }
    var hit = memo.get(s);
    if (hit !== undefined) return hit;
    var out = s.indexOf("\n") < 0 ? translateLine(s, 0) : s.split("\n").map(function (x) { return translateLine(x, 0); }).join("\n");
    memo.set(s, out);
    return out;
  }
  var memo = new Map(), memoSig = "";

  /* ---------- DOM layer ---------- */
  var doc = root.document, mode = "off", observer = null, loaded = false, loading = false, waiters = [];
  var rec = typeof WeakMap === "function" ? new WeakMap() : null, tracked = [], seen = Object.create(null);
  var ATTRS = ["placeholder", "title", "aria-label", "alt"];
  var SKIP_TAGS = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, CODE: 1, PRE: 1, TEMPLATE: 1 };
  /* elements whose text is never rewritten (their attributes still are): a textarea's text is its value */
  var KEEP_TEXT = { TEXTAREA: 1 };
  var base = (function () {
    if (!doc) return "";
    var s = doc.currentScript || [].slice.call(doc.getElementsByTagName("script")).filter(function (x) { return /i18n-msa\.js/.test(x.src); })[0];
    return s && s.src ? s.src.replace(/i18n-msa\.js.*$/, "") : "assets/";
  })();

  /* should this element's text be formal? */
  function wanted(el) {
    if (!el || mode === "off") return false;
    for (var n = el; n && n.nodeType === 1; n = n.parentNode) {
      if (SKIP_TAGS[n.tagName]) return false;
      if (n.isContentEditable) return false;
      if (n.hasAttribute("data-no-msa")) return false;
      /* avatars show a person's initials ("مش" = Mona El-Sherif), never words */
      if (n.classList && (n.classList.contains("t-avatar") || n.classList.contains("lh-logo"))) return false;
      var a = n.getAttribute("data-msa");
      if (a === "off") return false;
      if (a === "force") return true;
    }
    return mode === "page";
  }
  function note(orig, out) {
    if (!loaded || !isColloquial(out)) return;
    var k = norm(orig); if (k.length > 400) k = k.slice(0, 400);
    seen[k] = (seen[k] || 0) + 1;
  }
  /* the shell caches an element's Arabic in data-ar / data-ar-<attr> the first time it switches language: keep that
     cache Egyptian (the authored text), so going back to مصري shows the original */
  function keepAuthored(el, attr) {
    if (attr) { if (el.hasAttribute("data-en-" + attr) && !el.hasAttribute("data-ar-" + attr)) el.setAttribute("data-ar-" + attr, el.getAttribute(attr) || ""); return; }
    var host = el.closest ? el.closest("[data-en]") : null;
    if (host && !host.hasAttribute("data-ar")) host.setAttribute("data-ar", host.innerHTML);
  }
  function doText(node) {
    var v = node.nodeValue;
    if (!v || !HAS_AR.test(v)) return;
    var r = rec && rec.get(node);
    if (r && r.out === v) return;
    if (node.parentNode && KEEP_TEXT[node.parentNode.tagName]) return;
    if (!wanted(node.parentNode)) return;
    var out = translate(v);
    note(v, out);
    if (out !== v) { keepAuthored(node.parentNode); node.nodeValue = out; if (rec) { rec.set(node, { orig: v, out: out }); tracked.push(node); } }
  }
  function doAttr(el, a) {
    var v = el.getAttribute(a);
    if (!v || !HAS_AR.test(v)) return;
    var r = rec && rec.get(el), key = "@" + a;
    if (r && r[key] && r[key].out === v) return;
    if (!wanted(el)) return;
    var out = translate(v);
    note(v, out);
    if (out !== v) { keepAuthored(el, a); el.setAttribute(a, out); if (rec) { if (!r) { r = {}; rec.set(el, r); tracked.push(el); } r[key] = { orig: v, out: out }; } }
  }
  function doEl(el) {
    for (var i = 0; i < ATTRS.length; i++) if (el.hasAttribute(ATTRS[i])) doAttr(el, ATTRS[i]);
    if (el.tagName === "INPUT" && /^(button|submit|reset)$/i.test(el.type) && el.value && HAS_AR.test(el.value)) {
      if (wanted(el)) { var o = el.value, out = translate(o); if (out !== o) el.value = out; }
    }
  }
  function walk(rootNode) {
    if (!rootNode) return;
    if (rootNode.nodeType === 3) { doText(rootNode); return; }
    if (rootNode.nodeType !== 1 && rootNode.nodeType !== 9 && rootNode.nodeType !== 11) return;
    if (rootNode.nodeType === 1) { if (SKIP_TAGS[rootNode.tagName]) return; doEl(rootNode); }
    var tw = doc.createTreeWalker(rootNode, 5 /* SHOW_ELEMENT | SHOW_TEXT */, {
      acceptNode: function (n) { return n.nodeType === 1 && SKIP_TAGS[n.tagName] ? 2 /* REJECT subtree */ : 1; }
    });
    var n;
    while ((n = tw.nextNode())) { if (n.nodeType === 3) doText(n); else doEl(n); }
  }
  function onMut(list) {
    if (!loaded) return;   /* the full pass after the dictionaries load covers everything added before */
    for (var i = 0; i < list.length; i++) {
      var m = list[i];
      if (m.type === "characterData") doText(m.target);
      else if (m.type === "attributes") { if (m.target.nodeType === 1) doAttr(m.target, m.attributeName); }
      else for (var j = 0; j < m.addedNodes.length; j++) walk(m.addedNodes[j]);
    }
  }
  function observe() {
    if (!doc || observer || typeof MutationObserver !== "function") return;
    observer = new MutationObserver(onMut);
    observer.observe(doc.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }
  /* put back the Egyptian text this layer wrote (only where our output is still on screen) */
  function restore() {
    var keep = [];
    tracked.forEach(function (n) {
      var r = rec.get(n); if (!r) return;
      if (n.nodeType === 3) { if (n.nodeValue === r.out) n.nodeValue = r.orig; rec.delete(n); return; }
      ATTRS.forEach(function (a) { var x = r["@" + a]; if (x && n.getAttribute(a) === x.out) n.setAttribute(a, x.orig); });
      rec.delete(n);
    });
    tracked = keep;
  }
  function loadDicts(done) {
    if (loaded || !doc) { if (done) done(); return; }
    if (done) waiters.push(done);
    if (loading) return;
    loading = true;
    var names = Object.keys(GROUPS), left = names.length;
    var fin = function () { if (--left > 0) return; loaded = true; loading = false; build(); var w = waiters; waiters = []; w.forEach(function (f) { f(); }); };
    names.forEach(function (g) {
      if (DICT[g]) { fin(); return; }
      var s = doc.createElement("script"); s.src = base + "i18n/msa-" + g + ".js"; s.async = false;
      s.onload = fin; s.onerror = fin; (doc.head || doc.documentElement).appendChild(s);
    });
  }
  var waitTimer = null;
  function hideUntilReady(on) {
    if (!doc) return;
    var h = doc.documentElement;
    if (on) {
      if (!doc.getElementById("t-msa-style")) {
        var st = doc.createElement("style"); st.id = "t-msa-style"; st.textContent = "html.t-msa-wait body{visibility:hidden}";
        (doc.head || h).appendChild(st);
      }
      h.classList.add("t-msa-wait");
      clearTimeout(waitTimer); waitTimer = setTimeout(function () { h.classList.remove("t-msa-wait"); }, 2500);
    } else { clearTimeout(waitTimer); h.classList.remove("t-msa-wait"); }
  }
  /* mode: "off" (English or Egyptian), "force" (only [data-msa="force"] regions), "page" (the whole document) */
  function setMode(next) {
    if (next !== "page" && next !== "force") next = "off";
    var prev = mode;
    if (next === prev) return;
    mode = next;
    if (!doc) return;
    if (prev === "page" && rec) restore();
    if (mode === "off") { if (observer) { observer.disconnect(); observer = null; } if (rec) restore(); hideUntilReady(false); return; }
    observe();
    if (!loaded && mode === "page") hideUntilReady(true);
    loadDicts(function () { if (mode !== "off") walk(doc.documentElement); hideUntilReady(false); });
    if (loaded) walk(doc.documentElement);
  }

  function missing() {
    return Object.keys(seen).sort(function (a, b) { return seen[b] - seen[a]; })
      .map(function (k) { return { text: k, words: colloquialWords(translate(k)), count: seen[k] }; })
      .filter(function (x) { return x.words.length; });
  }

  var API = {
    GROUPS: GROUPS, RULES: RULES,
    translate: translate,
    /* text that leaves the clinic for a patient (WhatsApp, SMS, prints): always formal when it is Arabic */
    patient: function (s) { return translate(s); },
    norm: norm, isColloquial: isColloquial, colloquialWords: colloquialWords,
    hasEntry: function (s) { build(); return exact[norm(s)] != null; },
    lookup: function (s) { build(); var v = exact[norm(s)]; return v == null ? null : v; },
    size: function () { build(); return Object.keys(exact).length; },
    setMode: setMode, mode: function () { return mode; }, ready: function (fn) { loadDicts(fn); },
    refresh: function () { builtSig = ""; memo.clear(); build(); if (doc && mode !== "off") walk(doc.documentElement); },
    missing: missing,
    coverage: function () {
      var m = missing(), total = 0; Object.keys(seen).forEach(function (k) { total += seen[k]; });
      return { mode: mode, dictionary: API.size(), missing: m.length, list: m.map(function (x) { return x.text; }) };
    }
  };
  root.TamargiMsa = API;
  /* the dictionaries load in the same parse as this script (before shell.js and the screen's own script), so text built
     at load time (a WhatsApp link, a printed card) is already formal; a script added later falls back to async loading */
  API._loaded = function () { loaded = true; loading = false; builtSig = ""; build(); var w = waiters; waiters = []; w.forEach(function (f) { f(); }); };
  if (doc && doc.readyState === "loading" && doc.currentScript && !doc.currentScript.async && !doc.currentScript.defer) {
    loading = true;
    doc.write(Object.keys(GROUPS).map(function (g) { return '<script src="' + base + "i18n/msa-" + g + '.js"><\/script>'; }).join("") +
      '<script src="' + base + 'i18n/msa-ready.js"><\/script>');
  }
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : globalThis);
