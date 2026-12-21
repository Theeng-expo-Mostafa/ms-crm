# نموذج البيانات — ترحيلات إضافية فوق Spec 001

الأساس `007_wa_sessions.sql` و`008_wa_webhooks.sql` و`009_wa_admin.sql` و`004_configuration.sql` من الوسم. لا يضاف جدول. لا تعديل لملفات 000–011 أو سجل checksums. المعرفات UUID، التواريخ timestamptz، والكتابات المؤهلة باسم schema. الترحيلات في `src/infrastructure/db/migrations/`.

| الجدول القائم | قاعدة الاستخدام والتوسعة المقترحة |
| --- | --- |
| wa_engine.wa_sessions | 012 يضيف `generation bigint default 0`، `restore_allowed boolean default false`، `updated_at timestamptz`، `sync_cursor text` غير سري. التحديث تحت (org,id,generation). يبقى proxy_envelope مشفراً بمفتاح AAD للسجل. |
| wa_engine.wa_auth_state | المفتاح (org,session,state_key). اكتب دفعة مفاتيح عبر upsert واحد في معاملة تتحقق من جيل الجلسة؛ اختبر auth blobs ذوات الأنواع الثنائية. احذف مفاتيح منتهية بتفويض الفصل الدائم فقط. |
| wa_engine.wa_api_keys | SHA-256 لقيمة عشوائية 32 بايت. استخدم المفاتيح المركبة الحالية لمطابقة الجلسة. 014 يضيف `permissions text[]` بقيم read/send و`expires_at` nullable مع رفض المفتاح المنتهي. المفتاح يظهر مرة عند الإصدار. |
| wa_engine.wa_webhooks | secret_envelope في signing_secret كما هو. 014 يضيف `event_types text[]` من قائمة مورد ثابتة. وجهة HTTPS قبل التفعيل. |
| wa_engine.wa_webhook_deliveries | ثابت (org,webhook,event_id,attempt). 014 يضيف `failure_code varchar(64)` من قاموس منقح. محاولات العرض بترتيب attempted_at,id. لا يقرأ العميل حمولة مزود أو سر. |
| wa_engine.wa_templates | 014 يضيف `provider_ref text` و`provider_state varchar(16)` اختياريين؛ حالة approved تتحقق بإثبات من المزود ومرتبطة باعتماد الحساب. تعديل النص يطلب إعادة التأكيد. |
| wa_engine.wa_automation_rules | definition JSONB بإصدار ومشغلات/شروط مسموحة ومرجع قالب في نفس المنظمة، متحقق منه في نفس المعاملة. لا نصوص تنفيذية. مفتاح تشغيل ثابت لكل (rule,event). |
| wa_engine.wa_audit_logs | حدث وفاعل وهدف ونتيجة منقحة. 014 يضيف قيد append-only على دور التشغيل وtrigger رفض تعديل/حذف/truncate. |
| wa_engine.wa_message_stats | bucket UTC ساعة حسب (org,session,bucket,direction,type)، قطرة عد واحدة لكل انتقال معتمد. إحصاء الحسابات الرسمية من رسائل CRM المقيدة بالحساب لأن session_id في الجدول إلزامي. |
| crm.channel_credentials | 012 يضيف `external_account_ref text` و`route_id uuid` لربط الحساب بالمنظمة دون تسريب سر. تفرد جزئي (channel,external_account_ref) و(route_id) عند وجودها. يبقى قيد (org,channel) وحيداً لكل منظمة وقناة رسمية. |
| crm.conversations | 013 يضيف `wa_session_id uuid` و`channel_credential_id uuid` nullable مع مراعاة قناة المحادثة وFKs مركبة (org,id). check يمنع اجتماعهما، ويظل legacy كلاهما NULL. |
| crm.messages / crm.inbound_buffer | reuse قيود (org,channel,external id)، وقيد (org,message) للبافر. 013 يضيف `provider_occurred_at timestamptz` nullable لآخر inbound موثوق. احتفظ بالـid الخام في metadata موثوقة في العمود الإضافي `provider_message_ref text`، واشتق external id محدود الطول بـ SHA-256 لإطار [version,account,messageId]. |
| crm.dispatch_outbox | reuse payload object وحالات lease. سجّل استقبال مزود دائم من النوع gateway.ingress إذا لم تكمل إسقاط الدفعة عند الطلب، وقيد تفرد (org,event_key) داخل المعاملة. أنواع مستقلة لإرسال، تسليم webhook وأتمتة. احتفظ بنتيجة `unconfirmed` حتى المصالحة، وأوقف الاسترداد الآلي للعمل الخارجي الغامض. |

## الترحيل والتحقق

- `012_wa_session_accounts.sql` حالة الجيل وربط الحساب. فهرس جزئي للاستعادة على (org,id) WHERE restore_allowed. سجل legacy بقيم افتراضية آمنة.
- `013_wa_crm_bridge.sql` ربط المحادثة بالمصدر وحقول التوقيت والهوية. فك التعارضات كتقرير قراءة قبل backfill. فهارس جزئية (org,wa_session_id,last_message_at,id) و(org,channel_credential_id,last_message_at,id)، وتغطية نافذة الإرسال على (org,conversation_id,provider_occurred_at DESC) WHERE direction='inbound' AND provider_occurred_at IS NOT NULL.
- `014_wa_delivery_admin.sql` قيود الإدارة وفهارس التسليم (org,webhook_id,attempted_at DESC,id)، سجل التدقيق (org,occurred_at DESC,id) مع INCLUDE (event_type,session_id)، حقول محاولات البعث وإثبات schema للصلاحيات. فهرس outbox جزئي لأنواع gateway على (state,available_at,id)، وفهرس claimed deadlines للأنواع ذات الاسترداد. استخدم explain على بيانات ممثلة.
- لا يُسمح بـ `SKIP LOCKED` كبديل لقيود التفرد. يكون حساب stats وتسجيل موعد الإرسال وinbox mutation ضمن المعاملة المصدّرة. اقرأ leases بالوقت من PostgreSQL. سجّل عدد الجداول 37 ونتيجة rerun والفشل الذري.

### مفاتيح العمل والإضافات

- يضيف 013 عمود `provider_chat_ref text` للمحادثة وقيدي تفرد جزئي (org,wa_session_id,provider_chat_ref) و(org,channel_credential_id,provider_chat_ref). لا تدمج محادثتين من حسابين يشتركان في رقم الطرف. التهيئة الصريحة لمحاثات legacy تسجل مصدر الربط، والربط الملتبس يحتاج تسوية قبل اعتماد التشغيل.
- يضيف 014 حقول `addon_settings jsonb default '{}'` إلى `crm.organizations` للإعدادات المسموحة غير السرية المتعلقة بالكتالوج الداخلي و`provider_credential_id uuid` للقالب الرسمي مع FK مركب إلى سجل الاعتماد، وتحديث تاريخ اعتماد من المزود. لا تُعد حالة الاعتماد قيمة قابلة للتعيين من العميل.
- مفاتيح العمل namespace منفصل لكل نوع. للاستقبال digest لإطار (provider,account,eventId)، وللإرسال digest لإطار (principal,chat,Idempotency-Key) مع hash لحمولة الطلب، وللتسليم digest لإطار (webhook,eventId). يُفصل تشخيص تكرار حدث عن إعادة محاولة I/O.
- يجب أن يحمي العامل القديم صفوف Gateway من حجز عابر لأنواع العمل إذا أصبح نشطاً. في 002 استعمل دوال claim جديدة مقيدة بدقة بالأنواع، وقيّد عامل 001 القائم بنطاقه عند تركيبه مستقبلاً. اختبار regression يثبت عدم استهلاك أي عامل لأحداث النوع الآخر.

### Baileys risk acknowledgement

يضيف `012_wa_session_accounts.sql` الحقل `wa_engine.wa_sessions.risk_acknowledged boolean NOT NULL DEFAULT false`. يكون true بعد إقرار `OWNER` صراحة عند التفعيل. تحفظ المعاملة نفسها سجل `wa_audit_logs` بالمنظمة والجلسة وهوية الفاعل والتوقيت. تبقى جلسات legacy غير مقرّ بها افتراضياً. الاستعادة تتطلب `restore_allowed` والإقرار وإعدادات الجلسة المعتمدة. يبقى `proxy_envelope` مقيداً بالتشفير الموجود لكل سجل.
