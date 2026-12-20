import { getItemsCollection, parseJsonBody, serializeItem } from "./mongodb.js";

export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
export const DEFAULT_GROQ_MODEL = "openai/gpt-oss-120b";

const PROVIDER_LABELS = {
    gemini: "Google Gemini",
    groq: "Groq"
};

const REQUEST_TIMEOUT_MS = 15_000;

/**
 * Resolves the active free-tier AI provider from environment variables.
 * Supports Google Gemini (GEMINI_API_KEY) and Groq (GROQ_API_KEY).
 * Set AI_PROVIDER=gemini or AI_PROVIDER=groq to choose explicitly when both are set.
 */
export function getAiConfig() {
    const geminiKey = (process.env.GEMINI_API_KEY || "").trim();
    const groqKey = (process.env.GROQ_API_KEY || "").trim();
    const preferred = (process.env.AI_PROVIDER || "").trim().toLowerCase();
    const customModel = (process.env.AI_MODEL || "").trim();
    const effectiveModel = customModel && customModel !== "openai/gpt-5-mini" ? customModel : "";

    const makeConfig = (provider, apiKey, defaultModel) => ({
        provider,
        providerLabel: PROVIDER_LABELS[provider],
        apiKey,
        model: effectiveModel || defaultModel
    });

    if (preferred === "groq" && groqKey) {
        return makeConfig("groq", groqKey, DEFAULT_GROQ_MODEL);
    }

    if (preferred === "gemini" && geminiKey) {
        return makeConfig("gemini", geminiKey, DEFAULT_GEMINI_MODEL);
    }

    if (geminiKey) {
        return makeConfig("gemini", geminiKey, DEFAULT_GEMINI_MODEL);
    }

    if (groqKey) {
        return makeConfig("groq", groqKey, DEFAULT_GROQ_MODEL);
    }

    return null;
}

export function hasAiCredentials() {
    return Boolean(getAiConfig());
}

export function getAiModel() {
    const config = getAiConfig();
    return config ? config.model : DEFAULT_GEMINI_MODEL;
}

async function callGemini({ apiKey, model, prompt, maxOutputTokens = 1024, jsonMode = false }) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const generationConfig = {
        maxOutputTokens
    };
    if (jsonMode) {
        generationConfig.responseMimeType = "application/json";
    }

    const response = await fetch(url, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey
        },
        body: JSON.stringify({
            contents: [
                {
                    role: "user",
                    parts: [{ text: prompt }]
                }
            ],
            generationConfig
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        const message = data?.error?.message || `Gemini API returned HTTP ${response.status}.`;
        const error = new Error(message);
        error.status = response.status;
        throw error;
    }

    const parts = data?.candidates?.[0]?.content?.parts;
    if (!Array.isArray(parts)) {
        return "";
    }

    return parts
        .filter(part => part && !part.thought && typeof part.text === "string")
        .map(part => part.text)
        .join("")
        .trim();
}

async function callGroq({ apiKey, model, prompt, maxOutputTokens = 1024 }) {
    const body = {
        model,
        messages: [
            {
                role: "user",
                content: prompt
            }
        ],
        max_completion_tokens: Math.max(maxOutputTokens, 1024)
    };

    if (model.startsWith("openai/gpt-oss-")) {
        body.reasoning_effort = "low";
    }

    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        const message = data?.error?.message || `Groq API returned HTTP ${response.status}.`;
        const error = new Error(message);
        error.status = response.status;
        throw error;
    }

    const content = data?.choices?.[0]?.message?.content;
    return typeof content === "string" ? content.trim() : "";
}

/**
 * Generates text using the configured free-tier provider (Google Gemini or Groq).
 */
export async function generateAiText({ prompt, maxOutputTokens = 1024, jsonMode = false }) {
    const config = getAiConfig();
    if (!config) {
        const error = new Error("No AI API key configured. Set GEMINI_API_KEY or GROQ_API_KEY.");
        error.status = 500;
        throw error;
    }

    const text =
        config.provider === "groq"
            ? await callGroq({
                  apiKey: config.apiKey,
                  model: config.model,
                  prompt,
                  maxOutputTokens
              })
            : await callGemini({
                  apiKey: config.apiKey,
                  model: config.model,
                  prompt,
                  maxOutputTokens,
                  jsonMode
              });

    return {
        text,
        provider: config.provider,
        providerLabel: config.providerLabel,
        model: config.model
    };
}

export function readRequestOccasion(req) {
    const body =
        req.method === "POST"
            ? (() => {
                  try {
                      return parseJsonBody(req);
                  } catch {
                      return {};
                  }
              })()
            : {};

    const rawOccasion =
        typeof body.occasion === "string" && body.occasion.trim()
            ? body.occasion
            : typeof req.query?.occasion === "string" && req.query.occasion.trim()
              ? req.query.occasion
              : "everyday wear";

    return {
        body,
        occasion: rawOccasion.trim().slice(0, 60)
    };
}

/**
 * Loads all wardrobe items from MongoDB.
 * Omit base64 image data when only building text prompts for the AI model.
 */
export async function loadAllWardrobeItems({ includeImages = false, filter = {} } = {}) {
    if (!process.env.MONGODB_URI) return [];

    const projection = includeImages
        ? { name: 1, category: 1, price: 1, image: 1, createdAt: 1, updatedAt: 1 }
        : { name: 1, category: 1, price: 1, createdAt: 1, updatedAt: 1 };

    const collection = await getItemsCollection();
    const docs = await collection
        .find(filter, { projection })
        .sort({ createdAt: -1, _id: -1 })
        .toArray();

    return docs.map(serializeItem);
}

/**
 * Compact catalog string sent to the AI so every wardrobe item is considered
 * without wasting tokens on base64 image strings.
 */
export function formatWardrobeForPrompt(items, { includeIds = false } = {}) {
    if (!Array.isArray(items) || items.length === 0) return "";

    return items
        .map(item => {
            const priceText = `Rs. ${Number(item.price || 0).toLocaleString("en-PK")}`;
            if (includeIds) {
                return `- id: "${item.id}" | name: "${item.name}" | category: "${item.category}" | price: ${priceText}`;
            }
            return `- ${item.name} (${item.category})`;
        })
        .join("\n");
}
