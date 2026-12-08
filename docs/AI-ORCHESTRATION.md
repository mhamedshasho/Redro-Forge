# REDRO FORGE AI Orchestration

## Managed Agent

يستخدم REDRO FORGE وكيلاً مُداراً واحداً. الخادم يحتفظ بمفاتيح خدمة النموذج ولا يرسلها إلى المتصفح.

## Task-aware model routing

يحدد `server/model-router.js` فئة الطلب مبدئياً من النص:
- `code`: البرمجة وتصحيح الأخطاء وتطوير التطبيقات.
- `reasoning`: التحليل المعماري والتخطيط والأمن والمهام المعقدة.
- `document`: PDF وWord وExcel وOCR والاستخراج والترجمة.
- `fast`: التعديلات والطلبات القصيرة.
- `default`: بقية الطلبات.

تُختار أسماء النماذج من متغيرات البيئة:
- `FORGE_MODEL_CODE`
- `FORGE_MODEL_REASONING`
- `FORGE_MODEL_DOCUMENT`
- `FORGE_MODEL_FAST`
- `FORGE_DEFAULT_MODEL`
- `FORGE_MODEL_FALLBACKS` (قائمة مفصولة بفواصل)

عند 408 أو 409 أو 425 أو 429 أو 5xx أو أخطاء اتصال معروفة، ينتقل الخادم إلى النموذج التالي ويعيد الطلب بنفس الرسائل وتعريفات الأدوات. الأخطاء الدائمة لا تؤدي إلى تدوير النماذج بلا داعٍ. يجب أن تكون كل النماذج البديلة متاحة عبر نفس نقطة OpenAI-compatible API ومصرحاً بها. لا توجد آلية تتجاوز حدود المزود أو تضمن حصة غير محدودة. لم تتم إضافة حفظ دائم لحالة تنفيذ الأدوات بين عمليات الخادم بعد.

## أدوات مساحة الخادم

يستعرض الوكيل الملفات ويقرأها ويبحث فيها ويكتبها ويفحصها ضمن مساحة المشروع على الخادم. تعديل ملف موجود يتطلب قراءته في المهمة نفسها.

## Desktop Agent + Browser Relay (الحالي)

عند اتصال المستخدم من واجهة Forge بخدمة Desktop Agent المحلية، يحصل المتصفح على جلسة Relay. يضيف الخادم أدوات سطح المكتب إلى تعريفات النموذج لهذه الجلسة فقط.

### تدفق التنفيذ الحالي

1. الواجهة تنشئ `desktopSessionId` من الخادم المُدار وترسله مع طلب الوكيل.
2. حلقة النموذج تختار أداة `desktop_*`.
3. الخادم يضع المهمة في طابور الجلسة وينتظر النتيجة.
4. المتصفح يستطلع طابور الجلسة وينفذ العملية على `127.0.0.1:4317` باستخدام الرمز السري المحفوظ في جلسة المتصفح.
5. المتصفح يعيد النتيجة للخادم، ثم يضيفها الخادم إلى سياق النموذج كأداة مكتملة.

هذا الجسر يتطلب أن يبقى متصفح Forge مفتوحاً على الكمبيوتر. إذا كان المستخدم خارج المنزل ولا يوجد متصفح Forge مفتوح في الكمبيوتر، فلن يعمل هذا الاتصال.

## خارطة النقل إلى Companion عبر الإنترنت

الهدف المعتمد للمرحلة التالية هو أن يبدأ Windows Companion اتصالاً صادراً ومصادقاً به إلى خادم Forge عبر HTTPS/WSS، بحيث يمكن للهاتف الوصول إلى الكمبيوتر من أي شبكة دون فتح منفذ وارد على الراوتر. يجب أن تتضمن المرحلة:
- اقتران لمرة واحدة ثم اعتماد قصير العمر قابل للإلغاء.
- تخزين الأسرار محلياً باستخدام Windows DPAPI أو Credential Manager.
- موافقة محلية واضحة على كل جلسة، ومؤشر مرئي وزر إيقاف فوري.
- نقل ملفات مجزأ مع checksum وحدود حجم واستئناف آمن.
- طابور مهام مستمر مع حالة checkpoint، وإعادة تشغيل آمنة بعد انقطاع الشبكة.
- فصل صلاحيات الملفات والطاقة وعرض الشاشة والتحكم.
- اختبار حقيقي على Windows 10/11 وهاتف Android قبل إعلانها جاهزة.

## مراجع مفتوحة المصدر للدراسة

هذه مشاريع مرجعية معمارية، وليست كوداً مدمجاً أو اعتماداً على خدماتها:
- RustDesk: https://github.com/rustdesk/rustdesk — مرجع لفكرة التحكم المكتبي عبر الإنترنت والاتصال المباشر/المرحل.
- Microsoft WinRTC: https://github.com/microsoft/winrtc — مرجع WebRTC على Windows.
- p2px: https://github.com/SamuNatsu/p2px — مرجع لاستكشاف نقل الملفات والاتصال بين الأجهزة.
- LiteLLM: https://github.com/BerriAI/litellm — مرجع لفكرة توجيه النماذج وسياسات fallback. التنفيذ الحالي في Forge أبسط ومستقل ولا يستورد LiteLLM.

## حدود وأمان

- Desktop Agent الحالي يستمع حصراً على loopback.
- رمز Desktop Agent لا يمر عبر الخادم المُدار؛ المتصفح يستخدمه عند الاتصال المحلي فقط.
- الجلسات مؤقتة، ومعرّفها UUID عشوائي.
- لا توجد أداة Shell عامة أو حذف أو إعادة تسمية أو صلاحيات مدير النظام.
- npm scripts قد تنفذ تعليمات برمجية؛ لا توافق إلا على مشاريع تثق بها.
- الملفات التي يقرأها الوكيل قد تُرسل إلى خدمة النموذج المُدارة بحسب الطلب.

## Cost and token efficiency research

Open-source references reviewed from their repositories:

- GPTCache (https://github.com/zilliztech/GPTCache): semantic response caching. Useful for repeated, equivalent questions, but should not reuse answers for changing computer state, private user data, file contents, or actions with side effects. Any semantic cache must use strict similarity thresholds, tenant/session isolation, TTL, and explicit cache bypass for desktop tools.
- Microsoft LLMLingua (https://github.com/microsoft/LLMLingua): prompt compression that removes less useful prompt tokens. It is a Python/ML component, not a lightweight drop-in for this Node server. Evaluate offline first; never compress user instructions, file paths, code, error output, or tool schemas without tests.
- LiteLLM (https://github.com/BerriAI/litellm): unified gateway for multiple model providers, plus routing and spend controls. It can sit behind the existing OpenAI-compatible endpoint, but adds a service and configuration burden.
- Langfuse (https://github.com/langfuse/langfuse): tracing and evaluation to measure token usage, latency, failures, and quality. Observability itself does not reduce tokens; it helps identify waste.

Recommended implementation order:
1. Measure input/output tokens, provider, model, latency, cache hits, and tool rounds per task. Avoid logging sensitive prompt or file contents.
2. Keep the existing task router; add per-task budgets and a configurable output-token ceiling where the provider supports it.
3. Use deterministic exact caching first for safe, read-only, repeatable helper results. Add semantic caching only for approved informational requests, never for computer actions or user-specific private content.
4. Compact conversation history by preserving system instructions, latest user intent, and concise summaries of completed steps; retain exact tool results needed for the current task.
5. Consider LiteLLM if multiple providers/keys and spend policies become hard to maintain. Consider LLMLingua only after benchmark tests show a net benefit over its inference overhead.
6. Treat "low credits" as cost optimization, not as a way to bypass provider quotas or free-tier restrictions.

## Expressive assistant avatar

Proposed web implementation reference: @pixiv/three-vrm (https://github.com/pixiv/three-vrm), which loads animated VRM 3D characters in Three.js. This is a rendering layer, not a ready-made talking AI. Forge still needs a properly licensed VRM model, a lightweight expression state machine, speech playback, and optional lip-sync timing.

Avatar states should be task-grounded and transparent:
- idle / listening
- thinking / planning
- speaking
- working / tool execution
- success / task completed
- confused / needs clarification
- correcting / retrying after an error

The avatar may react to explicit user feedback (for example, positive or negative rating) and should record actionable quality feedback. It should not claim to feel shame, guilt, or human emotions, and should not flatter or emotionally pressure the user. A neutral "I found an error; I'll correct it" state is preferable to simulated humiliation.

Performance requirements: lazy-load the 3D model, offer a static 2D fallback, pause animation when hidden, and keep speech/lip-sync optional to reduce battery and CPU use on phones.


## Implemented AI efficiency foundation

`server/ai-efficiency.js` currently provides:
- A bounded, process-local exact-response cache (250 entries, configurable TTL capped at 10 minutes). It only caches direct text completions with no tool calls or tool messages, and bypasses likely time-sensitive questions. Desktop actions and tool results are never cached.
- Per-task output token budgets through `FORGE_MAX_OUTPUT_TOKENS` and `FORGE_MAX_TOKENS_<TASK>`. Provider compatibility varies; the gateway must accept the OpenAI-compatible `max_tokens` field.
- Optional Langfuse ingestion using server-only credentials. The added trace payload records task class, model, latency, usage counts, and cache status; it intentionally omits prompts, completions, file contents and tool arguments.

LiteLLM is supported as an OpenAI-compatible upstream by setting `FORGE_LLM_BASE_URL` to its API base URL and storing its credential in the managed server environment. The existing model router remains responsible for task-specific model choice and fallback. A separate LiteLLM deployment is not automatically provisioned by this repository.

## Research integrations not yet active

- GPTCache semantic matching is not enabled. The current exact cache is deliberately narrower and safer. A semantic adapter must add tenant/session isolation, strict similarity thresholds, TTL and explicit bypass for private context, live state and side-effecting tools before it is enabled.
- Microsoft LLMLingua is not running inside the Node server. It requires a Python/model runtime or a separately deployed compressor service. It must only compress older conversational context; never compress system policy, the latest user request, tool schemas, code, paths, or tool outputs. Keep original context as fallback.
- Three-VRM is a renderer for VRM characters, not a character asset or a complete speech/lip-sync engine. The repository does not yet include a licensed VRM model or three.js/three-vrm runtime. The avatar remains pending until an asset and mobile performance target are selected.
- Langfuse is telemetry, not a token optimizer by itself. Use its measurements to tune budgets and routing rather than assuming it reduces cost automatically.

## Managed environment configuration

- `FORGE_LLM_BASE_URL`: optional OpenAI-compatible upstream base URL (for example a self-hosted LiteLLM proxy).
- `FORGE_RESPONSE_CACHE_TTL_MS`: exact cache TTL, default 120000 ms, maximum 600000 ms.
- `FORGE_MAX_OUTPUT_TOKENS`: default output budget, default 1800.
- `FORGE_MAX_TOKENS_CODE`, `FORGE_MAX_TOKENS_REASONING`, `FORGE_MAX_TOKENS_DOCUMENT`, `FORGE_MAX_TOKENS_FAST`, `FORGE_MAX_TOKENS_DEFAULT`: optional per-task overrides.
- `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY`, `LANGFUSE_BASE_URL`: optional Langfuse server-side credentials and endpoint.

All of these are deployment-side settings. End users do not type API keys or provider settings into the Forge UI.


## DeepSeek and other OpenAI-compatible providers

The managed server accepts a provider base URL and private API key through server-side environment variables:

- `FORGE_LLM_BASE_URL=https://api.deepseek.com`
- `FORGE_LLM_API_KEY=<private key>`
- `FORGE_DEFAULT_MODEL=deepseek-chat`
- Optional per-task model names: `FORGE_MODEL_CODE`, `FORGE_MODEL_REASONING`, `FORGE_MODEL_DOCUMENT`, and `FORGE_MODEL_FAST`.
- `FORGE_MODEL_FALLBACKS`: comma-separated fallback model IDs.

The server appends `/v1/chat/completions` to the base URL. Choose a model ID currently available to the provider account and verify that it supports OpenAI-style tool calling. The sample model ID is a starting preset, not a guarantee of current availability.

The browser stores only the API server origin, not the provider key. The Docker Compose sample binds the API server to localhost by default; this is suitable for local testing, not public phone access. A public frontend needs a separately hosted HTTPS API origin. Set the server origin in the Forge workspace connection card. For GitHub Pages, the API server must be reachable over HTTPS and must allow `https://mhamedshasho.github.io` in `FORGE_ALLOWED_ORIGINS`.

A provider key may incur usage charges. No unlimited free API quota is promised. The model receives relevant tool results from the repository workspace as needed; it is not automatically sent the entire repository in every request. It can inspect, search, read, write, and check files through the server tools. Changes affect only the server's working copy and are not automatically committed or pushed to GitHub.
