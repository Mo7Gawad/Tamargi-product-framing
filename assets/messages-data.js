/* =====================================================================
   Tamargi prototype — messages-data.js  (window.TamargiMessages)
   Patient conversations for the messages inbox (chat-inbox) and the
   online-booking protection lists used by the clinic web page.
   Load after demo-data.js. People, doctors and appointments are ids
   in TamargiData; texts are sample conversations (fake data).

   conv = { id, org, branch, channel: "whatsapp"|"web", patient | phone, doctor,
            st: "new"|"answered"|"booked", unread, t (hour of the last message, null = yesterday),
            assignedTo: staff id | null, appt (booked chats),
            kind: "vaccine" | "webbooking" (built from the data by the inbox),
            escalated: { doctor, at, by, note: {ar, en}, reply: {ar, en, at} | null } | null,
            msgs: [[dir "in"|"out", ar, en, hour]] }
   Tokens in texts: {doc} doctor, {sp} specialty, {branch} branch, {first} patient first name,
   {tmr} the doctor's hours tomorrow in that branch.
   ===================================================================== */
(function (root) {
  "use strict";
  var M = {};

  M.convs = [
    /* ---------- selim (one branch) ---------- */
    { id: "c1", org: "selim", branch: "main", channel: "whatsapp", patient: "s-p2", doctor: "s-ahmed", st: "new", unread: 2, t: 14.25, assignedTo: "m-s-sara",
      msgs: [["in", "السلام عليكم، كان عندي استشارة النهارده مع {doc} واضطريت أمشي قبل دوري.", "Hello, I had a follow-up with {doc} today but had to leave before my turn.", 14.2],
             ["in", "ينفع بكرة؟ وهل المتابعة لسه مجانية؟", "Can I come tomorrow? Is the follow-up still free?", 14.25]] },
    { id: "c2", org: "selim", branch: "main", channel: "web", phone: "0100 000 0931", st: "new", unread: 1, t: 17.08, assignedTo: null,
      msgs: [["in", "العيادة فين بالظبط؟ أنا في طلخا", "Where exactly is the clinic? I'm in Talkha", 17.08]] },
    { id: "c3", org: "selim", branch: "main", channel: "whatsapp", patient: "s-p4", doctor: "s-ahmed", st: "new", unread: 1, t: 16.85, assignedTo: "m-s-menna",
      msgs: [["in", "بكام كشف ال{sp} عند {doc}؟", "How much is a {sp} consult with {doc}?", 16.85]] },
    { id: "c4", org: "selim", branch: "main", channel: "whatsapp", patient: "s-p7", doctor: "s-ahmed", st: "answered", t: 15.83, assignedTo: "m-s-sara",
      msgs: [["in", "الدكتور موجود بكرة الصبح؟", "Is the doctor in tomorrow morning?", 15.7], ["out", "أيوه، {doc} موجود بكرة {tmr}.", "Yes, {doc} is in tomorrow {tmr}.", 15.75], ["in", "تمام شكرًا، هعدّي بكرة", "Great, thanks. I'll come tomorrow", 15.83]] },
    { id: "c5", org: "selim", branch: "main", channel: "web", patient: "s-p6", doctor: "s-ahmed", st: "booked", appt: "s-a12", t: 13.08, assignedTo: "m-s-hala",
      msgs: [["in", "عايز أحجز كشف مع {doc} بكرة لو فيه مكان", "I'd like a consult with {doc} tomorrow if there's room", 13]] },
    { id: "c6", org: "selim", branch: "main", channel: "whatsapp", patient: "s-p1", doctor: "s-noha", st: "answered", t: null, assignedTo: null,
      msgs: [["in", "هو فيه دكتورة {sp} في العيادة؟", "Is there a {sp} doctor at the clinic?", 20], ["out", "أيوه، {doc} ({sp}) موجودة السبت والأربع.", "Yes, {doc} ({sp}) is in on Saturday and Wednesday.", 20.1]] },
    { id: "c7", org: "selim", branch: "main", channel: "whatsapp", patient: "s-p13", doctor: "s-noha", st: "new", unread: 1, t: 16.4, assignedTo: null,
      msgs: [["in", "عايزة ألغي ميعادي يوم ٢١ مع {doc}، هكلمكم أحجز تاني", "I'd like to cancel my appointment on the 21st with {doc}, I'll call to rebook", 16.4]] },
    { id: "c8", org: "selim", branch: "main", channel: "whatsapp", patient: "s-p12", doctor: "s-ahmed", st: "answered", t: 15.4, assignedTo: "m-s-sara",
      escalated: { doctor: "s-ahmed", at: 15.15, by: "m-s-sara",
        note: { ar: "الضغط ١٦٠ الصبح ومجتش النهارده. تكمّل على نفس الجرعة؟", en: "BP 160 this morning, missed today. Same dose?" },
        reply: { ar: "تكمّل علاجها زي ما هو، وتقيس الضغط مرتين النهارده وتبعتلنا القراية. لو فوق ١٨٠ أو معاه صداع شديد أو زغللة تروح الطوارئ على طول. احجزولها بكرة.", en: "Keep her treatment as it is, check the BP twice today and send us the readings. Above 180, or with a severe headache or blurred vision, go to the emergency room straight away. Book her tomorrow.", at: 15.35 } },
      msgs: [["in", "معلش مقدرتش آجي النهارده، الضغط كان عالي الصبح ١٦٠", "Sorry I couldn't come today, my BP was high this morning, 160", 15], ["out", "سلامتك. هنسأل {doc} ونرد عليكي حالًا.", "Get well. We're asking {doc} and will reply shortly.", 15.1]] },

    /* ---------- nile (two branches) ---------- */
    { id: "n0", org: "nile", branch: "tor", channel: "whatsapp", patient: "n-p15", doctor: "n-tarek", st: "booked", appt: "n-a35", kind: "webbooking", t: 17.1, assignedTo: "m-n-doaa", msgs: [] },
    { id: "n1", org: "nile", branch: "tor", channel: "whatsapp", patient: "n-p14", doctor: "n-marwa", st: "new", unread: 2, t: 16.7, assignedTo: "m-n-doaa",
      msgs: [["in", "السلام عليكم، أنا والدة {first}. {doc} كشفت عليها النهارده وقالت نرجع للمتابعة بعد أسبوع.", "Hello, I'm {first}'s mother. {doc} saw her today and asked us to come back in a week.", 16.67],
             ["in", "ينفع الأسبوع الجاي؟ وهل المتابعة بفلوس؟", "Is next week OK? Is the follow-up paid?", 16.7]] },
    { id: "n11", org: "nile", branch: "tor", channel: "whatsapp", patient: "n-p23", doctor: "n-tarek", st: "answered", t: null, assignedTo: "m-n-nesma",
      escalated: { doctor: "n-tarek", at: 18.75, by: "m-n-nesma",
        note: { ar: "الحاج سعد بيقول رجليه ورمت شوية من كام يوم. بياخد أملوديبين.", en: "Mr Saad says his ankles have been a bit swollen for a few days. He takes amlodipine." },
        reply: { ar: "ورم الكعبين ده ممكن يكون من دوا الضغط (أملوديبين). ماتوقفوش من نفسك، تعالى بكرة نقيس الضغط ونشوف الكلى ونظبط الجرعة. ولو فيه نهجان، أو الورم في رجل واحدة بس ومعاه وجع، تعالى النهارده.", en: "Ankle swelling can come from the blood-pressure tablet (amlodipine). Don't stop it yourself; come tomorrow so we check the BP and kidneys and adjust the dose. If you get breathless, or only one leg is swollen and painful, come today.", at: 18.88 } },
      msgs: [["in", "مساء الخير، رجلي الاتنين ورمت شوية عند الكعب من كام يوم. ده من الدوا؟", "Good evening, both my ankles have been a bit swollen for a few days. Is it the medicine?", 18.7], ["out", "سلامتك يا حاج. هنسأل {doc} ونرد عليك.", "Get well. We're asking {doc} and will reply.", 18.72]] },
    { id: "n2", org: "nile", branch: "tor", channel: "web", phone: "0100 000 0932", st: "new", unread: 1, t: 17.1, assignedTo: null,
      msgs: [["in", "فرع {branch} فين بالظبط؟", "Where exactly is the {branch} branch?", 17.1]] },
    { id: "n3", org: "nile", branch: "tor", channel: "whatsapp", patient: "n-p18", doctor: "n-karim", st: "new", unread: 1, t: 16.6, assignedTo: "m-n-doaa",
      msgs: [["in", "بكام كشف ال{sp} عند {doc}؟ وهل شركة الدلتا بتغطيه؟", "How much is an {sp} consult with {doc}? Does the Delta company cover it?", 16.6]] },
    { id: "n4", org: "nile", branch: "tor", channel: "web", patient: "n-p1", doctor: "n-karim", st: "booked", appt: "n-a15", t: 12.4, assignedTo: "m-n-doaa",
      msgs: [["in", "عايزة أحجز مع دكتور {sp} النهارده بالليل", "I'd like an {sp} appointment tonight", 12.3]] },
    { id: "n12", org: "nile", branch: "tor", channel: "web", patient: "n-p25", doctor: "n-karim", st: "new", unread: 1, t: 17.4, assignedTo: null,
      msgs: [["in", "مساء الخير، عايز أحجز مع دكتور {sp} النهارده بالليل لو فيه ميعاد. ودني واجعاني من امبارح.", "Good evening, I'd like an {sp} appointment tonight if there is a slot. My ear has hurt since yesterday.", 17.4]] },
    { id: "n5", org: "nile", branch: "tor", channel: "whatsapp", patient: "n-p27", doctor: "n-hossam", st: "new", unread: 1, t: 16.8, assignedTo: "m-n-nesma",
      msgs: [["in", "أنا محجوز حقن ركبة يوم ٢١، ينفع أأجله أسبوع؟ عندي سفر", "I'm booked for a knee injection on the 21st, can I push it a week? I'm travelling", 16.8]] },
    { id: "n6", org: "nile", branch: "gam", channel: "whatsapp", patient: "n-p8", doctor: "n-heba", st: "new", unread: 1, t: 17.35, assignedTo: "m-n-esraa",
      msgs: [["in", "ينفع أعمل سونار مع الكشف الجاي عند {doc}؟", "Can I have an ultrasound at my next visit with {doc}?", 17.35]] },
    { id: "n7", org: "nile", branch: "gam", channel: "web", patient: "n-p16", doctor: "n-yasser", st: "booked", appt: "n-a22", t: 11.2, assignedTo: "m-n-esraa",
      msgs: [["in", "ضرسي واجعني، ينفع النهارده؟", "My tooth hurts, can I come today?", 11.1]] },
    { id: "n8", org: "nile", branch: "gam", channel: "whatsapp", patient: "n-p20", doctor: "n-heba", st: "answered", t: 17.2, assignedTo: null,
      msgs: [["in", "معلش مقدرتش آجي النهارده", "Sorry, I couldn't make it today", 17], ["out", "ولا يهمك، تحبي نحجزلك ميعاد تاني مع {doc}؟", "No problem. Shall we book you another time with {doc}?", 17.2]] },
    { id: "n9", org: "nile", branch: "tor", channel: "web", phone: "0100 000 0935", st: "answered", t: 13.4, assignedTo: "m-n-walid",
      msgs: [["in", "دفعت جلسة الليزر امبارح والجهاز كان عطلان، الفلوس هترجع إزاي؟", "I paid for a laser session yesterday and the device was down. How do I get my money back?", 13.2], ["out", "آسفين جدًا. الخزنة هتعملك مرتجع بنفس طريقة الدفع لما تيجي، أو نحجزلك الجلسة مجانًا.", "We're very sorry. The cashier will refund you the same way you paid, or we can rebook the session free.", 13.4]] },
    { id: "n10", org: "nile", branch: "gam", channel: "whatsapp", patient: "n-p10", doctor: "n-sara", st: "new", unread: 2, t: 15.9, assignedTo: "m-n-esraa",
      escalated: { doctor: "n-sara", at: 16, by: "m-n-esraa", note: { ar: "عملت السكر التراكمي برة وطلع ٧٫٢، بتسأل تبعت صورة ولا تيجي.", en: "Outside HbA1c 7.2; asks whether to send a photo or come in." }, reply: null },
      msgs: [["in", "عملت السكر التراكمي في معمل برة وطلع ٧٫٢", "I did the HbA1c at an outside lab, it came back 7.2", 15.85], ["in", "أبعت صورة الورقة هنا ولا أجيبها معايا؟", "Shall I send a photo of the sheet here or bring it?", 15.9]] },

    /* ---------- mona (solo paediatric clinic) ---------- */
    { id: "m0", org: "mona", branch: "msh", channel: "whatsapp", patient: "m-p8", doctor: "m-mona", st: "answered", kind: "vaccine", t: 17.4, assignedTo: "m-m-rania", msgs: [] },
    { id: "m1", org: "mona", branch: "msh", channel: "whatsapp", patient: "m-p1", doctor: "m-mona", st: "answered", unread: 0, t: null, assignedTo: "m-m-rania",
      escalated: { doctor: "m-mona", at: 19.52, by: "m-m-rania",
        note: { ar: "طفل ٣ أسابيع ولسه أصفر شوية. يجوا بكرة ولا يستنوا ميعاد المتابعة؟", en: "3-week-old, still a little yellow. Come tomorrow or wait for the follow-up?" },
        reply: { ar: "الصفار بعد أسبوعين لازم نشوفه ونعمل تحليل صفرا. تعالوا بكرة في ميعاد الكشف. ولو البراز لونه فاتح أو البول غامق أو الرضاعة قلّت، تعالوا النهارده.", en: "Jaundice after two weeks needs to be seen with a bilirubin test. Come tomorrow during clinic hours. If the stools are pale, the urine dark or he feeds less, come today.", at: 19.58 } },
      msgs: [["in", "السلام عليكم، أنا والد {first}. عنده ٣ أسابيع ولونه لسه أصفر شوية.", "Hello, I'm {first}'s father. He is 3 weeks old and still a little yellow.", 19.45],
             ["in", "نيجي بكرة ولا نستنى ميعاد المتابعة؟", "Should we come tomorrow or wait for the follow-up?", 19.5]] },
    { id: "m2", org: "mona", branch: "msh", channel: "web", phone: "0100 000 0933", st: "new", unread: 1, t: 17.2, assignedTo: null,
      msgs: [["in", "بكام كشف الأطفال؟ وفيه تطعيمات في العيادة؟", "How much is a children's consult? Do you give vaccines?", 17.2]] },
    { id: "m3", org: "mona", branch: "msh", channel: "whatsapp", patient: "m-p11", doctor: "m-mona", st: "booked", appt: "m-a12", t: 12.1, assignedTo: "m-m-rania",
      msgs: [["in", "معلش {first} مجاش امبارح، ينفع نحجز بكرة؟", "Sorry, {first} missed yesterday. Can we book tomorrow?", 12]] },
    { id: "m4", org: "mona", branch: "msh", channel: "whatsapp", patient: "m-p6", doctor: "m-mona", st: "answered", t: 15.4, assignedTo: null,
      msgs: [["in", "نتيجة الهيموجلوبين طلعت ١٢٫١، نكمّل الحديد؟", "Haemoglobin came back 12.1, should she continue the iron?", 15.2], ["out", "الحمد لله اتحسنت. {doc} قالت توقفه وتكمّل أكل غني بالحديد.", "Good news. {doc} says stop the iron and keep an iron-rich diet.", 15.4]] },
    { id: "m5", org: "mona", branch: "msh", channel: "whatsapp", patient: "m-p2", doctor: "m-mona", st: "new", unread: 1, t: 17.3, assignedTo: null,
      msgs: [["in", "{first} بقت ترضع أحسن الحمد لله بعد اللبن الصناعي. نوزنها إمتى تاني؟", "{first} is feeding better on the formula. When should we weigh her again?", 17.3]] }
  ];

  /* the next message that arrives in the demo ("try a new message"), per org */
  M.incoming = {
    selim: { channel: "whatsapp", phone: "0100 000 0941", ar: "مساء الخير، الدكتور شغال بكرة الساعة كام؟", en: "Good evening, what time is the doctor in tomorrow?" },
    nile: { channel: "whatsapp", phone: "0100 000 0942", ar: "عايزة أحجز لبنتي عند دكتورة الأطفال بكرة، فيه مكان؟", en: "I'd like to book my daughter with the paediatrician tomorrow. Any room?" },
    mona: { channel: "whatsapp", phone: "0100 000 0943", ar: "ابني سخن ٣٨٫٥ من الصبح، ينفع نيجي النهارده؟", en: "My son has had a 38.5 fever since the morning. Can we come today?" }
  };
  /* what a doctor answers in the demo when a chat is newly sent to him */
  M.doctorReply = { ar: "شفت الرسالة. احجزوله أقرب ميعاد معايا، ولو الأعراض زادت يروح الطوارئ.", en: "Seen. Book the nearest time with me; if the symptoms get worse, go to the emergency room." };

  /* ---------- online booking protection (clinic web page) ----------
     Numbers reception blocked and no-shows per mobile (a deposit is asked). Open-booking limits are per patient
     (TamargiStore.canBook), never per mobile: a family books on one number. */
  M.blocked = [
    { org: "nile", mobile: "01000000666", ar: "حجز ٤ مرات من الصفحة ومجاش", en: "Booked 4 times from the page and never came", by: "m-n-doaa", on: "2026-10-30" },
    { org: "selim", mobile: "01000000666", ar: "أرقام وهمية في الحجز", en: "Fake details in bookings", by: "m-s-sara", on: "2026-09-12" },
    { org: "mona", mobile: "01000000668", ar: "حجوزات كتير ملغية", en: "Many cancelled bookings", by: "m-m-rania", on: "2026-11-02" }
  ];
  M.noShows = { "01000000777": 2, "01000000778": 3 };
  /* the code shown on screen in the prototype */
  M.demoCode = "246813";

  root.TamargiMessages = M;
  if (typeof module !== "undefined" && module.exports) module.exports = M;
})(typeof window !== "undefined" ? window : globalThis);
