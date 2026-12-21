# عقد API

بادئة الإدارة `/api/wa`. OWNER أو STAFF بعضوية فعالة والـorg من الجلسة. تغييرات الواجهة تتطلب Origin مطابقاً، وJSON حتى 16 KiB. الرد no-store، والخطأ `{error:{code}}`. 400 صيغة، 401 مصادقة، 403 إذن/Origin، 404 غائب أو خارج النطاق، 409 حالة/تعارض idempotency، 413 حجم، 422 قدرة غير مدعومة، 429 معدل و503 عند غياب المزود. القوائم `{items,nextCursor}` وlimit من 1–100 مع cursor مقيد بالمسار والفلاتر.

| الطريقة والمسار | الأقل صلاحية | المدخل ← المخرج |
| --- | --- | --- |
| GET /dashboard | STAFF | from,to,sessionId اختياري ← counts,buckets,asOf |
| GET /sessions | STAFF | status ← id,label,status,updatedAt,capabilities |
| POST /sessions | OWNER | label,proxyRef اختياري ← 201 session |
| PATCH /sessions/:id | OWNER | label أو proxyRef من الإعداد المصرح ← session |
| POST /sessions/:id/connect | OWNER | `method: qr\|pairing` و`risk_acknowledged: true` ← 202 `attemptId,status` بعد تفعيل الجلسة وتسجيل الإقرار والفاعل والتوقيت. نفس العقد في التطوير والإنتاج. 400 لإقرار غائب أو بقيمة غير true، و409 إذا تعذر تطبيق `send_pacing` أو `simulate_typing` أو توجيه البروكسي المشفر المعتمد للجلسة. |
| GET /sessions/:id/pairing | OWNER | attemptId ← تحدّ مؤقت وقيمته وexpiresAt |
| POST /sessions/:id/disconnect | OWNER | mode stop/unlink ← 204 |
| GET /sessions/:id/chats | STAFF | فلاتر ← محادثات منقحة |
| GET /chats/:chatId/policy | STAFF | ← provider,canSendText,canSendTemplate,windowExpiresAt,reasonCode |
| POST /chats/:chatId/messages | STAFF | text أو templateId وIdempotency-Key ← 202 operationId,state |
| POST /number-check | OWNER | sessionId ورقم E.164 واحد مأذون ← registered/unknown/unsupported |
| GET /webhooks | OWNER | sessionId ← id,sessionId,targetHost,eventTypes,active |
| POST /webhooks | OWNER | sessionId,targetUrl,eventTypes ← 201 webhook وسر مرة واحدة |
| PATCH /webhooks/:id | OWNER | active,targetUrl,eventTypes أو rotate ← webhook منقح، السر مرة عند التدوير |
| GET /webhooks/:id/deliveries | OWNER | state ← eventId,attempt,state,httpStatus,attemptedAt,failureCode |
| POST /webhooks/:id/redrive | OWNER | eventId,Idempotency-Key ← 202، للمحاولات النهائية الفاشلة |
| GET /templates | STAFF | locale/providerState ← id,name,locale,body,providerState |
| POST /templates | OWNER | name,locale,body ← 201 |
| PATCH /templates/:id | OWNER | body ← template، وإبطال اعتماد قديم |
| GET /api-keys | OWNER | sessionId ← id,scope,chatRef,permissions,expiresAt,revokedAt |
| POST /api-keys | OWNER | sessionId,scope,chatId عند chat,permissions,expiresAt ← 201 id وtoken مرة |
| DELETE /api-keys/:id | OWNER | ← 204 إلغاء idempotent |
| GET /automations | OWNER | sessionId ← rules |
| POST /automations | OWNER | sessionId,name,typedDefinition ← 201 disabled |
| PATCH /automations/:id | OWNER | typedDefinition/enabled ← rule بعد تحقق الحارس |
| POST /message-test | OWNER | chatId,text/templateId,mode preview/send، Idempotency-Key للإرسال ← policy أو 202 |
| GET /operations/:id | STAFF | نطاق المصدر والدور ← state,reasonCode,updatedAt |
| GET /infrastructure | OWNER | ← health,queueDepth,configuredProviders,dbVersion,lastSampleAt |
| GET /add-ons | OWNER | ← catalogue,capabilities,organization settings |
| PUT /add-ons/:id | OWNER | إعداد مسموح، enabled ← configuration منقحة |
| GET /audit-logs | OWNER | sessionId,eventType,from,to ← actorRef,eventType,targetRef,outcome,occurredAt |

- `GET /hooks/providers/:provider/:routeId` تحدي المزود إن كان مطلوباً، مع تحقق ثابت الزمن من verify token.
- `POST /hooks/providers/:provider/:routeId` bytes محدودة إلى 256 KiB ومعدل محكوم. تحقق من توقيع Meta `X-Hub-Signature-256` قبل JSON وطابق account ID. يستعمل TikTok آلية المنتج الرسمي المثبتة. 200 بعد الإدخال الدائم أو التكرار السليم، و503 لفشل الحفظ.
- `GET|POST /api/wa-integrations/:sessionId/chats/:chatId/messages` Bearer مع digest/expiry/revoke وorg/session/chat/action. GET صفحة رسائل وPOST عقد إرسال مماثل ضمن قدرة المزود.
- SSE يبقى `/api/events/stream` مع `crm.changed` بعد commit؛ اقتران الجلسة عبر استعلام إدارة محدود التردد.
- تسليم الخروج يحوي `X-MSCRM-Event-Id` و`X-MSCRM-Timestamp` و`X-MSCRM-Signature`. يوقع HMAC-SHA256 قيمة timestamp ونقطة وبايتات JSON. معرف ثابت للإعادات، 2xx نجاح، 408/429/5xx وفشل الشبكة قابلة لمحاولة مؤجلة بحد 5 وRetry-After. HTTPS ومضيف وعناوين مسموحة مع تثبيت نتيجة التحقق عند الاتصال ورفض redirects. مهلة 5 ثوانٍ. لا حفظ لنص رد المستلم.
