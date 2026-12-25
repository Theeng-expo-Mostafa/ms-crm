# Quickstart & Verification Guide — Spec 003

## 1. التحقق من سلامة المراجع واللقطات (Gitignored)
```bash
ls -la _references/
ls -lh _references/ui-screenshots/
git status --ignored --short | grep -E "^!! (_references/|graphify-out/|\.env)"
```
المتوقع:
- وجود المجلدات: `vocero-crm` (`v2.18.0`), `openwa` (`v0.41.5`), `cognee` (`v1.6.19`), `ui-screenshots`.
- وجود 5 لقطات موثقة: `vocero-inbox.png`, `vocero-agent-lab.png`, `cognee-dashboard.png`, `cognee-canvas-mindmap.png`, `openwa-login.png`.
- عدم ظهور أي ملف من `_references/` أو `graphify-out/` أو `.env` ضمن الملفات المتتبعة في `git status --short`.

## 2. التحقق من عدم بقاء أي خادم مرجعي مؤقت يعمل
```bash
ss -tlnp | grep -E ":(2785|3100|3200|8000|5432)\b"
docker exec ms_crm_dev_pg pg_isready -U postgres
```
المتوقع: فقط المنفذ `127.0.0.1:5432` يعمل (`accepting connections`).

## 3. التحقق من عدم وجود أي تراجع في `MS - CRM` (81/81 اختباراً + < 80 MB RSS)
```bash
npm run check
npm run test:unit
npm run test:db
npm run test:wa-db
npm run test:http
npm run test:wa-http
npm run verify:quickstart
```

## 4. التحقق من Graphify وبيئة التطوير
```bash
~/.local/bin/graphify update .
bash /home/antigravity/env-setup.sh
```

## 5. الانتقال للتنفيذ
الخطوة التالية بعد مراجعة Spec 003 ودمجه/اعتماده:
- فتح فرع جديد `agent/spec-004-memory-graphrag` وتنفيذ **Spec 004** (الترحيلين `016`–`017` + `MemoryVectorPort` + الشاشات الـ 7 ومحرك HTML5 Canvas 2D Mindmap).
