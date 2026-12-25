# Requirements Quality Checklist — Spec 003

> قائمة مراجعة جودة المتطلبات والوثائق المرجعية (للمراجعة البشرية قبل انطلاق Spec 004).

## أ. دقة الاستنساخ والأدلة
- [ ] هل جميع معرّفات `REA CLI v2` السبعة وبصمات SHA-256 موثقة بدقة ومطابقة للنتائج في `scratch/rea-v2-*-summary.json`؟
- [ ] هل تم التحقق من جميع الجداول الـ 46 في `vocero-crm v2.18.0` والكيانات الـ 24 في `OpenWA v0.41.5` دون إغفال أي جدول؟
- [ ] هل كل ادعاء بصري في `research.md` و`contracts/ui.md` مدعوم بلقطة حقيقية وموثقة من `BROWSER_HOST_FACTS`؟
- [ ] هل تم الإفصاح بوضوح تام عن: (1) استخدام خادم Fixture قراءة فقط لمعاينة واجهة `Cognee v1.6.19`، (2) قيد Proxy الرملي `403` على `OpenWA` بعد شاشة الدخول، (3) تأجيل `n8n-workflows/` إلى Spec 007؟

## ب. امتثال DDIA (المرجع الأساسي لقواعد البيانات)
- [ ] هل جميع الترحيلات القادمة (`016`–`020`) إضافية للأمام فقط ولا تمس `000`–`015`؟
- [ ] هل كل جدول ساخن ومستأجر يفرض فهارس مسبوقة بـ `organization_id` مع Keyset Cursor Pagination بدلاً من `OFFSET` العميق؟
- [ ] هل طوابير العمل تحدد `FOR UPDATE SKIP LOCKED` وتسييج `lease_epoch`؟
- [ ] هل فهرس المتجهات (`@lancedb/lancedb` أو `pgvector`) موثق صراحةً كـ **Derived Index** يتغذى من `memory.vector_index_outbox` لمنع الكتابة المزدوجة (Zero Dual Writes)؟
- [ ] هل تم استبعاد جداول SQLite FTS5 الافتراضية واستبدالها بفهرس PostgreSQL `GIN tsvector('simple', ...)` لدعم العربية والإنجليزية؟

## ج. امتثال Clean Architecture والعزل
- [ ] هل كل المنافذ (Ports) في `contracts/api.md` معرّفة بـ DTOs نقية دون تسريب أطر HTTP أو عملاء قواعد بيانات أو SDKs؟
- [ ] هل بقي مجلد `src/` والترحيلات `000`–`015` دون أي تعديل في Spec 003؟
- [ ] هل جميع المراجع في `_references/` واللقطات في `_references/ui-screenshots/` معزولة كلياً عن Git؟
- [ ] هل تم الحفاظ على هدف ذاكرة الخادم الواحد الخامدة **< 80 MB RSS**؟
