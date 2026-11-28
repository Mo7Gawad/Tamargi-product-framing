// Pure sign-up / checkout helpers (assets/signup.js): validation, card checks, plan totals, email-code rules, hand-off.
import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.window = globalThis;
await import("../assets/signup.js");
const S = globalThis.TamargiSignup;

test("mobile normalisation: +20, 0020, 20, Arabic-Indic digits, spaces", () => {
  assert.equal(S.normMobile("+201012345678"), "01012345678");
  assert.equal(S.normMobile("00201112345678"), "01112345678");
  assert.equal(S.normMobile("201512345678"), "01512345678");
  assert.equal(S.normMobile("٠١٠١٢٣٤٥٦٧٨"), "01012345678");
  assert.equal(S.normMobile("+٢٠ ١٢٢ ٨٧٠ ٤٤١١"), "01228704411");
  assert.equal(S.normMobile("0100 234-5678"), "01002345678");
  for (const ok of ["+201012345678", "٠١٠١٢٣٤٥٦٧٨", "00201212345678", "01512345678"]) assert.ok(S.isMobile(ok), ok);
});

test("mobile: invalid prefixes and lengths are rejected", () => {
  for (const bad of ["01312345678", "01412345678", "0101234567", "010123456789", "02012345678", "+201312345678", "", "abc"]) assert.equal(S.isMobile(bad), false, bad);
});

test("email validation and typo suggestion", () => {
  for (const ok of ["sara.elgendy@gmail.com", "a+clinic@mail.co.eg", "DR_x@hotmail.com"]) assert.ok(S.isEmail(ok), ok);
  for (const bad of ["sara@", "@gmail.com", "sara gmail.com", "sara@gmail", "sara..x@gmail.com", "sara@gmail.c"]) assert.equal(S.isEmail(bad), false, bad);
  assert.equal(S.emailSuggest("sara@gmial.com"), "sara@gmail.com");
  assert.equal(S.emailSuggest("sara@gmail.com"), "");
  assert.equal(S.maskEmail("sara.elgendy@gmail.com"), "s***@gmail.com");
});

test("full name needs two words of letters", () => {
  assert.ok(S.isFullName("سارة محمود"));
  assert.ok(S.isFullName("Sara Mahmoud"));
  assert.equal(S.isFullName("سارة"), false);
  assert.equal(S.isFullName("سارة 12"), false);
  assert.equal(S.clinicNameFor("د. سارة محمود عبد الحميد"), "عيادة د. سارة محمود");
  assert.equal(S.clinicNameFor("Sara Mahmoud Gendy", "en"), "Dr. Sara Mahmoud Clinic");
});

test("password rules: length, common list, email name; no composition rules", () => {
  assert.deepEqual(S.passwordIssues("abc", ""), ["short"]);
  assert.ok(S.passwordIssues("x".repeat(65)).includes("long"));
  assert.ok(S.passwordIssues("Password1").includes("common"));
  assert.ok(S.passwordIssues("12345678").includes("common"));
  assert.ok(S.passwordIssues("saraelgendy2026", "sara.elgendy@gmail.com").includes("email"));
  assert.deepEqual(S.passwordIssues("nile river morning", "sara@gmail.com"), []);   // only lowercase + spaces is fine
  assert.equal(S.passwordScore(""), 0);
  assert.equal(S.passwordScore("12345678"), 1);
  assert.ok(S.passwordScore("nile river morning") >= 3);
});

test("Luhn check", () => {
  for (const ok of ["4111 1111 1111 1111", "5123456789012346", "5123450000000008", "5078030000000003"]) assert.ok(S.luhn(ok), ok);
  for (const bad of ["4111111111111112", "1234567812345678", "4111", ""]) assert.equal(S.luhn(bad), false, bad);
});

test("card brand from BIN: Visa, Mastercard (51–55, 2221–2720), Meeza (507803–507810)", () => {
  assert.equal(S.cardBrand("4111111111111111"), "visa");
  assert.equal(S.cardBrand("5123456789012346"), "mastercard");
  assert.equal(S.cardBrand("2221000000000009"), "mastercard");
  assert.equal(S.cardBrand("2720990000000000"), "mastercard");
  assert.equal(S.cardBrand("2220990000000000"), "");
  assert.equal(S.cardBrand("2721000000000000"), "");
  assert.equal(S.cardBrand("5078030000000003"), "meeza");
  assert.equal(S.cardBrand("5078100000000000"), "meeza");
  assert.equal(S.cardBrand("5078020000000000"), "");
  assert.equal(S.cardBrand("5078110000000000"), "");
  assert.equal(S.cardBrand("6011000000000004"), "");
  assert.equal(S.formatCard("4111111111111111"), "4111 1111 1111 1111");
});

test("expiry edges: this month is valid, last month is not", () => {
  const now = new Date(2026, 10, 22);   // 22 Nov 2026
  assert.ok(S.expiryOk("11", "26", now));
  assert.equal(S.expiryOk("10", "26", now), false);
  assert.ok(S.expiryOk("01", "27", now));
  assert.equal(S.expiryOk("12", "25", now), false);
  assert.equal(S.expiryOk("13", "27", now), false);
  assert.equal(S.expiryOk("00", "27", now), false);
  assert.equal(S.expiryOk("05", "60", now), false);   // too far ahead
  assert.ok(S.cvvOk("123"));
  assert.equal(S.cvvOk("12"), false);
  assert.equal(S.cvvOk("1234"), false);
});

const EXPECT = { monthly: [299, 398, 497], quarterly: [850, 1130, 1410], annual: [2990, 3980, 4970] };
test("planTotal: 1/2/3 doctors × 3 periods; 4 doctors = centers (null)", () => {
  for (const [period, totals] of Object.entries(EXPECT)) {
    totals.forEach((v, i) => assert.equal(S.planTotal(i + 1, period), v, period + " x" + (i + 1)));
    assert.equal(S.planTotal(4, period), null);
  }
  assert.equal(S.effectiveMonthly(1, "annual"), 249);
  assert.equal(S.planSaving(1, "annual"), 598);
});

test("planTotal delegates to TamargiData.planPrice and matches it", async () => {
  await import("../assets/demo-data.js");
  const D = globalThis.TamargiData;
  for (const period of Object.keys(EXPECT)) for (let n = 1; n <= 4; n++) assert.equal(S.planTotal(n, period), D.planPrice(n, period));
});

test("email code: wrong entries count down and lock after 5", () => {
  const t0 = 1_000_000, otp = S.createOtp({ now: t0 });
  assert.equal(otp.submit("111111", t0 + 1).reason, "wrong");
  assert.equal(otp.left(), 4);
  for (let i = 0; i < 3; i++) otp.submit("222222", t0 + 2);
  const last = otp.submit("333333", t0 + 3);
  assert.equal(last.reason, "locked");
  assert.ok(otp.isLocked(t0 + 4));
  assert.equal(otp.submit("123456", t0 + 5).reason, "locked");   // even the right code
});

test("email code: resend does not reset the wrong-entry counter", () => {
  const t0 = 5_000_000, otp = S.createOtp({ now: t0 });
  otp.submit("000001", t0); otp.submit("000002", t0); otp.submit("000003", t0);
  assert.equal(otp.resend(t0 + 10_000).reason, "cooldown");
  const r = otp.resend(t0 + 61_000);
  assert.equal(r.ok, true);
  assert.equal(otp.state.tries, 3);
  assert.equal(otp.left(), 2);
  otp.submit("000004", t0 + 62_000); otp.submit("000005", t0 + 62_000);
  assert.ok(otp.isLocked(t0 + 63_000));
  const r2 = otp.resend(t0 + 200_000);
  assert.equal(r2.ok, false);
  assert.equal(r2.reason, "locked");
  assert.equal(otp.state.tries, 5);
});

test("email code: after the 15-minute lock a new code can be requested and used, even after 5 sends", () => {
  const t0 = 20_000_000, otp = S.createOtp({ now: t0 });
  for (let i = 1; i < 5; i++) assert.equal(otp.resend(t0 + i * 61_000).ok, true, "send " + (i + 1));
  assert.equal(otp.resend(t0 + 5 * 61_000).reason, "limit");
  const t1 = t0 + 5 * 61_000;
  for (let i = 0; i < 5; i++) otp.submit("000000", t1);
  assert.ok(otp.isLocked(t1 + 1));
  const after = t1 + S.OTP.lockMs + 1;
  assert.equal(otp.isLocked(after), false);
  const r = otp.resend(after);
  assert.equal(r.ok, true, "resend works after the lock: " + r.reason);
  assert.equal(otp.submit("123456", after + 1000).ok, true);
});

test("clinic name keeps compound first names whole", () => {
  assert.equal(S.clinicNameFor("د. كريم عبد الرحمن السيد"), "عيادة د. كريم عبد الرحمن");
  assert.equal(S.clinicNameFor("محمد عبد الله"), "عيادة د. محمد عبد الله");
  assert.equal(S.clinicNameFor("أبو بكر سالم"), "عيادة د. أبو بكر سالم");
  assert.equal(S.clinicNameFor("Dr. Karim Abdel Rahman"), "Dr. Karim Abdel Rahman Clinic");
});

test("email code: right code passes, expires after 10 minutes, format check", () => {
  const t0 = 9_000_000;
  assert.equal(S.createOtp({ now: t0 }).submit("١٢٣٤٥٦", t0 + 1000).ok, true);
  assert.equal(S.createOtp({ now: t0 }).submit("123456", t0 + 600_001).reason, "expired");
  assert.equal(S.createOtp({ now: t0 }).submit("1234", t0).reason, "format");
  assert.equal(S.createOtp({ now: t0 }).expiresIn(t0 + 1000), 599);
});

test("hand-off keeps its exact shape and survives a throwing storage", () => {
  const store = {};
  globalThis.sessionStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; }, removeItem: (k) => { delete store[k]; } };
  const d = S.save({ owner: { name: "سارة محمود", hacker: 1 }, extra: 2, plan: { doctors: 2, period: "annual", total: 3980 } });
  assert.deepEqual(Object.keys(d), ["owner", "business", "plan", "payment"]);
  assert.deepEqual(Object.keys(d.owner), ["name", "role", "mobile", "email", "channel"]);
  assert.equal(d.owner.channel, "whatsapp");
  assert.equal(JSON.parse(store["tamargi.signup"]).plan.total, 3980);
  globalThis.sessionStorage = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } };
  assert.equal(S.load().owner.name, "سارة محمود");   // in-memory fallback
  delete globalThis.sessionStorage;
  assert.equal(S.GOVS.length, 27);
});

test("centers price: 4+ doctors priced per doctor, any period; basic plan unchanged", async () => {
  await import("../assets/demo-data.js");
  assert.equal(S.planTotal(10, "monthly"), null);           // the basic plan still stops at 3
  assert.equal(S.centerTotal(10, "monthly"), 299 + 9 * 99);  // 1190
  assert.equal(S.centerTotal(10, "annual"), 2990 + 9 * 990); // 11900 = 10 x monthly
  assert.equal(S.priceFor(10, "annual"), 10 * S.priceFor(10, "monthly"));
  assert.equal(S.priceFor(2, "quarterly"), S.planTotal(2, "quarterly"));
  assert.equal(S.isCenters(4), true);
  assert.equal(S.isCenters(3), false);
  assert.equal(S.centerTotal(S.CENTER_MAX + 1, "monthly"), null);
  assert.equal(S.annualGiftMonths(), 2);
  assert.equal(S.amountOf({ plan: { doctors: 10, period: "monthly" } }), 1190);
  assert.equal(S.amountOf({ plan: { doctors: 1, period: "annual" } }), 2990);
});

test("signup view: email optional, the code channel defaults to WhatsApp", () => {
  const store = {};
  globalThis.sessionStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } };
  S.save({ owner: { name: "سارة محمود", mobile: "01012345689", email: "", channel: "sms" } });
  const v = S.view("ar");
  assert.equal(v.email, "");
  assert.equal(v.demo, false);
  assert.equal(v.channel, "sms");
  assert.equal(S.channelOf("pigeon"), "whatsapp");
  delete globalThis.sessionStorage;
});

test("booking guard: 2 open bookings per mobile, blocked list, rate limit, deposit after 2 no-shows", () => {
  const now = 50_000_000, m = "01012345678";
  const one = [{ mobile: m, status: "pending" }];
  assert.equal(S.bookingGuard(m, { bookings: [], now }).ok, true);
  assert.equal(S.bookingGuard(m, { bookings: one, now }).ok, true);
  const two = one.concat([{ mobile: "+20 101 234 5678", status: "confirmed" }]);
  const third = S.bookingGuard("٠١٠١٢٣٤٥٦٧٨", { bookings: two, now });
  assert.equal(third.ok, false);
  assert.equal(third.reason, "pending-limit");
  assert.equal(third.pending, 2);
  // done or cancelled bookings do not count
  assert.equal(S.bookingGuard(m, { bookings: [{ mobile: m, status: "done" }, { mobile: m, status: "cancelled" }, { mobile: m, status: "pending" }], now }).ok, true);
  assert.equal(S.bookingGuard(m, { blocked: ["0101 234 5678"], now }).reason, "blocked");
  const tries = [now - 1000, now - 2000, now - 3000, now - 4000, now - 5000];
  const rl = S.bookingGuard(m, { attempts: tries, now });
  assert.equal(rl.reason, "rate");
  assert.ok(rl.wait > 0 && rl.wait <= 600);
  assert.equal(S.bookingGuard(m, { attempts: tries.map((t) => t - 700_000), now }).ok, true);   // old tries expire
  const dep = S.bookingGuard(m, { noShows: { [m]: 2 }, now });
  assert.equal(dep.ok, true);
  assert.equal(dep.deposit, true);
  assert.equal(S.bookingGuard(m, { noShows: { [m]: 1 }, now }).deposit, false);
  assert.equal(S.bookingGuard("0131", { now }).reason, "invalid");
});

test("web bookings hand-off survives a throwing storage", () => {
  const store = {};
  globalThis.sessionStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } };
  S.saveBookings([]);
  S.addBooking({ mobile: "01012345678", status: "pending", org: "nile" });
  assert.equal(S.loadBookings().length, 1);
  store["tamargi.webbookings"] = "[1, null, {\"mobile\": 5}, {\"mobile\": \"01012345678\"}]";
  assert.equal(S.loadBookings().length, 1);
  globalThis.sessionStorage = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } };
  S.addBooking({ mobile: "01112345678", status: "pending" });
  assert.equal(S.loadBookings().length, 2);
  delete globalThis.sessionStorage;
});
