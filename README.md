# REDRO FORGE

**مساحة عمل عربية لمساعد هندسي شخصي من Redro.**

> Proprietary project — all rights reserved. No license is granted to third parties.

REDRO FORGE يحوّل الطلبات الطبيعية إلى عمل برمجي قابل للتحقق، مع وكيل مُدار وأدوات محكومة ومساحة عمل محلية.

## ما يعمل في المشروع

- واجهة PWA عربية RTL بتصميم Redro.
- وكيل ذكاء اصطناعي حقيقي خلف `POST /api/agent` مع دعم DeepSeek وأي مزود OpenAI-compatible يدعم tool calling؛ مفتاح المزود محفوظ على الخادم فقط.
- بطاقة اتصال داخل الواجهة لضبط عنوان Forge API عبر HTTPS دون إدخال مفتاح المزود في المتصفح.
- أدوات الوكيل تستطيع استعراض وقراءة والبحث وكتابة وفحص ملفات نسخة المستودع الموجودة على الخادم؛ التغييرات لا تُدفع تلقائياً إلى GitHub.
- **Task-aware model routing:** تصنيف الطلب واختيار النموذج مع fallback.
- **AI efficiency foundation:** تخزين مؤقت محلي دقيق للإجابات النصية المباشرة فقط، وميزانيات إخراج مستقلة حسب نوع المهمة، وتتبع اختياري عبر Langfuse. لا تُخزّن نتائج الأدوات أو المهام التي غيّرت الملفات أو بيانات سطح المكتب في الكاش.
- **Local AI memory:** تُحفظ المحادثات والرسائل والمهام ونتائجها في `data/forge-memory.sqlite` على الكمبيوتر، وتبقى بعد إعادة تشغيل الخادم. يمكن للواجهة استعادة نفس المحادثة عبر `conversationId`.
- أدوات لاستعراض الملفات وقراءتها والبحث فيها وإنشائها وتعديلها وفحصها.
- حماية لمسارات مساحة المشروع ومنع تعديل ملف موجود قبل قراءته.
- سجل عمليات يوضح ما نفذه الوكيل فعلياً.
- مشاريع محلية وتصدير واستيراد JSON ونماذج HTML أولية.
- تحويل PDF إلى DOCX أو TXT مع OCR عربي وإنجليزي.
- **REDRO FORGE Desktop Agent:** خدمة Node.js اختيارية على اللابتوب.
- **Browser Relay (الحالي):** جسر يمرر طلبات أدوات الوكيل من الخادم المُدار إلى المتصفح ثم إلى Desktop Agent المحلي؛ يتطلب بقاء متصفح Forge مفتوحاً على الكمبيوتر، لذلك لا يحقق الوصول من خارج المنزل وحده.
- **Windows diagnostics:** فحص قراءة فقط لمعلومات Windows 10/11 والأجهزة من واجهة Forge. عند طلب المساعد للتقرير تظهر موافقة منفصلة قبل إرساله إلى خدمة الذكاء الاصطناعي، مع استبعاد اسم الكمبيوتر وتسميات الأقراص وأسماء محولات الشبكة.
- **Windows Companion local pairing:** تطبيق .NET 8 ظاهر للمستخدم، يعمل بصلاحيات المستخدم العادي. ينشئ مستمع HTTPS محلياً بعنوان RFC1918 IPv4 وشهادة مؤقتة تحمل IP SAN، ويعرض QR يحتوي على البصمة والتحدي قصير العمر.
- **Native Android local pairing:** تطبيق Android أصلي يمسح QR، يثبت بصمة شهادة SHA-256، وينفذ `POST /pair` عبر HTTPS ويحفظ رمز الهاتف محلياً. بث الشاشة والتحكم الكامل غير مفعّلين بعد.
- **Local-first storage:** تخزين SQLite دائم للمحادثات والمهام في الخادم، مع بقاء مخزن Windows المحلي والنسخ الاحتياطية الدورية أساساً لبيانات Companion.

## البنية

- `index.html`, `styles.css`, `app.js`: واجهة PWA.
- `server/server.js`: خادم الوكيل المُدار وحلقة الأدوات ووسيط Desktop Relay.
- `server/conversation-store.js`: مخزن SQLite للمحادثات والرسائل والمهام ونتائجها.
- `server/ai-efficiency.js`: cache دقيق محدود العمر، حدود توكنات الإخراج، وتكامل Langfuse الاختياري.
- `server/desktop-agent.js`: خدمة محلية على جهاز المستخدم.
- `companion/RedroForge.Companion/`: تطبيق Windows Native Companion التأسيسي ومخزن البيانات المحلي.
- `android/`: تطبيق Android أصلي وقارئ QR محلي.
- `.github/workflows/android-client.yml`: بناء APK تلقائياً وحفظه كـ GitHub Actions artifact.
- `docs/DESKTOP-CONTROL-ROADMAP.md`: مراحل التحكم الآمن بسطح المكتب.
- `docs/AI-ORCHESTRATION.md`: تفاصيل تدفق الأدوات وحدود التنفيذ.
- `docs/LOCAL-PAIRING.md`: عقد QR والاقتران المحلي بين Windows وAndroid.

## مبدأ العمل المحلي

الهدف المعتمد هو أن يكون الكمبيوتر هو مصدر البيانات والتنفيذ الأساسي، والهاتف واجهة تحكم ومتابعة. ملفات العمل والمشاريع والمحادثات وسجل المهام والنسخ الاحتياطية يجب أن تحفظ على الكمبيوتر، لا أن تعتمد على browser cache أو التخزين السحابي وحده.

تُحفظ محادثات الوكيل ومهامه في `FORGE_DATA_DIR/forge-memory.sqlite`، أو في مجلد `data` داخل المشروع عند عدم ضبط المتغير. تستخدم الذاكرة SQLite مع WAL وكتابة متزامنة، وتتعامل مع الرسائل بترتيب تسلسلي داخل كل محادثة. لا تُحفظ مفاتيح مزود الذكاء الاصطناعي داخل هذه القاعدة.

أضيفت طبقة تخزين تأسيسية في Companion ضمن %LOCALAPPDATA%\\Redro\\Forge مع كتابة ذرية و20 نسخة احتياطية متداولة. ربط سجل المحادثات المركزي بقاعدة Companion والنسخ والاستعادة المجدولة ما زال مرحلة لاحقة.

CorelDRAW والتطبيقات الإبداعية ستعمل عبر Windows Companion على الكمبيوتر باستخدام واجهات أتمتة موثقة حيث تتوفر. إنشاء الصور محلياً يتطلب نموذجاً محلياً وموارد GPU/RAM مناسبة؛ وإلا سيحتاج إلى استدلال سحابي. تثبيت البرامج وإدارتها سيكون عبر مصادر موثوقة وموقّعة، مع موافقة Windows UAC عند الحاجة. تفعيل البرامج المدفوعة يتم حصراً عبر حساب وترخيص الشركة المصنّعة.

## بناء Windows Companion

تتضمن النسخة الحالية مستمع HTTPS محلياً منفصلاً عن فحص HTTP القديم. يرتبط المستمع بعنوان IPv4 خاص تختاره يدوياً، ويولّد شهادة مؤقتة داخل الذاكرة مع بصمة SHA-256، ويقبل TLS 1.2/1.3 فقط. المسار `/health` يعيد حالة تشخيصية فقط؛ لا ترسل إليه رموزاً أو بيانات اعتماد. لا يوجد حتى الآن QR محلي أو بروتوكول اقتران فعلي.

يتطلب Windows 10 أو Windows 11 و.NET 8 SDK:

```powershell
dotnet build .\\companion\\RedroForge.Companion\\RedroForge.Companion.csproj
```

التطبيق يعمل بمستوى صلاحيات المستخدم الحالي (`asInvoker`) ولا يطلب صلاحيات Administrator. نجح بناء Windows Companion وتشغيل الاختبارات السابقة للمضيف المحلي وخدمات حماية الاقتران عبر [GitHub Actions](https://github.com/mhamedshasho/Redro-Forge/actions/runs/46655688718). أضيفت الآن اختبارات TLS محلية جديدة ويجري التحقق منها في سير العمل الحالي. هذا لا يعني أن الاقتران الآمن أو بث الشاشة أو التحكم أصبح جاهزاً؛ لا تزال نقطة TLS الحالية تشخيصية فقط ولم تُنفّذ اختبارات اتصال فعلية بين Windows وAndroid على شبكة Wi-Fi.

## بناء تطبيق Android

يُبنى التطبيق عبر GitHub Actions من سير العمل [Redro Forge Android Client](https://github.com/mhamedshasho/Redro-Forge/actions/workflows/android-client.yml). بعد نجاح البناء، نزّل artifact باسم `Redro-Forge-Android-debug` من صفحة تشغيل workflow. هذه نسخة Debug للاختبار وليست إصداراً موقعاً للنشر. التطبيق الحالي يفحص QR فقط؛ لا يدّعي أن الاقتران أو التحكم يعملان قبل تنفيذ واختبار نقطة TLS المحلية على Windows.

## توجيه نماذج الذكاء الاصطناعي

يمكن ضبط أسماء النماذج المتوافقة مع OpenAI Chat Completions في بيئة الخادم فقط:

- `FORGE_DEFAULT_MODEL`: النموذج الافتراضي.
- `FORGE_MODEL_CODE`: مهام البرمجة.
- `FORGE_MODEL_REASONING`: التحليل والتخطيط المعقد.
- `FORGE_MODEL_DOCUMENT`: المستندات وPDF والاستخراج.
- `FORGE_MODEL_FAST`: الطلبات البسيطة والسريعة.
- `FORGE_MODEL_FALLBACKS`: أسماء نماذج بديلة مفصولة بفواصل، بالترتيب.

عند فشل النموذج بخطأ قابل لإعادة المحاولة مثل 429 أو 5xx أو انقطاع الشبكة، ينتقل الخادم إلى النموذج التالي مع إعادة نفس سياق الرسائل وأدوات المهمة. إذا لم تُضبط أسماء النماذج، يستمر مزود الخدمة باختيار نموذجه الافتراضي كما كان سابقاً. هذا لا يضمن عملاً غير محدود: يجب أن تكون النماذج البديلة متاحة ومصرحاً بها ولديها حصة.

## كفاءة الذكاء الاصطناعي والتكلفة

- `FORGE_LLM_BASE_URL` يتيح توجيه OpenAI-compatible API إلى LiteLLM Proxy أو بوابة متوافقة أخرى. احتفظ بالمفتاح في أسرار الخادم فقط.
- `FORGE_RESPONSE_CACHE_TTL_MS` يحدد عمر cache الدقيق بالميلي ثانية (الافتراضي 120000، والحد الأعلى 600000). cache الحالي داخل ذاكرة عملية Node واحدة، ويخزن الإجابات النصية المباشرة فقط؛ يتجاوز أسئلة الحالة المتغيرة والرسائل التي تحتوي نتائج أدوات. لا يزال GPTCache semantic adapter غير مدمج.
- `FORGE_MAX_OUTPUT_TOKENS` حد إخراج عام (الافتراضي 1800)، ويمكن ضبط `FORGE_MAX_TOKENS_CODE` و`FORGE_MAX_TOKENS_REASONING` و`FORGE_MAX_TOKENS_DOCUMENT` و`FORGE_MAX_TOKENS_FAST` و`FORGE_MAX_TOKENS_DEFAULT` لكل فئة. يطبق الخادم الحد الأعلى 8192.
- Langfuse اختياري: `LANGFUSE_PUBLIC_KEY` و`LANGFUSE_SECRET_KEY` و`LANGFUSE_BASE_URL`. لا يرسل Forge نص المحادثة أو محتوى الملفات ضمن أحداث التتبع المضافة؛ يرسل اسم فئة المهمة والنموذج والاستهلاك والتأخير وحالة cache فقط.
- LLMLingua وGPTCache semantic وThree-VRM لم يتم دمج تشغيلها الفعلي بعد. LLMLingua يحتاج خدمة ضغط مستضافة ومختبرة؛ GPTCache يحتاج طبقة عزل وخصوصية وتقييم تشابه؛ Three-VRM يحتاج ملف شخصية VRM مرخصاً واختبار أداء على الهاتف. لا تعتبرها ميزات مفعلة حالياً.

## تشغيل الخادم المُدار

يتطلب Node.js 22.13 أو أحدث عند تفعيل مخزن SQLite (`node:sqlite`):

```bash
node server/server.js
```

تحتاج بيئة النشر إلى متغيرات خدمة LLM المُدارة التي توفرها منصة التشغيل، وإلى `FORGE_ALLOWED_ORIGINS` عند استضافة الواجهة على أصل مختلف عن API. مثال: `https://redro-forge.example,https://www.redro-forge.example`. يرفض الخادم افتراضياً كل Origin غير مدرج؛ لا تترك القائمة فارغة إذا كانت الواجهة على نطاق منفصل. لا تضع مفاتيح المزود في المتصفح.

## إعداد Desktop Agent على Windows

1. ثبّت Node.js 20.6 أو أحدث.
2. نزّل المستودع إلى اللابتوب وافتح PowerShell داخل مجلد `server`.
3. نفّذ:

```powershell
npm install
```

4. أنشئ رمزاً عشوائياً طويلاً (32 محرفاً على الأقل) ولا ترفعه إلى GitHub.
5. عيّن الإعدادات في نافذة PowerShell نفسها:

```powershell
$env:FORGE_DESKTOP_PORT="4317"
$env:FORGE_DESKTOP_TOKEN="ضع-رمزاً-عشوائياً-خاصاً-هنا"
$env:FORGE_DESKTOP_WORKSPACE="C:\Users\YourName\Projects\MyProject"
$env:FORGE_WEB_ORIGIN="https://عنوان-موقع-ريدرو"
npm run desktop-agent
```

تبقى النافذة مفتوحة أثناء استخدام الخدمة. الخدمة تستمع حصراً على `127.0.0.1`.

## ربط الموقع باللابتوب

1. افتح نسخة Redro Forge التي تتصل بخادم الوكيل المُدار عبر HTTPS.
2. شغّل Desktop Agent على اللابتوب.
3. من قسم «اتصال اللابتوب» في واجهة Forge، أدخل `http://127.0.0.1:4317` والرمز السري.
4. اضغط «اتصال باللابتوب».
5. عندما تظهر حالة «متصل»، أرسل طلباً مثل: «استعرض ملفات المشروع على اللابتوب» أو «اقرأ ملف package.json».

إذا رفض المتصفح الاتصال المحلي، تأكد من استخدام متصفح حديث، والسماح بالوصول المحلي عند ظهور طلب الإذن، وأن `FORGE_WEB_ORIGIN` يطابق أصل الموقع حرفياً (البروتوكول والنطاق والمنفذ).

## أدوات اللابتوب

- استعراض مجلد العمل.
- قراءة الملفات النصية حتى 1 MiB.
- إنشاء ملف أو تعديل ملف مقروء مع التحقق من SHA-256.
- تشغيل `build`, `test`, `lint` فقط إذا كانت معرفة في `package.json`، مع تأكيد ظاهر في المتصفح قبل التشغيل، وكذلك تأكيد منفصل قبل كل كتابة ملف.

## حدود مهمة

- اتصال Desktop Agent لا يعني فتح اللابتوب للإنترنت؛ الخدمة تستمع على loopback فقط.
- الخادم المُدار لا يتصل مباشرة بـ localhost. المتصفح هو الوسيط الذي يستقبل الطلبات ويمررها إلى الخدمة المحلية. جلسة Relay تستخدم معرّفاً ورمزاً سرياً مؤقتاً؛ لا تشارك بيانات الجلسة أو لقطة من أدوات المطور.
- فحص Windows الحالي للقراءة فقط؛ لا يغيّر إعدادات النظام. تقرير التشخيص يستبعد اسم الكمبيوتر وتسميات الأقراص وأسماء محولات الشبكة. عند طلب المساعد للتقرير تظهر موافقة قبل إرساله إلى خدمة الذكاء الاصطناعي.
- لا يوجد بث شاشة أو تحكم بالماوس/لوحة المفاتيح حتى الآن؛ هذه القدرات تتطلب Native Companion منفصلاً.\n- لا توجد أوامر Shell عامة أو حذف ملفات أو إعادة تسمية أو صلاحيات مدير النظام.
- لا تشغّل مهام مشروع لا تثق بمصدره؛ npm scripts قد تنفذ تعليمات برمجية.
- الملفات التي يقرأها الوكيل قد تُرسل إلى نموذج الذكاء المُدار بحسب المهمة. لا تضع كلمات مرور أو مفاتيح خاصة داخل مساحة العمل.
- هذه الإضافة تحتاج نشر الخادم المُدار وتحديث واجهة PWA معاً؛ رفع الملفات إلى GitHub وحده لا يحدّث نسخة خادم منفصلة تلقائياً. يجب تشغيل الخادم كعملية Node.js مستمرة واحدة تحتفظ بذاكرة الجلسات؛ بيئات Serverless أو تعدد النسخ تحتاج Redis أو طابوراً مشتركاً.

## الملكية

Copyright (c) 2026 Muhammad Shasho. All rights reserved.

See [LICENSE](./LICENSE).


## Local-first connection plan

The active development target is same-Wi-Fi local operation without a VPS or public relay. The current pairing API is still cloud-oriented; local LAN pairing, screen streaming, and remote input are not implemented yet. See [Local-first implementation plan](./docs/LOCAL-FIRST-IMPLEMENTATION.md) for the security requirements and delivery phases.

## Device pairing API foundation

The managed server exposes a one-time PC-to-phone pairing flow backed by a self-hosted SQLite database in production:

- `POST /api/device/pair/start` creates a short-lived eight-digit code and a separate polling secret for the PC.
- `POST /api/device/pair/claim` redeems the code once and returns a phone-only token.
- `GET /api/device/pair/status?pairingId=...` uses the polling secret in the Authorization bearer header; after a successful claim it delivers a separate PC-only token once to the computer.
- `GET /api/device/status` validates either role-specific token and reports its role.
- `POST /api/device/revoke` revokes the paired device and both role-specific tokens.

Pairing codes expire after three minutes; device tokens expire after 30 days. Pairing attempts are subject to the server's IP rate limit. Configure `FORGE_ALLOWED_ORIGINS` for the deployed phone/web client.

### Deployment and integration limitations

SQLite pairing persistence is implemented and covered by automated local tests. For production, configure `FORGE_PAIRING_ENCRYPTION_KEY`, `NODE_ENV=production`, and a persistent `FORGE_DATA_DIR` as described in [SQLite pairing setup](./docs/SQLITE-DEVICE-PAIRING-SETUP.md). The SQLite configuration is designed for one continuously running server instance with a persistent local volume; do not use ephemeral serverless storage or multiple replicas sharing this file. Without the encryption key, development uses process memory only.

The API endpoints are implemented, but the phone UI and Windows Companion are not yet wired to them. The issued device tokens are not yet connected to a persistent WSS/WebRTC control transport. Therefore this is durable pairing storage, not yet a complete remote desktop product.


## Forge Brain — free Markdown knowledge

The GitHub Pages frontend now includes a browser-only Forge Brain workspace. It loads built-in `SKILL.md` files, accepts user-selected Markdown skills, searches their contents locally, supports manually saved notes, and can read replies aloud using browser speech synthesis. It does not require a backend, API key, VPS, database, or paid provider.

This feature is a lightweight retrieval and rules engine, not a trained or generative AI model. Natural open-ended conversation and image generation still require an optional external API or a capable local model. See [Forge Brain documentation](./docs/FORGE-BRAIN.md).


## Local File Studio

The GitHub Pages frontend includes a browser-only file creator for TXT, Markdown, JSON, CSV, and HTML, plus local image and text-format conversion. Generated content stays in the browser and is downloaded directly. PDF conversion is disabled in the static build because it previously required a server endpoint. See [Local File Studio documentation](./docs/LOCAL-FILE-STUDIO.md).


### Image Studio

The converter includes a browser-only image workbench for resizing, aspect-ratio preservation, quality adjustment, and PNG/JPEG/WebP export. Image data remains on the device; no API or upload is used. See [Local File Studio documentation](./docs/LOCAL-FILE-STUDIO.md) for limits and format behavior.
