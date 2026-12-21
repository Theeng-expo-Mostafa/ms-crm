# Quickstart — Foundation Acceptance

Run this guide after the implementation tasks. Use a newly initialized Windows-native PostgreSQL 18.6 cluster or a disposable Linux staging cluster. Use a distinct database process/port and keep every legacy database and production instance out of this run.

## Prerequisites

- Node.js 22, npm and PostgreSQL 18.6. Prepare a dedicated database named ms_crm_db and separate migration owner and application roles. On Linux, verify the pinned pg18 image as described in the plan.
- Set MS_CRM_MIGRATION_DATABASE_URL to the disposable owner connection, MS_CRM_DATABASE_URL to its restricted application connection and set MS_CRM_TEST_DATABASE_URL and MS_CRM_TEST_APP_DATABASE_URL to the owner and restricted runtime endpoints of a separate disposable test cluster. The test profile validates its isolated address and database. For Windows use a reserved test cluster port such as 55432. The migration failure and concurrency scenario starts with an empty runner-owned database and never resets a pre-existing one.
- Configure MS_CRM_ORIGIN and an external MS_CRM_ENCRYPTION_KEYS map with MS_CRM_ACTIVE_KEY_ID. Supply secrets through the local environment or secret manager. Use transient fixture credentials from the local test environment, with no secret in repository output.
- Run the commands below from the project root. Set MS_CRM_ENV=test for fixture runs. The fixture command seeds two isolated organizations, separate users, records for each screen and a message eligible for an update. It refuses a non-test profile.

```powershell
npm ci
npm run check
npm run db:migrate
npm run db:migrate
npm run seed:test
npm run test:unit
npm run test:db
npm run test:http
npm run verify:ddia
.\scripts\dev.ps1
```

Check exit status after each command. The second migration run should report zero new migrations. Verify server_version_num 180006 and the 20 crm, 9 wa_engine and 8 memory application tables, including the indexes in [Data Model](data-model.md).

## Evidence to capture

| Scenario | Procedure | Expected result |
| --- | --- | --- |
| References and isolation, SC-001 | Review the accepted reference inventory and confirm the three local roots and absent apps/. | Record owner evidence and bounded disk observations. No cleanup step is required. |
| Migration integrity, SC-002 | Start from a blank test database, run two migrators concurrently, then inject a failure in a disposable copy of a migration before its ledger update. | One runner applies each migration; rerun applies none. The failed transaction leaves neither its DDL nor checksum recorded. |
| DDIA, SC-003 | Run the database suite and EXPLAIN check on representative fixtures. Replay one external message and one competing set of holds, 10 simultaneous calls each. Deliver older ACKs after read. | Single message and active hold, independent rows across tenants/channels, original hold expiry on replay, valid ACK order, no duplicate stage/outbox effect and stale lease cannot close newer work. Capture buffers, scan type, heap fetches and measured covering read latency. |
| Shell and locale, SC-004 | Sign in with test credentials. Traverse five views and all 18 dropdown destinations at widths 375px and 1440px. Use Enter, Space, Tab and Escape. Set English, reload, then switch to Arabic. | Localized views, focus, correct direction, kept selection and correct 11/7 item counts. Empty/error text is consistent. |
| Live updates, SC-005 | Open Inbox in two sessions of tenant A and one of tenant B. Change a conversation status via the UI in tenant A. Disconnect and reconnect the second A session while changing state. Run the in-process ingestion test as well. | Authorized session sees committed change under 2 seconds locally. Tenant B receives no event. Reconnecting session refetches the current view; transaction failure emits no event. |
| Auth and encryption, SC-006 | Run HTTP negatives for absent, cross-tenant, expired and revoked sessions and database/encryption negative tests for modified tag and changed associated data. Revoke membership during a stream. | No foreign-tenant data, no plaintext secrets and no event when authorization is lost. |
| Architecture and measurements | Record the application PID, idle/steady and auth-peak RSS separately, fixture sizes and machine profile. Inspect the source-only Graphify query and PROJECT_MAP.md at implementation checkpoints. | One Node process; approximately 80 MB target evaluated for steady state. Findings and any measured exceptions are recorded. |

The [HTTP contract](contracts/api.md) defines the verification payloads. The [UI contract](contracts/ui.md) defines translations, navigation and layout. No external messaging, production changes or Cognee runtime is needed.

