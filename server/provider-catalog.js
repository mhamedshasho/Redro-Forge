export const PROVIDER_CATALOG = [
  { id: "openai", label: "OpenAI", kind: "openai", env: "OPENAI_API_KEY", url: "https://api.openai.com/v1/chat/completions", model: "gpt-4.1-mini" },
  { id: "anthropic", label: "Anthropic Claude", kind: "anthropic", env: "ANTHROPIC_API_KEY", url: "https://api.anthropic.com/v1/messages", model: "claude-3-7-sonnet-latest" },
  { id: "gemini", label: "Google Gemini", kind: "gemini", env: "GEMINI_API_KEY", model: "gemini-2.5-flash" },
  { id: "groq", label: "Groq", kind: "openai", env: "GROQ_API_KEY", url: "https://api.groq.com/openai/v1/chat/completions", model: "llama-3.3-70b-versatile" },
  { id: "openrouter", label: "OpenRouter", kind: "openai", env: "OPENROUTER_API_KEY", url: "https://openrouter.ai/api/v1/chat/completions", model: "openrouter/free" },
  { id: "cerebras", label: "Cerebras", kind: "openai", env: "CEREBRAS_API_KEY", url: "https://api.cerebras.ai/v1/chat/completions", model: "llama-3.3-70b" },
  { id: "mistral", label: "Mistral", kind: "openai", env: "MISTRAL_API_KEY", url: "https://api.mistral.ai/v1/chat/completions", model: "mistral-small-latest" },
  { id: "deepseek", label: "DeepSeek", kind: "openai", env: "DEEPSEEK_API_KEY", url: "https://api.deepseek.com/chat/completions", model: "deepseek-chat" },
  { id: "together", label: "Together AI", kind: "openai", env: "TOGETHER_API_KEY", url: "https://api.together.xyz/v1/chat/completions", model: "meta-llama/Llama-3.3-70B-Instruct-Turbo" },
  { id: "fireworks", label: "Fireworks AI", kind: "openai", env: "FIREWORKS_API_KEY", url: "https://api.fireworks.ai/inference/v1/chat/completions", model: "accounts/fireworks/models/llama-v3p3-70b-instruct" },
  { id: "sambanova", label: "SambaNova", kind: "openai", env: "SAMBANOVA_API_KEY", url: "https://api.sambanova.ai/v1/chat/completions", model: "Meta-Llama-3.3-70B-Instruct" },
  { id: "nvidia", label: "NVIDIA NIM", kind: "openai", env: "NVIDIA_API_KEY", url: "https://integrate.api.nvidia.com/v1/chat/completions", model: "meta/llama-3.3-70b-instruct" },
  { id: "huggingface", label: "Hugging Face", kind: "openai", env: "HUGGINGFACE_API_KEY", url: "https://router.huggingface.co/v1/chat/completions", model: "meta-llama/Llama-3.3-70B-Instruct" },
  { id: "xai", label: "xAI Grok", kind: "openai", env: "XAI_API_KEY", url: "https://api.x.ai/v1/chat/completions", model: "grok-3-mini" },
  { id: "perplexity", label: "Perplexity", kind: "openai", env: "PERPLEXITY_API_KEY", url: "https://api.perplexity.ai/chat/completions", model: "sonar" },
  { id: "cohere", label: "Cohere", kind: "cohere", env: "COHERE_API_KEY", url: "https://api.cohere.com/v2/chat", model: "command-r7b-12-2024" },
  { id: "ollama", label: "Ollama local", kind: "ollama", env: "OLLAMA_ENABLED", model: "qwen2.5-coder:7b" },
  { id: "custom", label: "Custom OpenAI-compatible API", kind: "openai", env: "FORGE_CUSTOM_API_KEY", model: "custom-model" }
];

export function getConfiguredProviders(env) {
  return PROVIDER_CATALOG.filter((item) => item.id === "ollama"
    ? env.OLLAMA_ENABLED === "true"
    : item.id === "custom"
      ? Boolean(env.FORGE_CUSTOM_API_KEY && env.FORGE_CUSTOM_API_URL)
      : Boolean(env[item.env]));
}

export function buildProviderConfig(item, env) {
  const config = { ...item, key: env[item.env] || "" };
  if (item.id === "ollama") {
    config.enabled = env.OLLAMA_ENABLED === "true";
    config.url = (env.OLLAMA_BASE_URL || "http://127.0.0.1:11434").replace(/\/$/, "") + "/api/chat";
    config.model = env.OLLAMA_MODEL || item.model;
  } else if (item.id === "custom") {
    config.url = (env.FORGE_CUSTOM_API_URL || "").replace(/\/$/, "");
    config.model = env.FORGE_CUSTOM_MODEL || item.model;
  } else {
    config.model = env["FORGE_MODEL_" + item.id.toUpperCase()] || item.model;
  }
  return config;
}
