# REDRO FORGE — Server Components

## Managed Agent Server

`server.js` يشغّل واجهة الوكيل المُدار، حلقة استدعاء أدوات النموذج، وأدوات مساحة المشروع الموجودة على الخادم.

## Desktop Agent

`desktop-agent.js` خدمة محلية اختيارية تعمل على لابتوب المستخدم. شغّلها باستخدام:

```bash
npm run desktop-agent
```

المتغيرات المطلوبة:
- `FORGE_DESKTOP_TOKEN`: رمز عشوائي لا يقل عن 32 محرفاً.
- `FORGE_DESKTOP_WORKSPACE`: مجلد العمل المسموح.
- `FORGE_DESKTOP_PORT`: اختياري، الافتراضي 4317.
- `FORGE_WEB_ORIGIN`: أصل واجهة Forge الدقيق، مطلوب لطلبات المتصفح عبر CORS.

تستمع الخدمة حصراً على `127.0.0.1` وتتطلب Bearer token.

## Browser Relay

تدفق الطلب:
1. الواجهة تنشئ جلسة Relay مع الخادم المُدار.
2. المتصفح يستطلع `GET /api/desktop/next` لهذه الجلسة.
3. عند وجود مهمة، ينفذ المتصفح طلب API محلياً إلى Desktop Agent.
4. يعيد المتصفح النتيجة إلى `POST /api/desktop/result`.
5. ينتظر الوكيل النتيجة ثم يكمل دورة النموذج.

أدوات النموذج:
- `desktop_list_files`
- `desktop_read_file`
- `desktop_write_file`
- `desktop_run_task`

المهام التنفيذية مقيدة بـ `build`, `test`, `lint` وتتطلب تأكيداً صريحاً من المستخدم. لا يوجد Shell عام.

## حدود الأمان

لا توجد صلاحيات مرتفعة، ولا حذف أو إعادة تسمية. خدمة Desktop Agent محلية فقط، والرمز السري لا يرسل إلى الخادم المُدار؛ يستخدمه المتصفح حصراً عند الاتصال بـ localhost. احتفظ به محلياً ولا تضعه في GitHub.
