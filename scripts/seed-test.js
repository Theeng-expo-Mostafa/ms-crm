// scripts/seed-test.js
// Gated two-tenant test seeds for MS - CRM (acme-corp and wayne-enterprises)
// Clean Architecture & DDIA:
// - Refuses production environments unconditionally
// - Seeds two isolated tenants with users, pipeline stages, leads, contacts, conversations, and bookings
// - Safe idempotency via upsert or controlled replication reset

import { loadConfig } from "../src/infrastructure/config.js";
import { createClient } from "../src/infrastructure/db/client.js";
import { hashPassword } from "../src/infrastructure/crypto/passwords.js";

async function main() {
  const config = loadConfig();

  if (!config.isTest) {
    console.error("[seed] CRITICAL: Set MS_CRM_ENV=test to seed the isolated test database.");
    process.exit(1);
  }

  const sql = createClient(config.databaseUrl);

  try {
    const passwordHash = await hashPassword("Password123!");

    // Tenants definition
    const tenants = [
      {
        id: "11111111-1111-1111-1111-111111111111",
        slug: "acme-corp",
        name: "Acme Corporation",
        user: {
          id: "11111111-0000-0000-0000-000000000001",
          email: "alice@acme.com",
          displayName: "Alice Smith"
        },
        contact: {
          id: "11111111-2222-2222-2222-000000000001",
          displayName: "John Doe",
          phone: "+201001234567",
          email: "john@example.com"
        },
        stages: [
          { id: "11111111-3333-3333-3333-000000000001", name: "جديد (New)", position: 0 },
          { id: "11111111-3333-3333-3333-000000000002", name: "تواصل أولي (Contacted)", position: 1 },
          { id: "11111111-3333-3333-3333-000000000003", name: "مؤهل (Qualified)", position: 2 },
          { id: "11111111-3333-3333-3333-000000000004", name: "عرض أسعار (Proposal)", position: 3 },
          { id: "11111111-3333-3333-3333-000000000005", name: "مغلق ناجح (Closed Won)", position: 4 }
        ],
        lead: {
          id: "11111111-4444-4444-4444-000000000001",
          title: "توريد خوادم سحابية"
        },
        conversation: {
          id: "11111111-5555-5555-5555-000000000001"
        },
        booking: {
          id: "11111111-6666-6666-6666-000000000001",
          title: "جلسة استشارة فنية"
        }
      },
      {
        id: "22222222-2222-2222-2222-222222222222",
        slug: "wayne-enterprises",
        name: "Wayne Enterprises",
        user: {
          id: "22222222-0000-0000-0000-000000000001",
          email: "bruce@wayne.com",
          displayName: "Bruce Wayne"
        },
        contact: {
          id: "22222222-2222-2222-2222-000000000001",
          displayName: "Lucius Fox",
          phone: "+201009876543",
          email: "lucius@wayne.com"
        },
        stages: [
          { id: "22222222-3333-3333-3333-000000000001", name: "Inquiry", position: 0 },
          { id: "22222222-3333-3333-3333-000000000002", name: "Evaluation", position: 1 },
          { id: "22222222-3333-3333-3333-000000000003", name: "Approved", position: 2 }
        ],
        lead: {
          id: "22222222-4444-4444-4444-000000000001",
          title: "Batmobile R&D Project"
        },
        conversation: {
          id: "22222222-5555-5555-5555-000000000001"
        },
        booking: {
          id: "22222222-6666-6666-6666-000000000001",
          title: "Quarterly Board Review"
        }
      }
    ];

    await sql.begin(async (tx) => {
      // Allow bypass of append-only triggers for idempotent test resets
      await tx.unsafe("SET session_replication_role = 'replica';");

      for (const t of tenants) {
        // 1. Organization
        await tx`
          INSERT INTO crm.organizations (id, slug, name)
          VALUES (${t.id}, ${t.slug}, ${t.name})
          ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, slug = EXCLUDED.slug;
        `;

        // 2. User
        await tx`
          INSERT INTO crm.users (id, email, password_verifier, display_name)
          VALUES (${t.user.id}, ${t.user.email}, ${passwordHash}, ${t.user.displayName})
          ON CONFLICT (id) DO UPDATE SET password_verifier = EXCLUDED.password_verifier, display_name = EXCLUDED.display_name;
        `;

        // 3. Member
        await tx`
          INSERT INTO crm.members (organization_id, user_id, role)
          VALUES (${t.id}, ${t.user.id}, 'OWNER')
          ON CONFLICT (organization_id, user_id) DO NOTHING;
        `;

        // 4. Contact
        await tx`
          INSERT INTO crm.contacts (id, organization_id, display_name, phone, email)
          VALUES (${t.contact.id}, ${t.id}, ${t.contact.displayName}, ${t.contact.phone}, ${t.contact.email})
          ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name;
        `;

        // 5. Pipeline Stages
        for (const st of t.stages) {
          await tx`
            INSERT INTO crm.pipeline_stages (id, organization_id, name, position)
            VALUES (${st.id}, ${t.id}, ${st.name}, ${st.position})
            ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, position = EXCLUDED.position;
          `;
        }

        // 6. Lead & Initial stage event
        await tx`
          INSERT INTO crm.leads (id, organization_id, contact_id, stage_id, title)
          VALUES (${t.lead.id}, ${t.id}, ${t.contact.id}, ${t.stages[0].id}, ${t.lead.title})
          ON CONFLICT (id) DO UPDATE SET stage_id = EXCLUDED.stage_id;
        `;

        await tx`
          INSERT INTO crm.lead_stage_events (organization_id, lead_id, from_stage_id, to_stage_id, actor_user_id)
          VALUES (${t.id}, ${t.lead.id}, NULL, ${t.stages[0].id}, ${t.user.id})
          ON CONFLICT DO NOTHING;
        `;

        // 7. Conversation
        await tx`
          INSERT INTO crm.conversations (id, organization_id, contact_id, channel, status, last_message_at)
          VALUES (${t.conversation.id}, ${t.id}, ${t.contact.id}, 'whatsapp', 'open', NOW())
          ON CONFLICT (id) DO UPDATE SET status = 'open', last_message_at = NOW();
        `;

        // 8. Messages
        await tx`
          INSERT INTO crm.messages (id, organization_id, conversation_id, channel, direction, body, status, external_message_id)
          VALUES
            (gen_random_uuid(), ${t.id}, ${t.conversation.id}, 'whatsapp', 'inbound', 'مرحباً، أود الاستفسار عن باقات الخوادم', 'read', ${'ext_in_' + t.slug}),
            (gen_random_uuid(), ${t.id}, ${t.conversation.id}, 'whatsapp', 'outbound', 'أهلاً بك! تم استلام طلبك وجارٍ إعداد العرض.', 'delivered', ${'ext_out_' + t.slug})
          ON CONFLICT DO NOTHING;
        `;

        // 9. Booking
        const tomorrow = new Date(Date.now() + 24 * 3600 * 1000);
        const tomorrowEnd = new Date(tomorrow.getTime() + 3600 * 1000);
        await tx`
          INSERT INTO crm.bookings (id, organization_id, contact_id, title, starts_at, ends_at, status)
          VALUES (${t.booking.id}, ${t.id}, ${t.contact.id}, ${t.booking.title}, ${tomorrow}, ${tomorrowEnd}, 'scheduled')
          ON CONFLICT (id) DO UPDATE SET status = 'scheduled';
        `;

        // 10. Spec 004 Memory & GraphRAG realistic bilingual seeds (idempotent via deterministic UUIDs)
        const pfx = t.id.slice(0, 8);
        const ds1Id = `${pfx}-7777-1111-1111-000000000001`;
        const ds2Id = `${pfx}-7777-1111-1111-000000000002`;
        const doc1Id = `${pfx}-7777-2222-1111-000000000001`;
        const doc2Id = `${pfx}-7777-2222-1111-000000000002`;
        const ch1Id = `${pfx}-7777-3333-1111-000000000001`;
        const ch2Id = `${pfx}-7777-3333-1111-000000000002`;
        const ch3Id = `${pfx}-7777-3333-1111-000000000003`;
        const run1Id = `${pfx}-7777-4444-1111-000000000001`;
        const run2Id = `${pfx}-7777-4444-1111-000000000002`;

        await tx`
          INSERT INTO memory.datasets (id, organization_id, name, description, processing_status, updated_at)
          VALUES
            (${ds1Id}, ${t.id}, ${t.slug === "acme-corp" ? "سياسات المبيعات والدعم (Sales KB)" : "R&D Engineering Handbook"}, ${t.slug === "acme-corp" ? "قاعدة معرفة ثنائية اللغة لباقات الخوادم وواتساب وSLA" : "Core technical specifications and security playbooks"}, 'ready', NOW()),
            (${ds2Id}, ${t.id}, ${t.slug === "acme-corp" ? "دليل المنتجات والأسعار (Catalog)" : "Vendor Operations"}, ${t.slug === "acme-corp" ? "تفاصيل التسعير وعروض الشركات والضمان" : "Supplier SLAs and procurement policies"}, 'ready', NOW() - interval '2 hours')
          ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description, processing_status = 'ready';
        `;

        await tx`
          INSERT INTO memory.documents (id, organization_id, dataset_id, title, source_ref, mime_type, token_count, status)
          VALUES
            (${doc1Id}, ${t.id}, ${ds1Id}, ${t.slug === "acme-corp" ? "سياسة الاسترجاع وSLA" : "Enterprise SLA Spec"}, 'seed:sla-policy', 'text/markdown', 140, 'ready'),
            (${doc2Id}, ${t.id}, ${ds2Id}, ${t.slug === "acme-corp" ? "باقات الخوادم السحابية 2026" : "Cloud Pricing Matrix"}, 'seed:cloud-pricing', 'text/markdown', 110, 'ready')
          ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, status = 'ready';
        `;

        await tx`
          INSERT INTO memory.document_chunks (id, organization_id, dataset_id, document_id, ordinal, body, token_count, embedding_version)
          VALUES
            (${ch1Id}, ${t.id}, ${ds1Id}, ${doc1Id}, 0, ${t.slug === "acme-corp" ? "سياسة الاسترجاع لباقة الأعمال عبر WhatsApp: استرداد كامل خلال 14 يوماً مع دعم فني SLA 99.9% عبر PostgreSQL ونسخ احتياطي يومي." : "Enterprise SLA guarantees 99.95% uptime with PostgreSQL 18 backups and 24/7 WhatsApp escalation support."}, 68, 'v1'),
            (${ch2Id}, ${t.id}, ${ds1Id}, ${doc1Id}, 1, ${t.slug === "acme-corp" ? "يتم التصعيد الفوري لفريق المبيعات عند طلب العميل عرض سعر مخصص أو ربط API مع أنظمة CRM الداخلية." : "Escalate custom API integration inquiries directly to the Solutions Engineering team within 30 minutes."}, 72, 'v1'),
            (${ch3Id}, ${t.id}, ${ds2Id}, ${doc2Id}, 0, ${t.slug === "acme-corp" ? "باقة الأعمال السحابية تبدأ من 490 دولار شهرياً وتشمل 3 قنوات WhatsApp وذاكرة GraphRAG معزولة لكل منظمة." : "Pro Cloud tier starts at $490/mo including 3 WhatsApp channels and tenant-isolated GraphRAG memory."}, 110, 'v1')
          ON CONFLICT (id) DO UPDATE SET body = EXCLUDED.body, token_count = EXCLUDED.token_count;
        `;

        // Graph nodes (mix of document, chunk, entity, policy, value)
        const nDoc = `${pfx}-7777-5555-1111-000000000001`;
        const nCh1 = `${pfx}-7777-5555-1111-000000000002`;
        const nWa = `${pfx}-7777-5555-1111-000000000003`;
        const nSla = `${pfx}-7777-5555-1111-000000000004`;
        const nPg = `${pfx}-7777-5555-1111-000000000005`;
        const nOrg = `${pfx}-7777-5555-1111-000000000006`;
        const nApi = `${pfx}-7777-5555-1111-000000000007`;
        const nPrice = `${pfx}-7777-5555-1111-000000000008`;

        await tx`
          INSERT INTO memory.graph_nodes (id, organization_id, dataset_id, source_chunk_id, entity_type, label, node_kind, importance, properties)
          VALUES
            (${nDoc}, ${t.id}, ${ds1Id}, NULL, 'Document', ${t.slug === "acme-corp" ? "سياسة الاسترجاع وSLA" : "Enterprise SLA Spec"}, 'document', 0.9, ${tx.json({ documentId: doc1Id })}),
            (${nCh1}, ${t.id}, ${ds1Id}, ${ch1Id}, 'Chunk', 'SLA Chunk #1', 'chunk', 0.45, ${tx.json({ documentId: doc1Id, ordinal: 0 })}),
            (${nWa}, ${t.id}, ${ds1Id}, ${ch1Id}, 'Channel', 'WhatsApp', 'entity', 0.92, '{}'::jsonb),
            (${nSla}, ${t.id}, ${ds1Id}, ${ch1Id}, 'Policy', 'Support Policy', 'entity', 0.88, '{}'::jsonb),
            (${nPg}, ${t.id}, ${ds1Id}, ${ch1Id}, 'System', 'PostgreSQL', 'entity', 0.82, '{}'::jsonb),
            (${nOrg}, ${t.id}, ${ds1Id}, ${ch2Id}, 'Organization', ${t.name}, 'entity', 0.95, '{}'::jsonb),
            (${nApi}, ${t.id}, ${ds1Id}, ${ch2Id}, 'System', 'API Integration', 'entity', 0.78, '{}'::jsonb),
            (${nPrice}, ${t.id}, ${ds2Id}, ${ch3Id}, 'Value', 'Pricing', 'entity', 0.86, '{}'::jsonb)
          ON CONFLICT (id) DO UPDATE SET label = EXCLUDED.label, importance = EXCLUDED.importance;
        `;

        await tx`
          INSERT INTO memory.graph_edges (organization_id, dataset_id, from_node_id, to_node_id, relation_type, edge_class, weight, explanation, provenance_document_id)
          VALUES
            (${t.id}, ${ds1Id}, ${nDoc}, ${nCh1}, 'has_chunk', 'structural', 1.0, 'Contains primary SLA section', ${doc1Id}),
            (${t.id}, ${ds1Id}, ${nCh1}, ${nWa}, 'mentions', 'structural', 0.9, 'Mentions WhatsApp support channel', ${doc1Id}),
            (${t.id}, ${ds1Id}, ${nCh1}, ${nSla}, 'mentions', 'structural', 0.9, 'Defines refund and SLA guarantees', ${doc1Id}),
            (${t.id}, ${ds1Id}, ${nWa}, ${nSla}, 'enforces', 'semantic', 0.88, 'Support SLA applies to WhatsApp responses', ${doc1Id}),
            (${t.id}, ${ds1Id}, ${nSla}, ${nPg}, 'backed_by', 'semantic', 0.82, 'Backup SLA relies on PostgreSQL 18', ${doc1Id}),
            (${t.id}, ${ds1Id}, ${nPg}, ${nApi}, 'exposes', 'semantic', 0.76, 'Data exposed via tenant-scoped API', ${doc1Id}),
            (${t.id}, ${ds1Id}, ${nApi}, ${nOrg}, 'serves', 'semantic', 0.91, 'Owned and operated by tenant organization', ${doc1Id}),
            (${t.id}, ${ds1Id}, ${nOrg}, ${nWa}, 'operates', 'semantic', 0.94, 'Organization operates WhatsApp channel', ${doc1Id})
          ON CONFLICT (organization_id, dataset_id, from_node_id, to_node_id, relation_type) DO NOTHING;
        `;

        // Pipeline runs
        await tx`
          INSERT INTO memory.pipeline_runs (id, organization_id, dataset_id, pipeline_type, status, chunks_processed, nodes_created, edges_created, tokens_used, duration_ms, created_at, completed_at)
          VALUES
            (${run1Id}, ${t.id}, ${ds1Id}, 'cognify', 'completed', 2, 7, 8, 140, 28, NOW() - interval '15 minutes', NOW() - interval '15 minutes' + interval '28 milliseconds'),
            (${run2Id}, ${t.id}, ${ds2Id}, 'memify', 'completed', 1, 1, 0, 110, 14, NOW() - interval '2 hours', NOW() - interval '2 hours' + interval '14 milliseconds')
          ON CONFLICT (id) DO UPDATE SET status = 'completed';
        `;

        // Vector index outbox (2 done, 1 pending so coverage shows 66.7%)
        await tx`
          INSERT INTO memory.vector_index_outbox (id, organization_id, dataset_id, document_id, chunk_id, embedding_version, op, state, attempts, lease_epoch, processed_at)
          VALUES
            (${pfx + "-7777-6666-1111-000000000001"}, ${t.id}, ${ds1Id}, ${doc1Id}, ${ch1Id}, 'v1', 'upsert', 'done', 1, 1, NOW()),
            (${pfx + "-7777-6666-1111-000000000002"}, ${t.id}, ${ds1Id}, ${doc1Id}, ${ch2Id}, 'v1', 'upsert', 'done', 1, 1, NOW()),
            (${pfx + "-7777-6666-1111-000000000003"}, ${t.id}, ${ds2Id}, ${doc2Id}, ${ch3Id}, 'v1', 'upsert', 'pending', 0, 0, NULL)
          ON CONFLICT (id) DO NOTHING;
        `;

        // Pre-computed dataset_graph_metrics
        await tx`
          INSERT INTO memory.dataset_graph_metrics (organization_id, dataset_id, num_documents, num_chunks, num_nodes, num_edges, total_tokens, computed_at)
          VALUES
            (${t.id}, ${ds1Id}, 1, 2, 7, 8, 140, NOW()),
            (${t.id}, ${ds2Id}, 1, 1, 1, 0, 110, NOW())
          ON CONFLICT (organization_id, dataset_id) DO UPDATE SET
            num_documents = EXCLUDED.num_documents,
            num_chunks = EXCLUDED.num_chunks,
            num_nodes = EXCLUDED.num_nodes,
            num_edges = EXCLUDED.num_edges,
            total_tokens = EXCLUDED.total_tokens,
            computed_at = NOW();
        `;

        // Session turns with rich telemetry & traces
        await tx`
          INSERT INTO memory.session_turns (id, organization_id, conversation_id, ordinal, role, body, memory_state, cost, model_name, tokens_in, tokens_out, latency_ms, channel_prefix, trace, created_at)
          VALUES
            (${pfx + "-7777-8888-1111-000000000001"}, ${t.id}, ${t.conversation.id}, 0, 'user', ${t.slug === "acme-corp" ? "ما هي سياسة الاسترجاع لباقة الأعمال؟" : "What is the Enterprise SLA uptime target?"}, 'remember', 0.000120, 'gpt-4o-mini', 280, 0, 95, 'whatsapp', ${tx.json({ stage: "recall", query: "SLA", hits: 2 })}, NOW() - interval '10 minutes'),
            (${pfx + "-7777-8888-1111-000000000002"}, ${t.id}, ${t.conversation.id}, 1, 'assistant', ${t.slug === "acme-corp" ? "باقة الأعمال تشمل استرداداً كاملاً خلال 14 يوماً ودعم SLA بنسبة 99.9%." : "Enterprise SLA provides 99.95% uptime backed by PostgreSQL 18."}, 'saved', 0.000380, 'gpt-4o-mini', 410, 160, 340, 'whatsapp', ${tx.json({ stage: "synthesize", engine: "postgres_fts_graph", citedChunks: [ch1Id], guardVerdict: "passed" })}, NOW() - interval '9 minutes')
          ON CONFLICT (id) DO UPDATE SET trace = EXCLUDED.trace, memory_state = EXCLUDED.memory_state;
        `;

        // Procedural skills
        await tx`
          INSERT INTO memory.skills (id, organization_id, dataset_id, name, body, version, maintainer, tags, declared_tools, is_active, updated_at)
          VALUES
            (${pfx + "-7777-9999-1111-000000000001"}, ${t.id}, ${ds1Id}, ${t.slug === "acme-corp" ? "تأهيل عميل واتساب" : "SLA Escalation Triage"}, ${t.slug === "acme-corp" ? "1. تحقق من الميزانية والقطاع.\n2. ابحث في قاعدة المعرفة عن الباقة المناسبة.\n3. اعرض الموعد المتاح في التقويم." : "1. Check SLA tier.\n2. Recall runbook from GraphRAG.\n3. Route critical incidents to on-call."}, '1.2.0', ${t.user.displayName}, ARRAY['sales', 'whatsapp', 'ar'], ARRAY['memory.search', 'crm.lookup_contact'], true, NOW()),
            (${pfx + "-7777-9999-1111-000000000002"}, ${t.id}, ${ds2Id}, ${t.slug === "acme-corp" ? "إعداد عرض سعر" : "Pricing Quote Guard"}, ${t.slug === "acme-corp" ? "تحقق من السعر المعتمد من PostgreSQL قبل إرسال أي رقم للعميل." : "Always verify unit pricing against the catalog record before sending."}, '1.0.0', ${t.user.displayName}, ARRAY['pricing', 'guard'], ARRAY['memory.search', 'guard.verify_numbers'], true, NOW())
          ON CONFLICT (id) DO UPDATE SET body = EXCLUDED.body, version = EXCLUDED.version, is_active = true;
        `;
      }

      await tx.unsafe("SET session_replication_role = 'origin';");
    });

    console.log("====================================================");
    console.log(" Seed completed successfully for two isolated tenants:");
    console.log(" Tenant 1: slug=acme-corp | email=alice@acme.com | pass=Password123!");
    console.log(" Tenant 2: slug=wayne-enterprises | email=bruce@wayne.com | pass=Password123!");
    console.log(" Memory  : 2 datasets, 2 docs, 3 chunks, 8 graph nodes, 8 edges, 2 runs, 2 turns, 2 skills per tenant");
    console.log("====================================================");
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((err) => {
  console.error("[seed] Seed failed:", err);
  process.exit(1);
});
