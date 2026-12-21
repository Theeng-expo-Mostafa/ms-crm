# أدلة REA والقرارات

استدعيت `analyze_javascript_application` بصيغة directory على نسخ المراجع. هذه معرفات الدليل الأب. حدود النتيجة جعلت التغطية الدلالية لعينة OpenWA الواسعة جزئية. النتائج ساكنة ولا تثبت تشغيل الموصل أو تكامل المزود.

| المرجع | Evidence ID | SHA-256 لجذر الأثر | ملفات محللة | إخفاقات parse |
| --- | --- | --- | --- | --- |
| OpenWA | `ev_2791deda8d8a3963d7a49c8fd06db84d6434144435f722ce54a77f5284ea3782` | `ca82ffc97521d86a466a72b00347b3ad1c0e19a319261041d9602f9cebc06c61` | 48 | 0 |
| OpenWA core | `ev_43c3daff203de05d643089d5ba257a86416a87cd19f2664f1507ec8fff03e2b5` | `1eea3f62dc8a7f7a594e46f9d894db367df0c922b72e32cd204178cb6444949f` | 5 | 0 |
| OpenWA dashboard | `ev_cc7704995e8713b79d6e2471fb5280ddb33f4e8a715f154545c61fa4e5fdf1ff` | `766111989a24c87e9041954b6acede6d662d4f795b8a1c0ee576adf8e40c92b9` | 11 | 0 |
| Vocero CRM | `ev_e02bced71c58279d3037004d45610f914719c5a91863f1ec815886088ffdc445` | `262b7611b9245e79dafd92f5e8e1da517434acf0b73d131b4b8298cc3921c166` | 22 | 0 |
| Vocero Webhooks | `ev_2f2514cc103bf46302e0bb38fb1c8506a9c11e5953bc02c43fb92ab4b2f2a38e` | `9cadaa484abb239ad52bb291ba6ee1f6b8be5732fa83229b14499a267b1cf692` | 6 | 0 |
| OpenWA Message Module | `ev_bf1b2a80394cbe91bb75cc08a4e4ee2968628ab3ebbbab0f15137ca7d9d32237` | `f59918b95ef4f30c6a51d45c58a5e8071e721a37a77e5d1645e7ee3398e6ad1c` | 14 | 0 |
| OpenWA Webhook Module | `ev_6a5c3a015dbf207dab3119801f36dca48690703180ef2940bcc5244459698a8a` | `82cf9135767ebaa19b350f9db8780775d78fa1b43d2238495a62fb08a38b556b` | 12 | 0 |

| القدرة | مسارات REA والقراءة الموضعية | القرار |
| --- | --- | --- |
| الاقتران والاستعادة | `_references/openwa/src/engine/adapters/baileys-lifecycle.ts` عند connection.update وcreds.update وrequestPairingCode. في المجلد نفسه `baileys-auth-store.ts` و`baileys-session-store.ts` | جيّل الاتصال واحفظ حالة المصادقة بتشفير مقيد بالسجل. |
| أحداث وأرقام | في المجلد نفسه `baileys-history.ts` و`baileys-events.ts` و`baileys-identity-query.ts`. تحت `_references/openwa/scripts/` توجد `patch-baileys-pairing.js` و`patch-baileys-event-buffer.js` و`patch-baileys-status-ack.js` | القراءات للاستدلال، ولا تُشغّل patches. اختبر التكرار وACK والفجوات وفحصاً فردياً مصرحاً به. |
| تنظيم الإرسال | `_references/openwa/src/modules/message/message-send.service.ts` و`send-pacing.service.ts` | مثّل القدرة وحدود معدل الامتثال. لا يدخل في العقد تحايل على ضوابط المزود. |
| خطافات الخروج | `_references/openwa/src/modules/webhook/webhook-outbox.service.ts` و`webhook-delivery.service.ts` و`utils/deliver-once.ts` عند createHmac | Outbox دائم وتسليم محدد بهوية ثابتة وتصنيف نتيجة وتوقيع. |
| إدارة | `_references/openwa/src/modules/auth/api-key-authorization.ts` و`guards/api-key.guard.ts` و`src/modules/template/template.service.ts` و`src/modules/audit/audit.service.ts` و`src/modules/stats/stats.service.ts` | قوائم مقيدة وقوالب محلية وسجل ملحق. تستند الأتمتة إلى الجدول القائم وخطة المشروع. |
| الواجهة | `_references/openwa/dashboard/src/pages/` وفيه `Dashboard.tsx`, `Sessions.tsx`, `Chats.tsx`, `NumberChecker.tsx`, `Webhooks.tsx`, `Templates.tsx`, `ApiKeys.tsx`, `MessageTester.tsx`, `Infrastructure.tsx`, `Plugins.tsx`, `Logs.tsx` | 11 وظيفة ضمن هوية المشروع وروابطه. |
| WhatsApp Cloud | `_references/vocero-crm/src/app/api/webhooks/wa/[webhookToken]/route.ts` و`src/server/inbox/send.ts` و`src/server/whatsapp/templates.ts` | تحقق challenge وتوقيع وphone-number/account. توقيع إلزامي وإقرار بعد حفظ دائم. |
| Instagram | `_references/vocero-crm/src/app/api/webhooks/ig/[webhookToken]/route.ts` و`src/server/instagram/ingest.ts` عند processMetaInstagramPayload و`src/server/instagram/send.ts` | تطبيع entry.messaging وإزالة أصداء الإرسال. |
| Messenger | `_references/vocero-crm/src/app/api/webhooks/messenger/[webhookToken]/route.ts` و`src/server/messenger/ingest.ts` عند normalizeMetaPagePayload و`src/server/messenger/send.ts` | ربط الحساب بالصفحة والهوية من مصدر موثوق. |
| TikTok | `_references/vocero-crm/src/app/api/webhooks/tiktok/[webhookToken]/route.ts` عند isAuthenticZernioDelivery و`src/server/tiktok/send.ts` عند sendZernioMessage | المرجع يستخدم Zernio. استخرج العقد الرسمي من بيئة TikTok Business Messaging الموافَق عليها قبل التفعيل. |

- Graphify عاين 426 عقدة و785 ضلعاً في الجراف الحالي. وجد `ingestMessageUseCase()` و`EventsBus` و`secrets.js` و`nav.js` و`shell.js`.
- Clean Architecture، فصل 22 وDependency Rule، صفحة PDF 205. DDIA، Transactions صفحة PDF 243 وFault Tolerance صفحة 498. تنعكس الأدلة في منافذ التطبيق وحدود المعاملة والـlease.
- مرجع الهوية `reference-ui.html/index.html` وجرد `_references/ui-screenshots/`. المطابقة البصرية بسيناريو متصفح جزء من التنفيذ.
- [Meta Business Messaging](https://developers.facebook.com/documentation/business-messaging/) و[TikTok API for Business](https://business-api.tiktok.com/gateway/docs/index?doc_id=1803655037415489). ثبّت إصدارات المزود والعقود والحدود في بيئة الاختبار المصرح بها.
