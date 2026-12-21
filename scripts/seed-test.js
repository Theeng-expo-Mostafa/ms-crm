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
      }

      await tx.unsafe("SET session_replication_role = 'origin';");
    });

    console.log("====================================================");
    console.log(" Seed completed successfully for two isolated tenants:");
    console.log(" Tenant 1: slug=acme-corp | email=alice@acme.com | pass=Password123!");
    console.log(" Tenant 2: slug=wayne-enterprises | email=bruce@wayne.com | pass=Password123!");
    console.log("====================================================");
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((err) => {
  console.error("[seed] Seed failed:", err);
  process.exit(1);
});
