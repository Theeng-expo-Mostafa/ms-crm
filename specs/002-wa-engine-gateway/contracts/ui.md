# عقد الواجهة

استعمل `reference-ui.html/index.html` والهيكل والألوان من `src/web/styles/` والروابط القائمة. العربية RTL افتراضياً والإنجليزية LTR عبر `ms_crm_locale`. استخدم عناوين مترجمة، وaria-current وstatus وأوضاع تحميل/فراغ/فشل/تعذر. اختبر التنقل باللوحة والتركيز وإعادة العرض مع reduced motion. تُعرض بيانات المزود بنص مهروب.

| الوجهة | العربية / English | الملف | النتيجة |
| --- | --- | --- | --- |
| /whatsapp/dashboard | لوحة التحكم وتحليلات الرسائل / Dashboard | `src/web/modules/wa-dashboard.js` | فلاتر وبطاقات وبيانات زمنية وبديل جدولي |
| /whatsapp/sessions | الجلسات / Sessions | `src/web/modules/wa-sessions.js` | قائمة وحالة وتعديل واتصال وفصل واقتران محدود، مع تسجيل إقرار OWNER قبل تفعيل الجلسة |
| /whatsapp/chats | المحادثات / Chats | `src/web/modules/wa-chats.js` | قائمة وصفحات ومحادثة وسياسة المزود |
| /whatsapp/number-checker | فاحص الأرقام / Number Checker | `src/web/modules/wa-number-checker.js` | E.164 فردي ونتيجة أو سبب عدم الدعم |
| /whatsapp/webhooks | الويب هوك / Webhooks | `src/web/modules/wa-webhooks.js` | تهيئة وتوقيع وعرض محاولات وإعادة مصرح بها |
| /whatsapp/templates | القوالب / Templates | `src/web/modules/wa-templates.js` | فلترة اللغة والحالة وإدارة OWNER |
| /whatsapp/api-keys | مفاتيح API / API Keys | `src/web/modules/wa-api-keys.js` | إصدار وإلغاء ونطاق وعرض السر مرة |
| /whatsapp/message-test | اختبار الرسائل / Message Tester | `src/web/modules/wa-message-test.js` | معاينة القرار والإرسال الصريح المصرح |
| /whatsapp/infrastructure | البنية التحتية / Infrastructure | `src/web/modules/wa-infrastructure.js` | صحة وتراكم الطابور وحالة الموصلين |
| /whatsapp/add-ons | الإضافات / Add-ons | `src/web/modules/wa-add-ons.js` | قدرات وكتالوج داخلي وإعدادات أتمتة منقحة |
| /whatsapp/audit-logs | السجلات / Audit Logs | `src/web/modules/wa-audit-logs.js` | فلاتر زمنية وصفحات ونتيجة تشغيل |

في Inbox يعرض WhatsApp Cloud انتهاء النافذة ويعرض قالباً معتمداً عند القدرة. يعرض Baileys حالة الاتصال والأهلية. حافظ على المحادثة المنتقاة عند إبطال البيانات أو إعادة الاتصال. لا تحفظ QR أو رمز الإقران أو المفتاح في URL أو التخزين المحلي.
