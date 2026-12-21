# مهام Spec 002

الحالة معتمد للتنفيذ (Approved). ترتيب التنفيذ G1 ← G2 ← G3 ← G4. لا تبدأ موصلاً قبل دليل REA وfixture العقد. المسارات المذكورة من جذر المشروع؛ research.md في مجلد الميزة. المهام التالية مسارات مستقبلية.

## 1 — بوابة الأدلة والأساس

- [x] T001 أعد تشغيل REA على المسارات المختارة وسجّل المعرفات وحدود تحليل كل مزود قبل بناء وحدته في `research.md`. التحقق وجود دليل OpenWA وVocero لكل ميزة وتقييد أي مجهول. (FR-009)
- [x] T002 وسّع اختبار اتجاه الاعتماد ومصادر المراجع في `tests/unit/architecture.test.js`. التحقق يفشل على import خارجي في Domain أو Application. (FR-008)
- [x] T003 عرّف انتقالات الجيل والفصل وشروط بدء واستعادة Baileys في التطوير والإنتاج في `src/domain/wa/session-state.js`. التحقق قبول تفعيل `OWNER` مع `risk_acknowledged = true` ورفض إقرار غائب أو حدث من جيل قديم. (FR-002)
- [x] T004 عرّف حدود المزود والنافذة والحارس وضوابط `send_pacing` و`simulate_typing` وأهلية إعداد البروكسي المشفر لجلسة Baileys في `src/domain/wa/send-policy.js`. التحقق من تطبيق نفس الضوابط في التطوير والإنتاج، واحترام `Retry-After`، ومنع إرسال غير مؤهل. (FR-002, FR-004)
- [x] T005 عرّف DTO جلسة وإقران وقدرات ومستودع حالة في `src/application/ports/whatsapp.port.js`. التحقق checkJs يثبت المنفذ من fixture مستقل. (FR-002, FR-008)
- [x] T006 عرّف DTO inbound وACK والإرسال والقدرة في `src/application/ports/channel.port.js`. التحقق checkJs يرفض حدثاً بلا accountRef أو sourceId. (FR-003, FR-004)
- [x] T007 عرّف وحدة العمل وواجهات التخزين والساعة والحارس والإبطال في `src/application/ports/wa-gateway.port.js`. التحقق صفر imports من PostgreSQL وHono والمزود. (FR-008)
- [x] T008 اختبر الانتقالات والنافذة والموافقة وحالة unsupported في `tests/unit/wa-domain.test.js`. التحقق SC-001 وSC-003 بأزمنة ثابتة. (FR-002, FR-004)
- [x] T009 سجّل G1 وأدلة REA والجراف في `PROJECT_MAP.md`. التحقق التحقق من عقد الدستور وقائمة نقاط التكامل. (FR-009)

## 2 — تخزين إضافي

- [x] T010 أضف حقول الاستعادة والجيل والإقرار وربط الحساب وفهارسه الجزئية في `src/infrastructure/db/migrations/012_wa_session_accounts.sql` وفق [القيد `wa_engine.wa_sessions.risk_acknowledged`](data-model.md#baileys-risk-acknowledgement). التحقق قيم legacy، وإقرار افتراضي false، وتفرد channel/account. (FR-001, FR-002, FR-008)
- [x] T011 أضف أعمدة المصدر والتوقيت والـFKs والفهارس في `src/infrastructure/db/migrations/013_wa_crm_bridge.sql`. التحقق رفض ربط cross-tenant وبقاء قراءة legacy. (FR-001, FR-003)
- [x] T012 أضف نطاق مفاتيح والتسليم وقيد append-only وفهارس الإدارة في `src/infrastructure/db/migrations/014_wa_delivery_admin.sql`. التحقق إلغاء وخرق صلاحية وتعديل سجل مرفوض. (FR-005, FR-006)
- [x] T013 تحقق من ترحيل 001 أولاً ثم 002 وإعادة تطبيقها في `tests/integration/wa-migrations.test.js`. التحقق 37 جدولاً وchecksum للملفات القديمة وPG18.6. (FR-008)
- [x] T014 طبّق SQL الجيل والحفظ المشفر وإعداد proxy في `src/infrastructure/db/repositories/wa-sessions.js`. طبّق [قيد `wa_engine.wa_sessions.risk_acknowledged`](data-model.md#baileys-risk-acknowledgement) وسجّل الإقرار والفاعل والتوقيت في معاملة تفعيل واحدة. التحقق الذرية والعزل ورفض الحالة التالفة. (FR-001, FR-002)
- [x] T015 طبّق ربط الحساب وهوية الحدث وقواعد legacy في `src/infrastructure/db/repositories/wa-ingress.js`. التحقق تفرد هوية الحساب والمحادثة يمنع ازدواجية متزامنة، ويُرفض ربط legacy الملتبس. (FR-001, FR-003)
- [x] T016 استخرج وحدة كتابة مشتركة تقبل المعاملة المطابقة خلف منفذ جديد في `src/infrastructure/db/repositories/inbox.js`. التحقق تبقى توقيعات وسلوك استيرادات 001 وتُختبر الذرية. (FR-003, FR-008)
- [x] T017 نفّذ إدراج الأعمال وحجز lease وتأكيدها حسب الحدث والجيل في `src/infrastructure/db/repositories/wa-dispatch.js`. التحقق عاملان وlease قديم يبقيان نتيجة واحدة، وعامل كل نوع لا يحجز صفوف نوع آخر. (FR-003, FR-005)
- [x] T018 نفّذ التخزين المقيد للمفاتيح والقوالب والقواعد والسجلات والإحصاءات في `src/infrastructure/db/repositories/wa-admin.js`. التحقق لا يظهر digest أو secret في DTO، وتنجح القيود. (FR-001, FR-006)
- [x] T019 اختبر التزام ingress وإبطال الواجهة وتزامن leases وسجل التدقيق في `tests/integration/wa-db.test.js`. التحقق SC-002 وخطة فهرس على PG18.6. (FR-003, FR-005, FR-006)
- [x] T020 سجل G2 وقياسات EXPLAIN وحدّث Graphify في `PROJECT_MAP.md`. التحقق تطابق المخططات وسجل الأدلة. (FR-009)

## 3 — حالات الاستخدام والموصلات

- [x] T021 [US1] نسّق بدء الجلسة والاقتران والاستعادة والفصل بحسب الجيل والأهلية في `src/application/use-cases/wa-sessions.js`. التحقق قبول الجلسة المؤهلة في التطوير والإنتاج ورفض الاستعادة عند سحب التفعيل، واختبار disconnect أثناء connect ثم restart. (FR-002)
- [x] T022 [US1] اربط Baileys بخزن المفاتيح وQR/Pairing وضوابط الجلسة في `src/infrastructure/channels/baileys-engine.js` للتطوير والإنتاج. استخدم حصرياً `await import('@whiskeysockets/baileys')` عند بدء جلسة فعلية مؤهلة، بما فيها الاستعادة؛ يبقى تحميل المكتبة خارج إقلاع `src/main.js`، وتبدأ محاولة الاستعادة المؤهلة بعد جاهزية الخادم. التحقق صفر تحميل عند الإقلاع دون جلسة وعند رفض الأهلية، وتحميل عند أول بدء مؤهل، وفحص إعادة الاتصال وإغلاق المورد. (FR-002, FR-008)
- [x] T023 [US2] عرّف validator وnormalizer ومحول إرسال للنص والقالب في `src/infrastructure/channels/meta-whatsapp.js`. التحقق متجهات توقيع ومطابقة حساب واختبار قالب خارج النافذة. (FR-003, FR-004)
- [x] T024 [US2] نفّذ تطبيع حدث Instagram ومحول Send API المعتمد في `src/infrastructure/channels/instagram.js`. التحقق صدَى out لا يعاد إدخاله، خطأ provider منقح. (FR-003, FR-004)
- [x] T025 [US2] نفّذ محول Page Messaging والتحقق والتطبيع والإرسال في `src/infrastructure/channels/messenger.js`. التحقق رفض حساب صفحة أخرى وتطبيع غير مدعوم. (FR-003, FR-004)
- [x] T026 [US2] ثبّت عقد TikTok Business Messaging الرسمي ومحول قدراته في `src/infrastructure/channels/tiktok.js`. التحقق fixtures موافق عليها. 503 قبل اعتماد صلاحية الجهة. (FR-003, FR-004)
- [x] T027 [US2] نسّق التحقق والربط وتمرير الرسالة لعملية ingest وتقدم ACK في `src/application/use-cases/wa-ingress.js`. التحقق SC-002 بمصدر مفصول وبث بعد commit. (FR-001, FR-003)
- [x] T028 [US2] نسّق السياسة والهوية والحارس والإرسال المقيد في `src/application/use-cases/wa-dispatch.js`. التحقق رفض outbound آلي بلا guard، وحالة unconfirmed بلا تكرار دفع. (FR-004)
- [x] T029 [US3] نفّذ عمليات الآدمن والأتمتة القائمة على تعريف typed في `src/application/use-cases/wa-admin.js`. التحقق tenant وrevocation وredrive وتأثير مرة لكل قاعدة وحدث. (FR-005, FR-006)
- [x] T030 [US3] نفّذ التوقيع وفحص الوجهة وخطة retry في `src/infrastructure/channels/webhook-delivery.js`. التحقق متجهات توقيع ورمز retryAfter وتثبيت معرف الحدث. (FR-005)
- [x] T031 [US3] اربط API التقارير والمفاتيح والقواعد والقوالب والخطافات والعمليات في `src/infrastructure/http/routes/wa-admin.js`. التحقق جدول العقد كاملاً تحت OWNER/STAFF والسجل المنقح. (FR-001, FR-005, FR-006)
- [x] T032 [US1] اربط مسارات الجلسة والاقتران والفصل في `src/infrastructure/http/routes/wa-sessions.js`. تحقّق من `OWNER` و`risk_acknowledged: true` في عقد connect، وطبّق عدم التخزين المؤقت للتحدي. (FR-001, FR-002)
- [x] T033 [US2] اربط تحديات المزود وingress والتفويض حسب route id في `src/infrastructure/http/routes/wa-ingress.js`. التحقق عدم قراءة JSON قبل التوقيع و200 بعد durable insert. (FR-001, FR-003)
- [x] T034 [US2] اربط المحادثات والسياسة والإرسال والفحص واختبار الرسالة ومفاتيح التكامل في `src/infrastructure/http/routes/wa-chats.js`. التحقق تطبيق Idempotency-Key وإذن المسار. (FR-001, FR-004)
- [x] T035 [US2] ركّب routers وإعفاءات مصادقة المزود ومفاتيح API على مساراتها الدقيقة في `src/infrastructure/http/app.js`. التحقق تستمر حماية كل مسارات Spec 001. (FR-001, FR-008)
- [x] T036 اربط composition والجداول الدورية المنضبطة والإغلاق في `src/main.js`. التحقق PID واحد وانتهاء timers والمقابس بعد shutdown. (FR-002, FR-008)
- [x] T037 نفّذ مصفوفة API وعزل منظمتين ومفاتيح ونوافذ وتوقيع الويب هوك في `tests/integration/wa-http.test.js`. التحقق SC-001 وSC-003 بموصلات وهمية. (FR-001, FR-002, FR-003, FR-004, FR-005, FR-006)
- [x] T038 سجّل G3 وقارن نقاط الربط مع Graphify في `PROJECT_MAP.md`. التحقق تطابق Evidence IDs وحالة الصلاحيات. (FR-009)

## 4 — الواجهة والتحقق

- [x] T039 [US4] نفّذ صفحة dashboard وفق contracts/ui.md في `src/web/modules/wa-dashboard.js`. التحقق يثبت اختبار متصفح بالعربية والإنجليزية فلاتر وبطاقات وبيانات زمنية وبديل جدولي. (FR-007)
- [x] T040 [US4] نفّذ صفحة sessions وفق contracts/ui.md في `src/web/modules/wa-sessions.js`. التحقق يثبت اختبار متصفح بالعربية والإنجليزية قائمة وحالة وتعديل واتصال وفصل واقتران محدود. (FR-007)
- [x] T041 [US4] نفّذ صفحة chats وفق contracts/ui.md في `src/web/modules/wa-chats.js`. التحقق يثبت اختبار متصفح بالعربية والإنجليزية قائمة وصفحات ومحادثة وسياسة المزود. (FR-007)
- [x] T042 [US4] نفّذ صفحة number-checker وفق contracts/ui.md في `src/web/modules/wa-number-checker.js`. التحقق يثبت اختبار متصفح بالعربية والإنجليزية E.164 فردي ونتيجة أو سبب عدم الدعم. (FR-007)
- [x] T043 [US4] نفّذ صفحة webhooks وفق contracts/ui.md في `src/web/modules/wa-webhooks.js`. التحقق يثبت اختبار متصفح بالعربية والإنجليزية تهيئة وتوقيع وعرض محاولات وإعادة مصرح بها. (FR-007)
- [x] T044 [US4] نفّذ صفحة templates وفق contracts/ui.md في `src/web/modules/wa-templates.js`. التحقق يثبت اختبار متصفح بالعربية والإنجليزية فلترة اللغة والحالة وإدارة OWNER. (FR-007)
- [x] T045 [US4] نفّذ صفحة api-keys وفق contracts/ui.md في `src/web/modules/wa-api-keys.js`. التحقق يثبت اختبار متصفح بالعربية والإنجليزية إصدار وإلغاء ونطاق وعرض السر مرة. (FR-007)
- [x] T046 [US4] نفّذ صفحة message-test وفق contracts/ui.md في `src/web/modules/wa-message-test.js`. التحقق يثبت اختبار متصفح بالعربية والإنجليزية معاينة القرار والإرسال الصريح المصرح. (FR-007)
- [x] T047 [US4] نفّذ صفحة infrastructure وفق contracts/ui.md في `src/web/modules/wa-infrastructure.js`. التحقق يثبت اختبار متصفح بالعربية والإنجليزية صحة وتراكم الطابور وحالة الموصلين. (FR-007)
- [x] T048 [US4] نفّذ صفحة add-ons وفق contracts/ui.md في `src/web/modules/wa-add-ons.js`. التحقق يثبت اختبار متصفح بالعربية والإنجليزية قدرات وكتالوج داخلي وإعدادات أتمتة منقحة. (FR-007)
- [x] T049 [US4] نفّذ صفحة audit-logs وفق contracts/ui.md في `src/web/modules/wa-audit-logs.js`. التحقق يثبت اختبار متصفح بالعربية والإنجليزية فلاتر زمنية وصفحات ونتيجة تشغيل. (FR-007)
- [x] T050 [US4] اربط مسارات الـ11 مع nav.js ووحدات البوابة في `src/web/shell.js`. التحقق 11 روابط حالية مع aria-current دون كسر 5 شاشات CRM أو 7 الذاكرة. (FR-007, FR-008)
- [x] T051 [US4] أضف المفاتيح المتطابقة وحالات الواجهة في `src/web/i18n/ar.js` و`src/web/i18n/en.js`. التحقق اختبار parity وRTL/LTR. (FR-007)
- [x] T052 [US4] اعرض سياسات المزود وأعد الجلب عند reconnect في `src/web/modules/inbox.js`. التحقق قالب WhatsApp Cloud عند الأهلية وحالة اتصال Baileys وأهليتها دون فقد التحديد. (FR-004, FR-007)
- [x] T053 اختبر عدد المقاصد ومفاتيح القاموس والاتجاه في `tests/unit/wa-locales.test.js`. التحقق 11/11 والمفاتيح المتطابقة. (FR-007)
- [x] T054 نفّذ اختبار المتصفح وقياس PID/RSS وbaseline scripts وWA في `specs/002-wa-engine-gateway/quickstart.md`. التحقق SC-004 وSC-005 بالأدلة بإعدادات التطوير والإنتاج وموصلات اختبار دون إرسال حي. (FR-007, FR-008)
- [x] T055 أقفل G4 بعد الفحوص المسجلة في `PROJECT_MAP.md` و`graphify-out/graph.html` و`graphify-out/graph.json` و`graphify-out/GRAPH_REPORT.md`. التحقق نتائج refresh وJev وREA مرتبطة بالمرحلة. (FR-009)
