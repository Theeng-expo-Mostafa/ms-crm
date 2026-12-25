# Tasks — Spec 003 (Reference Cloning & Blueprint)

**الحالة:** جميع مهام Spec 003 مكتملة ✅ (تحليل وتصميم وتوثيق فقط — صفر تعديلات في `src/` أو الترحيلات `000`–`015`).

## 1. الحوكمة والدستور
- [x] T001 تحديث `.specify/memory/constitution.md` إلى `v1.1.0` لترسيخ `designing-data-intensive-applications` كمرجع أول لقواعد البيانات و`clean-architecture` كمرجع للحدود، وإتاحة وضع التحليل المعزول المؤقت للمراجع.
- [x] T002 تحديث `.agents/skills/ms-crm-dev-workflow/SKILL.md` و`/home/antigravity/env-setup.sh` بما يتوافق مع الدستور `v1.1.0`.

## 2. الاستحواذ على أحدث المراجع والتحليل الساكن (`REA CLI v7.2.0`)
- [x] T003 تحديث `_references/vocero-crm` إلى `v2.18.0` (`1ec8aa5d`) مع حذف `.git` الداخلية وإبقائها gitignored.
- [x] T004 تحديث `_references/openwa` إلى `v0.41.5` (`1442e1b0`) مع حذف `.git` الداخلية وإبقائها gitignored.
- [x] T005 تحديث `_references/cognee` إلى `v1.6.19` (`8cbd05c`) مع حذف `.git` الداخلية وإبقائها gitignored.
- [x] T006 تشغيل 7 تحليلات `REA CLI v2` (`structure-only --detail summary`) على المراجع الثلاثة بصفر أخطاء تحليل (`parse_failures: 0`) وتوثيق Parent/Summary Evidence IDs وبصمات SHA-256.
- [x] T007 جرد جميع الجداول والكيانات: 46 جدولاً في `vocero-crm v2.18.0`، 24 كيان TypeORM في `OpenWA v0.41.5` (`26 openwa.sqlite` + `7 main.sqlite`)، OpenAPI (`166 paths`, `240 schemas`)، و16 ملف تشغيل لمحرك Canvas 2D في `Cognee v1.6.19`.

## 3. التشغيل المعزول والالتقاط الحي بالمتصفح المدمج
- [x] T008 تجهيز قاعدة بيانات معزولة `vocero_ref_db` وتغذيتها بـ `pnpm seed:demo` (8 جهات، 8 KB، تشغيل Lab واحد) وتوثيق مسارات `/inbox`, `/pipeline`, `/contacts`, `/bookings` (بوابة 404), `/results`, `/settings/whatsapp`, `/lab`, `/agent` وحفظ `vocero-inbox.png` و`vocero-agent-lab.png`.
- [x] T009 تشغيل `OpenWA v0.41.5` على SQLite معزول وحفظ `openwa-login.png` وتوثيق حجب الـ Proxy الرملي (`403`) لـ `POST /api/auth/session` بشفافية كاملة دون أي محاولة تجاوز.
- [x] T010 تشغيل `cognee-frontend v1.6.19` مع خادم Fixture قراءة فقط على `127.0.0.1:8000` (على عنوان IPv4 الصريح `127.0.0.1:3200`) وتوثيق `/dashboard`, `/datasets`, `/sessions`, `/skills`, `/search`, `/api-keys`, `/business`, `/knowledge-graph` وحفظ `cognee-dashboard.png` و`cognee-canvas-mindmap.png`.
- [x] T011 إيقاف جميع خوادم المراجع المؤقتة والتحقق عبر `ss -tlnp` من إغلاق المنافذ `2785`/`3100`/`3200`/`8000` وبقاء `ms_crm_dev_pg` (`5432`) فقط.

## 4. تأليف وثائق `Spec 003`
- [x] T012 إنشاء `specs/003-reference-cloning-analysis/spec.md`.
- [x] T013 إنشاء `specs/003-reference-cloning-analysis/research.md`.
- [x] T014 إنشاء `specs/003-reference-cloning-analysis/data-model.md` (DDIA-Primary).
- [x] T015 إنشاء `specs/003-reference-cloning-analysis/contracts/api.md` و`contracts/ui.md`.
- [x] T016 إنشاء `specs/003-reference-cloning-analysis/plan.md` و`tasks.md` و`quickstart.md` و`checklists/requirements-quality.md`.

## 5. التحديث والتحقق النهائي والرفع كـ Draft PR
- [x] T017 تحديث `PROJECT_MAP.md` بكل الإصدارات والأدلة الجديدة واللقطات الموثقة.
- [x] T018 تشغيل `graphify update .` وتحديث الإحصاءات.
- [x] T019 تشغيل حزمة التحقق الكاملة (`npm run check`, `test:unit`, `test:db`, `test:wa-db`, `test:http`, `test:wa-http`, `verify:quickstart`, `bash /home/antigravity/env-setup.sh`).
- [x] T020 التحقق من نظافة `git status` (صفر تسريب من `_references/` أو `graphify-out/` أو `.env`) والرفع على `agent/spec-003-reference-cloning` مع فتح Draft PR ضد `main`.
