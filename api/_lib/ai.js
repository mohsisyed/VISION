import { getItemsCollection, parseJsonBody, serializeItem } from "./mongodb.js";

export const DEFAULT_MODEL = "openai/gpt-5-mini";

export function hasAiCredentials() {
    return Boolean(process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN);
}

export function getAiModel() {
    return process.env.AI_MODEL || DEFAULT_MODEL;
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
export async function loadAllWardrobeItems({ includeImages = false } = {}) {
    if (!process.env.MONGODB_URI) return [];

    const projection = includeImages
        ? { name: 1, category: 1, price: 1, image: 1, createdAt: 1, updatedAt: 1 }
        : { name: 1, category: 1, price: 1, createdAt: 1, updatedAt: 1 };

    const collection = await getItemsCollection();
    const docs = await collection
        .find({}, { projection })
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
