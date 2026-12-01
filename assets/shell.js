/* =====================================================================
   Tamargi prototype shell — shell.js
   Include at the end of <body>, AFTER the shared demo data:
     <script src="../assets/demo-data.js"></script>
     <script src="../assets/shell.js"></script>
   What it does
   - Wraps <main id="screen"> in the app shell: top bar (clinic, search,
     role switcher, AR/EN toggle, theme toggle) + side nav of all screens.
   - AR/EN: flips <html dir/lang>; swaps text of any element carrying
     data-en (Arabic is the authored default, cached into data-ar).
     Also data-en-placeholder / data-en-title / data-en-aria-label.
   - Feature guide: every [data-note] (English) / [data-note-ar] gets a numbered
     magenta pin + an entry in the floating "Feature guide" panel.
   - States: elements with [data-state="name"] are alternative states of the
     screen (e.g. results / no-results). A state switcher appears in the spec
     strip; only the active state is shown. Deep link: #state=name
   - Helpers: [data-open="#id"] shows a hidden modal/drawer, [data-close]
     hides the nearest .t-scrim/.t-drawer, [data-toast="text"] shows a toast,
     [data-href="file.html"] navigates. window.Tamargi.toast(msg).
   - Body options: data-shell="bare" (setup wizard, clinic public page: top bar
     without side nav), data-shell="public" (marketing site, sign-up, checkout: slim
     public header + footer, no app chrome, no switchers),
     data-screen="file-name" (auto-detected from the URL otherwise).
   - Brand: Care Cradle mark (assets/brand/*.svg) in the top bar, lockup in
     bare/public pages; favicon, apple-touch-icon and theme-color are injected.
   - Deep link: ?org=<id>[&branch=<id>] picks the organization (and branch) on load
     (ignored when unknown) and remembers it like a manual switch.
   - Languages: clinic-team screens offer three (العربية الفصحى / مصري / English, a compact menu); patient-facing
     screens (meta { patient: true }: the clinic website and the prints handed to patients) offer two (العربية /
     English) and their Arabic is always formal. Code keeps lang "ar" | "en"; the Arabic variety ("eg" | "msa")
     is localStorage tamargi.arVariety (default "eg"); deep link ?lang=eg|msa|en. assets/i18n-msa.js
     (TamargiMsa) rewrites the Egyptian copy to formal Arabic at render time. Tamargi.variety() -> "eg" | "msa" |
     null (English); Tamargi.toPatient(text) = text sent to a patient (WhatsApp/SMS), always formal Arabic.
   - Screen meta: { tier: 2 } marks a polyclinic-plan screen (nav + spec strip badge).
     { phase: "later" } marks a later-release module (badge "مرحلة لاحقة").
   - Tenancy: ORG switcher (Organization = tenant) + BRANCH switcher in the
     top bar. One person can belong to several orgs (switch without re-login).
     Owner (and "all screens" view) also gets "كل الفروع". An org with one branch
     shows the branch name statically. Body data-org="nile" pins a screen's sample
     org at load. Inside <main>, [data-branch="tor gam"] elements only show for
     those branches (all show under "كل الفروع"); .t-only-all shows only under
     "كل الفروع"; [data-branch-name] is filled with the current branch name.
     Event: document "tamargi:scope" {org, branch}. API: Tamargi.scope().
   - Context: orgs/branches come from assets/demo-data.js (window.TamargiData,
     also Tamargi.data). Tamargi.ctx is ONE live object (same reference, updated in
     place): {org, branch, all, role, lang, mismatch, branches[], allowed[], orgRec,
     branchRec, branchName}. Tamargi.onCtx(fn) subscribes (fn(ctx, reason); reason =
     init|org|branch|role|lang) and returns an unsubscribe fn. Document event
     "tamargi:ctx" (detail = ctx copy + reason) fires together with "tamargi:scope".
     Tamargi.setCtx({org, branch}) switches programmatically (validated).
     Selection persists in localStorage (tamargi.org, tamargi.branch.<org>).
     Body data-org-default="nile": org used when the viewer has never picked one
     (data-driven screens render the CURRENT org instead of pinning data-org).
     Tamargi.scopeNotice({org, branch, needBranch, what:{ar,en}, key, host}) shows or
     clears a "wrong organization / wrong branch / pick one branch" notice with switch
     buttons and returns {ok, reason}. Tamargi.clearNotice(key). Tamargi.tx(ar, en).
   - Feedback: floating "ملاحظات / Feedback" button on every page (opt out with
     body data-feedback="off"). Posts to /api/feedback; unsent items queue in localStorage.
   - Connection + offline mode: Tamargi.net {online(), mode(), set("online"|"offline"), pending(), list(),
     enqueue({kind, ar, en, screen, ref}) -> id, syncNow(), onChange(fn) -> unsubscribe, toast(ar, en), hint(),
     progress(), lastSync(), seedDemo(), clearSent(), kinds}. Outbox in localStorage "tamargi.outbox", mode in
     "tamargi.net", deep link ?net=offline|online, html.is-offline, a top-bar pill (all modes but public) and an
     offline strip. kinds: queue, register, vitals, visit, rx, print, payment, cashclose, booking, message.
   - Feedback + Feature guide: icon buttons in the top bar at every width (app pages, hub and public site), <= 640 px
     inside a "more" menu; nothing floats over the page. Tamargi.debugOverlap() lists fixed layers
     (and sticky ones marked [data-floating]) that cover a visible control.
   - People: role "secretary" (doctor's assistant). Tamargi.ctx.user (staff id) and ctx.doctor; Tamargi.can(perm)
     from D.rolePerms; Tamargi.switchUser({title, onDone}) = pick a person + 4-digit PIN (demo 1234, 3 wrong tries
     -> 30 s wait), also from the top-bar avatar. Fires onCtx(fn) with reason "user".
   - Helpers for screens: Tamargi.timeSelect({value: "17:30", from, to, step, lang, id, label}) -> <select> with
     Arabic clock labels; Tamargi.patientBanner(host, patientId, {appt, doctor, compact, sticky, debt: "full"|
     "discreet"|"hidden"}); Tamargi.icon(name, cls) -> <svg>; Tamargi.refresh().
   No external dependencies. Persists lang/theme/role/notes/org/branch/user/net in
   localStorage (wrapped in try/catch; page works without it).
   ===================================================================== */
(function () {
  "use strict";

  /* ---------- Screen registry (single source of truth for the nav) ---------- */
  var GROUPS = [
    { id: "reception",  ar: "الاستقبال والدور",       en: "Reception & queue" },
    { id: "clinical",   ar: "ملف المريض والكشف",      en: "Patient file & visit" },
    { id: "rx",         ar: "الروشتة",                en: "Prescriptions" },
    { id: "scheduling", ar: "المواعيد",               en: "Scheduling" },
    { id: "billing",    ar: "الحسابات والخزنة",        en: "Billing & cash" },
    { id: "owner",      ar: "لوحة المالك والتقارير",   en: "Owner dashboard & reports" },
    { id: "setup",      ar: "الإعداد والإعدادات",      en: "Setup & settings" },
    { id: "multi",      ar: "تعدد الفروع والمخزون",    en: "Branches, stock & equipment" },
    { id: "site",       ar: "الموقع والاشتراك",        en: "Website & sign-up" }
  ];
  var SCREENS = [
    /* Reception & queue */
    { f: "reception-queue",        g: "reception",  icon: "queue",    roles: ["reception"], home: "reception", ar: "الدور المباشر",          en: "Live queue" },
    { f: "patient-search",         g: "reception",  icon: "search",   roles: ["reception", "doctor", "nurse"], ar: "البحث عن مريض", en: "Patient search" },
    { f: "patient-quick-register", g: "reception",  icon: "user",     roles: ["reception"], ar: "تسجيل سريع",               en: "Quick register" },
    { f: "chat-inbox",             g: "reception",  icon: "chat",     roles: ["reception"], ar: "رسائل المرضى",            en: "Patient chat inbox" },
    { f: "sync-status",            g: "reception",  icon: "wifi",     roles: ["reception", "owner", "doctor", "nurse"], ar: "الشغل من غير نت والمزامنة", en: "Offline & sync" },
    /* Patient file & visit */
    { f: "doctor-home",            g: "clinical",   icon: "home",     roles: ["doctor"], home: "doctor", ar: "يوم الطبيب",          en: "Doctor's day" },
    { f: "nurse-vitals",           g: "clinical",   icon: "heart",    roles: ["nurse"], home: "nurse", ar: "التمريض والعلامات الحيوية", en: "Nurse station & vitals" },
    { f: "patient-file",           g: "clinical",   icon: "file",     roles: ["doctor", "nurse", "reception"], ar: "ملف المريض", en: "Patient file" },
    { f: "visit-note",             g: "clinical",   icon: "edit",     roles: ["doctor"], ar: "الكشف",                   en: "Visit workspace" },
    { f: "specialty-tools",        g: "clinical",   icon: "stethoscope", roles: ["doctor", "nurse", "owner"], ar: "أدوات التخصص", en: "Specialty tools" },
    { f: "lab-orders",             g: "clinical",   icon: "flask",    roles: ["doctor", "nurse", "reception"], ar: "التحاليل والأشعة المطلوبة", en: "Lab & imaging tracking" },
    { f: "vaccination-card",       g: "clinical",   icon: "syringe",  roles: ["doctor", "nurse", "reception"], ar: "التطعيمات وكارت التطعيم", en: "Vaccinations & card" },
    /* Prescriptions */
    { f: "prescription-builder",   g: "rx",         icon: "rx",       roles: ["doctor"], ar: "كتابة الروشتة",           en: "Write prescription" },
    { f: "prescription-print",     g: "rx",         icon: "print",    roles: ["doctor", "reception"], patient: true, ar: "طباعة الروشتة والشهادات", en: "Rx & certificate print" },
    { f: "rx-favourites",          g: "rx",         icon: "star",     roles: ["doctor"], ar: "المفضلة وروشتات جاهزة",   en: "Favourites & Rx sets" },
    { f: "drug-directory",         g: "rx",         icon: "pill",     roles: ["doctor"], ar: "دليل الأدوية",            en: "Drug directory" },
    { f: "lab-request-print",      g: "rx",         icon: "flask",    roles: ["doctor", "reception"], patient: true, ar: "طلب التحاليل والأشعة", en: "Lab & imaging request" },
    { f: "sick-leave-print",       g: "rx",         icon: "letter",   roles: ["doctor", "reception"], patient: true, ar: "شهادة الإجازة المرضية", en: "Sick-leave certificate" },
    { f: "referral-letter",        g: "rx",         icon: "letter",   roles: ["doctor"], patient: true, ar: "خطاب تحويل",              en: "Referral letter" },
    /* Scheduling */
    { f: "appointments-calendar",  g: "scheduling", icon: "calendar", roles: ["reception", "doctor", "owner"], ar: "جدول المواعيد", en: "Appointments calendar" },
    { f: "appointment-book",       g: "scheduling", icon: "plus",     roles: ["reception"], ar: "حجز موعد",                en: "Book appointment" },
    { f: "doctor-schedule",        g: "scheduling", icon: "clock",    roles: ["owner", "doctor"], ar: "مواعيد عمل الطبيب والإجازات", en: "Doctor hours & leaves" },
    /* Billing & cash */
    { f: "cashier-checkout",       g: "billing",    icon: "cash",     roles: ["reception"], ar: "الخزنة — تحصيل",          en: "Cashier checkout" },
    { f: "receipt-print",          g: "billing",    icon: "receipt",  roles: ["reception"], patient: true, ar: "معاينة طباعة الإيصال",    en: "Receipt print preview" },
    { f: "invoice-detail",         g: "billing",    icon: "receipt",  roles: ["reception", "owner"], ar: "الفاتورة والمرتجع", en: "Invoice & credit note" },
    { f: "patient-account",        g: "billing",    icon: "wallet",   roles: ["reception", "owner"], ar: "حساب العميل", en: "Customer account" },
    { f: "cash-close",             g: "billing",    icon: "lock",     roles: ["reception", "owner"], ar: "تقفيل الخزنة",        en: "Cashier shift close" },
    { f: "packages-plans",         g: "billing",    icon: "template", roles: ["reception", "doctor", "owner"], tier: 2, ar: "الباقات وخطط العلاج", en: "Packages & treatment plans" },
    { f: "insurance-billing",      g: "billing",    icon: "building", roles: ["reception", "owner"], ar: "الشركات والتأمين",         en: "Companies & insurance" },
    /* Owner dashboard & reports */
    { f: "owner-dashboard",        g: "owner",      icon: "chart",    roles: ["owner"], home: "owner", ar: "لوحة المالك",        en: "Owner dashboard" },
    { f: "reports",                g: "owner",      icon: "download", roles: ["owner"], ar: "التقارير وسجل النشاط",     en: "Reports & activity log" },
    { f: "commission-settlement",  g: "owner",      icon: "wallet",   roles: ["owner", "doctor"], ar: "تسوية نسبة الدكاترة",   en: "Doctor commission settlement" },
    /* Setup & settings */
    { f: "onboarding-wizard",      g: "setup",      icon: "check",    roles: ["owner"], ar: "تجهيز العيادة (التجربة)",  en: "Clinic setup (trial)" },
    { f: "settings-clinic",        g: "setup",      icon: "settings", roles: ["owner"], ar: "بيانات العيادة والقواعد",  en: "Clinic profile & rules" },
    { f: "services-prices",        g: "setup",      icon: "tag",      roles: ["owner"], ar: "الخدمات والأسعار والخصومات", en: "Services, fees & discounts" },
    { f: "settings-users-roles",   g: "setup",      icon: "users",    roles: ["owner"], ar: "المستخدمون والصلاحيات",   en: "Users & roles" },
    { f: "settings-letterhead",    g: "setup",      icon: "file",     roles: ["owner", "doctor"], ar: "ترويسة الروشتة والإيصال", en: "Letterhead" },
    { f: "settings-templates",     g: "setup",      icon: "note",     roles: ["doctor", "owner"], ar: "قوالب الكشف والاختصارات", en: "Visit templates & shortcuts" },
    { f: "subscription-plan",      g: "setup",      icon: "card",     roles: ["owner"], ar: "الاشتراك والتجربة",       en: "Subscription & trial" },
    { f: "clinic-web-page",        g: "setup",      icon: "globe",    roles: ["public"], patient: true, ar: "صفحة العيادة للمرضى",      en: "Clinic public page" },
    /* Branches, stock & equipment */
    { f: "org-branches",           g: "multi",      icon: "building", roles: ["owner"], tier: 2, ar: "المنشأة والفروع",          en: "Organization & branches" },
    { f: "rooms",                  g: "multi",      icon: "door",     roles: ["owner", "reception"], tier: 2, ar: "الغرف والعيادات",   en: "Rooms & chairs" },
    { f: "doctors-branches",       g: "multi",      icon: "users",    roles: ["owner", "doctor"], tier: 2, ar: "الأطباء والفروع",     en: "Doctors & branches" },
    { f: "stock",                  g: "multi",      icon: "box",      roles: ["owner", "nurse", "reception"], ar: "مخزون العيادة", en: "Clinic stock" },
    { f: "equipment",              g: "multi",      icon: "device",   roles: ["owner"], phase: "later", ar: "سجل الأجهزة",          en: "Equipment register" },
    /* Website & sign-up (public: no sign-in) */
    { f: "site-home",              g: "site",       icon: "globe",    roles: ["public"], ar: "موقع تمرجي",               en: "Tamargi website" },
    { f: "signup",                 g: "site",       icon: "user",     roles: ["public"], ar: "إنشاء حساب",               en: "Sign up" },
    { f: "signup-verify",          g: "site",       icon: "mail",     roles: ["public"], ar: "تأكيد الموبايل",           en: "Confirm mobile" },
    { f: "signup-plan",            g: "site",       icon: "tag",      roles: ["public"], ar: "اختيار الباقة",             en: "Choose a plan" },
    { f: "checkout-paymob",        g: "site",       icon: "card",     roles: ["public"], ar: "صفحة الدفع",               en: "Checkout" },
    { f: "checkout-instapay",      g: "site",       icon: "qr",       roles: ["public"], ar: "الدفع بإنستاباي",           en: "Pay with InstaPay" },
    { f: "payment-3ds",            g: "site",       icon: "lock",     roles: ["public"], ar: "تأكيد البطاقة برمز البنك",   en: "Card check (bank code)" },
    { f: "payment-result",         g: "site",       icon: "check",    roles: ["public"], ar: "نتيجة الدفع",               en: "Payment result" }
  ];
  /* Screen labels (AR/EN) by stable screen id = file name without .html. One map for the nav, the
     hub, the feedback widget and feedback-admin. Unknown ids fall back to the id itself. */
  var HUB_SCREEN = { f: "index", ar: "دليل النموذج", en: "Prototype hub" };
  /* Pages outside the product nav that still need a label (hub link, feedback widget, admin). */
  var EXTRA_SCREENS = [{ f: "logo-vote", ar: "تصويت الشعار", en: "Logo vote" }];
  var SCREEN_LABELS = {};
  SCREENS.concat([HUB_SCREEN], EXTRA_SCREENS).forEach(function (s) { SCREEN_LABELS[s.f] = { ar: s.ar, en: s.en }; });
  function screenIdFrom(p) {
    var last = String(p || "").split(/[?#]/)[0].split("/").filter(Boolean).pop() || "index";
    var id = last.replace(/\.html?$/i, "").toLowerCase();
    return /^[a-z0-9-]+$/.test(id) ? id : "";
  }
  function screenLabel(id) { return SCREEN_LABELS[id] || { ar: id || "", en: id || "" }; }
  /* body data-shell="registry" (feedback-admin): expose the registry only, build no UI. */
  /* ---------- Favicon, app icon, theme colour (every page) ---------- */
  var scriptEl = document.currentScript || document.querySelector('script[src*="shell.js"]');
  var assetsBase = scriptEl ? scriptEl.src.replace(/shell\.js(\?.*)?$/, "") : "../assets/";
  var brandBase = assetsBase + "brand/";
  (function () {
    var head = document.head || document.getElementsByTagName("head")[0];
    if (!head) return;
    function add(tag, attrs) { var n = document.createElement(tag); for (var k in attrs) n.setAttribute(k, attrs[k]); head.appendChild(n); return n; }
    if (!head.querySelector('link[rel="icon"]')) add("link", { rel: "icon", type: "image/svg+xml", href: brandBase + "favicon.svg" });
    if (!head.querySelector('link[rel="apple-touch-icon"]')) add("link", { rel: "apple-touch-icon", href: brandBase + "app-icon.svg" });
    if (!head.querySelector('meta[name="theme-color"]')) add("meta", { name: "theme-color", content: "#2944A8" });
  })();
  function setThemeColor(dark) { var m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute("content", dark ? "#0E1424" : "#2944A8"); }
  if (document.body && document.body.getAttribute("data-shell") === "registry") {
    window.Tamargi = { screens: SCREENS, groups: GROUPS, screenLabel: screenLabel, screenIdFrom: screenIdFrom };
    return;
  }
  var ROLES = [
    { id: "all",      ar: "كل الشاشات",  en: "All screens" },
    { id: "reception", ar: "الاستقبال",   en: "Receptionist" },
    { id: "doctor",    ar: "الطبيب",      en: "Doctor" },
    { id: "nurse",     ar: "التمريض",     en: "Nurse" },
    { id: "cashier",   ar: "الخزنة",      en: "Cashier" },
    { id: "owner",     ar: "المالك",      en: "Owner" },
    { id: "manager",   ar: "مدير الفرع",  en: "Branch manager" },
    { id: "secretary", ar: "سكرتارية الدكتور", en: "Doctor's assistant" }
  ];
  /* screens a role works on (the others stay in the nav, dimmed). Cashier: billing + the queue and search;
     manager: the owner's screens for his branch. */
  function roleUses(s, role) {
    if (role === "all") return true;
    if (role === "cashier") return s.g === "billing" || s.f === "reception-queue" || s.f === "patient-search" || s.f === "sync-status";
    if (role === "manager") return s.roles.indexOf("owner") > -1 || s.roles.indexOf("reception") > -1 && s.g !== "reception";
    return s.roles.indexOf(role) > -1;
  }
  /* ---------- Tenancy model: Organization (tenant) → Branch → Room ----------
     Built from the shared FAKE dataset (assets/demo-data.js). The demo person (Dr. Ahmed)
     belongs to 2 orgs: his own solo clinic and a polyclinic where he works in 2 branches. */
  var DATA = window.TamargiData || null;
  var ORGS = DATA ? DATA.orgs.map(function (o) {
    return { id: o.id, ar: o.ar, en: o.en, roleAr: o.myRoleAr, roleEn: o.myRoleEn, planAr: o.planAr, planEn: o.planEn,
      branches: DATA.branchesOf(o.id).map(function (b) {
        return { id: b.id, ar: b.ar, en: b.en,
          rooms: DATA.rooms.filter(function (r) { return r.branch === b.id; }).length,
          doctors: DATA.doctorsIn({ org: o.id, branch: b.id }).length };
      }) };
  }) : [ { id: "demo", ar: "عيادة تجريبية", en: "Demo clinic", roleAr: "مالك", roleEn: "Owner", planAr: "", planEn: "",
           branches: [ { id: "main", ar: "الفرع الرئيسي", en: "Main branch", rooms: 1, doctors: 1 } ] } ];
  if (!DATA && window.console) console.warn("Tamargi: load assets/demo-data.js before shell.js");
  /* Branches each role may see in the demo (reception/nurse are assigned to one branch). */
  var ROLE_BRANCHES = { reception: ["main", "tor", "msh"], cashier: ["main", "tor", "msh"], manager: ["main", "tor", "msh"], nurse: ["main", "tor", "msh"], secretary: ["main", "tor", "msh"] };   /* orgs not listed fall back to their first branch */

  /* ---------- Icon sprite ---------- */
  var I = {
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20c0-3.5 3-5.5 7-5.5s7 2 7 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M22 20c0-3-2-5-5-5.4"/>',
    queue: '<path d="M9 6h11M9 12h11M9 18h11M4 6h1M4 12h1M4 18h1"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    file: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/>',
    rx: '<rect x="3" y="8.5" width="18" height="7" rx="3.5" transform="rotate(-45 12 12)"/><path d="M8.5 8.5l7 7"/>',
    cash: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/>',
    receipt: '<path d="M5 3h14v18l-2.5-1.5L14 21l-2-1.5L10 21l-2.5-1.5L5 21z"/><path d="M9 8h6M9 12h6"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    settings: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
    chat: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
    alert: '<path d="M12 3l9.5 17h-19z"/><path d="M12 10v4M12 17.5h.01"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    print: '<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 14h12v7H6z"/>',
    phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    heart: '<path d="M3 12h4l2-5 4 10 2-5h6"/>',
    star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
    chevron: '<path d="M9 6l6 6-6 6"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    door: '<path d="M6 21V4h12v17M3 21h18M14 12h.01"/>',
    bell: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
    note: '<path d="M4 4h16v12H8l-4 4z"/><path d="M8 9h8M8 12h5"/>',
    send: '<path d="M4 12l16-8-6 16-2.5-6.5z"/>',
    home: '<path d="M3 11l9-7 9 7M5 10v10h14V10"/>',
    template: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 9v12"/>',
    card: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>',
    filter: '<path d="M3 5h18l-7 8v6l-4-2v-4z"/>',
    download: '<path d="M12 4v11M7 10l5 5 5-5M4 20h16"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
    call: '<path d="M3 10v4h3l7 4V6L6 10z"/><path d="M17 9a4 4 0 0 1 0 6"/>',
    wallet: '<path d="M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a1 1 0 0 1-1-1z"/><path d="M4 7V6a2 2 0 0 1 2-2h10v3M16 13.5h.01"/>',
    tag: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.2"/>',
    logout: '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>',
    building: '<path d="M4 21V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16M15 9h4a1 1 0 0 1 1 1v11M2 21h20M8 8h3M8 12h3M8 16h3"/>',
    pin: '<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
    box: '<path d="M3 7.5L12 3l9 4.5v9L12 21l-9-4.5z"/><path d="M3 7.5l9 4.5 9-4.5M12 12v9"/>',
    device: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4M7 10h2l1.5-2.5 2 5L14 10h3"/>',
    swap: '<path d="M7 4L4 7l3 3M4 7h13M17 20l3-3-3-3M20 17H7"/>',
    chevdown: '<path d="M6 9l6 6 6-6"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
    qr: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3"/>',
    stethoscope: '<path d="M6 3v6a5 5 0 0 0 10 0V3"/><path d="M11 14v2a5 5 0 0 0 10 0v-1"/><circle cx="21" cy="13" r="1.5"/>',
    baby: '<circle cx="12" cy="8" r="4.5"/><path d="M10.3 8h.01M13.7 8h.01M10.5 10.2a2 2 0 0 0 3 0"/><path d="M7 21c0-3 2.2-5 5-5s5 2 5 5"/>',
    scale: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M8 9a5 5 0 0 1 8 0M12 9l1.5-2"/>',
    ruler: '<rect x="2" y="8" width="20" height="8" rx="1.5"/><path d="M6 8v3M10 8v4M14 8v3M18 8v4"/>',
    flask: '<path d="M9 3h6M10 3v6L4.5 18.5A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.5-2.5L14 9V3"/><path d="M7.5 15h9"/>',
    syringe: '<path d="M18 2l4 4M20 4l-3 3M17 7l-9.5 9.5L4 20M14 4l6 6M7 13l4 4M10 10l2 2M13 7l2 2"/>',
    wifi: '<path d="M2 8.8a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0"/><path d="M12 20h.01"/>',
    "wifi-off": '<path d="M3 3l18 18M8.5 16a5 5 0 0 1 7 0M5 12.5a10 10 0 0 1 4.2-2.6M2 8.8a15 15 0 0 1 5.4-3.3M14.5 9.6A10 10 0 0 1 19 12.5M16.6 5.5A15 15 0 0 1 22 8.8"/><path d="M12 20h.01"/>',
    pill: '<rect x="2.5" y="8.5" width="19" height="7" rx="3.5" transform="rotate(-45 12 12)"/><path d="M8.5 8.5l7 7"/>',
    letter: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 12h8M8 16h5"/><circle cx="16.5" cy="17" r="1.5"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M9 21h6"/>',
    upload: '<path d="M12 20V9M7 14l5-5 5 5M4 4h16"/>',
    "whatsapp-line": '<path d="M20.5 11.8A8.5 8.5 0 0 1 8 19.3L3.5 20.5l1.2-4.3A8.5 8.5 0 1 1 20.5 11.8z"/><path d="M9 8.5c0 3.5 3 6.5 6.5 6.5l1-1.6-2-1-1 1A4 4 0 0 1 11 11l1-1-1-2z"/>',
    sync: '<path d="M20 11a8 8 0 0 0-14.3-4.9L4 8M4 4v4h4M4 13a8 8 0 0 0 14.3 4.9L20 16M20 20v-4h-4"/>'
  };

  /* ---------- Storage (never required) ---------- */
  function load(k, d) { try { var v = localStorage.getItem("tamargi." + k); return v === null ? d : v; } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem("tamargi." + k, v); } catch (e) { /* ignore */ } if (k === "role") { try { sessionStorage.setItem("tamargi.role", v); } catch (e2) { /* ignore */ } } }
  /* the role is kept per tab (a nurse tab and a doctor tab side by side); a new tab starts from the last role picked */
  function tabRole() { try { return sessionStorage.getItem("tamargi.role"); } catch (e) { return null; } }

  var html = document.documentElement;
  var body = document.body;
  var screensBase = assetsBase.replace(/assets\/$/, "screens/");

  var current = body.getAttribute("data-screen") || (location.pathname.split("/").pop() || "").replace(/\.html?$/, "");
  var state = {
    lang: load("lang", "ar"),
    arVariety: load("arVariety", "eg"),   /* "eg" Egyptian (the authored copy) | "msa" formal Arabic, staff screens */
    theme: load("theme", "auto"),
    role: tabRole() || load("role", "all"),
    notes: load("notes", "off") === "on",
    org: load("org", null),
    branch: null,
    menu: null,         /* "org" | "branch" | "net" | "more" | null — which top-bar menu is open */
    user: null          /* staff id picked with "switch user" (null = the default person for the role) */
  };
  var pageOrg = body.getAttribute("data-org");
  if (!state.org) state.org = body.getAttribute("data-org-default") || ORGS[0].id;   /* viewer never picked one */
  if (pageOrg) state.org = pageOrg;          /* static screen pins its sample org at load (not saved) */
  if (!ORGS.some(function (o) { return o.id === state.org; })) state.org = ORGS[0].id;
  /* deep link: ?role=<id> opens the screen as that role (saved like the role switch; journeys use it) */
  (function () {
    var m = /[?&]role=([a-z]+)/.exec(String(location.search || ""));
    if (m && ROLES.some(function (r) { return r.id === m[1]; }) && m[1] !== state.role) { state.role = m[1]; save("role", m[1]); save("user." + state.org, ""); }
  })();
  if (!ROLES.some(function (r) { return r.id === state.role; })) state.role = "all";
  if (state.lang !== "en") state.lang = "ar";
  if (state.arVariety !== "msa") state.arVariety = "eg";
  /* deep link: ?lang=eg|msa|en (saved like the language menu) */
  (function () {
    var m = /[?&]lang=(eg|msa|en|ar)\b/.exec(String(location.search || ""));
    if (!m) return;
    if (m[1] === "en") state.lang = "en"; else { state.lang = "ar"; if (m[1] !== "ar") state.arVariety = m[1]; }
    save("lang", state.lang); save("arVariety", state.arVariety);
  })();
  state.user = load("user." + state.org, null);
  /* deep link: ?org=<id>[&branch=<id>] (validated; unknown ids are ignored) */
  (function () {
    var q = {}; String(location.search || "").replace(/^\?/, "").split("&").forEach(function (kv) {
      var p = kv.split("="); if (p[0]) { try { q[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || ""); } catch (e) { /* bad escape */ } }
    });
    var o = q.org && ORGS.filter(function (x) { return x.id === q.org; })[0];
    if (!o) return;
    state.org = o.id; save("org", o.id);
    if (q.branch && (q.branch === "all" || o.branches.some(function (b) { return b.id === q.branch; }))) save("branch." + o.id, q.branch);
  })();

  /* ---------- Tenancy scope helpers ---------- */
  function orgById(id) { return ORGS.filter(function (o) { return o.id === id; })[0] || ORGS[0]; }
  function curOrg() { return orgById(state.org); }
  function canSeeAll() { return state.role === "all" || state.role === "owner"; }
  function allowedBranches() {
    var o = curOrg(), lim = ROLE_BRANCHES[state.role];
    /* a desk role works in the branches where the clinic has someone in that role (the person changes with the branch) */
    var staffed = lim && DATA ? o.branches.filter(function (b) {
      return DATA.staff.some(function (m) { return m.org === o.id && m.status !== "inactive" && m.status !== "invited" && m.grants.some(function (g) { return g.role === state.role && (g.branches === "all" || g.branches.indexOf(b.id) > -1); }); });
    }) : [];
    var list = staffed.length ? staffed : lim ? o.branches.filter(function (b) { return lim.indexOf(b.id) > -1; }) : o.branches.slice();
    return list.length ? list : o.branches.slice(0, 1);
  }
  function resolveBranch() {
    var allowed = allowedBranches(), stored = load("branch." + state.org, null);
    var ok = function (id) { return (id === "all" && canSeeAll() && curOrg().branches.length > 1) || allowed.some(function (b) { return b.id === id; }); };
    if (state.branch && ok(state.branch)) return;
    state.branch = stored && ok(stored) ? stored : allowed[0].id;
  }
  function branchName(id) {
    if (id === "all") return state.lang === "en" ? "All branches" : "كل الفروع";
    var b = curOrg().branches.filter(function (x) { return x.id === id; })[0];
    return b ? (state.lang === "en" ? b.en : b.ar) : "";
  }
  resolveBranch();

  function t(o) { return state.lang === "en" ? o.en : o.ar; }
  function icon(name, cls) { return '<svg class="t-icon ' + (cls || "") + '" aria-hidden="true"><use href="#i-' + name + '"/></svg>'; }
  function el(tag, attrs, inner) {
    var n = document.createElement(tag);
    if (attrs) for (var k in attrs) n.setAttribute(k, attrs[k]);
    if (inner != null) n.innerHTML = inner;
    return n;
  }

  /* ---------- Sprite ---------- */
  var sprite = '<svg xmlns="http://www.w3.org/2000/svg" style="display:none">';
  for (var key in I) sprite += '<symbol id="i-' + key + '" viewBox="0 0 24 24">' + I[key] + "</symbol>";
  sprite += "</svg>";
  body.insertAdjacentHTML("afterbegin", sprite);

  /* ---------- Build shell ---------- */
  var main = document.getElementById("screen") || document.querySelector("main");
  var pub = body.getAttribute("data-shell") === "public";            /* marketing site, sign-up, checkout */
  var bare = body.getAttribute("data-shell") === "bare" || pub;      /* no side nav, no tenancy scope */
  var app = el("div", { "class": "t-app" + (bare ? " is-bare" : "") + (pub ? " is-public" : "") });
  if (bare) app.style.gridTemplateColumns = "1fr";
  if (pub) body.classList.add("t-public");

  var topbar = el("header", { "class": pub ? "t-public-head" : "t-topbar" });
  var sidenav = el("nav", { "class": "t-sidenav", "aria-label": "Screens" });
  var footer = pub ? el("footer", { "class": "t-public-foot no-print" }) : null;

  /* Brand artwork: light + dark versions, CSS shows the one that fits the theme */
  function brandImgs(light, dark, alt) {
    return '<img class="t-brand-img on-light" src="' + brandBase + light + '" alt="' + alt + '">' +
           '<img class="t-brand-img on-dark" src="' + brandBase + dark + '" alt="' + alt + '">';
  }
  function brandMark() { return brandImgs("symbol.svg", "symbol-dark.svg", en() ? "Tamargi" : "تمرجي"); }
  function brandLockup() { return en() ? brandImgs("lockup-la.svg", "lockup-la-dark.svg", "Tamargi") : brandImgs("lockup-ar.svg", "lockup-ar-dark.svg", "تمرجي"); }
  function isDarkNow() { return html.getAttribute("data-theme") === "dark" || (state.theme === "auto" && !!window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches); }

  function renderPublicHead() {
    var isDark = isDarkNow();
    topbar.innerHTML =
      '<a class="t-brand-lockup" href="' + screensBase + 'site-home.html" title="' + (en() ? "Tamargi home" : "تمرجي — الرئيسية") + '">' + brandLockup() + "</a>" +
      '<nav aria-label="' + (en() ? "Site" : "الموقع") + '">' +
        '<a href="' + screensBase + 'site-home.html#features">' + (en() ? "Features" : "المميزات") + "</a>" +
        '<a href="' + screensBase + 'site-home.html#pricing">' + (en() ? "Pricing" : "الأسعار") + "</a>" +
        '<a href="' + screensBase + 'reception-queue.html">' + (en() ? "Sign in" : "ادخل") + "</a>" +
      "</nav>" +
      '<div class="t-public-tools">' +
        '<a class="t-btn primary sm" href="' + screensBase + 'signup.html">' + (en() ? "Start free" : "ابدأ مجانًا") + "</a>" +
        renderLangCtl() +
        '<button class="t-btn icon ghost" type="button" data-shell-theme aria-label="' + (en() ? "Light / dark" : "فاتح / داكن") + '" title="' + (en() ? "Light / dark" : "فاتح / داكن") + '">' + icon(isDark ? "sun" : "moon") + "</button>" +
        renderFabButtons() +
      "</div>";
    setThemeColor(isDark);
  }
  function renderPublicFoot() {
    if (!footer) return;
    var L = function (href, ar, enTxt) { return '<a href="' + screensBase + href + '">' + (en() ? enTxt : ar) + "</a>"; };
    footer.innerHTML =
      '<div class="cols">' +
        '<div><a class="t-brand-lockup" href="' + screensBase + 'site-home.html">' + brandLockup() + "</a>" +
          '<p class="mb-0">' + (en() ? "The doctor's assistant: queue, visit, prescription and cash for Egyptian clinics." : "مساعد الدكتور: الدور والكشف والروشتة والخزنة لعيادات مصر.") + "</p></div>" +
        "<div><h4>" + (en() ? "Product" : "المنتج") + "</h4>" + L("site-home.html#features", "المميزات", "Features") + L("site-home.html#pricing", "الأسعار", "Pricing") + L("clinic-web-page.html", "صفحة العيادة للمرضى", "Clinic page for patients") + "</div>" +
        "<div><h4>" + (en() ? "Get started" : "ابدأ") + "</h4>" + L("signup.html", "إنشاء حساب", "Sign up") + L("reception-queue.html", "تسجيل الدخول", "Sign in") + L("site-home.html#faq", "أسئلة متكررة", "FAQ") + "</div>" +
      "</div>" +
      '<p class="fine">' + (en() ? "© 2026 Tamargi. Prices include VAT. This is a prototype with fake data." : "© ٢٠٢٦ تمرجي. الأسعار شاملة الضريبة. ده نموذج تجريبي ببيانات وهمية.") + "</p>";
  }

  function renderTopbar() {
    if (pub) { renderPublicHead(); return; }
    var roleOpts = ROLES.map(function (r) { return '<option value="' + r.id + '"' + (r.id === state.role ? " selected" : "") + ">" + t(r) + "</option>"; }).join("");
    var isDark = isDarkNow();
    setThemeColor(isDark);
    topbar.innerHTML =
      '<button class="t-btn icon ghost t-menu-btn" type="button" data-shell-menu aria-label="Menu" title="Menu"' + (bare ? ' style="display:inline-flex"' : "") + ">" + icon("menu") + "</button>" +
      (bare ? '<a class="t-brand t-brand-lockup" href="' + screensBase + 'reception-queue.html" title="' + (en() ? "Tamargi home" : "تمرجي — الرئيسية") + '">' + brandLockup() + "</a>" :
        '<div class="t-brand"><a class="t-brand-mark" href="' + screensBase + 'reception-queue.html" title="' + (en() ? "Tamargi home" : "تمرجي — الرئيسية") + '">' + brandMark() + "</a>" + renderOrgSwitch() + "</div>" + renderBranchSwitch()) +
      (bare ? "" :
      '<div class="t-topbar-search t-input-wrap">' + icon("search") +
        '<input class="t-input" type="search" data-shell-search placeholder="' + (state.lang === "en" ? "Patient name, phone or file no." : "اسم المريض أو الموبايل أو رقم الملف") + '">' +
        '<span class="t-kbd">Ctrl K</span></div>') +
      '<div class="t-topbar-tools">' +
        (bare ? "" : paidPlan() ? '<a class="t-trial-pill t-hide-sm" href="' + screensBase + 'subscription-plan.html#state=subscribed">' + (state.lang === "en" ? "Plan active" : "الاشتراك مفعّل") + "</a>"
          : '<a class="t-trial-pill t-hide-sm" href="' + screensBase + 'subscription-plan.html">' + (state.lang === "en" ? "Free trial: " + trialLeft() + " days left" : "تجربة مجانية: باقي " + (DATA && DATA.fmt.count ? DATA.fmt.count(trialLeft(), "day", "ar") : "١٢ يوم")) + "</a>") +
        renderNetPill() +
        '<label class="t-sr" for="t-role">' + (state.lang === "en" ? "View as role" : "عرض كـ") + "</label>" +
        '<select id="t-role" class="t-select" style="height:34px;width:auto;font-size:13px" title="' + (state.lang === "en" ? "View as role (prototype)" : "عرض كدور (للنموذج)") + '">' + roleOpts + "</select>" +
        (state.role === "all" ? '<span class="t-role-chip t-hide-sm" title="' + (en() ? "Presenter mode: every screen and every field. Pick a role to see only what that person sees." : "وضع العرض: كل الشاشات وكل البيانات. اختار دور علشان تشوف اللي الشخص ده بس بيشوفه.") + '">' + (en() ? "All permissions" : "عرض كل الصلاحيات") + "</span>" : "") +
        renderLangCtl() +
        '<button class="t-btn icon ghost" type="button" data-shell-theme aria-label="Theme" title="' + (state.lang === "en" ? "Light / dark" : "فاتح / داكن") + '">' + icon(isDark ? "sun" : "moon") + "</button>" +
        renderFabButtons() +
        (bare ? "" : renderUserChip()) +
      "</div>";
  }

  /* the sign-up hand-off (sessionStorage "tamargi.signup"): a paid checkout means the account is subscribed, not on trial */
  function trialLeft() { return (DATA && DATA.trialLeft) || 12; }
  function paidPlan() {
    try { var d = JSON.parse(window.sessionStorage.getItem("tamargi.signup") || "null"); return d && d.payment && d.payment.status === "paid" ? d : null; }
    catch (e) { return null; }
  }

  /* ---------- Org + branch switchers (top bar) ---------- */
  function en() { return state.lang === "en"; }
  /* ---------- Arabic varieties ---------- */
  function patientPage() { var m = SCREENS.filter(function (s) { return s.f === current; })[0]; return !!(m && m.patient); }
  function variety() { return en() ? null : patientPage() ? "msa" : state.arVariety; }
  /* the formal layer: the whole page on patient-facing screens and when the variety is formal; otherwise only
     [data-msa="force"] regions (text for patients, also when the screen is in English: a printed card stays Arabic) */
  function applyMsa() {
    html.setAttribute("data-ar-variety", variety() || "en");
    if (window.TamargiMsa) window.TamargiMsa.setMode(patientPage() || variety() === "msa" ? "page" : "force");
  }
  var LANGS = [
    { id: "msa", lang: "ar", label: "العربية الفصحى", short: "فصحى" },
    { id: "eg", lang: "ar", label: "مصري", short: "مصري" },
    { id: "en", lang: "en", label: "English", short: "English" }
  ];
  function langId() { return en() ? "en" : state.arVariety; }
  function setLang(id) {
    var L = LANGS.filter(function (x) { return x.id === id; })[0]; if (!L) return;
    state.menu = null; state.lang = L.lang; if (L.lang === "ar") state.arVariety = id;
    save("lang", state.lang); save("arVariety", state.arVariety); renderAll();
  }
  /* the language control: patient-facing screens toggle AR/EN; clinic-team screens open a three-way menu */
  function renderLangCtl() {
    var sw = en() ? "التبديل للعربية" : "Switch to English";
    if (patientPage()) return '<button class="t-btn sm" type="button" data-shell-lang title="' + sw + '">' + icon("globe", "sm") + "<span>" + (en() ? "العربية" : "English") + "</span></button>";
    var cur = LANGS.filter(function (x) { return x.id === langId(); })[0], open = state.menu === "lang", lab = en() ? "Language" : "اللغة";
    return '<div class="t-lang-wrap"><button class="t-btn sm" type="button" data-lang-toggle aria-haspopup="menu" aria-expanded="' + open + '" aria-label="' + lab + ": " + cur.label + '" title="' + lab + '">' +
      icon("globe", "sm") + '<span lang="' + cur.lang + '">' + cur.short + "</span></button>" +
      '<div class="t-menu t-lang-menu" role="menu" aria-label="' + lab + '"' + (open ? "" : " hidden") + ">" + langItems("") + "</div></div>";
  }
  function langItems(cls) {
    return LANGS.map(function (x) {
      var on = x.id === langId();
      return '<button type="button" role="menuitemradio" aria-checked="' + on + '"' + (cls ? ' class="' + cls + '"' : "") + ' data-set-lang="' + x.id + '" lang="' + x.lang + '" dir="' + (x.lang === "en" ? "ltr" : "rtl") + '">' +
        icon(on ? "check" : "globe", "sm") + "<span>" + x.label + "</span></button>";
    }).join("");
  }
  function renderOrgSwitch() {
    var o = curOrg(), open = state.menu === "org";
    var label = '<span class="t-scope-txt"><b>' + (en() ? o.en : o.ar) + "</b><span>" + (en() ? o.planEn : o.planAr) + "</span></span>";
    if (ORGS.length < 2) return '<span class="t-scope-btn is-static">' + label + "</span>";
    var items = '<li class="t-menu-head" role="presentation">' + (en() ? "Your organizations — switch without signing out" : "منشآتك — بدّل من غير ما تخرج") + "</li>" +
      ORGS.map(function (x) {
        var on = x.id === o.id;
        return '<li role="menuitemradio" tabindex="-1" aria-checked="' + on + '" data-scope-org="' + x.id + '">' + icon("building", "sm") +
          '<span class="t-grow"><b>' + (en() ? x.en : x.ar) + '</b><small>' + (en() ? x.roleEn : x.roleAr) + " · " + x.branches.length + (en() ? (x.branches.length > 1 ? " branches" : " branch") : (x.branches.length > 1 ? " فروع" : " فرع")) + "</small></span>" +
          (on ? icon("check", "sm") : "") + "</li>";
      }).join("") +
      '<li class="t-menu-sep" role="separator"></li>' +
      '<li class="t-menu-head" role="presentation">' + (en() ? "Each organization's patients, money and stock stay separate." : "مرضى وفلوس ومخزون كل منشأة منفصلين تمامًا.") + "</li>";
    return '<div class="t-scope-item"><button type="button" class="t-scope-btn" data-scope-toggle="org" aria-haspopup="menu" aria-expanded="' + open + '" title="' + (en() ? "Switch organization" : "تبديل المنشأة") + '">' +
      icon("building", "sm t-scope-ico") + label + icon("chevdown", "sm") + "</button>" +
      '<ul class="t-menu t-scope-menu" role="menu" aria-label="' + (en() ? "Organizations" : "المنشآت") + '"' + (open ? "" : " hidden") + ">" + items + "</ul></div>";
  }
  function renderBranchSwitch() {
    var o = curOrg(), allowed = allowedBranches(), open = state.menu === "branch";
    var isAll = state.branch === "all";
    var pill = icon("pin", "sm") + '<span class="t-scope-label">' + branchName(state.branch) + "</span>";
    var multi = allowed.length > 1 || (canSeeAll() && o.branches.length > 1);
    if (!multi) {
      var why = o.branches.length > 1 ? (en() ? "You are assigned to this branch only" : "إنت متسجل على الفرع ده بس") : (en() ? "One branch" : "فرع واحد");
      return '<span class="t-branch-pill is-static" title="' + why + '">' + pill + (o.branches.length > 1 ? icon("lock", "sm") : "") + "</span>";
    }
    var items = "";
    if (canSeeAll() && o.branches.length > 1) {
      items += '<li role="menuitemradio" tabindex="-1" aria-checked="' + isAll + '" data-scope-branch="all">' + icon("building", "sm") +
        '<span class="t-grow"><b>' + (en() ? "All branches" : "كل الفروع") + "</b><small>" + (en() ? "Combined numbers, owner only" : "أرقام مجمّعة — للمالك بس") + "</small></span>" + (isAll ? icon("check", "sm") : "") + "</li>" +
        '<li class="t-menu-sep" role="separator"></li>';
    }
    items += allowed.map(function (b) {
      var on = b.id === state.branch;
      return '<li role="menuitemradio" tabindex="-1" aria-checked="' + on + '" data-scope-branch="' + b.id + '">' + icon("pin", "sm") +
        '<span class="t-grow"><b>' + (en() ? b.en : b.ar) + "</b><small>" + b.rooms + (en() ? " rooms · " : " غرف · ") + b.doctors + (en() ? " doctors" : " أطباء") + "</small></span>" + (on ? icon("check", "sm") : "") + "</li>";
    }).join("");
    if (canSeeAll()) items += '<li class="t-menu-sep" role="separator"></li><li role="menuitem" tabindex="-1" data-href="org-branches.html">' + icon("settings", "sm") + "<span>" + (en() ? "Manage branches" : "إدارة الفروع") + "</span></li>";
    return '<div class="t-scope-item"><button type="button" class="t-branch-pill' + (isAll ? " is-all" : "") + '" data-scope-toggle="branch" aria-haspopup="menu" aria-expanded="' + open + '" title="' + (en() ? "Switch branch" : "تبديل الفرع") + '">' +
      pill + icon("chevdown", "sm") + "</button>" +
      '<ul class="t-menu t-scope-menu" role="menu" aria-label="' + (en() ? "Branches" : "الفروع") + '"' + (open ? "" : " hidden") + ">" + items + "</ul></div>";
  }

  /* Apply the current scope to the page: branch filters, names, mismatch notice, event. */
  function applyScope() {
    var isAll = state.branch === "all";
    var mismatch = pageOrg && pageOrg !== state.org;
    html.setAttribute("data-branch-scope", state.branch);
    html.toggleAttribute("data-scope-all", isAll && !mismatch);
    if (main) {
      Array.prototype.forEach.call(main.querySelectorAll("[data-branch]"), function (n) {
        var ids = n.getAttribute("data-branch").split(/\s+/);
        n.classList.toggle("is-other-branch", !mismatch && !isAll && ids.indexOf(state.branch) === -1);
      });
      Array.prototype.forEach.call(main.querySelectorAll("[data-branch-name]"), function (n) { n.textContent = branchName(state.branch); });
      if (mismatch) {
        var po = orgById(pageOrg);
        showNotice("page-org", "warning",
          en() ? "This screen's sample data belongs to <b>" + po.en + "</b>. You are now in <b>" + curOrg().en + "</b>: in the real app you would see that organization's data only."
               : "بيانات العينة في الشاشة دي تبع <b>" + po.ar + "</b>. إنت دلوقتي في <b>" + curOrg().ar + "</b>: في البرنامج الحقيقي هتشوف بيانات المنشأة دي بس.",
          '<button class="t-btn sm" type="button" data-scope-org="' + pageOrg + '">' + (en() ? "Back to " + po.en : "ارجع لـ" + po.ar) + "</button>");
      } else clearNotice("page-org");
    }
    emitCtx();
  }

  /* ---------- Live context (Tamargi.ctx) + subscribers ---------- */
  var ctx = {}, subs = [], nextReason = "init";
  function syncCtx() {
    var o = curOrg(), isAll = state.branch === "all";
    ctx.org = state.org; ctx.branch = state.branch; ctx.all = isAll; ctx.role = state.role; ctx.lang = state.lang; ctx.variety = variety();
    ctx.mismatch = !!(pageOrg && pageOrg !== state.org); ctx.pageOrg = pageOrg || null;
    ctx.branches = isAll ? o.branches.map(function (b) { return b.id; }) : [state.branch];
    ctx.allowed = allowedBranches().map(function (b) { return b.id; });
    ctx.orgRec = DATA ? DATA.org(state.org) : o;
    ctx.branchRec = isAll ? null : (DATA ? DATA.branch(state.branch) : o.branches.filter(function (b) { return b.id === state.branch; })[0] || null);
    ctx.branchName = branchName(state.branch);
    var u = currentUser();
    ctx.user = u ? u.id : null;
    ctx.doctor = u ? (u.doctor || u.assists || null) : null;
    return ctx;
  }
  /* reason defaults to whatever the last action set (org/branch/role), then "lang" for re-renders */
  function emitCtx(reason) {
    reason = reason || nextReason; nextReason = "lang";
    syncCtx();
    subs.slice().forEach(function (fn) { try { fn(ctx, reason); } catch (err) { if (window.console) console.error(err); } });
    var detail = {}; for (var k in ctx) detail[k] = ctx[k]; detail.reason = reason;
    ["tamargi:scope", "tamargi:ctx"].forEach(function (name) {
      var ev; try { ev = new CustomEvent(name, { detail: detail }); } catch (e) { ev = null; }
      if (ev) document.dispatchEvent(ev);
    });
  }

  /* ---------- Scope notices (org mismatch / wrong branch / pick one branch) ---------- */
  function noticeHost(h) { return h || (main && (main.querySelector(".t-container") || main)); }
  function clearNotice(key, host) {
    var h = noticeHost(host); if (!h) return;
    var n = h.querySelector('.t-scope-alert[data-notice="' + (key || "scope") + '"]'); if (n) n.remove();
  }
  function showNotice(key, tone, msg, actions, host) {
    var h = noticeHost(host); if (!h) return null;
    clearNotice(key, h);
    var a = el("div", { "class": "t-alert " + (tone || "warning") + " t-scope-alert no-print", role: "status", "data-notice": key || "scope" },
      icon(tone === "danger" ? "alert" : "info") + "<span>" + msg + "</span>" + (actions ? '<div class="t-actions">' + actions + "</div>" : ""));
    var head = null;
    for (var c = h.firstElementChild; c; c = c.nextElementSibling) if (c.classList.contains("t-screen-head")) { head = c; break; }
    if (head) h.insertBefore(a, head.nextSibling); else h.insertBefore(a, h.firstChild);
    return a;
  }
  /* opts: { org, branch, needBranch, what: {ar, en}, key, host }
     -> { ok: true, reason: null } or { ok: false, reason: "org" | "branch" | "noaccess" | "all" } */
  function scopeNotice(opts) {
    opts = opts || {};
    var key = opts.key || "scope", what = opts.what ? (en() ? opts.what.en : opts.what.ar) : (en() ? "This record" : "البيانات دي");
    var o = curOrg();
    if (opts.org && opts.org !== state.org) {
      var ro = orgById(opts.org);
      showNotice(key, "warning",
        en() ? what + " belongs to <b>" + ro.en + "</b>. You are working in <b>" + o.en + "</b>, so it is not shown here."
             : what + " تبع <b>" + ro.ar + "</b>. إنت شغال دلوقتي في <b>" + o.ar + "</b>، فمش ظاهرة هنا.",
        '<button class="t-btn sm" type="button" data-scope-org="' + ro.id + '"' + (opts.branch ? ' data-scope-branch="' + opts.branch + '"' : "") + ">" + (en() ? "Switch to " + ro.en : "انتقل لـ" + ro.ar) + "</button>", opts.host);
      return { ok: false, reason: "org" };
    }
    if (opts.branch && state.branch !== "all" && opts.branch !== state.branch) {
      var bn = branchName(opts.branch);
      if (!allowedBranches().some(function (b) { return b.id === opts.branch; })) {
        showNotice(key, "danger",
          en() ? what + " is in <b>" + bn + "</b>. You are not assigned to that branch: ask the owner or the branch manager."
               : what + " في فرع <b>" + bn + "</b>. إنت مش متسجل على الفرع ده: كلّم المالك أو مدير الفرع.", "", opts.host);
        return { ok: false, reason: "noaccess" };
      }
      showNotice(key, "warning",
        en() ? what + " is in <b>" + bn + "</b>. You are working in <b>" + branchName(state.branch) + "</b>."
             : what + " في فرع <b>" + bn + "</b>. إنت شغال دلوقتي في <b>" + branchName(state.branch) + "</b>.",
        '<button class="t-btn sm" type="button" data-scope-branch="' + opts.branch + '">' + (en() ? "Switch to " + bn : "انتقل لـ" + bn) + "</button>", opts.host);
      return { ok: false, reason: "branch" };
    }
    if (opts.needBranch && state.branch === "all") {
      showNotice(key, "info",
        en() ? "You are viewing <b>All branches</b>. Pick one branch to continue." : "إنت فاتح <b>كل الفروع</b>. اختار فرع واحد عشان تكمّل.",
        allowedBranches().map(function (b) { return '<button class="t-btn sm" type="button" data-scope-branch="' + b.id + '">' + (en() ? b.en : b.ar) + "</button>"; }).join(""), opts.host);
      return { ok: false, reason: "all" };
    }
    clearNotice(key, opts.host);
    return { ok: true, reason: null };
  }
  function setMenu(m) {
    state.menu = m; renderTopbar();
    if (m) { var f = topbar.querySelector('.t-scope-menu:not([hidden]) li[tabindex]'); if (f) f.focus(); }
  }
  function pickOrg(id, branch) {
    if (!ORGS.some(function (o) { return o.id === id; })) return;
    if (id === state.org) { setMenu(null); if (branch && branch !== state.branch) pickBranch(branch); return; }
    state.org = id; state.branch = null; save("org", id); state.user = load("user." + id, null);
    if (branch) save("branch." + id, branch);
    resolveBranch(); state.menu = null;
    nextReason = "org"; renderTopbar(); applyScope();
    toast(en() ? "Switched to " + curOrg().en + " — no sign-out needed" : "اتنقلت لـ" + curOrg().ar + " — من غير تسجيل خروج");
  }
  function pickBranch(id) {
    var ok = (id === "all" && canSeeAll() && curOrg().branches.length > 1) || allowedBranches().some(function (b) { return b.id === id; });
    if (!ok) { setMenu(null); return; }
    state.branch = id; save("branch." + state.org, id); state.menu = null;
    nextReason = "branch"; renderTopbar(); applyScope();
    toast(en() ? "Now working in: " + branchName(id) : "إنت دلوقتي في: " + branchName(id));
  }

  function renderNav() {
    var out = "";
    GROUPS.forEach(function (g) {
      out += '<div class="t-nav-group"><h6>' + t(g) + "</h6>";
      SCREENS.filter(function (s) { return s.g === g.id; }).forEach(function (s) {
        var dim = !roleUses(s, state.role);
        var isHome = state.role !== "all" && s.home === state.role;
        out += '<a class="t-nav-link' + (dim ? " is-dim" : "") + '" href="' + screensBase + s.f + '.html"' + (s.f === current ? ' aria-current="page"' : "") + ">" +
          icon(s.icon, "sm") + "<span>" + t(s) + "</span>" + (isHome ? '<span class="t-nav-home">' + (state.lang === "en" ? "home" : "الرئيسية") + "</span>" : "") +
          (s.tier === 2 ? '<span class="t-tier" title="' + (state.lang === "en" ? "Polyclinic plan, not in solo MVP" : "باقة المجمعات، ليست في نسخة العيادة الفردية") + '">' + (state.lang === "en" ? "Tier 2" : "مجمعات") + "</span>" : "") +
          (s.phase === "later" ? '<span class="t-tier t-phase" title="' + (state.lang === "en" ? "Coming in a later release" : "متاح في إصدار لاحق") + '">' + (state.lang === "en" ? "Later" : "مرحلة لاحقة") + "</span>" : "") + "</a>";
      });
      out += "</div>";
    });
    sidenav.innerHTML = out;
  }

  if (main) {
    main.classList.add("t-main");
    if (!main.id) main.id = "screen";
    body.insertBefore(app, main);
    app.appendChild(topbar);
    if (!bare) app.appendChild(sidenav);
    else if (pub) { /* public pages: no product nav at all */ }
    else { sidenav.classList.add("is-drawer"); body.appendChild(sidenav); sidenav.style.position = "fixed"; sidenav.style.top = "var(--topbar-h)"; sidenav.style.insetInlineStart = "0"; sidenav.style.width = "min(300px,86vw)"; sidenav.style.zIndex = "45"; sidenav.style.boxShadow = "var(--e-3)"; sidenav.style.transform = "none"; sidenav.hidden = true; }
    app.appendChild(main);
    if (footer) app.appendChild(footer);
  }

  /* ---------- Spec strip (screen meta + state switcher), shown with annotations ---------- */
  var meta = SCREENS.filter(function (s) { return s.f === current; })[0];
  var spec = el("div", { "class": "t-spec no-print" });
  var stateNames = [];
  Array.prototype.forEach.call(document.querySelectorAll("[data-state]"), function (n) {
    var s = n.getAttribute("data-state"); if (stateNames.indexOf(s) === -1) stateNames.push(s);
  });
  var activeState = (location.hash.match(/state=([\w-]+)/) || [])[1] || (current === "subscription-plan" && paidPlan() && stateNames.indexOf("subscribed") > -1 ? "subscribed" : stateNames[0]);

  function renderSpec() {
    if (!main) return;
    var roleTxt = meta ? meta.roles.map(function (r) { var R = ROLES.filter(function (x) { return x.id === r; })[0]; return R ? t(R) : meta.g === "site" ? (state.lang === "en" ? "Website visitor (no sign-in)" : "زاير الموقع (من غير دخول)") : (state.lang === "en" ? "Patient (public)" : "المريض (عام)"); }).join("، ") : "";
    var h = "<b>" + (state.lang === "en" ? "Spec" : "مواصفات") + ":</b> " + (meta ? current + ".html — " + t(meta) + (roleTxt ? " — " + (state.lang === "en" ? "for " : "لـ ") + roleTxt : "") + (meta.tier === 2 ? ' <span class="t-tier">' + (state.lang === "en" ? "Tier 2 — polyclinic plan" : "باقة المجمعات") + "</span>" : "") + (meta.phase === "later" ? ' <span class="t-tier t-phase">' + (state.lang === "en" ? "Later phase — post-v1 module" : "مرحلة لاحقة — بعد النسخة الأولى") + "</span>" : "") : current);
    if (stateNames.length > 1) {
      h += '<span class="t-states t-seg" role="group" aria-label="States">' + stateNames.map(function (s) {
        return '<button type="button" data-set-state="' + s + '" aria-pressed="' + (s === activeState) + '">' + s + "</button>";
      }).join("") + "</span>";
    }
    spec.innerHTML = h;
    if (!spec.parentNode) main.insertBefore(spec, main.firstChild);
  }
  function applyState() {
    Array.prototype.forEach.call(document.querySelectorAll("[data-state]"), function (n) { n.hidden = n.getAttribute("data-state") !== activeState; });
    Array.prototype.forEach.call(document.querySelectorAll("[data-set-state],[data-show-state]"), function (b) {
      var s = b.getAttribute("data-set-state") || b.getAttribute("data-show-state");
      b.setAttribute("aria-pressed", String(s === activeState));
    });
  }

  /* ---------- Language ---------- */
  var ATTRS = ["placeholder", "title", "aria-label"];
  function applyLang() {
    html.setAttribute("lang", state.lang);
    html.setAttribute("dir", state.lang === "en" ? "ltr" : "rtl");
    Array.prototype.forEach.call(document.querySelectorAll("[data-en]"), function (n) {
      if (!n.hasAttribute("data-ar")) n.setAttribute("data-ar", n.innerHTML);
      n.innerHTML = state.lang === "en" ? n.getAttribute("data-en") : n.getAttribute("data-ar");
    });
    ATTRS.forEach(function (a) {
      Array.prototype.forEach.call(document.querySelectorAll("[data-en-" + a + "]"), function (n) {
        if (!n.hasAttribute("data-ar-" + a)) n.setAttribute("data-ar-" + a, n.getAttribute(a) || "");
        n.setAttribute(a, state.lang === "en" ? n.getAttribute("data-en-" + a) : n.getAttribute("data-ar-" + a));
      });
    });
    var tt = document.querySelector("title");
    if (tt && tt.hasAttribute("data-en")) document.title = tt.textContent;
  }

  /* ---------- Theme ---------- */
  function applyTheme() {
    if (state.theme === "auto") html.removeAttribute("data-theme");
    else html.setAttribute("data-theme", state.theme);
    setThemeColor(isDarkNow());
  }

  /* ---------- Annotations ---------- */
  var fab = el("button", { "class": "t-notes-fab no-print", type: "button", "aria-pressed": "false" });
  var panel = el("aside", { "class": "t-notes-panel no-print", "aria-label": "Feature guide" });
  function collectNotes() { return Array.prototype.filter.call(document.querySelectorAll("[data-note]"), function (n) { return !n.closest("[hidden]"); }); }
  function renderNotes() {
    Array.prototype.forEach.call(document.querySelectorAll(".t-note-pin"), function (p) { p.remove(); });
    var notes = collectNotes();
    var list = "";
    notes.forEach(function (n, i) {
      var txt = (state.lang === "ar" && n.getAttribute("data-note-ar")) || n.getAttribute("data-note");
      var pin = el("span", { "class": "t-note-pin", title: txt, "aria-hidden": "true" }, String(i + 1));
      var host = /^(INPUT|TEXTAREA|SELECT|IMG|BR|HR)$/.test(n.tagName) ? null : n;
      if (host) host.appendChild(pin);
      else n.insertAdjacentElement("afterend", pin);
      list += '<li data-goto="' + i + '"><span class="n">' + (i + 1) + "</span><span>" + txt + "</span></li>";
    });
    panel.innerHTML = "<h4>" + (state.lang === "en" ? "Feature guide" : "شرح المزايا") + "</h4>" + (notes.length ? "<ol>" + list + "</ol>" : '<p class="t-muted">' + (state.lang === "en" ? "No feature notes on this screen." : "لا توجد ملاحظات في هذه الشاشة.") + "</p>");
    fab.innerHTML = icon("note") + "<span>" + (state.lang === "en" ? "Feature guide" : "شرح المزايا") + '</span><span class="t-badge">' + notes.length + "</span>";
    fab.setAttribute("aria-pressed", String(state.notes));
    html.classList.toggle("notes-on", state.notes);
    panel.onclick = function (e) {
      var li = e.target.closest("[data-goto]"); if (!li) return;
      var target = notes[+li.getAttribute("data-goto")];
      target.scrollIntoView({ behavior: "smooth", block: "center" });
      target.classList.remove("t-note-flash"); void target.offsetWidth; target.classList.add("t-note-flash");
    };
  }
  body.appendChild(fab); body.appendChild(panel);

  /* ---------- Toasts ---------- */
  var toastHost = el("div", { "class": "t-toasts", "aria-live": "polite" });
  body.appendChild(toastHost);
  /* Toast text may carry a little markup (b, strong, span, small, br, em, i) from callers. Any other
     tag and every attribute except class are dropped, so a name typed by a patient can never run.
     It is parsed in an inert <template>, so nothing in msg loads or runs while it is cleaned. */
  var TOAST_TAGS = { B: 1, STRONG: 1, SPAN: 1, SMALL: 1, BR: 1, EM: 1, I: 1 };
  function safeFrag(src) {
    var t = document.createElement("template"); t.innerHTML = String(src == null ? "" : src);
    (function clean(node) {
      Array.prototype.slice.call(node.childNodes).forEach(function (c) {
        if (c.nodeType === 3) return;
        if (c.nodeType !== 1 || !TOAST_TAGS[c.tagName]) { node.replaceChild(document.createTextNode(c.nodeType === 1 ? c.textContent || "" : ""), c); return; }
        Array.prototype.slice.call(c.attributes).forEach(function (a) { if (a.name !== "class") c.removeAttribute(a.name); });
        clean(c);
      });
    })(t.content);
    return t.content;
  }
  function toast(msg, actionLabel) {
    var n = el("div", { "class": "t-toast", role: "status" }, icon("check"));
    var sp = document.createElement("span"); sp.appendChild(safeFrag(msg)); n.appendChild(sp);
    if (actionLabel) { var ab = document.createElement("button"); ab.className = "t-toast-action"; ab.type = "button"; ab.appendChild(safeFrag(actionLabel)); n.appendChild(ab); }
    /* never a pile: the same message is not repeated, and at most two toasts show at once (the newest win) */
    Array.prototype.forEach.call(toastHost.querySelectorAll(".t-toast"), function (o) { if (o.textContent === n.textContent) o.remove(); });
    var all = toastHost.querySelectorAll(".t-toast"); for (var k = 0; k < all.length - 1; k++) all[k].remove();
    toastHost.appendChild(n);
    setTimeout(function () { n.remove(); }, 4000);
  }


  /* ---------- Small DOM helpers for the parts below (createElement + textContent) ---------- */
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function tx2(ar, enTxt) { return en() ? enTxt : ar; }
  function n2(x) { return DATA && DATA.fmt ? DATA.fmt.num(x, state.lang) : String(x); }
  function mk(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  var SVGNS = "http://www.w3.org/2000/svg";
  function iconNode(name, cls) {
    var s = document.createElementNS(SVGNS, "svg"); s.setAttribute("class", "t-icon" + (cls ? " " + cls : "")); s.setAttribute("aria-hidden", "true");
    var u = document.createElementNS(SVGNS, "use"); u.setAttribute("href", "#i-" + name); s.appendChild(u); return s;
  }

  /* ---------- Connection status + simulated offline mode (Tamargi.net) ----------
     The app keeps working without internet: work is saved on the device and listed in an outbox
     (localStorage "tamargi.outbox"); when the connection is back it is sent ("synced") with a
     progress state. Mode persists in localStorage "tamargi.net"; deep link ?net=offline|online;
     the browser's real online/offline events also switch it. html.is-offline while offline. */
  var NET_KINDS = {
    queue: { ar: "الدور", en: "Queue" }, register: { ar: "تسجيل مريض", en: "Patient registration" }, vitals: { ar: "العلامات الحيوية", en: "Vitals" },
    visit: { ar: "الكشف", en: "Visit note" }, rx: { ar: "الروشتة", en: "Prescription" }, print: { ar: "طباعة", en: "Print" },
    payment: { ar: "تحصيل", en: "Payment" }, cashclose: { ar: "تقفيل الخزنة", en: "Cash close" }, booking: { ar: "حجز", en: "Booking" },
    message: { ar: "رسالة واتساب", en: "WhatsApp message" }
  };
  var net = (function () {
    var mem = [], subs = [], viaEvent = false, timer = null, progress = null;
    function valid(x) { return x && typeof x.id === "string" && NET_KINDS[x.kind] && typeof x.ar === "string" && typeof x.en === "string" && (x.status === "pending" || x.status === "sent"); }
    function read() { try { var a = JSON.parse(localStorage.getItem("tamargi.outbox") || "null"); return Array.isArray(a) ? a.filter(valid) : mem; } catch (e) { return mem; } }
    function write(a) { a = a.slice(-60); mem = a; try { localStorage.setItem("tamargi.outbox", JSON.stringify(a)); } catch (e) { /* private mode: this page only */ } }
    var mode = load("net", "online"); if (mode !== "offline") mode = "online";
    var q = /[?&]net=(offline|online)\b/.exec(location.search || "");
    if (q) { mode = q[1]; save("net", mode); }
    /* the demo clock (TamargiData.now), so outbox times match the rest of the screens */
    function hoursNow() { if (DATA && typeof DATA.now === "number") return DATA.now; var d = new Date(); return Math.round((d.getHours() + d.getMinutes() / 60) * 100) / 100; }
    function pendingList() { return read().filter(function (x) { return x.status === "pending"; }); }
    function snapshot() { return { mode: mode, online: mode !== "offline", pending: pendingList().length, total: read().length, progress: progress }; }
    function emit() {
      html.classList.toggle("is-offline", mode === "offline");
      html.classList.toggle("is-syncing", mode === "syncing");
      updateStrip();
      if (topbar && !pub) { var keep = state.menu === "net" ? "net" : state.menu; state.menu = keep; renderTopbar(); }
      var snap = snapshot();
      subs.slice().forEach(function (fn) { try { fn(snap); } catch (err) { if (window.console) console.error(err); } });
      try { document.dispatchEvent(new CustomEvent("tamargi:net", { detail: snap })); } catch (e) { /* old browser */ }
    }
    function finishSync(count) {
      progress = null; mode = "online"; save("net", "online"); save("net.lastSync", new Date().toISOString());
      emit();
      toast(count ? (en() ? "Everything was sent (" + count + ")" : "اتبعت كل حاجة (" + n2(count) + ")") : (en() ? "Back online — nothing waiting" : "رجعت متصل — مفيش حاجة مستنية"));
    }
    function startSync() {
      if (timer) return;
      var list = pendingList(), total = list.length, sentCount = 0;
      if (!total) { finishSync(0); return; }
      mode = "syncing"; progress = { done: 0, total: total }; emit();
      var step = Math.max(1, Math.ceil(total / 5));
      timer = setInterval(function () {
        var a = read(), left = 0, did = 0;
        a.forEach(function (x) { if (x.status === "pending" && did < step) { x.status = "sent"; x.sentAt = new Date().toISOString(); did++; } });
        a.forEach(function (x) { if (x.status === "pending") left++; });
        /* work saved while syncing joins this run: the total is what was sent plus what is still waiting */
        sentCount += did; total = sentCount + left;
        write(a); progress = { done: sentCount, total: total };
        if (!left) { clearInterval(timer); timer = null; finishSync(sentCount); } else emit();
      }, 650);
    }
    var api = {
      kinds: NET_KINDS,
      online: function () { return mode !== "offline"; },
      mode: function () { return mode; },
      pending: function () { return pendingList().length; },
      list: function () { return read().slice().reverse(); },
      progress: function () { return progress; },
      lastSync: function () { return load("net.lastSync", null); },
      state: snapshot,
      /* item: {kind, ar, en, screen?, ref?} -> id. Online it is sent at once; offline it waits in the outbox. */
      enqueue: function (item) {
        item = item || {};
        if (!NET_KINDS[item.kind]) item.kind = "visit";
        var rec = { id: "ob-" + Date.now().toString(36) + "-" + Math.floor(Math.random() * 1e6).toString(36), at: new Date().toISOString(), h: hoursNow(),
          kind: item.kind, ar: String(item.ar || NET_KINDS[item.kind].ar).slice(0, 160), en: String(item.en || NET_KINDS[item.kind].en).slice(0, 160),
          screen: String(item.screen || current || "").replace(/[^a-z0-9-]/g, "").slice(0, 40), ref: item.ref ? String(item.ref).slice(0, 60) : null,
          by: ctx && ctx.user ? ctx.user : null, status: mode === "offline" ? "pending" : "sent" };
        if (rec.status === "sent") rec.sentAt = rec.at;
        var a = read(); a.push(rec); write(a); emit();
        return rec.id;
      },
      /* "saved" toast; offline it adds the line that it will be sent when the internet is back */
      toast: function (ar, enTxt) {
        var msg = esc(en() ? enTxt : ar);
        if (mode !== "online") msg += '<span class="t-toast-sub">' + esc(en() ? "Saved on this device; it will be sent when the internet is back." : "اتحفظ على الجهاز، وهيتبعت أول ما النت يرجع.") + "</span>";
        toast(msg);
      },
      hint: function () { return en() ? "Will be sent when the internet is back" : "هيتبعت أول ما النت يرجع"; },
      set: function (m) {
        if (m === "offline") {
          if (timer) { clearInterval(timer); timer = null; } progress = null;
          mode = "offline"; save("net", "offline"); emit();
          toast(en() ? "Internet off (demo). Keep working as usual." : "النت فصل (تجربة). كمّل شغلك عادي.");
        } else if (m === "online" || m === "syncing") {
          save("net", "online");
          if (pendingList().length) startSync(); else if (mode !== "online") finishSync(0);
        }
      },
      syncNow: function () { if (mode === "syncing") return; if (pendingList().length) startSync(); else toast(en() ? "Nothing waiting to be sent" : "مفيش حاجة مستنية تتبعت"); },
      onChange: function (fn) { subs.push(fn); return function () { var i = subs.indexOf(fn); if (i > -1) subs.splice(i, 1); }; },
      /* sample outbox for the offline demo (only when it is empty) */
      seedDemo: function () {
        if (pendingList().length) return;
        var now = hoursNow(), st = mode === "online" ? "sent" : "pending", tag = Date.now().toString(36);
        write(read().concat([
          { id: "ob-demo-1-" + tag, at: new Date(Date.now() - 18 * 60000).toISOString(), h: Math.max(0, now - 0.3), kind: "register", ar: "تسجيل مريض جديد: محمد السيد عبد الغني", en: "New patient registered: Mohamed El-Sayed Abdelghani", screen: "patient-quick-register", ref: null, by: ctx.user, status: st },
          { id: "ob-demo-2-" + tag, at: new Date(Date.now() - 12 * 60000).toISOString(), h: Math.max(0, now - 0.2), kind: "payment", ar: "تحصيل كاش 300 ج.م — إيصال رقم 27", en: "Cash payment 300 EGP — receipt 27", screen: "cashier-checkout", ref: null, by: ctx.user, status: st },
          { id: "ob-demo-3-" + tag, at: new Date(Date.now() - 6 * 60000).toISOString(), h: Math.max(0, now - 0.1), kind: "vitals", ar: "علامات حيوية: رحاب صلاح عيد", en: "Vitals: Rehab Salah Eid", screen: "nurse-vitals", ref: "n-a19", by: ctx.user, status: st }
        ]));
        emit();
      },
      clearSent: function () { write(read().filter(function (x) { return x.status === "pending"; })); emit(); },
      /* a sync cut short by leaving the page resumes on the next page */
      _ready: function () { emit(); if (mode === "online" && pendingList().length) startSync(); }
    };
    window.addEventListener("offline", function () { if (mode === "online") { viaEvent = true; api.set("offline"); } });
    window.addEventListener("online", function () { if (viaEvent) { viaEvent = false; api.set("online"); } });
    return api;
  })();
  function renderNetPill() {
    if (pub) return "";
    var m = net.mode(), n = net.pending(), open = state.menu === "net", pr = net.progress();
    var label = m === "offline" ? (en() ? "Offline — still working" : "مفيش نت — شغالين عادي") : m === "syncing" ? (en() ? "Syncing…" : "بيزامن…") + (pr ? " " + n2(pr.done) + "/" + n2(pr.total) : "") : (en() ? "Online" : "متصل");
    var waiting = n ? (en() ? n + " waiting to be sent" : (n === 1 ? "حاجة واحدة مستنية تتبعت" : n2(n) + " مستنيين يتبعتوا")) : (en() ? "Nothing waiting" : "مفيش حاجة مستنية");
    var msg = m === "offline" ? (en() ? "No internet. Everything you do is saved here and sent by itself when it is back." : "النت فاصل. كل اللي بتعمله بيتحفظ هنا وهيتبعت لوحده أول ما يرجع.")
      : m === "syncing" ? (en() ? "Sending the saved work…" : "بنبعت الشغل اللي اتحفظ…") : (en() ? "Connected. Work is saved and sent right away." : "متصل. الشغل بيتحفظ ويتبعت على طول.");
    return '<div class="t-net-wrap"><button type="button" class="t-net-pill ' + m + '" data-net-toggle aria-haspopup="menu" aria-expanded="' + open + '" title="' + esc(waiting) + '">' +
      '<span class="t-net-label">' + esc(label) + "</span>" + (n ? '<span class="t-net-count" aria-label="' + esc(waiting) + '">' + n2(n) + "</span>" : "") + "</button>" +
      '<div class="t-net-menu" role="menu"' + (open ? "" : " hidden") + '><p class="t-net-msg">' + esc(msg) + "</p><p class=\"t-net-msg\"><b>" + esc(waiting) + "</b></p>" +
      (m === "offline" ? '<button class="t-btn sm" type="button" role="menuitem" data-net-mode="online">' + icon("wifi", "sm") + "<span>" + esc(en() ? "Bring the internet back (demo)" : "رجّع النت (تجربة)") + "</span></button>"
        : '<button class="t-btn sm" type="button" role="menuitem" data-net-mode="offline">' + icon("wifi-off", "sm") + "<span>" + esc(en() ? "Try internet-down mode (demo)" : "جرّب وضع النت مقطوع (تجربة)") + "</span></button>") +
      '<button class="t-btn sm" type="button" role="menuitem" data-net-sync' + (n && m !== "offline" ? "" : " disabled") + ">" + icon("sync", "sm") + "<span>" + esc(en() ? "Sync now" : "زامن دلوقتي") + "</span></button>" +
      '<a class="t-btn sm ghost" role="menuitem" href="' + screensBase + 'sync-status.html">' + icon("info", "sm") + "<span>" + esc(en() ? "Offline work and sync" : "الشغل من غير نت والمزامنة") + "</span></a>" +
      "</div></div>";
  }
  var strip = null;
  function updateStrip() {
    if (pub || !main) return;
    if (!strip) { strip = mk("div", "t-offline-strip no-print"); strip.setAttribute("role", "status"); strip.hidden = true; main.insertBefore(strip, main.firstChild); }
    var m = net.mode(); strip.hidden = m === "online";
    while (strip.firstChild) strip.removeChild(strip.firstChild);
    if (m === "online") return;
    strip.appendChild(iconNode(m === "offline" ? "wifi-off" : "sync", "sm"));
    var n = net.pending();
    strip.appendChild(mk("span", null, m === "offline" ? tx2("النت فاصل. كل اللي بتعمله بيتحفظ هنا وهيتبعت لوحده أول ما يرجع.", "The internet is down. Everything you do is saved here and sent by itself when it is back.") +
      (n ? " " + tx2("(" + n2(n) + " مستنيين)", "(" + n + " waiting)") : "") : tx2("النت رجع، بنبعت الشغل اللي اتحفظ…", "Back online, sending the saved work…")));
    var a = mk("a", "t-btn sm", tx2("التفاصيل", "Details")); a.href = screensBase + "sync-status.html"; strip.appendChild(a);
  }

  /* ---------- Floating buttons as top-bar icons on tablet / phone ---------- */
  var feedbackOn = body.getAttribute("data-feedback") !== "off" && current !== "feedback-admin";
  function renderFabButtons() {
    var nt = en() ? "Feature guide" : "شرح المزايا", fb = en() ? "Feedback" : "ملاحظات", mo = en() ? "More" : "المزيد", open = state.menu === "more";
    return '<div class="t-topbar-fabs">' +
      '<button class="t-btn icon' + (state.notes ? " notes-on" : "") + '" type="button" data-fab-direct data-fab-notes aria-pressed="' + state.notes + '" aria-label="' + nt + '" title="' + nt + ' (Alt+N)">' + icon("note") + "</button>" +
      (feedbackOn ? '<button class="t-btn icon" type="button" data-fab-direct data-fab-feedback aria-label="' + fb + '" title="' + fb + '">' + icon("chat") + "</button>" : "") +
      '<button class="t-btn icon" type="button" data-fab-more aria-haspopup="menu" aria-expanded="' + open + '" aria-label="' + mo + '" title="' + mo + '">' + icon("more") + "</button>" +
      '<div class="t-menu t-more-menu" role="menu"' + (open ? "" : " hidden") + ">" +
        '<button type="button" role="menuitem" data-fab-notes>' + icon("note", "sm") + "<span>" + nt + (state.notes ? (en() ? " (on)" : " (شغّال)") : "") + "</span></button>" +
        (feedbackOn ? '<button type="button" role="menuitem" data-fab-feedback>' + icon("chat", "sm") + "<span>" + fb + "</span></button>" : "") +
        (patientPage() ? '<button type="button" role="menuitem" class="t-more-sm" data-shell-lang>' + icon("globe", "sm") + "<span>" + (en() ? "العربية" : "English") + "</span></button>" : langItems("t-more-sm")) +
        '<button type="button" role="menuitem" class="t-more-sm" data-shell-theme>' + icon(isDarkNow() ? "sun" : "moon", "sm") + "<span>" + (en() ? "Light / dark" : "فاتح / داكن") + "</span></button>" +
        (bare || pub ? "" : '<button type="button" role="menuitem" class="t-more-sm" data-user-switch>' + icon("user", "sm") + "<span>" + (en() ? "Switch user" : "بدّل المستخدم") + "</span></button>") +
        (window.TamargiStore && !pub ? '<button type="button" role="menuitem" data-demo-reset>' + icon("sync", "sm") + "<span>" + (en() ? "Reset demo" : "ابدأ الديمو من الأول") + "</span></button>" : "") +
      "</div></div>";
  }

  /* ---------- Users, roles, permissions, switch user with PIN ---------- */
  var ROLE_OF_GRANT = { owner: "owner", manager: "manager", doctor: "doctor", nurse: "nurse", reception: "reception", cashier: "cashier", secretary: "secretary" };
  var ROLE_WANT = { all: ["owner"], owner: ["owner", "manager"], manager: ["manager", "owner"], reception: ["reception", "cashier"], cashier: ["cashier", "reception"], doctor: ["doctor"], nurse: ["nurse"], secretary: ["secretary"] };
  /* presenter mode ("all"): work done on a reception or billing screen is signed by the branch receptionist, not the owner-doctor */
  function wantFor(role) {
    if (role !== "all") return ROLE_WANT[role] || ["owner"];
    var meta = SCREENS.filter(function (s) { return s.f === current; })[0];
    if (meta && meta.g === "billing") return ROLE_WANT.cashier;
    if (meta && (meta.g === "reception" || meta.f === "appointment-book")) return ROLE_WANT.reception;
    return ROLE_WANT.all;
  }
  function staffOf(orgId) { return DATA ? DATA.staff.filter(function (m) { return m.org === orgId && m.status !== "inactive" && m.status !== "invited"; }) : []; }
  function inBranch(m, roles) {
    var br = state.branch === "all" ? null : state.branch;
    return m.grants.some(function (g) { return (!roles || roles.indexOf(g.role) > -1) && (g.branches === "all" || !br || g.branches.indexOf(br) > -1); });
  }
  function currentUser() {
    if (!DATA) return null;
    var list = staffOf(state.org), u = state.user && list.filter(function (m) { return m.id === state.user; })[0];
    if (u) return u;
    var want = wantFor(state.role);
    if (state.role === "doctor") { var me = list.filter(function (m) { return m.person === DATA.me && inBranch(m, want); })[0]; if (me) return me; }
    /* the person whose own role comes first (a cashier screen signs as the branch cashier, not the receptionist) */
    for (var wi = 0; wi < want.length; wi++) { var hitW = list.filter(function (m) { return inBranch(m, [want[wi]]); })[0]; if (hitW) return hitW; }
    return list.filter(function (m) { return inBranch(m, want); })[0] || list.filter(function (m) { return m.grants.some(function (g) { return want.indexOf(g.role) > -1; }); })[0] || list[0] || null;
  }
  function userName(m) { return m && DATA ? DATA.memberName(m, state.lang) : ""; }
  function userIni(m) {
    if (!m) return en() ? "SR" : "سر";
    if (!en()) { var d = m.doctor && DATA.doctor(m.doctor); return m.ini || (d && d.ini) || userName(m).charAt(0); }
    return userName(m).replace(/^(Dr\.|Prof\.)\s*/, "").split(/\s+/).slice(0, 2).map(function (w) { return w.charAt(0); }).join("");
  }
  function renderUserChip() {
    var u = currentUser(), t = (en() ? "Switch user — " : "بدّل المستخدم — ") + userName(u);
    return '<button type="button" class="t-user-chip t-hide-sm" data-user-switch aria-label="' + esc(t) + '" title="' + esc(t) + '"><span class="t-avatar sm">' + esc(userIni(u)) + "</span></button>";
  }
  /* Tamargi.can("refund") etc. from D.rolePerms for the role in use ("all screens" = everything) */
  function can(perm) { if (state.role === "all") return true; return !!(DATA && DATA.can && DATA.can(state.role, perm)); }
  var pinTries = 0, lockUntil = 0, pinScrim = null;
  /* opts: { title:{ar,en}, onDone(member) } — the shared-PC switch: pick a person, type the 4-digit PIN (demo 1234) */
  function switchUser(opts) {
    opts = opts || {};
    if (pinScrim) pinScrim.remove();
    var pick = null, entered = "", last = document.activeElement, lockTimer = null;
    var scrimEl = mk("div", "t-scrim no-print"); scrimEl.setAttribute("data-dismissable", "");
    var modal = mk("div", "t-modal"); modal.setAttribute("role", "dialog"); modal.setAttribute("aria-modal", "true"); modal.setAttribute("aria-labelledby", "t-pin-title");
    var head = mk("div", "t-modal-head"), h2 = mk("h2", null, opts.title ? (en() ? opts.title.en : opts.title.ar) : tx2("بدّل المستخدم", "Switch user")); h2.id = "t-pin-title";
    var x = mk("button", "t-btn icon ghost"); x.type = "button"; x.setAttribute("aria-label", tx2("إغلاق", "Close")); x.title = tx2("إغلاق", "Close"); x.appendChild(iconNode("close"));
    head.appendChild(h2); head.appendChild(x);
    var bodyEl = mk("div", "t-modal-body t-stack");
    bodyEl.appendChild(mk("p", "t-muted mb-0", tx2("الجهاز ده مشترك؟ كل واحد يختار اسمه ويدخل الـ PIN بتاعه، من غير ما حد يخرج.", "Shared computer? Each person picks their name and types their own PIN, nobody signs out.")));
    var listEl = mk("div", "t-user-list"); bodyEl.appendChild(listEl);
    var pinBox = mk("div"); pinBox.hidden = true; bodyEl.appendChild(pinBox);
    var who = mk("p", "mb-0"), dots = mk("div", "t-pin-dots"), err = mk("p", "t-error mb-0"), hint = mk("p", "t-hint mb-0", tx2("PIN التجربة ١٢٣٤", "Demo PIN 1234"));
    err.setAttribute("role", "alert");
    for (var i = 0; i < 4; i++) dots.appendChild(mk("i"));
    var pad = mk("div", "t-pin-pad");
    ["1", "2", "3", "4", "5", "6", "7", "8", "9", "back", "0", "ok"].forEach(function (k) {
      var b = mk("button", null, k === "back" ? "⌫" : k === "ok" ? "✓" : k); b.type = "button"; b.setAttribute("data-k", k);
      if (k === "back") b.setAttribute("aria-label", tx2("امسح رقم", "Delete digit")); if (k === "ok") b.setAttribute("aria-label", tx2("تأكيد", "Confirm"));
      pad.appendChild(b);
    });
    pinBox.appendChild(who); pinBox.appendChild(dots); pinBox.appendChild(pad); pinBox.appendChild(err); pinBox.appendChild(hint);
    modal.appendChild(head); modal.appendChild(bodyEl); scrimEl.appendChild(modal); body.appendChild(scrimEl); pinScrim = scrimEl;
    var people = staffOf(state.org).filter(function (m) { return m.pin && inBranch(m, null); });
    var cur = currentUser();
    people.forEach(function (m) {
      var b = mk("button"); b.type = "button"; b.setAttribute("aria-pressed", String(!!cur && cur.id === m.id));
      var av = mk("span", "t-avatar sm", userIni(m)); b.appendChild(av);
      var t = mk("span"); t.appendChild(mk("b", "t-trunc", userName(m)));
      var roles = DATA.rolesIn(m, state.branch === "all" ? (m.grants[0].branches === "all" ? "" : m.grants[0].branches[0]) : state.branch);
      t.appendChild(mk("small", "t-trunc t-muted", roles.map(function (r) { return DATA.roles[r] ? (en() ? DATA.roles[r].en : DATA.roles[r].ar) : r; }).join("، ")));
      b.title = userName(m); b.appendChild(t);
      b.addEventListener("click", function () {
        pick = m; entered = ""; Array.prototype.forEach.call(listEl.children, function (c) { c.setAttribute("aria-pressed", String(c === b)); });
        who.textContent = tx2("اكتب الـ PIN بتاع ", "Type the PIN for ") + userName(m); pinBox.hidden = false; paint(); var f = pad.querySelector("button"); if (f) f.focus();
      });
      listEl.appendChild(b);
    });
    function locked() { return Date.now() < lockUntil; }
    function paint() {
      Array.prototype.forEach.call(dots.children, function (d, k) { d.className = k < entered.length ? "on" : ""; });
      var lk = locked();
      Array.prototype.forEach.call(pad.children, function (b) { b.disabled = lk; });
      if (lk) {
        var s = Math.ceil((lockUntil - Date.now()) / 1000);
        err.textContent = tx2("٣ محاولات غلط. استنى " + n2(s) + " ثانية وجرّب تاني.", "3 wrong tries. Wait " + s + " seconds and try again.");
        if (!lockTimer) lockTimer = setInterval(function () { if (!locked()) { clearInterval(lockTimer); lockTimer = null; pinTries = 0; err.textContent = ""; } paint(); }, 1000);
      }
    }
    function close() { if (lockTimer) clearInterval(lockTimer); document.removeEventListener("keydown", onKey, true); scrimEl.remove(); pinScrim = null; if (last && last.focus && document.contains(last)) last.focus(); }
    function submit() {
      if (!pick || locked() || entered.length < 4) return;
      if (entered === (DATA.demoPin || "1234")) {
        pinTries = 0; state.user = pick.id; save("user." + state.org, pick.id);
        var r = null; DATA.rolesIn(pick, state.branch === "all" ? (pick.grants[0].branches === "all" ? state.branch : pick.grants[0].branches[0]) : state.branch).some(function (g) { r = ROLE_OF_GRANT[g]; return !!r; });
        if (!r) r = ROLE_OF_GRANT[pick.grants[0].role] || "all";
        state.role = r; save("role", r); resolveBranch(); state.menu = null;
        nextReason = "user"; renderTopbar(); renderNav(); if (!bare) applyScope(); else emitCtx("user");
        close();
        toast(en() ? "Now signed in as " + esc(userName(pick)) : "إنت دلوقتي داخل باسم " + esc(userName(pick)));
        if (opts.onDone) opts.onDone(pick);
        return;
      }
      pinTries++; entered = "";
      if (pinTries >= 3) lockUntil = Date.now() + 30000;
      else err.textContent = tx2("الـ PIN غلط. فاضل " + (3 - pinTries === 1 ? "محاولة واحدة" : "محاولتين") + ".", "Wrong PIN. " + (3 - pinTries) + (3 - pinTries === 1 ? " try left." : " tries left."));
      paint();
    }
    function press(k) {
      if (!pick || locked()) return;
      if (k === "back") entered = entered.slice(0, -1);
      else if (k === "ok") { submit(); return; }
      else if (entered.length < 4) entered += k;
      if (entered.length === 4) { paint(); setTimeout(submit, 120); return; }
      paint();
    }
    function onKey(e) {
      if (!document.contains(scrimEl)) return;
      if (e.key === "Escape") { e.stopPropagation(); close(); return; }
      if (/^[0-9]$/.test(e.key)) { press(e.key); e.preventDefault(); }
      else if (e.key === "Backspace") { press("back"); e.preventDefault(); }
      else if (e.key === "Enter" && !pinBox.hidden) { submit(); e.preventDefault(); }
    }
    pad.addEventListener("click", function (e) { var b = e.target.closest("[data-k]"); if (b) press(b.getAttribute("data-k")); });
    x.addEventListener("click", close);
    scrimEl.addEventListener("click", function (e) { if (e.target === scrimEl) close(); });
    document.addEventListener("keydown", onKey, true);
    var first = listEl.querySelector('[aria-pressed="true"]') || listEl.firstChild; if (first) first.focus();
    paint();
    return { close: close };
  }

  /* ---------- Arabic time select: Tamargi.timeSelect({ value: "17:30", from: 7, to: 24, step: 15, lang }) ----------
     A <select> whose labels follow the language ("٥:٣٠ م" / "5:30 pm"); its value is always "HH:MM". */
  function hhmmOf(mins) { var h = Math.floor(mins / 60) % 24, m = mins % 60; return (h < 10 ? "0" : "") + h + ":" + (m < 10 ? "0" : "") + m; }
  function timeSelect(o) {
    o = o || {};
    var lang = o.lang || state.lang, from = o.from != null ? o.from : 7, to = o.to != null ? o.to : 24, step = o.step || 15;
    var sel = document.createElement("select"); sel.className = "t-select t-time-select";
    if (o.id) sel.id = o.id; if (o.name) sel.name = o.name;
    if (o.label) { sel.setAttribute("aria-label", o.label); sel.title = o.label; }
    var val = o.value == null ? null : typeof o.value === "number" ? hhmmOf(Math.round(o.value * 60)) : String(o.value);
    var seen = {};
    function add(v) {
      if (seen[v]) return; seen[v] = 1;
      var op = document.createElement("option"); op.value = v; op.textContent = DATA ? DATA.fmt.clock(v, lang) : v; sel.appendChild(op);
    }
    for (var m = Math.round(from * 60); m < Math.round(to * 60) || (to < 24 && m === Math.round(to * 60)); m += step) add(hhmmOf(m));
    if (val && !seen[val]) { add(val); Array.prototype.slice.call(sel.options).sort(function (a, b) { return a.value < b.value ? -1 : 1; }).forEach(function (op) { sel.appendChild(op); }); }
    if (val) sel.value = val;
    return sel;
  }

  /* ---------- Patient banner: Tamargi.patientBanner(host, patientId, { appt, doctor, compact, sticky, debt: "full"|"discreet"|"hidden" }) ----------
     The same safety strip on every clinical / billing screen: name, age/sex, file no., tap-to-call phone,
     allergies (red), chronic conditions, active medicines count, payer, pregnancy, follow-up price, and the customer account's balance (D108). */
  function medsLabel(n) {
    if (en()) return n + (n === 1 ? " regular medicine" : " regular medicines");
    return n === 1 ? "دوا واحد مستمر" : n === 2 ? "دوايين مستمرين" : n <= 10 ? n2(n) + " أدوية مستمرة" : n2(n) + " دوا مستمر";
  }
  function patientBanner(host, patientId, o) {
    o = o || {};
    if (!DATA) return null;
    var full = typeof patientId === "string" ? DATA.patient(patientId) : patientId; if (!full) return null;
    /* each role sees its part of the file (TamargiStore.project): cashier no allergies or clinical data, nurse no
       balance or mobile, doctor a discreet "has a balance" */
    var role = o.role || state.role, S = window.TamargiStore;
    var p = S && S.project ? S.project(full, role) : full;
    if (role === "doctor" && !o.debt) o.debt = "discreet";
    var F = DATA.fmt, L = state.lang, T = function (r) { return r ? (L === "en" ? r.en : r.ar) : ""; };
    var appt = o.appt ? (typeof o.appt === "string" ? DATA.by("appointments", o.appt) : o.appt) : null;
    var docId = o.doctor || (appt && appt.doctor) || null;
    var debtMode = o.debt || (role === "nurse" || role === "secretary" ? "hidden" : role === "doctor" ? "discreet" : "full");
    var sec = mk("section", "t-banner t-pbanner" + (o.compact ? " compact" : "") + (o.sticky ? " sticky" : ""));
    sec.setAttribute("aria-label", tx2("بيانات المريض", "Patient")); sec.setAttribute("data-patient", p.id);
    var idBox = mk("div", "t-banner-id"), name = T(p);
    idBox.appendChild(mk("span", "t-avatar", DATA.initials ? DATA.initials(p, L) : name.charAt(0)));
    var col = mk("div"), nm = mk("div", "t-banner-name t-trunc", name); nm.title = name; col.appendChild(nm);
    var facts = mk("div", "t-banner-facts");
    var age = DATA.ageOf(full);   /* age from the full file: a cashier sees the age, not the birth date */
    var f1 = mk("span"); f1.appendChild(mk("b", null, age ? (L === "en" ? age.label.en : age.label.ar) : "")); f1.appendChild(document.createTextNode(" · " + (p.sex === "F" ? tx2("أنثى", "F") : tx2("ذكر", "M")))); facts.appendChild(f1);
    var f2 = mk("span"); f2.appendChild(document.createTextNode(tx2("ملف ", "File "))); var fb = mk("b", "t-ltr", p.fileNo); f2.appendChild(fb); facts.appendChild(f2);
    if (p.noMobile && p.contactVia) {
      var via = DATA.patient(p.contactVia), f3 = mk("span");
      f3.appendChild(document.createTextNode(tx2("مفيش موبايل · التواصل عن طريق ", "No mobile · contact via ")));
      if (via) { var va = mk("a", "t-ltr", via.phone); va.href = "tel:" + via.phone.replace(/\s/g, ""); va.title = T(via); f3.appendChild(va); }
      facts.appendChild(f3);
    } else if (p.phone) {
      var tel = mk("a", "t-ltr", p.phone); tel.href = "tel:" + p.phone.replace(/\s/g, ""); tel.title = tx2("اضغط للاتصال", "Tap to call");
      var f4 = mk("span"); f4.appendChild(iconNode("phone", "sm")); f4.appendChild(document.createTextNode(" ")); f4.appendChild(tel); facts.appendChild(f4);
    }
    if (p.bloodGroup) { var f5 = mk("span"); f5.appendChild(document.createTextNode(tx2("فصيلة ", "Blood "))); f5.appendChild(mk("b", "t-ltr", p.bloodGroup)); facts.appendChild(f5); }
    col.appendChild(facts); idBox.appendChild(col); sec.appendChild(idBox);
    if (p.projected && p.projected !== "all") { var rc = mk("span", "t-role-chip", tx2("عرض ", "View: ") + T(ROLES.filter(function (r) { return r.id === role; })[0] || ROLES[0])); rc.title = tx2("البيانات الظاهرة حسب الدور", "Fields shown follow the role"); facts.appendChild(rc); }
    var al = mk("div", "t-banner-alerts");
    if (p.allergies && p.allergies.length) p.allergies.forEach(function (a) { al.appendChild(mk("span", "t-allergy", "⚠ " + tx2("حساسية: ", "Allergy: ") + T(a))); });
    else if (p.allergies) al.appendChild(mk("span", "t-allergy none", tx2("مفيش حساسية مسجلة", "No allergies recorded")));
    (p.chronic || []).forEach(function (c) { al.appendChild(mk("span", "t-cond", T(c))); });
    var meds = (p.activeMeds || []).filter(function (m) { return !m.until || m.until >= DATA.today; }).length;
    if (meds) { var mc = mk("span", "t-meds-count"); mc.appendChild(iconNode("pill", "sm")); mc.appendChild(document.createTextNode(medsLabel(meds))); mc.title = (p.activeMeds || []).map(function (m) { return m.brand + " " + m.strength; }).join("، "); al.appendChild(mc); }
    if (p.pregnancy && p.pregnant !== false) {
      var ga = Math.floor((new Date(DATA.today) - new Date(p.pregnancy.lmp)) / 864e5 / 7);
      if (ga >= 0 && ga <= 42) al.appendChild(mk("span", "t-flag", tx2("حامل — الأسبوع " + n2(ga), "Pregnant — week " + ga) + (p.pregnancy.rh === "-" ? tx2(" · Rh سالب", " · Rh negative") : "")));
    }
    if (p.payer) { var py = mk("span", "t-payer-chip", T(p.payer) + (p.payer.cover ? tx2(" · بتغطي " + n2(p.payer.cover) + "٪", " · covers " + p.payer.cover + "%") : p.payer.pct ? tx2(" · خصم " + n2(p.payer.pct) + "٪", " · " + p.payer.pct + "% off") : "")); py.title = T(p.payer) + (p.payer.memberNo ? " · " + p.payer.memberNo : ""); al.appendChild(py); }
    if (docId && DATA.followupFee && role !== "nurse") {
      var fu = DATA.followupFee(p.id, docId, appt ? appt.date : DATA.today, appt ? appt.branch : null);
      if (fu && fu.kind === "free") al.appendChild(mk("span", "t-balance followup", tx2("متابعة مجانية لحد ", "Free follow-up until ") + F.dayMonth(fu.until, L)));
      else if (fu && fu.kind === "reduced") al.appendChild(mk("span", "t-balance followup", tx2("متابعة بنص السعر لحد ", "Half-price follow-up until ") + F.dayMonth(fu.until, L)));
    } else if (p.followupUntil && p.followupUntil >= DATA.today) al.appendChild(mk("span", "t-balance followup", tx2("متابعة مجانية لحد ", "Free follow-up until ") + F.dayMonth(p.followupUntil, L)));
    /* money belongs to the customer account (D108): its balance, as the role may see it (projectAccount: full for
       reception / cashier / owner, "has a balance" for a doctor, nothing for a nurse or a doctor's assistant) */
    var acc = DATA.accountOf ? DATA.accountOf(full.id) : null;
    var ab = acc && S && S.projectAccount && debtMode !== "hidden" ? S.projectAccount(acc, role === "all" ? "owner" : role) : null;
    if (ab) {
      var accName = T(ab), accHref = "patient-account.html?org=" + encodeURIComponent(acc.org) + "&acc=" + encodeURIComponent(acc.id);
      var canOpen = SCREENS.some(function (s) { return s.f === "patient-account" && roleUses(s, role); });
      var balChip = function (cls, text) {
        var c = mk(canOpen ? "a" : "span", cls, text); c.title = tx2("حساب العميل: ", "Customer account: ") + accName;
        if (canOpen) c.href = accHref;
        al.appendChild(c);
      };
      if (debtMode === "full" && ab.debt > 0) balChip("t-balance debt", tx2("على حساب " + accName + ": ", accName + "'s account owes ") + F.money(ab.debt) + " " + tx2("ج.م", "EGP"));
      else if (ab.hasBalance || (debtMode === "discreet" && ab.debt > 0)) balChip("t-debt-dot", tx2("على حساب العميل مبلغ", "Customer account has a balance"));
      if (debtMode === "full" && ab.deposit > 0) balChip("t-balance deposit", tx2("رصيد مقدم في حساب " + accName + ": ", accName + "'s account credit ") + F.money(ab.deposit) + " " + tx2("ج.م", "EGP"));
    }
    sec.appendChild(al);
    if (host) { while (host.firstChild) host.removeChild(host.firstChild); host.appendChild(sec); }
    return sec;
  }

  /* ---------- Household card: Tamargi.householdPicker(host, { org, mobile, role, onPick, onAddMember, allowNewHousehold }) ----------
     The same family card on every reception screen: the account holder first, then each member with relation, age
     and file no. "اختار" picks a member (onPick(patient)); "تحقّق بتاريخ الميلاد" checks a caller's date of birth
     (TamargiStore.verifyDob, 3 tries); "فرد جديد من العيلة" calls onAddMember(household). A number with no family
     offers to open one (onAddMember(null, mobile)) when allowNewHousehold. DOM only, text through textContent.
     -> the household, or null. */
  function peopleAr(n) { return n === 1 ? "فرد واحد" : n === 2 ? "فردين" : n <= 10 ? n2(n) + " أفراد" : n2(n) + " فرد"; }
  function householdPicker(host, o) {
    o = o || {};
    var S = window.TamargiStore; if (!host || !DATA) return null;
    while (host.firstChild) host.removeChild(host.firstChild);
    var L = state.lang, T = function (r) { return r ? (L === "en" ? r.en : r.ar) : ""; }, F = DATA.fmt, role = o.role || state.role;
    var org = o.org || state.org, f = S && S.findHousehold ? S.findHousehold(org, o.mobile) : null;
    var card = mk("section", "t-hh"); card.setAttribute("aria-label", tx2("عيلة الرقم", "Family on this number"));
    var head = mk("div", "t-hh-head"), num = (S && S.formatMobile(o.mobile)) || String(o.mobile || "");
    head.appendChild(iconNode("users", "sm"));
    var ht = mk("div", "t-hh-title");
    if (!f) {
      ht.appendChild(mk("b", null, tx2("رقم جديد", "New number")));
      var nn = mk("span", "t-ltr t-muted", num); ht.appendChild(document.createTextNode(" ")); ht.appendChild(nn);
      head.appendChild(ht); card.appendChild(head);
      card.appendChild(mk("p", "t-hint", tx2("مفيش ملف على الرقم ده. هيتعمل ملف عيلة جديد وصاحب الرقم هو أول فرد فيه.", "No file on this number yet. A new family file starts with the person who owns the number.")));
      if (o.allowNewHousehold !== false && o.onAddMember) {
        var nb = mk("button", "t-btn primary sm", tx2("سجّل صاحب الرقم", "Register the number's owner")); nb.type = "button";
        nb.addEventListener("click", function () { o.onAddMember(null, S ? S.mobile(o.mobile) : o.mobile); });
        var na = mk("div", "t-hh-actions"); na.appendChild(nb); card.appendChild(na);
      }
      host.appendChild(card); return null;
    }
    ht.appendChild(mk("b", null, tx2("عيلة ", "Family of ") + T(f.primary)));
    ht.appendChild(document.createTextNode(" · "));
    ht.appendChild(mk("span", "t-ltr", S.formatMobile(f.household.mobile)));
    ht.appendChild(document.createTextNode(" · " + (L === "en" ? f.members.length + (f.members.length === 1 ? " person" : " people") : peopleAr(f.members.length))));
    head.appendChild(ht); card.appendChild(head);
    if (f.via === "member") card.appendChild(mk("p", "t-hint", tx2("الرقم ده رقم " + T(f.person) + " الخاص، وهو من عيلة " + T(f.primary) + ".", "This is " + T(f.person) + "'s own number, in " + T(f.primary) + "'s family.")));
    var list = mk("ul", "t-hh-list");
    f.members.forEach(function (m) {
      var p = S.project(m.patient, role) || m.patient, li = mk("li", "t-hh-row" + (m.rel === "self" ? " is-primary" : ""));
      var who = mk("div", "t-hh-who");
      who.appendChild(mk("span", "t-avatar sm", DATA.initials ? DATA.initials(m.patient, L) : T(p).charAt(0)));
      var col = mk("div", "t-hh-col"), nm = mk("div", "t-hh-name t-trunc", T(p)); nm.title = T(p); col.appendChild(nm);
      var meta = mk("div", "t-hh-meta");
      meta.appendChild(mk("span", "t-hh-rel", T(DATA.relName ? DATA.relName(m.rel, m.patient.sex) : { ar: m.rel, en: m.rel })));
      var age = DATA.ageOf(m.patient); if (age) meta.appendChild(mk("span", null, L === "en" ? age.label.en : age.label.ar));
      if (p.fileNo) { var fn = mk("span"); fn.appendChild(document.createTextNode(tx2("ملف ", "File "))); fn.appendChild(mk("b", "t-ltr", p.fileNo)); meta.appendChild(fn); }
      if (m.patient.provisional) meta.appendChild(mk("span", "t-chip plain late", tx2("من الموقع — يتأكد", "From the website — confirm")));
      if (p.debt > 0) meta.appendChild(mk("span", "t-balance debt", tx2("عليه ", "Owes ") + F.money(p.debt) + " " + tx2("ج.م", "EGP")));
      col.appendChild(meta); who.appendChild(col); li.appendChild(who);
      var act = mk("div", "t-hh-actions");
      if (o.onPick) {
        var pk = mk("button", "t-btn sm" + (m.rel === "self" ? " primary" : ""), tx2("اختار", "Pick")); pk.type = "button";
        pk.setAttribute("aria-label", tx2("اختار ", "Pick ") + T(p));
        pk.addEventListener("click", function () { o.onPick(m.patient, f.household); });
        act.appendChild(pk);
      }
      var vb = mk("button", "t-btn sm ghost", tx2("تحقّق بتاريخ الميلاد", "Verify date of birth")); vb.type = "button";
      vb.addEventListener("click", function () { verifyRow(li, f.household, m.patient); });
      act.appendChild(vb);
      li.appendChild(act); list.appendChild(li);
    });
    card.appendChild(list);
    if (o.onAddMember) {
      var add = mk("button", "t-btn sm", "+ " + tx2("فرد جديد من العيلة", "New family member")); add.type = "button";
      add.addEventListener("click", function () { o.onAddMember(f.household, f.household.mobile); });
      var aa = mk("div", "t-hh-actions t-hh-foot"); aa.appendChild(add); card.appendChild(aa);
    }
    host.appendChild(card);
    return f.household;
  }
  /* inline "ask the caller for the date of birth" row */
  function verifyRow(li, hh, patient) {
    var S = window.TamargiStore, old = li.querySelector(".t-hh-verify"); if (old) { old.remove(); return; }
    var box = mk("div", "t-hh-verify"), id = "t-hh-dob-" + patient.id;
    var lab = mk("label", "t-label", tx2("تاريخ ميلاد ", "Date of birth of ") + (state.lang === "en" ? patient.en : patient.ar)); lab.htmlFor = id;
    var inp = mk("input", "t-input"); inp.id = id; inp.type = "text"; inp.inputMode = "numeric"; inp.autocomplete = "off"; inp.placeholder = tx2("يوم/شهر/سنة", "dd/mm/yyyy"); inp.dir = "ltr";
    var go = mk("button", "t-btn sm primary", tx2("تحقّق", "Check")); go.type = "button";
    var out = mk("p", "t-hint"); out.setAttribute("role", "status");
    function check() {
      var r = S.verifyDob(hh.id, inp.value, Date.now(), patient.id);
      if (r.ok) { out.className = "t-hint t-hh-ok"; out.textContent = "✓ " + tx2("مطابق — اتأكدنا من الشخص", "Match — identity confirmed"); li.classList.add("is-verified"); return; }
      out.className = "t-error";
      if (r.code === "format") out.textContent = tx2("اكتب التاريخ كده: ١٢/٣/١٩٧٤", "Type it like 12/3/1974");
      else if (r.locked) out.textContent = tx2("٣ محاولات غلط — الرقم اتقفل ١٥ دقيقة. اتأكد ببطاقة الرقم القومي.", "3 wrong tries — locked for 15 minutes. Check the national ID card.");
      else out.textContent = tx2("مش مطابق — فاضل " + n2(r.left) + " محاولة", "No match — " + r.left + " tries left");
    }
    go.addEventListener("click", check);
    inp.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); check(); } });
    var row = mk("div", "t-hh-verify-row"); row.appendChild(inp); row.appendChild(go);
    box.appendChild(lab); box.appendChild(row); box.appendChild(out); li.appendChild(box); inp.focus();
  }

  /* ---------- Tamargi.debugOverlap(): fixed / sticky boxes that cover a visible control ----------
     Checks five points (centre, left/right and top/bottom quarter points) of every visible button, link-button and field in the viewport:
     the element on top there must be the control itself (or inside it), not a fixed / sticky layer. */
  /* fixed layers float over the page; sticky bars keep their own place in the flow, so only a sticky
     element marked [data-floating] counts as a cover */
  function coverOf(n) {
    for (; n && n.nodeType === 1 && n !== body && n !== html; n = n.parentElement) {
      var p = getComputedStyle(n).position; if (p === "fixed" || (p === "sticky" && n.hasAttribute("data-floating"))) return n;
    }
    return null;
  }
  function describe(n) { var s = n.tagName.toLowerCase(); if (n.id) s += "#" + n.id; if (n.className && typeof n.className === "string") s += "." + n.className.trim().split(/\s+/).slice(0, 3).join("."); var t = (n.textContent || n.value || n.getAttribute("aria-label") || "").trim().replace(/\s+/g, " ").slice(0, 40); return t ? s + " \"" + t + "\"" : s; }
  function debugOverlap() {
    var out = [], W = window.innerWidth, H = window.innerHeight, seen = {};
    Array.prototype.forEach.call(document.querySelectorAll("button, a.t-btn, input, select, textarea"), function (t) {
      if (t.type === "hidden" || t.closest("[hidden]") || t.closest(".t-sr")) return;
      var r = t.getBoundingClientRect(); if (r.width < 4 || r.height < 4) return;
      var cs = getComputedStyle(t); if (cs.visibility === "hidden" || +cs.opacity === 0) return;
      if (r.top < 0 || r.bottom > H || r.left < 0 || r.right > W) return;
      var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      [[cx, cy], [r.left + r.width * 0.2, cy], [r.right - r.width * 0.2, cy], [cx, r.top + r.height * 0.25], [cx, r.bottom - r.height * 0.25]].forEach(function (pt) {
        var top = document.elementFromPoint(pt[0], pt[1]);
        if (!top || top === t || t.contains(top) || top.contains(t)) return;
        var c = coverOf(top); if (!c || c.contains(t)) return;
        var lab = t.closest("label"); if (lab && (lab === top || lab.contains(top))) return;
        var key = describe(c) + "|" + describe(t); if (seen[key]) return; seen[key] = 1;
        out.push({ cover: describe(c), target: describe(t), x: Math.round(pt[0]), y: Math.round(pt[1]) });
      });
    });
    return out;
  }

  /* ---------- Render all ---------- */
  function renderAll() {
    applyLang();
    applyMsa();   /* after applyLang: the shell's data-ar cache holds the authored (Egyptian) text */
    renderTopbar();
    renderPublicFoot();
    if (!bare) applyScope(); else emitCtx();
    if (!pub) renderNav();
    renderSpec();
    applyState();
    renderNotes();
    if (feedback) feedback.render();
  }
  applyTheme();
  syncCtx();
  renderAll();
  /* the shared store changed (this page or another tab): screens re-render through onCtx with reason "data" */
  if (window.TamargiStore && window.TamargiStore.on) window.TamargiStore.on(function () { emitCtx("data"); });

  /* ---------- Events ---------- */
  document.addEventListener("click", function (e) {
    var b;
    if ((b = e.target.closest("[data-scope-toggle]"))) { var m = b.getAttribute("data-scope-toggle"); setMenu(state.menu === m ? null : m); return; }
    if ((b = e.target.closest("[data-scope-org]"))) { pickOrg(b.getAttribute("data-scope-org"), b.getAttribute("data-scope-branch")); return; }
    if ((b = e.target.closest("[data-scope-branch]"))) { pickBranch(b.getAttribute("data-scope-branch")); return; }
    if ((b = e.target.closest("[data-net-toggle]"))) { setMenu(state.menu === "net" ? null : "net"); return; }
    if ((b = e.target.closest("[data-net-mode]"))) { net.set(b.getAttribute("data-net-mode")); setMenu(null); return; }
    if ((b = e.target.closest("[data-net-sync]"))) { setMenu(null); net.syncNow(); return; }
    if ((b = e.target.closest("[data-fab-more]"))) { setMenu(state.menu === "more" ? null : "more"); return; }
    if ((b = e.target.closest("[data-fab-notes]"))) { state.notes = !state.notes; save("notes", state.notes ? "on" : "off"); if (state.menu) setMenu(null); renderNotes(); renderTopbar(); return; }
    if ((b = e.target.closest("[data-fab-feedback]"))) { if (state.menu) setMenu(null); if (feedback) feedback.open(); return; }
    if ((b = e.target.closest("[data-user-switch]"))) { if (state.menu) setMenu(null); switchUser(); return; }
    if ((b = e.target.closest("[data-demo-reset]"))) {
      if (state.menu) setMenu(null);
      var ask = en() ? "Start the demo again? Patients, bookings, chats and payments made in this browser are removed." : "تبدأ الديمو من الأول؟ المرضى والحجوزات والمحادثات والمدفوعات اللي اتعملت على المتصفح ده هتتمسح.";
      if (window.confirm(ask)) { try { window.TamargiStore.reset(); } catch (err) { /* storage blocked */ } location.reload(); }
      return;
    }
    if ((b = e.target.closest("[data-lang-toggle]"))) { setMenu(state.menu === "lang" ? null : "lang"); var f0 = topbar.querySelector('.t-lang-menu [aria-checked="true"]'); if (f0) f0.focus(); return; }
    if ((b = e.target.closest("[data-set-lang]"))) { setLang(b.getAttribute("data-set-lang")); return; }
    if (state.menu && !e.target.closest(".t-scope-item, .t-net-wrap, .t-lang-wrap, .t-topbar-fabs")) setMenu(null);
    if ((b = e.target.closest("[data-shell-lang]"))) { state.menu = null; state.lang = state.lang === "en" ? "ar" : "en"; save("lang", state.lang); renderAll(); return; }
    if ((b = e.target.closest("[data-shell-theme]"))) {
      state.menu = null;
      var dark = html.getAttribute("data-theme") === "dark" || (!html.getAttribute("data-theme") && matchMedia("(prefers-color-scheme: dark)").matches);
      state.theme = dark ? "light" : "dark"; save("theme", state.theme); applyTheme(); renderTopbar(); return;
    }
    if ((b = e.target.closest("[data-shell-menu]"))) {
      if (pub) return; if (bare) sidenav.hidden = !sidenav.hidden; else html.classList.toggle("nav-open"); return;
    }
    if (e.target === fab || fab.contains(e.target)) { state.notes = !state.notes; save("notes", state.notes ? "on" : "off"); renderNotes(); renderTopbar(); return; }
    if ((b = e.target.closest("[data-set-state],[data-show-state]"))) {
      activeState = b.getAttribute("data-set-state") || b.getAttribute("data-show-state");
      try { history.replaceState(null, "", "#state=" + activeState); } catch (err) { /* file:// */ }
      applyState(); renderNotes(); return;
    }
    if ((b = e.target.closest("[data-open]"))) { var m = document.querySelector(b.getAttribute("data-open")); if (m) { m.hidden = false; var f = m.querySelector("input,textarea,select,button"); if (f) f.focus(); } e.preventDefault(); return; }
    if ((b = e.target.closest("[data-close]"))) { var c = b.closest(".t-scrim,.t-drawer,[data-dismissable]"); if (c) c.hidden = true; return; }
    if ((b = e.target.closest("[data-toast]"))) { toast(b.getAttribute(state.lang === "en" && b.hasAttribute("data-toast-en") ? "data-toast-en" : "data-toast")); }
    if ((b = e.target.closest("[data-href]"))) { location.href = screensBase + b.getAttribute("data-href"); return; }
    if (html.classList.contains("nav-open") && !e.target.closest(".t-sidenav")) html.classList.remove("nav-open");
  });
  document.addEventListener("change", function (e) {
    if (e.target && e.target.id === "t-role") { state.role = e.target.value; save("role", state.role); state.user = null; save("user." + state.org, ""); resolveBranch(); renderNav(); renderTopbar(); nextReason = "role"; applyScope(); var r = document.getElementById("t-role"); if (r) r.focus(); }
  });
  document.addEventListener("keydown", function (e) {
    var typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target || {}).tagName || "") || (e.target && e.target.isContentEditable);
    if ((e.ctrlKey || e.metaKey) && (e.key === "k" || e.key === "K")) {
      var s = document.querySelector("[data-shell-search]") || document.querySelector(".t-search-xl input");
      if (s) { e.preventDefault(); s.focus(); s.select(); }
    }
    if (state.menu && e.target && e.target.closest && e.target.closest(".t-scope-menu")) {
      var items = Array.prototype.slice.call(e.target.closest(".t-scope-menu").querySelectorAll("li[tabindex]"));
      var i = items.indexOf(e.target);
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); var nx = items[(i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length]; if (nx) nx.focus(); return; }
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.target.click(); return; }
    }
    if (e.key === "Escape" && state.menu) { var which = state.menu; setMenu(null); var tg = topbar.querySelector('[data-scope-toggle="' + which + '"]'); if (tg) tg.focus(); return; }
    if (e.key === "Escape") {
      Array.prototype.forEach.call(document.querySelectorAll(".t-scrim:not(.inline),.t-drawer:not(.inline)"), function (m) { m.hidden = true; });
      html.classList.remove("nav-open");
    }
    if (!typing && e.altKey && (e.key === "n" || e.key === "N")) { state.notes = !state.notes; save("notes", state.notes ? "on" : "off"); renderNotes(); renderTopbar(); }
  });
  document.addEventListener("keydown", function (e) {
    if (e.target && e.target.matches && e.target.matches("[data-shell-search]") && e.key === "Enter") location.href = screensBase + "patient-search.html";
  });

  /* ---------- Feedback widget (testers → POST /api/feedback) ----------
     Floating "ملاحظات / Feedback" button on every page that loads shell.js, except
     body[data-feedback="off"] and feedback-admin. Each comment is first saved in this
     browser's log (localStorage "tamargi.feedback.log"), then sent; failures stay queued
     and are retried on load / when back online. On file:// nothing is sent: comments are
     kept locally and can be downloaded (JSON / CSV). */
  var feedback = (function () {
    if (body.getAttribute("data-feedback") === "off" || current === "feedback-admin") return null;
    var API = "/api/feedback", LOG = "feedback.log", MAX_LOG = 300, MAX_COMMENT = 4000;
    var isFile = location.protocol === "file:";
    var L = {
      fab: ["ملاحظات", "Feedback"],
      title: ["شاركنا رأيك", "Share your feedback"],
      intro: ["رأيك بيوصل لفريق تمرجي مباشرة.", "Your comments go straight to the Tamargi team."],
      typeLegend: ["الملاحظة عن إيه؟", "What is this about?"],
      typeScreen: ["الشاشة دي", "This screen"],
      typeGeneral: ["عامة / منطق النظام", "General / system logic"],
      name: ["اسمك", "Your name"], opt: ["(اختياري)", "(optional)"],
      role: ["دورك", "Your role"], rolePick: ["اختار دورك", "Choose your role"],
      r_doctor: ["طبيب", "Doctor"], r_reception_nurse: ["استقبال / تمريض", "Receptionist / Nurse"],
      r_owner_manager: ["مالك / مدير عيادة", "Clinic owner / manager"], r_partner: ["شريك", "Partner"], r_other: ["أخرى", "Other"],
      comment: ["ملاحظتك", "Your comment"],
      commentPh: ["إيه اللي عجبك؟ إيه اللي مش واضح أو ناقص؟", "What works? What is unclear or missing?"],
      errRole: ["اختار دورك", "Choose your role"], errComment: ["اكتب ملاحظتك", "Write your comment"],
      context: ["بيتبعت معاها تلقائيًا: الشاشة، المنشأة والفرع، اللغة، الوقت، ومقاس الشاشة.", "Sent with it automatically: screen, organization and branch, language, time and screen size."],
      send: ["ابعت", "Send"], sending: ["جاري الإرسال…", "Sending…"], cancel: ["إلغاء", "Cancel"], close: ["إغلاق", "Close"],
      ok: ["وصلت، شكرًا! تقدر تبعت ملاحظة تانية.", "Received, thank you! You can send another."],
      queued: ["معرفناش نبعتها دلوقتي. اتحفظت على الجهاز ده وهنحاول نبعتها تاني لوحدنا.", "Could not send right now. It is saved on this device and will be retried automatically."],
      rejected: ["معرفناش نقبل الملاحظة دي. راجعها أو اختصرها وجرّب تاني.", "This comment could not be accepted. Check or shorten it and try again."],
      file: ["النسخة دي مفتوحة كملف على الجهاز، فمفيش سيرفر يستقبل. الملاحظة اتحفظت هنا: نزّلها وابعتها لنا.", "This copy is opened as a local file, so there is no server to receive it. Your comment is saved here: download it and send it to us."],
      mine: ["ملاحظاتك من الجهاز ده", "Your feedback from this device"],
      mineCount: ["{s} اتبعتت · {q} مستنية", "{s} sent · {q} waiting"],
      dlJson: ["تنزيل JSON", "Download JSON"], dlCsv: ["تنزيل CSV (Excel)", "Download CSV (Excel)"],
      flushed: ["اتبعتت {n} ملاحظة كانت مستنية", "{n} waiting comments were sent"],
      about: ["التعليق على شعار:", "Comment on the logo:"],
      aspectsLegend: ["على إيه بالظبط؟ (اختار واحدة أو أكتر)", "About what exactly? (pick any)"],
      commentPhLogo: ["مثلًا: اللون غامق زيادة، أو الشكل مش واضح في المقاس الصغير", "For example: the colour is too dark, or the shape is unclear when small"],
      a_colour: ["اللون", "Colour"], a_shape: ["الشكل", "Shape"], a_arabic_font: ["الخط العربي", "Arabic font"],
      a_latin_font: ["الخط الإنجليزي", "Latin font"], a_small_size: ["المقاس الصغير", "Small size"], a_other: ["حاجة تانية", "Other"]
    };
    /* Same list as ASPECTS in api/_lib/feedback-core.js. */
    var ASPECT_IDS = ["colour", "shape", "arabic_font", "latin_font", "small_size", "other"];
    var logoCtx = null;   /* { id, ar, en } while commenting on one logo (logo-vote page) */
    var ROLE_IDS = ["doctor", "reception_nurse", "owner_manager", "partner", "other"];
    function tr(k) { var v = L[k]; return v ? (en() ? v[1] : v[0]) : k; }
    function num(n) { var s = String(n); return en() ? s : s.replace(/\d/g, function (d) { return "٠١٢٣٤٥٦٧٨٩".charAt(+d); }); }
    function fill(s, o) { return s.replace(/\{(\w+)\}/g, function (m, k) { return num(o[k]); }); }

    /* ---- local log (never required) ---- */
    function readLog() { try { var a = JSON.parse(localStorage.getItem("tamargi." + LOG) || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
    function writeLog(a) {
      if (a.length > MAX_LOG) { var drop = a.length - MAX_LOG; a = a.filter(function (x) { if (drop > 0 && x.status !== "queued") { drop--; return false; } return true; }); }
      try { localStorage.setItem("tamargi." + LOG, JSON.stringify(a)); } catch (e) { /* storage full or blocked */ }
      memLog = a;
    }
    var memLog = readLog();
    function logAll() { var a = readLog(); return a.length || !memLog.length ? a : memLog; }
    function updateEntry(id, patch) { var a = logAll(); a.forEach(function (x) { if (x.clientId === id) for (var k in patch) x[k] = patch[k]; }); writeLog(a); }
    function newId() {
      var b = new Uint8Array(12);
      try { crypto.getRandomValues(b); } catch (e) { for (var i = 0; i < b.length; i++) b[i] = Math.floor(Math.random() * 256); }
      return "c_" + Array.prototype.map.call(b, function (x) { return (x < 16 ? "0" : "") + x.toString(16); }).join("");
    }

    /* ---- DOM ---- */
    var fbFab = el("button", { "class": "t-fb-fab no-print", type: "button", "aria-haspopup": "dialog", "aria-controls": "t-fb-dialog" });
    var scrim = el("div", { "class": "t-fb-scrim no-print", hidden: "" });
    scrim.innerHTML =
      '<div class="t-fb-panel" id="t-fb-dialog" role="dialog" aria-modal="true" aria-labelledby="t-fb-title">' +
        '<div class="t-modal-head"><h2 id="t-fb-title" data-fb-t="title"></h2>' +
          '<button class="t-btn icon ghost" type="button" data-fb-close data-fb-aria="close">' + icon("close") + "</button></div>" +
        '<form class="t-fb-form" novalidate>' +
          '<div class="t-modal-body">' +
            '<p class="t-muted t-fb-intro" data-fb-t="intro"></p>' +
            '<div class="t-alert warning t-fb-filemsg" role="note"' + (isFile ? "" : " hidden") + ">" + icon("info") + '<span data-fb-t="file"></span></div>' +
            '<div class="t-fb-logo" hidden><p class="t-fb-about"><b data-fb-t="about"></b> <span class="t-fb-logoname"></span></p>' +
              '<fieldset class="t-fb-aspects"><legend class="t-label" data-fb-t="aspectsLegend"></legend><div class="t-fb-chips">' +
              ASPECT_IDS.map(function (a) { return '<label class="t-fb-chip"><input type="checkbox" name="aspect" value="' + a + '"><span data-fb-t="a_' + a + '"></span></label>'; }).join("") +
              "</div></fieldset></div>" +
            '<fieldset class="t-fb-type"><legend class="t-label" data-fb-t="typeLegend"></legend>' +
              '<div class="t-seg" role="radiogroup">' +
                '<label><input type="radio" name="type" value="screen" checked><span data-fb-t="typeScreen"></span></label>' +
                '<label><input type="radio" name="type" value="general"><span data-fb-t="typeGeneral"></span></label>' +
              "</div><span class=\"t-hint t-fb-screen\"></span></fieldset>" +
            '<div class="t-field"><label class="t-label" for="t-fb-name"><span data-fb-t="name"></span><span class="opt" data-fb-t="opt"></span></label>' +
              '<input class="t-input" id="t-fb-name" name="name" maxlength="80" autocomplete="name"></div>' +
            '<div class="t-field"><label class="t-label" for="t-fb-role"><span data-fb-t="role"></span><span class="req" aria-hidden="true">*</span></label>' +
              '<select class="t-select" id="t-fb-role" name="role" required aria-describedby="t-fb-role-err"><option value="" data-fb-t="rolePick"></option>' +
              ROLE_IDS.map(function (r) { return '<option value="' + r + '" data-fb-t="r_' + r + '"></option>'; }).join("") + "</select>" +
              '<span class="t-error" id="t-fb-role-err" hidden data-fb-t="errRole"></span></div>' +
            '<div class="t-field"><label class="t-label" for="t-fb-comment"><span data-fb-t="comment"></span><span class="req" aria-hidden="true">*</span></label>' +
              '<textarea class="t-textarea" id="t-fb-comment" name="comment" rows="5" maxlength="' + MAX_COMMENT + '" required aria-describedby="t-fb-count t-fb-comment-err" data-fb-ph="commentPh"></textarea>' +
              '<span class="t-hint t-fb-count" id="t-fb-count"></span>' +
              '<span class="t-error" id="t-fb-comment-err" hidden data-fb-t="errComment"></span></div>' +
            '<div class="t-fb-hp" aria-hidden="true"><label>Website<input name="website" tabindex="-1" autocomplete="off"></label></div>' +
            '<p class="t-hint" data-fb-t="context"></p>' +
            '<div class="t-fb-status" role="status" aria-live="polite"></div>' +
            '<div class="t-fb-mine"><b data-fb-t="mine"></b><span class="t-hint t-fb-minecount"></span>' +
              '<div class="t-fb-dl"><button class="t-btn sm" type="button" data-fb-dl="json">' + icon("download", "sm") + '<span data-fb-t="dlJson"></span></button>' +
              '<button class="t-btn sm" type="button" data-fb-dl="csv">' + icon("download", "sm") + '<span data-fb-t="dlCsv"></span></button></div></div>' +
          "</div>" +
          '<div class="t-modal-foot"><button class="t-btn ghost" type="button" data-fb-close data-fb-t="cancel"></button>' +
            '<button class="t-btn primary" type="submit" data-fb-submit>' + icon("send", "sm") + '<span data-fb-t="send"></span></button></div>' +
        "</form></div>";
    body.appendChild(fbFab); body.appendChild(scrim);
    var panelEl = scrim.firstChild, form = scrim.querySelector("form");
    var f = { name: form.elements.name, role: form.elements.role, comment: form.elements.comment, website: form.elements.website };
    var statusEl = scrim.querySelector(".t-fb-status"), lastFocus = null, sending = false, flushing = false;
    f.name.value = load("feedback.name", ""); f.role.value = load("feedback.role", "");

    function screenInfo() {
      /* Not document.title: some screens (clinic-web-page) carry the clinic's own site title. */
      var id = screenIdFrom(location.pathname) || current || "index", lb = screenLabel(id);
      return { id: id, file: meta ? "screens/" + current + ".html" : (current || "index") + ".html", path: String(location.pathname || "/").slice(0, 200),
        ar: lb.ar, en: lb.en, title: state.lang === "en" ? lb.en : lb.ar, state: activeState || "" };
    }
    function setStatus(kind, msg) {
      statusEl.innerHTML = "";
      if (!kind) return;
      var a = el("div", { "class": "t-alert " + kind }); a.innerHTML = icon(kind === "success" ? "check" : kind === "danger" ? "alert" : "info");
      var s = document.createElement("span"); s.textContent = msg; a.appendChild(s); statusEl.appendChild(a);
    }
    function renderMine() {
      var a = logAll(), q = a.filter(function (x) { return x.status === "queued"; }).length, s = a.filter(function (x) { return x.status === "sent"; }).length;
      scrim.querySelector(".t-fb-minecount").textContent = fill(tr("mineCount"), { s: s, q: q });
      Array.prototype.forEach.call(scrim.querySelectorAll("[data-fb-dl]"), function (b) { b.disabled = !a.length; });
      fbFab.classList.toggle("has-queue", q > 0);
    }
    function render() {
      fbFab.innerHTML = '<span aria-hidden="true">💬</span><span>' + tr("fab") + "</span>";
      fbFab.setAttribute("aria-label", tr("fab"));
      Array.prototype.forEach.call(scrim.querySelectorAll("[data-fb-t]"), function (n) { n.textContent = tr(n.getAttribute("data-fb-t")); });
      Array.prototype.forEach.call(scrim.querySelectorAll("[data-fb-aria]"), function (n) { n.setAttribute("aria-label", tr(n.getAttribute("data-fb-aria"))); n.title = tr(n.getAttribute("data-fb-aria")); });
      Array.prototype.forEach.call(scrim.querySelectorAll("[data-fb-ph]"), function (n) { n.setAttribute("placeholder", tr(n.getAttribute("data-fb-ph"))); });
      scrim.querySelector(".t-fb-screen").textContent = screenInfo().title;
      scrim.querySelector(".t-fb-logo").hidden = !logoCtx;
      scrim.querySelector(".t-fb-type").hidden = !!logoCtx;
      scrim.querySelector(".t-fb-logoname").textContent = logoCtx ? (en() ? logoCtx.en : logoCtx.ar) : "";
      if (logoCtx) f.comment.setAttribute("placeholder", tr("commentPhLogo"));
      updateCount(); renderMine();
      if (sending) scrim.querySelector("[data-fb-submit] span").textContent = tr("sending");
    }
    function updateCount() { scrim.querySelector(".t-fb-count").textContent = num(f.comment.value.length) + " / " + num(MAX_COMMENT); }
    function focusables() { return Array.prototype.filter.call(panelEl.querySelectorAll("button,input:not([tabindex='-1']),select,textarea"), function (n) { return !n.disabled && n.offsetParent !== null; }); }
    /* opts.logo = { id, ar, en }: comment tagged with that logo (logo_id + aspects). Without it: the normal widget. */
    function open(opts) {
      var lg = opts && opts.logo;
      logoCtx = lg && typeof lg.id === "string" && /^[a-z0-9-]{1,40}$/.test(lg.id) ? { id: lg.id, ar: String(lg.ar || lg.id).slice(0, 200), en: String(lg.en || lg.id).slice(0, 200) } : null;
      Array.prototype.forEach.call(form.querySelectorAll("input[name=aspect]"), function (c) { c.checked = false; });
      lastFocus = document.activeElement; scrim.hidden = false; html.classList.add("t-fb-open");
      setStatus(null); render();
      (f.role.value ? f.comment : f.role).focus();
    }
    function close() { scrim.hidden = true; html.classList.remove("t-fb-open"); (lastFocus && lastFocus !== body && lastFocus.focus && document.contains(lastFocus) ? lastFocus : fbFab).focus(); }
    function showErr(field, errId, on) { field.setAttribute("aria-invalid", on ? "true" : "false"); document.getElementById(errId).hidden = !on; }

    function buildItem() {
      var si = screenInfo(), c = ctx || {};
      var type = logoCtx ? "screen" : form.querySelector("input[name=type]:checked").value;
      var aspects = logoCtx ? Array.prototype.filter.call(form.querySelectorAll("input[name=aspect]"), function (c) { return c.checked; }).map(function (c) { return c.value; }) : [];
      return { type: type, logo_id: logoCtx ? logoCtx.id : "", aspects: aspects, name: f.name.value.trim().slice(0, 80), role: f.role.value, comment: f.comment.value.trim().slice(0, MAX_COMMENT),
        screenFile: si.file.slice(0, 120), screenTitle: si.title.slice(0, 200), screenState: String(si.state).slice(0, 40),
        screen_id: si.id.slice(0, 80), screen_label_ar: si.ar.slice(0, 200), screen_label_en: si.en.slice(0, 200), page_path: /^\/\S*$/.test(si.path) ? si.path : "",
        org: String(c.org || "").slice(0, 40), branch: String(c.branch || "").slice(0, 40), viewAs: String(state.role || "").slice(0, 20),
        lang: state.lang === "en" ? "en" : "ar", clientTs: new Date().toISOString(),
        viewport: Math.round(window.innerWidth || 0) + "x" + Math.round(window.innerHeight || 0), clientId: newId(), website: f.website.value };
    }
    /* -> "sent" | "rejected" | "queued" */
    function send(item) {
      if (isFile || !window.fetch) return Promise.resolve("queued");
      var ctl = window.AbortController ? new AbortController() : null, timer = ctl ? setTimeout(function () { ctl.abort(); }, 15000) : null;
      return fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(item), credentials: "same-origin", signal: ctl ? ctl.signal : undefined })
        .then(function (r) { if (r.ok) return "sent"; return r.status === 400 || r.status === 413 || r.status === 415 ? "rejected" : "queued"; })
        .catch(function () { return "queued"; })
        .then(function (s) { if (timer) clearTimeout(timer); return s; });
    }
    function flush(silent) {
      if (isFile || flushing || (navigator.onLine === false)) return;
      var queued = logAll().filter(function (x) { return x.status === "queued"; });
      if (!queued.length) return;
      flushing = true; var sent = 0;
      (function next(i) {
        if (i >= queued.length) { flushing = false; renderMine(); if (sent && !silent) toast(fill(tr("flushed"), { n: sent })); return; }
        send(queued[i].item).then(function (s) {
          if (s === "queued") { flushing = false; renderMine(); return; }
          updateEntry(queued[i].clientId, { status: s, sentAt: s === "sent" ? new Date().toISOString() : undefined });
          if (s === "sent") sent++;
          next(i + 1);
        });
      })(0);
    }
    function submit() {
      if (sending) return;
      var badRole = !f.role.value, badComment = !f.comment.value.trim();
      showErr(f.role, "t-fb-role-err", badRole); showErr(f.comment, "t-fb-comment-err", badComment);
      if (badRole) { f.role.focus(); return; }
      if (badComment) { f.comment.focus(); return; }
      save("feedback.name", f.name.value.trim().slice(0, 80)); save("feedback.role", f.role.value);
      var item = buildItem();
      if (item.website) { setStatus("success", tr("ok")); f.comment.value = ""; updateCount(); return; }   /* honeypot: drop silently */
      var a = logAll(); a.push({ clientId: item.clientId, status: "queued", savedAt: item.clientTs, item: item }); writeLog(a);
      if (isFile) { setStatus("warning", tr("file")); f.comment.value = ""; updateCount(); renderMine(); return; }
      sending = true; var btn = scrim.querySelector("[data-fb-submit]"); btn.disabled = true; render();
      send(item).then(function (s) {
        sending = false; btn.disabled = false;
        if (s === "sent") { updateEntry(item.clientId, { status: "sent", sentAt: new Date().toISOString() }); f.comment.value = ""; setStatus("success", tr("ok")); flush(false); }
        else if (s === "rejected") { updateEntry(item.clientId, { status: "rejected" }); setStatus("danger", tr("rejected")); }
        else { setStatus("warning", tr("queued")); }
        render(); f.comment.focus();
      });
    }

    /* ---- download what this browser sent / queued ---- */
    var COLS = ["status", "savedAt", "sentAt", "type", "role", "name", "comment", "logo_id", "aspects", "screen_id", "screen_label_ar", "screen_label_en", "page_path", "screenFile", "screenTitle", "screenState", "org", "branch", "viewAs", "lang", "viewport", "clientId"];
    function csvCell(v) { var s = v == null ? "" : Array.isArray(v) ? v.join(" | ") : String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; }
    function rows() { return logAll().map(function (x) { var r = {}; for (var k in x.item) r[k] = x.item[k]; delete r.website; r.status = x.status; r.savedAt = x.savedAt; r.sentAt = x.sentAt || ""; return r; }); }
    function download(kind) {
      var data = rows(), day = new Date().toISOString().slice(0, 10), text, type;
      if (kind === "csv") { text = "﻿" + [COLS.join(",")].concat(data.map(function (r) { return COLS.map(function (c) { return csvCell(r[c]); }).join(","); })).join("\r\n") + "\r\n"; type = "text/csv;charset=utf-8"; }
      else { text = JSON.stringify({ exportedAt: new Date().toISOString(), count: data.length, items: data }, null, 2); type = "application/json"; }
      var url = URL.createObjectURL(new Blob([text], { type: type }));
      var a = el("a", { href: url, download: "tamargi-my-feedback-" + day + "." + kind }); a.style.display = "none";
      body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1000);
    }

    /* ---- events ---- */
    fbFab.addEventListener("click", function () { open(); });
    scrim.addEventListener("click", function (e) {
      if (e.target === scrim || e.target.closest("[data-fb-close]")) { close(); return; }
      var d = e.target.closest("[data-fb-dl]"); if (d) download(d.getAttribute("data-fb-dl"));
    });
    form.addEventListener("submit", function (e) { e.preventDefault(); submit(); });
    f.comment.addEventListener("input", function () { updateCount(); if (f.comment.value.trim()) showErr(f.comment, "t-fb-comment-err", false); });
    f.role.addEventListener("change", function () { if (f.role.value) showErr(f.role, "t-fb-role-err", false); });
    scrim.addEventListener("keydown", function (e) {
      if (e.key === "Escape") { e.stopPropagation(); close(); return; }
      if (e.key === "Tab") {
        var list = focusables(); if (!list.length) return;
        var first = list[0], last = list[list.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });
    window.addEventListener("online", function () { flush(false); });
    setTimeout(function () { flush(true); }, 2500);
    render();
    return { render: render, open: open };
  })();

  window.Tamargi = { toast: toast,
    feedback: { available: !!feedback, open: function (opts) { if (feedback) feedback.open(opts); } }, screens: SCREENS, groups: GROUPS, screenLabel: screenLabel, screenIdFrom: screenIdFrom, orgs: ORGS, data: DATA, ctx: ctx,
    setState: function (s) { activeState = s; applyState(); renderNotes(); }, lang: function () { return state.lang; },
    tx: function (ar, enTxt) { return state.lang === "en" ? enTxt : ar; },
    variety: variety, setLang: setLang, isPatientPage: patientPage,
    toPatient: function (s) { return window.TamargiMsa ? window.TamargiMsa.patient(s) : s; },
    scope: function () { return { org: state.org, branch: state.branch, all: state.branch === "all", mismatch: !!(pageOrg && pageOrg !== state.org), branchName: branchName(state.branch) }; },
    role: function () { return state.role; },
    onCtx: function (fn) { subs.push(fn); return function () { var i = subs.indexOf(fn); if (i > -1) subs.splice(i, 1); }; },
    setCtx: function (o) { o = o || {}; if (o.org && o.org !== state.org) pickOrg(o.org, o.branch); else if (o.branch && o.branch !== state.branch) pickBranch(o.branch); },
    scopeNotice: scopeNotice, clearNotice: clearNotice, branchName: branchName,
    net: net, can: can, user: currentUser, switchUser: switchUser, timeSelect: timeSelect, patientBanner: patientBanner, householdPicker: householdPicker,
    roleUses: function (screen, role) { var m = SCREENS.filter(function (x) { return x.f === screen; })[0]; return m ? roleUses(m, role || state.role) : true; }, roles: ROLES,
    debugOverlap: debugOverlap, icon: iconNode, refresh: function () { renderAll(); } };
  net._ready();
})();
