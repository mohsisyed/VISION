import { getOptionalSessionUser, getOwnerFilter } from "./_lib/auth.js";
import {
    formatWardrobeForPrompt,
    generateAiText,
    getAiConfig,
    loadAllWardrobeItems,
    readRequestOccasion
} from "./_lib/ai.js";

const DEFAULT_TIPS = [
    "Stick to 2–3 main colors in your outfit. Neutral shades like black, white, beige, and navy are easy to combine.",
    "Wear clothes that fit your body comfortably. The right fit makes even a simple outfit look stylish and polished.",
    "Complete your look with a watch, belt, sunglasses, or a bag. A few well-chosen accessories can make a big difference."
];

/**
 * Parses 3 short tips out of the model response (supports JSON array or bullet list).
 */
export function parseTipsResponse(rawText) {
    if (typeof rawText !== "string") return [];

    const trimmed = rawText.trim();
    if (!trimmed) return [];

    // Try JSON array directly or extracted from markdown fences.
    const jsonMatch = trimmed.match(/\[[\s\S]*\]/);
    if (jsonMatch) {
        try {
            const parsed = JSON.parse(jsonMatch[0]);
            if (Array.isArray(parsed)) {
                const cleaned = parsed
                    .map(item => String(item).trim())
                    .filter(Boolean)
                    .slice(0, 3);
                if (cleaned.length > 0) return cleaned;
            }
        } catch {
            // Fall through to line parsing.
        }
    }

    // Fallback: parse bulleted/numbered lines.
    return trimmed
        .split(/\r?\n/)
        .map(line => line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim())
        .filter(Boolean)
        .slice(0, 3);
}

async function getWardrobeItemsForTips(filter = {}) {
    try {
        return await loadAllWardrobeItems({ includeImages: false, filter });
    } catch (error) {
        console.warn("[VISION AI] Could not load wardrobe items for tips:", error.message);
        return [];
    }
}

export default async function handler(req, res) {
    if (req.method !== "GET" && req.method !== "POST") {
        res.setHeader("Allow", "GET, POST");
        return res.status(405).json({ error: "Method not allowed." });
    }

    const { occasion } = readRequestOccasion(req);

    const aiConfig = getAiConfig();
    if (!aiConfig) {
        return res.status(200).json({
            tips: DEFAULT_TIPS,
            source: "default",
            notice:
                "Showing default tips. Add GEMINI_API_KEY or GROQ_API_KEY to enable free live AI tips."
        });
    }

    const user = await getOptionalSessionUser(req);
    const wardrobeItems = await getWardrobeItemsForTips(getOwnerFilter(user));
    const wardrobeCatalog = formatWardrobeForPrompt(wardrobeItems, { includeIds: false });

    const wardrobeContext =
        wardrobeItems.length > 0
            ? `The user currently owns these ${wardrobeItems.length} wardrobe items:\n${wardrobeCatalog}`
            : "The user has not added wardrobe items yet, so give versatile general styling tips.";

    const prompt = [
        "You are a concise, practical personal stylist for the VISION Wardrobe app.",
        wardrobeContext,
        `Occasion: ${occasion}.`,
        "Give exactly 3 short, practical styling tips (1-2 sentences each).",
        'Return ONLY a valid JSON array of 3 strings, e.g. ["Tip 1", "Tip 2", "Tip 3"].'
    ].join("\n");

    try {
        const { text, provider, providerLabel, model } = await generateAiText({
            prompt,
            maxOutputTokens: 1024,
            jsonMode: true
        });

        const tips = parseTipsResponse(text);

        if (tips.length === 0) {
            return res.status(200).json({
                tips: DEFAULT_TIPS,
                source: "fallback",
                notice: `${providerLabel} returned an empty response. Showing default tips.`
            });
        }

        return res.status(200).json({
            tips,
            source: "ai",
            provider,
            providerLabel,
            model,
            usedWardrobeCount: wardrobeItems.length
        });
    } catch (error) {
        console.error(`[VISION AI] Tips ${aiConfig.providerLabel} request failed:`, error);
        const notice =
            error?.status === 429
                ? `${aiConfig.providerLabel} free-tier rate limit reached. Showing default tips.`
                : `Could not reach ${aiConfig.providerLabel}. Showing default tips.`;
        return res.status(200).json({
            tips: DEFAULT_TIPS,
            source: "fallback",
            notice
        });
    }
}
