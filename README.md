# Tamargi clickable prototype

Arabic-first (RTL) HTML prototype of the Tamargi clinic app. It has no build step and no server: open `index.html` in a browser. All data is fake.

The prototype shows the final product only: screens, features and user journeys. Where each feature came from is recorded in the project vault, never in the prototype.

## Layout
- `index.html`: the hub. It links every screen in the registry (53 screens in 9 groups, 20 user journeys at the time of writing). The hub computes these counts from `Tamargi.screens`, `Tamargi.groups` and its `STATES` map, so they never need editing by hand. It also shows the three sample businesses, the features by app and the design-system preview.
- `screens/*.html`: one file per screen. Start new screens from `_screen-template.html`; its comment block lists the rules. A new screen must also be added to the `SCREENS` registry in `assets/shell.js` (and to `STATES` in `index.html` if it has more than one state).
- `assets/tamargi.css`: the design system (tokens, components, RTL, dark mode).
- `assets/shell.js`: the app shell. It provides the top bar (org and branch switchers, connection status, role, AR/EN, theme, switch user), the side nav, the feature-guide pins (Alt+N), the state switcher (`#state=name`), the brand mark, favicon and theme colour, and the `Tamargi.ctx` / `Tamargi.onCtx` API, plus `Tamargi.net`, `Tamargi.can`, `Tamargi.switchUser`, `Tamargi.timeSelect`, `Tamargi.patientBanner` and `Tamargi.debugOverlap` (see below).
- `assets/demo-data.js` (`window.TamargiData`): one shared fake dataset holding the orgs, branches, rooms, doctors, shifts, staff, patients, services and prices, appointments, invoices, vitals, past visits, lab results, stock, equipment and the launch plan, plus their helpers.
- `assets/demo-clinical.js` (`window.TamargiClinical`): clinical content grouped by specialty (drug lines, Rx sets, visit templates, exam rows, ICD-10 labels).
- `assets/clinical/growth-lms.js` (`window.TamargiGrowth`): WHO growth reference tables (LMS).
- `assets/qr.js` (`window.TamargiQR`): a QR Code encoder (byte mode, versions 1-10, error correction L/M, mask scoring). `TamargiQR.svg(text, {ecc, size, label})` draws it; `matrix(text)` is the pure core covered by `tests/qr.test.js` (structure, BCH format and version bits, Reed-Solomon blocks and a full read-back).
- `assets/calculators.js` (`window.TamargiCalc`): specialty calculators with their cited sources, age- and pregnancy-aware normal ranges, growth z-scores and pregnancy dating. Pure functions, no DOM.
- `assets/vitals-chart.js` (`window.TamargiVitalsChart`): the adaptive vitals visual. The picture follows the number of readings: none = one short line, one = the number with its normal range, two = before and after with the change and whether it moved toward normal, three or more = a line chart with the normal range shaded (compact mode: sparkline + "كبّر"). Blood pressure draws systolic and diastolic; right/left measures (eye pressure, visual acuity, hearing) draw two lines; "lower is better" measures say so on the axis. Charts are inline SVG drawn by this file, with keyboard-focusable points and a hidden table for screen readers. `render`, `panel`, `sparkline`, plus a pure core (`mode`, `delta`, `scale`, `bandLevel`, `rangeFor`) covered by `tests/vitals-chart.test.js`.
- `assets/widgets.js` (`window.TamargiWidgets`): specialty tool cards (pre-filled from the patient's readings, source and decision-aid line on every card).
- `assets/drug-directory.js` (`window.TamargiDrugs`): a **sample** Egyptian drug directory (162 products, 84 active ingredients: generic and brand names, strengths, forms, OTC/chronic flags, alternatives with the same ingredient). It is labelled as sample data on every screen that uses it and is not an official reference. `search`, `filter`, `alternatives`, `match`, `fromMed`; tests in `tests/drug-directory.test.js`.
- `assets/rx-safety.js` (`window.TamargiRxSafety`): `check({lines, patient, today})` returns stop / warn / info cards for allergy class, duplicates, a regular medicine at another strength, interactions (including the patient's regular medicines), kidney dose by eGFR (CKD-EPI 2021), Beers 2023 for 65+ and pregnancy. A sample rule set, each rule with its source.
- `assets/peds-dosing.js` (`window.TamargiDosing`): child doses by weight for common syrups and drops: mg → ml → spoons, with per-dose and per-day caps (re-checked after rounding) and age/weight floors (BNFc, WHO).
- `assets/visit-tools.js`, `assets/vital-alerts.js`: folding visit tools (a tool with an alert stays folded with an "افتح" chip) and vital-sign alerts.
- `assets/queue-logic.js` (`window.TamargiQueue`): queue order, priority, late and skipped patients, expected wait, paid / unpaid.
- `assets/money.js` (`window.TamargiMoney`): bill maths (deposits, partial payments, debt, refunds, discounts) shared by the cashier, invoice, account and cash-close screens.
- `assets/owner-metrics.js` (`window.TamargiMetrics`): owner figures (doctor vs clinic share, wait and visit times, most profitable services, period comparisons).
- `assets/packages.js`, `assets/messages-data.js`: session packages and patient chat samples.
- New screens: `drug-directory`, `lab-orders`, `lab-request-print`, `sick-leave-print`, `referral-letter`, `vaccination-card`, `commission-settlement`, `insurance-billing`, `sync-status`.
- Session keys used by the demo (sessionStorage, cleared with the tab): `tamargi.letters.{LR,SL,RF}` (letter numbers), `tamargi.rxfav.add` (directory → favourites), `tamargi.prices.overrides`, `tamargi.commission.overrides`, `tamargi.bundles`, `tamargi.closed` (cash close per branch and day, read by invoice-detail), `tamargi.reception` (hand-off to the queue), `tamargi.patient.<id>` (edited patient details), `tamargi.urgent`, `tamargi.vax`, `tamargi.cold`, `tamargi.widgets.mine.<doctor>`. The prescription draft keeps `rxMeta {order, nonDrug, chronicUntil, overrides, monthly}` and `orders`.
- `assets/brand/*.svg`: the Care Cradle brand files (symbol, lockups in Arabic, Latin and bilingual, light and dark, favicon, app icon). `shell.js` places them; screens never draw their own logo.

## Brand
Care Cradle, simplified (logo-vote id `r4-care-cradle`): a palm holding a plus. Stamp ink `#2944A8` for the palm and the name, deep saffron `#B8720A` for the plus on light grounds (`#F2A93B` on dark and on the ink tile), white `#FFFFFF` behind the logo, cool porcelain `#F2F4F8` as the app background and deep ink `#0E1424` for dark mode. `#B8720A` is 3.85:1 on white, so it is the mark colour only (`--accent-mark`); saffron text on light uses `--accent` = `#8F5806`. `tamargi.css` builds full `--brand-*`, `--accent-*` and porcelain `--n-*` scales from these; the semantic tokens (`--primary`, `--accent`, `--text*`, `--surface*`) and the status sets (`--success/warning/danger/info-*`, kept apart from the brand colours) meet WCAG AA in light and dark mode (checked by `tests/tokens-contrast.test.js`).

## Organizations, branches and doctors
The model is Business (a clinic or a medical centre), then Branches, then Doctors with their specialties. Each doctor has exactly one room in each branch where he works, and the queue is per doctor.
- **Sample orgs:** `mona` is a one-doctor paediatric clinic named after the doctor (its public page shows the doctor's profile). `selim` is a two-doctor clinic with one branch. `nile` is a medical centre with two branches (Toreil and University) and ten doctors in different specialties.
- **Switching:** every screen renders from the current org and branch and re-renders when you switch them in the top bar. The selection is kept in localStorage.
- **Deep links:** `?org=<id>&branch=<id>` opens a screen in that organization and branch (unknown ids are ignored). Screens also read their own parameters: `patient-file?p=<patient>` (opens the patient's organization), `nurse-vitals?appt=<appointment>`, `visit-note?appt=<appointment>`, `patient-account?p=`, `appointment-book?p=|?d=|?move=`, `receipt-print?inv=`, `invoice-detail?inv=`, `cashier-checkout?appt=`, `doctor-home?d=<doctor>`.
- **Session hand-offs (sessionStorage, validated on read):** `tamargi.visit.<appt>` is the one visit draft (prescription lines, diagnoses, follow-up days, advice) shared by the visit note, the prescription builder and the printout; `tamargi.collected` holds invoices collected at the cashier in this session, so the receipt, the invoice screen and the queue show the same invoice; `tamargi.signup` (sign-up + payment) also tells the app shell whether the account is paid or on trial. `tamargi.packages` (attendance, freeze, sale, refund on the packages screen) is read by `D.packagesOf`, so every screen shows the same sessions left; `tamargi.patientEdits` holds details edited on the patient file (`D.savePatientEdit`). A visit that was already collected opens on its receipt at the cashier, and a booking deposit comes off what the patient pays.
- **Org-wide data:** the patient file and the file number belong to the org.
- **Per-branch data:** invoice, receipt and credit-note numbers each run a separate series per branch, for example `NMC-TOR-2026-003121` or `CN-TOR-2026-000007`.

## Working without internet
The clinic keeps working when the internet drops. `Tamargi.net` (shell.js) keeps the mode (`online`, `offline`, `syncing`) and an outbox of work saved on the device (localStorage `tamargi.outbox`). Screens that save work (queue, registration, vitals, visit, prescription, printing, cashier, cash close, booking) call `Tamargi.net.enqueue({kind, ar, en, screen, ref})` and carry on; online it is sent at once, offline it waits and is sent by itself when the connection is back (about two seconds of visible progress, then "اتبعت كل حاجة"). Things that truly need the internet (WhatsApp, online payment, verification codes) wait in the same outbox.
- The top bar shows a connection pill on every app page and the hub: متصل / مفيش نت — شغالين عادي (with the waiting count) / بيزامن. Its menu switches the demo internet-down mode, syncs now and opens `sync-status`. While offline a strip under the top bar says so and `html` has the class `is-offline`.
- Deep link `?net=offline` (or `?net=online`) on any screen; the browser's real offline/online events also switch it.
- `sync-status` (states `online`, `offline`, `syncing`) lists what keeps working and what needs the internet, the outbox with time, kind, person and screen, each device's last sync, power-cut advice and how a conflict is resolved (the latest change is saved, the other stays in the file's history).

## Floating buttons and small screens
The Feedback and Feature-guide buttons are two icon buttons in the top bar at every width (app pages, the hub and the public site), so they never cover the side nav, filters or page buttons. At 640 px and below they sit in a "more" (⋯) menu together with AR/EN, light/dark and switch user. Primary actions on phones and tablets go in `.t-actionbar` (a sticky bar at the bottom of the content). `Tamargi.debugOverlap()` returns the fixed layers (and sticky ones marked `data-floating`) that cover a visible button or field; it should return `[]`.

## People, roles and permissions
Roles in the switcher: all screens, reception, doctor, nurse, owner and the doctor's assistant (`secretary`: drafts only). `Tamargi.can(perm)` reads `D.rolePerms` (`revenue.own`, `revenue.all`, `refund`, `discount.10`, `discount.25`, `discount.any`, `price.edit`, `rx.sign`, `rx.draft`, `visit.sign`, `cash.close`, `expense.add`, `settings`). `Tamargi.ctx.user` is the staff member using the screen and `ctx.doctor` their doctor (or the doctor an assistant works for). The avatar in the top bar opens "بدّل المستخدم": pick a person of the branch and type the 4-digit PIN (demo PIN 1234; three wrong tries wait 30 seconds).

## Helpers for screens
- `Tamargi.timeSelect({value: "17:30", from: 7, to: 24, step: 15})`: a time `<select>` whose labels follow the language ("٥:٣٠ م" / "5:30 pm") and whose value is always `HH:MM`. Arabic pages never show "05:00 PM"; `D.fmt.clock(17.5 | "17:30", lang)` formats a time the same way.
- `Tamargi.patientBanner(host, patientId, {appt, doctor, compact, sticky, debt})`: the same patient strip on every clinical and billing screen: name, age and sex, file no., tap-to-call phone (or the relative to call), blood group, allergies in red (or "مفيش حساسية مسجلة"), chronic conditions, the count of regular medicines, payer, pregnancy week, the follow-up price window and the balance (`debt: "full"` for reception and owner, `"discreet"` = "عليه حساب" for the doctor, `"hidden"` for the nurse).

## Demo data fields (beyond the basics)
- Orgs: `type` (`clinic` | `medical_center`). Doctors: `code` (ticket prefix), `title`, `gender`, `quals`, `bio`, `years`, `langs`, `rooms` (one per branch). Rooms: `doctor`.
- Patients: `dob` (age labels from `D.ageOf`, e.g. "٤ شهور"), `bloodGroup`; children `birth` and `parents`; pregnancies `pregnancy` (`lmp`, `cycle`, `crl`, gravida/para).
- Vitals rows: any key of `D.vitalDefs` (48 measures: ranges, units, right/left pairs, lower-is-better), linked to `visit` and `appointment`. Visits: `appointment`, `sp`, `status`. Lab results: `D.labs` / `D.labsOf`.
- Specialties: `D.specialties` gives each specialty its nurse form (`vitals`), the measures that matter most (`emphasis`) and its tools per page (`widgets.home/visit/file`). `D.vitalsSetFor(doctor)` returns the nurse form for a doctor.
- Pricing: `D.launchPlan` and `D.planPrice(doctors, period)`.
- Visit types and sessions: `D.visitTypes` (new 20 min, follow-up 10, urgent 15, home visit, procedure) with per-doctor `durations` (`D.visitTypesFor`); shifts carry `session` (`am`/`pm`) and a booking `limit`; `D.sessionsOf(doctor, branch, date)`; branch hours per weekday and session in `branch.hours[dayIndex]` (the old `hours.from/to` stay), plus `branch.map` and `branch.whatsapp`.
- Prices: `D.priceLists` (normal, urgent, home, late, payer lists) and `D.price(service, doctor, branch, list)` (the three-argument call is unchanged); follow-up policy `D.followupPolicy` and `D.followupFee(patient, doctor, date)` = one free follow-up inside the window, then a reduced fee, then full.
- Payers (fictional, marked as samples): `D.payers` (companies, syndicates, insurance with cover %, discount %, price list, approvals), patient `payer` {id, memberNo, validTo, relation}, invoice `payer`, `payerShare`, `patientShare`, `approval`, `claim`; `D.claims` per payer per month; `D.splitPayer(total, payer)`.
- Payments: every invoice has `payments` [{method, amount, ref, at, by}] (InstaPay references), `refunds`, `discount` {tier, pct, amount, reason} and `daily` = the short daily receipt number (`D.dailyNo(inv)`); `D.discountTiers`, `D.settings[org]` (card fee %, deposit). Cash is more than 80 % of the money, with a few cash + InstaPay splits and part-paid invoices; a 0 EGP invoice is always a free follow-up (`followup: true`) or a waived visit with its reason.
- Doctor commission: `D.commissionRules` (per service or service kind, per doctor; owners keep the clinic's share), `D.doctorShare(inv)` (line price − discount − materials; a payer's share counts once its claim is paid), `D.commissionFor(doctor, from, to)`, `D.doctorPayouts` (HO receipts).
- Money out: `D.expenseCats`, `D.expenses`, `D.advances`, `D.salaries`. Stock items carry `unitCost`, `supplierPrice`, `supplierPrices`, `units` {big, small, per} and, for vaccines, `cold` (the fridge log in `D.coldChain`; one 9.4 °C reading today), with `D.serviceConsumption` and `D.consumptionCost(service)`.
- Packages: `D.packageDefs` (laser 6, physiotherapy 10, antenatal care, nebuliser 10) and `D.patientPackages` (used sessions with attendance, freeze, expiry, status).
- Lab and imaging: `D.testCatalog`, `D.testBundles`, `D.labOrders` (tests with ordered / sample / ready / reviewed), `D.labOrdersOf`, `D.openOrders`, `D.isOverdue`, `D.labReminders` / `D.labRemindersOf`.
- Vaccinations: `D.vaccineSchedule` = the Ministry of Health and Population compulsory childhood schedule (UNICEF Egypt 2024, checked with the WHO immunization data portal) plus optional private vaccines (WHO position papers); `D.vaccinations`, `D.vaccineStatus(patient, date)` = given / late / due / upcoming.
- Pregnancy: `D.antenatalPlan` (WHO 2016 eight contacts; anti-D at 28 weeks for Rh-negative mothers, NICE NG201); pregnancies carry `edd`, `rh` and `scans`.
- Patients: `activeMeds` (ingredient = lowercase INN), `family`, `noMobile` + `contactVia`, `nationalId`, `history` {medical, surgical, family, social, obstetric}.
- Appointments: `visitType`, `session`, `priority`, `note`, `deposit`, `late`, `skipped`, `transferredFrom`, timings `t` {arrived, called, inroom, done}; `D.waitlist`; `D.queuePosition(appt)` and `D.expectedWait(appt)` (minutes).
- Staff: `pin`, `mobileLogin`, `deviceLock`; a doctor's assistant (`assists`); `D.seatsOf(org)` (doctor seats; staff unlimited); `D.rolePerms`, `D.can`, `D.canSeeRevenue`.

## Specialties, vitals and tools
`D.specialties` is the one registry. Each entry lists its nurse form (`vitals`), the measures shown first on the patient file and charts (`emphasis`), and its tools per page (`widgets.home` = doctor home, `widgets.visit` = visit note, `widgets.file` = patient file). Picking a doctor's specialty in the setup wizard adds these tools automatically; `settings-clinic` turns single tools off per doctor; `specialty-tools` shows every specialty side by side.

| Specialty | Emphasised measures | Tools (examples) |
|---|---|---|
| Paediatrics `peds` | weight, length/height (lying or standing), head circumference, MUAC | WHO growth charts with centile + z-score, growth alert, dose by weight, maintenance fluids, WHO dehydration plan, corrected age, mid-parental height |
| OB/GYN `gyn` | weight, BP, fundal height, fetal heart, urine protein | gestational age and due date, pregnancies today, IOM weight gain, fundal height vs weeks, antenatal BP flag, WHO 2013 OGTT, Bishop, ovulation, PCOS checklist |
| Internal medicine `im` | BP, glucose, weight | BMI/BSA, ESH 2023 BP category, eGFR CKD-EPI 2021, FIB-4, Friedewald LDL, corrected calcium |
| Cardiology `cardio` | BP, pulse, rhythm, weight, oedema | ASCVD PCE, CHA2DS2-VA, HAS-BLED, QTc |
| Diabetes & endocrine `endo` | fasting/post-meal glucose, weight, waist | HbA1c-eAG, ADA thresholds, HOMA-IR, FINDRISC, waist-to-height |
| Dermatology `derma` / Laser `laser` | PASI, BSA %, itch / skin type, area, session, fluence | PASI, BSA, SCORAD / Fitzpatrick |
| Dental `dent` | BP, pulse, DMFT | local anaesthetic max dose, DMFT, perio stage/grade, gingival index |
| Ophthalmology `ophtha` | visual acuity R/L, eye pressure R/L | logMAR + WHO category, IOP/cup-disc, spherical equivalent, ICDR |
| Orthopaedics, ENT, Chest, Nephrology, Psychiatry, Nutrition | pain/ROM, hearing R/L, SpO2/peak flow, dry weight, PHQ-9/GAD-7, waist/body fat | Ottawa rules, Wells, Beighton; WHO hearing grade, McIsaac, STOP-Bang; CRB-65, peak-flow zone, pack-years; KDIGO, Cockcroft-Gault; PHQ-9, GAD-7; Mifflin, IBW/ABW, IDF metabolic syndrome |
| Neurology `neuro`, Urology `uro`, Physiotherapy `physio`, General surgery `surg`, Vascular `vasc`, GP / family medicine `gp`, Oncology `onco` | BP + GCS; post-void residual; pain/ROM; temperature/pain; ankle-brachial index R/L; BP/weight/glucose; weight/pain | GCS, ABCD2; IPSS, PSA density; Timed Up and Go, Beighton; Alvarado, Wells; ABI; McIsaac, FINDRISC, PHQ-9; ECOG, Khorana (the full list per page is in `widgetsPlanned`; `widgets` holds the ones in the calculator catalogue) |

**Calculators (`assets/calculators.js`, 61 tools):** every entry carries `sources` (short citation + https link to the primary guideline or paper, shown on the card) and pure maths covered by `tests/calculators.test.js` and `tests/vitals-ranges.test.js`. Normal ranges are age-, sex- and pregnancy-aware (AAP 2017 child BP, Fleming 2011 child pulse/RR, ESH 2023 adult BP, ACOG in pregnancy, NEWS2 temperature, BTS SpO2). Only licence-free, verified instruments ship; drug doses are entered by the doctor (the dose tool does the mg/kg maths only).

**Widgets (`assets/widgets.js`):** a tool card pre-fills from the patient's record (sex, date of birth, the latest readings of the same visit), shows where each value came from, lets the doctor type over it, and always ends with the source and "أداة مساعدة للقرار، والقرار للدكتور".

**Growth data source:** `assets/clinical/growth-lms.js` holds the WHO Child Growth Standards (2006, 0-5 y) and WHO Growth Reference (2007, 5-19 y) LMS tables, converted unchanged from the official WHO files. Z-scores use the WHO LMS method (with the WHO restricted-tail rule beyond ±3 SD); length vs height uses the 0.7 cm WHO adjustment; preterm babies use corrected age up to 24 months. CDC charts are not included.

## Adaptive vitals chart (rules)
- 0 readings: one short line ("مفيش قراءات لسه") that takes almost no space.
- 1 reading: number tiles with the normal range and a level badge.
- 2 readings: before/after with the change (arrow, amount, percent) and whether it moved toward normal.
- 3+ readings: line chart with the normal range shaded, abnormal points marked; compact mode = sparkline + "كبّر". Growth measures in children plot on the WHO centile curves instead.

## Public pages, sign-up and payment
`site-home` (marketing + prices) → `signup` (validated form) → `signup-verify` (6-digit email code: 10 min expiry, resend after 60 s, lock for 15 min after 5 wrong tries) → `signup-plan` (doctors, period, total from `D.launchPlan`) → `checkout-paymob` (cards Visa/Mastercard/Meeza, mobile wallets, kiosk reference, InstaPay tile) → `payment-3ds` → `payment-result` (success, trial, pending, failed, expired) → `onboarding-wizard`. Logic lives in `assets/signup.js` (pure, tested in `tests/signup.test.js`).
- **Paymob:** the checkout imitates the layout of a hosted Paymob page with a plain "Paymob" text label (no Paymob artwork) and a "نموذج تجريبي، مفيش فلوس بتتدفع" banner. Nothing is charged and no card data leaves the page.
- **InstaPay:** Paymob does not offer InstaPay at checkout today, so the tile opens our own `checkout-instapay` screen: amount, the receiving InstaPay address, QR and payment link, a unique reference, then "I transferred" with the transaction number. The account runs on trial until the transfer is confirmed against the bank statement. When Paymob adds InstaPay, the same tile switches to Paymob.

## Shell modes
- Default: the app shell (top bar + side nav).
- `data-shell="bare"`: top bar without the side nav (hub, setup wizard, clinic page).
- `data-shell="public"`: the website, sign-up and checkout pages: a slim public header (lockup, links, "ابدأ مجانًا", AR/EN, theme) and a footer, with no app switchers.

## Script order on each screen
`demo-data.js` → `demo-clinical.js` (clinical screens) → the page's data modules (`drug-directory.js`, `rx-safety.js`, `peds-dosing.js`, `money.js`, `queue-logic.js`, `packages.js`, `owner-metrics.js`, `visit-tools.js`, `vital-alerts.js`, `qr.js` as needed) → `clinical/growth-lms.js` → `calculators.js` → `vitals-chart.js` → `widgets.js` → `shell.js` → the page's own inline script. Each screen loads only the modules it uses (most screens: `demo-data.js` + `shell.js`).

## Access gate
The deployed site is private. `middleware.js` (Vercel Routing Middleware) runs before every request. Without a valid `tmg_gate` cookie, pages and files redirect to `/gate.html?next=<path>` and `/api/*` returns 401 JSON. Only `/gate.html`, `/api/unlock`, `/robots.txt` and the brand files the gate shows (`favicon.svg`, `lockup.svg`, `lockup-dark.svg`) are open. The gate posts the secret to `api/unlock.js` (rate-limited per IP), which sets the cookie (HttpOnly, Secure, SameSite=Lax, 30 days) and returns to `next` (same-origin paths only). The feedback widget, the admin page and the logo vote keep working because the browser sends the cookie with its same-origin API calls.
- **No secret in the repo:** `api/unlock.js` holds `LOGIN_HASH = sha256("login:" + secret)`; `middleware.js` holds `COOKIE_HASH = sha256(sha256hex("cookie:" + secret))`. The founder has the secret.
- **Rotate:** pick a new secret and replace both hashes, or set the env vars `PROTOTYPE_LOGIN_HASH` / `PROTOTYPE_COOKIE_HASH` (they win when present), then redeploy. Existing cookies stop working.
- Opened as a local file, there is no gate. Tests: `tests/gate.test.js`.

## Feedback
Every page shows a "💬 ملاحظات / Feedback" button (from `assets/shell.js`). Testers pick "This screen" or "General / system logic", their role and a comment; the screen, org/branch, language, time and viewport are added automatically. Comments go to `POST /api/feedback` and are stored one file per comment in a **private** Vercel Blob store (`feedback/<time>-<id>.json`). If sending fails, the comment stays queued in the browser and is retried. Opened as a local file, nothing is sent; testers can still download their own comments (JSON / CSV) from the same panel.

**One-time setup on Vercel (founder)**
1. Project → **Storage** → **Create** → **Blob**. Choose **Private** access (it cannot be changed later) and a region close to Egypt (for example Frankfurt), then create.
2. In the store's **Projects** tab, **Connect to Project** → this project, all environments. Vercel adds `BLOB_STORE_ID` and uses OIDC, so no token is needed (`BLOB_READ_WRITE_TOKEN` also works if you add one).
3. Project → **Settings** → **Environment Variables** → add `FEEDBACK_ADMIN_KEY` = a long random password (at least 12 characters; 24+ recommended), all environments. Keep it secret.
4. **Deployments** → **Redeploy** the latest deployment so the functions see the new variables.

**View / download all feedback:** the hub has a "📋 ملاحظات المختبرين / Tester feedback" button that opens `feedback-admin.html` (noindex, disallowed in robots.txt). The first time on a device, paste the admin key once; after it works it is remembered on that device ("Forget key on this device" removes it). "Copy private bookmark link" gives a `…/feedback-admin.html#key=…` link that opens the list straight away (the key is removed from the address bar on load; never share that link). All comments show newest first, with filters (type, role, screen, search) and **Download CSV (Excel)** / **Download JSON**. The CSV is UTF-8 with BOM, so Excel shows Arabic correctly; its screen label follows the page language.

**Screen names:** each comment stores `screen_id` (file name without `.html`, e.g. `clinic-web-page`), `screen_label_ar` / `screen_label_en` (from the one screen registry in `assets/shell.js`, also used by the hub) and `page_path`. `screenTitle` / `screenFile` are kept for compatibility; older comments get their `screen_id` from `page_path` or `screenFile`.

**Developers:** `npm install` then `npm test` (node --test, Blob calls mocked). Code: `api/feedback.js`, `api/feedback-export.js`, shared logic in `api/_lib/feedback-core.js`.

## Logo vote
`screens/logo-vote.html` ("🗳️ صوّت على الشعار / Vote on the logo" on the hub) lets testers like the shortlisted logos. Each logo is one row: name and idea, its palette (swatch + hex + role), then every designed version on the background it was designed for (symbol, symbol on its own dark ground, one-colour, black for thermal print, 16 px favicon at real size and enlarged, app icon, WhatsApp avatar, bilingual/Arabic/Latin/stacked lockups, alternative colourway, palette board, as available). The strip wraps on desktop and scrolls sideways on phones. The row ends with the live count, "👍 أعجبني / I like it" and "💬 Comment on this logo", which opens the feedback widget tagged with the logo and quick aspect chips (Colour / Shape / Arabic font / Latin font / Small size / Other). A ranking bar chart sits at the bottom.

- **Logos:** the list lives in one data file, `assets/logos/logos.json` (id, name AR/EN, idea AR/EN, palette `[{hex, name, role}]`, `grounds {light, dark}`, `variants [{kind, file, label, bg, w, h}]`). Files sit in `assets/logos/<id>/<kind>.svg`, copied unchanged (colours and geometry) from `06_Design/brand/logo/concepts` by `05_Tools/logo_vote_assets/build.py`, which also writes `logos.json`. `npm test` checks the schema, that every listed SVG exists and is safe (no scripts, fonts, text, images, external refs), that symbols sit on the concept's own grounds, and that no internal round codes leak into names or SVG titles.
- **Logo comments:** `POST /api/feedback` accepts optional `logo_id` (must be a logos.json id) and `aspects` (subset of colour, shape, arabic_font, latin_font, small_size, other; only with `logo_id`). `feedback-admin.html` shows a Logo column with the aspects and a Logo filter; both CSVs carry the columns.
- **One vote per logo per browser:** the browser remembers its votes and a random device id in localStorage; "Undo my vote" removes the vote.
- **API:** `GET /api/logo-votes` returns public counts (cached up to 10 s). `POST /api/logo-votes {logoId, deviceId, action: "vote"|"unvote"}` validates the logo id against `logos.json` and the device id format, caps the body at 1 KB and rate-limits per IP.
- **Storage:** the same private Vercel Blob store as feedback. Each vote is its own blob, `votes/<logoId>/<deviceId>.json` (never overwritten, so the same device cannot vote twice); undo deletes it, and counts come from listing by prefix. Device ids are never returned.
- Opened as a local file, the logos show but voting is off. Code: `api/logo-votes.js`, `api/_lib/logo-votes-core.js`; `vercel.json` bundles `logos.json` with the function.
