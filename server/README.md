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

تستمع الخدمة حصراً على `127.0.0.1` وتتطلب Bearer token. نقطة `/system/diagnostics` تستخدم استعلامات PowerShell ثابتة للقراءة فقط، ولا تقبل أوامر PowerShell من المستخدم.

## Browser Relay

إذا كانت واجهة الويب على نطاق مختلف عن خادم API، أضف أصل الواجهة حرفياً إلى `FORGE_ALLOWED_ORIGINS` في بيئة الخادم المُدار. الطلبات من Origin غير مدرج تُرفض افتراضياً. يتطلب هذا الـ Relay عملية Node.js مستمرة واحدة؛ لا تستخدمه على Serverless أو عدة نسخ مستقلة دون طابور مشترك.

تدفق الطلب:
1. الواجهة تنشئ جلسة Relay مع الخادم المُدار.
2. المتصفح يستطلع `GET /api/desktop/next` لهذه الجلسة.
3. عند وجود مهمة، ينفذ المتصفح طلب API محلياً إلى Desktop Agent.
4. يعيد المتصفح النتيجة إلى `POST /api/desktop/result`.
5. ينتظر الوكيل النتيجة ثم يكمل دورة النموذج.

أدوات النموذج:
- `desktop_system_diagnostics` (Windows 10/11 read-only hardware and OS inventory)
- `desktop_list_files`
- `desktop_read_file`
- `desktop_write_file`
- `desktop_run_task`

المهام التنفيذية مقيدة بـ `build`, `test`, `lint` وتتطلب تأكيداً صريحاً من المستخدم. كل عملية كتابة ملف تتطلب أيضاً تأكيداً ظاهراً في المتصفح. جلسة Relay محمية برمز مؤقت مستقل، ويجب عدم مشاركة بياناتها. لا يوجد Shell عام.

## متطلبات النشر

يحتاج Browser Relay إلى عملية Node.js مستمرة تحتفظ بخرائط الجلسات والمهام. لا يعمل الطابور داخل الذاكرة بشكل موثوق في بيئات Serverless أو عند توزيع الطلبات على نسخ مستقلة؛ عندها يلزم Redis أو مخزن/طابور مشترك.

## حدود الأمان

لا توجد صلاحيات مرتفعة، ولا حذف أو إعادة تسمية. خدمة Desktop Agent محلية فقط، والرمز السري لا يرسل إلى الخادم المُدار؛ يستخدمه المتصفح حصراً عند الاتصال بـ localhost. احتفظ به محلياً ولا تضعه في GitHub.

## اقتران الهاتف والكمبيوتر

المسارات الحالية:
- `POST /api/device/pair/start`: يبدأ الكمبيوتر طلب اقتران ويستلم رمزاً قصير العمر وسراً خاصاً للاستطلاع.
- `POST /api/device/pair/claim`: الهاتف يرسل رمز الاقتران ويستلم رمز وصول خاصاً بدور الهاتف.
- `GET /api/device/pair/status`: الكمبيوتر يستطلع باستخدام سر الاقتران في ترويسة Bearer ويستلم رمزاً منفصلاً بدور الكمبيوتر مرة واحدة.
- `GET /api/device/status`: يتحقق من رمز الجهاز.
- `POST /api/device/revoke`: يلغي الجهاز ورموز الوصول المرتبطة به.

رمز الهاتف ورمز الكمبيوتر مختلفان ولا يُعاد إظهار الرمز السري بعد تسليمه. إلغاء أي رمز صالح يلغي الاقتران كله.

**قيود مهمة قبل الاستخدام الإنتاجي:** استخدم `FORGE_PAIRING_ENCRYPTION_KEY` لتفعيل مخزن SQLite الدائم في الإنتاج؛ بدونه يعطّل الخادم اقتران الأجهزة الإنتاجي. يستقبل Windows Companion اتصالاً صادراً عبر `wss://<host>/ws/control` (أو المسار الموجود في `FORGE_CONTROL_PATH`) باستخدام رمز الكمبيوتر في Bearer token. تُرفض رموز الهاتف والرسائل الثنائية والرسائل القديمة أو المعاد إرسالها. لا تزال طبقة الهاتف التي ترسل أوامر إلى هذا الـHub بحاجة إلى إكمالها قبل اعتبار التحكم البعيد end-to-end.

تشغيل اختبارات الاقتران:

```bash
node --test server/control-channel.test.js server/device-pairing.test.js
```


## توصيل مزوّد ذكاء اصطناعي حقيقي

الخادم يدعم واجهة OpenAI-compatible مع استدعاء الأدوات (tool calling). مثال إعداد DeepSeek:

1. انسخ `server/.env.example` إلى ملف `.env` في جذر المستودع بجانب `docker-compose.yml`.
2. ضع مفتاح المزود في `FORGE_LLM_API_KEY` داخل `.env` فقط.
3. اترك `FORGE_LLM_BASE_URL=https://api.deepseek.com` واضبط `FORGE_DEFAULT_MODEL` على اسم نموذج متاح في حساب المزود ويدعم tool calling.
4. شغّل الخادم عبر Docker Compose بعد تثبيت Docker.
5. في واجهة GitHub Pages، أدخل عنوان HTTPS العام لخادم Forge API. يجب أن يسمح الخادم بأصل `https://mhamedshasho.github.io` عبر `FORGE_ALLOWED_ORIGINS`.

يمكن استبدال DeepSeek بأي مزود OpenAI-compatible بتغيير `FORGE_LLM_BASE_URL` ومفتاحه واسم النموذج. يجب أن يدعم المزود endpoint `/v1/chat/completions` وحقول `tools` و`tool_calls` حتى تعمل أدوات قراءة وكتابة وفحص ملفات المستودع.

**الأمان:** لا تضع المفتاح في HTML أو JavaScript أو GitHub Secrets المضمّنة في ملفات الواجهة. خزّنه كمتغير بيئة خاص على الخادم. ملف `.env` محلي ولا يُرفع إلى GitHub. مفتاح API قد يستهلك رصيداً مدفوعاً وفق تسعير المزود؛ لا توجد حصة مجانية أو استخدام غير محدود مضمون.

**الوصول إلى المستودع:** عند تشغيل هذا الخادم من نسخة Forge المستنسخة، أدوات `inspect_workspace`, `read_file`, `read_files`, `search_files`, `write_file`, و`check_workspace` تعمل ضمن مجلد نسخة المستودع الموجودة على الخادم. التعديلات تبقى في تلك النسخة؛ لا يتم دفعها تلقائياً إلى GitHub. استخدم Git لمراجعتها ورفعها بشكل منفصل.
