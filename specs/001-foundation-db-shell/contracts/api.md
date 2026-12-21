# Hono HTTP and SSE Contracts

All endpoints are same-origin. JSON is UTF-8. Success responses use the fields below. An error uses {"error":{"code":"stable_code"}} with localized copy supplied by the UI. Use Cache-Control: no-store on authenticated data and session responses. Invalid inputs return 400, unauthenticated/expired/revoked sessions 401, valid sessions blocked by CSRF/role/active membership checks 403, and unavailable resources within the tenant scope 404. Conflicting writes return 409, login rate limits 429, and unexpected failures a generic 500. Reject bodies above 16 KiB with 413. Never reflect secrets, internal errors or foreign-tenant existence.

Except login and locale preference, the organization is derived solely from the active server session. Reject a client-supplied organization override. Mutations require a matching configured Origin and JSON content type when they accept a body. Login failures use one generic error. The login throttle uses a bounded, expiring in-process counter keyed by verified client address and normalized account, with generic retry behavior and trusted-proxy configuration if forwarded headers are used. UI sign-in is request/response and live updates use the separate SSE route.

## Routes and data transfer objects

| Route | Request | Response |
| --- | --- | --- |
| POST /api/auth/login | {email, password, organizationSlug}. Normalize email; enforce input lengths with canonical membership and organization model. Reject passwords exceeding 1024 UTF-8 bytes without truncation. | 200 {user:{id,displayName},organization:{id,slug,name},role,expiresAt} and session cookie. 401 for invalid login or membership. |
| GET /api/auth/session | Valid session cookie | 200 same session object as login. |
| POST /api/auth/logout | Same origin, session cookie if present | 204 after revocation and cookie expiry. Idempotent when no valid cookie remains. |
| PUT /api/preferences/locale | {locale:"ar"} or {locale:"en"} | 204 and ms_crm_locale cookie. Also available on the sign-in page. |
| GET /api/inbox/conversations | Optional channel enum, limit, cursor | 200 {items:[Conversation],nextCursor}; most recent first. |
| GET /api/inbox/conversations/:id/messages | Conversation id, limit, cursor | 200 {items:[Message],nextCursor}; newest first, UI renders the visible batch chronologically. |
| PATCH /api/inbox/conversations/:id | {status:"open"} or {status:"closed"} | 200 {conversation:Conversation}; same-state request has no new side effects. Publishes conversation invalidation after commit only on change. |
| GET /api/pipeline/stages | Valid session | 200 {items:[{id,name,position}]}, ordered by position. |
| GET /api/pipeline/stages/:id/leads | Stage id, limit, cursor | 200 {items:[Lead],nextCursor}; most recent first. |
| PATCH /api/pipeline/leads/:id/stage | {stageId} | 200 {lead:Lead}; same-stage request changes nothing. Changed stage appends one history row and one pending outbox row in the transaction. |
| GET /api/contacts | Optional q prefix up to 80 characters, limit, cursor | 200 {items:[Contact],nextCursor}; case-insensitive literal prefix on name, sorted by displayName then id. |
| GET /api/bookings | Required from/to RFC3339 timestamps, limit, cursor | 200 {items:[Booking],nextCursor}; startsAt in [from,to), ordered by startsAt then id. |
| GET /api/results | Required from/to RFC3339 timestamps | 200 {from,to,counts:{inboundMessages,outboundMessages,newLeads,scheduledBookings,confirmedBookings,completedBookings,cancelledBookings}}. Count messages/leads by creation time, bookings by start time and current status. |
| GET /api/events/stream | Same-origin EventSource, valid session cookie | 200 text/event-stream. See the stream protocol below. |

Date ranges are start-inclusive, end-exclusive and limited to 93 days. IDs use UUID format; timestamps are RFC3339 UTC in responses. Counts fit a safe nonnegative JSON integer, or return a generic internal error on overflow. Pagination defaults to 25, accepts integer limit 1–100 and always breaks ties by id. Cursor is an opaque base64url JSON encoding of the sort tuple, route and applied filters. Limit its encoded size to 1024 characters, reject malformed or mismatched cursors, and reapply tenant scope on every query. nextCursor is null at end. Literal contact prefix escapes SQL pattern wildcards and uses a bound value.

- Conversation = {id,contactId,contactName,channel,status,lastMessageAt}.
- Message = {id,conversationId,direction,body,status,createdAt}; body may be null.
- Lead = {id,contactId,stageId,title,createdAt}.
- Contact = {id,displayName,phone,email}; phone and email may be null.
- Booking = {id,contactId,title,startsAt,endsAt,status}.

## Session contract

ms_crm_session contains only a cryptographically random 32-byte base64url token. Persist SHA-256 of the token and an 8-hour absolute expiry. Set HttpOnly, SameSite=Lax, Path=/, no Domain and Secure on HTTPS; allow non-Secure only for explicit development on loopback HTTP. Expire the cookie on logout. Password verifiers carry a per-user salt of at least 16 random bytes and a bounded scrypt parameter profile (N=2^17, r=8, p=1, maxmem=256 MiB, output 32 bytes). Limit in-flight hashing to one job per process to bound transient memory; short bounded queue or 429 on saturation. Use the same verification path with a dummy verifier for absent accounts. Never send the digest, password verifier, or credentials to the UI.

## Stream protocol

- Header Content-Type text/event-stream; no-cache/no-transform; disable proxy buffering in deployment. Keep alive with a comment every 15 seconds; disconnect slow or aborted subscribers and release timers/listeners.
- Subscribe after checking the active session and before sending event ready with data {}. On ready, including reconnect, refetch current state for the visible view. If another invalidation arrives during a fetch, perform a trailing refetch. This covers missed events and dispenses with persistent replay and event IDs.
- Send event crm.changed with data {resource:"conversation"|"pipeline",id}. Send only after commit to subscribers for the same tenant. Revalidate the session and active membership before sending data and at heartbeat. On logout close that session's streams immediately. On lost access close the stream: if the browser attempts reconnect, the HTTP request is denied. No message body or credentials in events.
- After a browser stream error, confirm session status using GET /api/auth/session. End the stream and open the sign-in screen on 401/403. For transient disconnects use native EventSource reconnection.

## Secret storage contract

The encrypted envelope is {v:1,kid,nonce,tag,ciphertext}, with base64url byte fields and an external key map keyed by kid. The current key is a decoded 32-byte value. Encrypt with a new random 96-bit nonce and authenticate a canonical UTF-8 JSON array of [version, keyId, schemaQualifiedTable, field, organizationId, recordId]. Require a 128-bit GCM tag. Set the expected associated data before decryption and release plaintext only after authentication succeeds. Validate version, key ID and lengths. Keep key material out of SQL, logs, startup diagnostics, UI and SSE. Fail startup for invalid key configuration and fail closed for an unknown key, wrong row/tenant context or corrupt envelope. Rotation changes the write key and preserves needed read keys until encrypted records have been rewrapped by a separately authorized operation.

Use this envelope for ai_credentials.secret_envelope, channel_credentials.secret_envelope, wa_auth_state.secret_envelope, optional wa_sessions.proxy_envelope and wa_webhooks.signing_secret. API-key tables store a digest only. Webhook signing and delivery and external message ingestion are later features; integration tests use the real in-process use case without adding a public ingestion endpoint.

