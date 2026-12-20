import {
    formatWardrobeForPrompt,
    generateAiText,
    getAiConfig,
    loadAllWardrobeItems,
    readRequestOccasion
} from "./_lib/ai.js";

const OCCASION_KEYWORDS = [
    {
        match: /formal|wedding|party|dinner|evening|suit/i,
        prefer: /blazer|suit|coat|shirt|dress|oxford|loafer|heel|trouser|chino|slacks|watch|tie|belt|sherwani|waistcoat|kurta/i,
        avoid: /hoodie|gym|jogger|short|flip|slipper|sandal|sneaker|track/i
    },
    {
        match: /office|work|business|meeting|professional|official/i,
        prefer: /shirt|polo|blazer|coat|chino|trouser|slacks|loafer|oxford|belt|watch|bag/i,
        avoid: /hoodie|gym|jogger|short|flip|slipper|track/i
    },
    {
        match: /traditional|festive|eid|cultural|desi/i,
        prefer: /kurta|shalwar|kameez|waistcoat|sherwani|khussa|peshawari|sandal|loafer|shawl|watch/i,
        avoid: /hoodie|gym|jogger|track/i
    },
    {
        match: /gym|sport|workout|athletic|run/i,
        prefer: /tee|t-shirt|short|jogger|track|hoodie|sneaker|runner|trainer|cap|sock/i,
        avoid: /blazer|suit|loafer|oxford|heel|tie/i
    },
    {
        match: /casual|hangout|weekend|coffee|everyday/i,
        prefer: /shirt|tee|t-shirt|polo|hoodie|jacket|jean|chino|sneaker|boot|loafer|cap|bag|sunglass/i,
        avoid: /sherwani|tie/i
    }
];

const CORE_CATEGORY_BONUS = {
    Shirts: 1,
    Pants: 1,
    Footwear: 1
};

function scoreItemForOccasion(item, occasion) {
    const text = `${item.name} ${item.category}`;
    const rule = OCCASION_KEYWORDS.find(entry => entry.match.test(occasion));
    let score = CORE_CATEGORY_BONUS[item.category] || 0;
    if (!rule) return score;

    if (rule.prefer.test(text)) score += 3;
    if (rule.avoid.test(text)) score -= 3;
    return score;
}

/**
 * Picks up to 3 diverse-category items suited to the occasion.
 * Used both as a fallback when AI is unavailable and to fill missing slots.
 */
export function pickFallbackOutfit(items, occasion = "everyday wear", { excludeIds = [], existingItems = [] } = {}) {
    if (!Array.isArray(items) || items.length === 0) return [];

    const maxCount = Math.min(3, items.length);
    const excludeSet = new Set(excludeIds.filter(Boolean));
    const chosen = [...existingItems].slice(0, maxCount);
    const chosenIds = new Set(chosen.map(item => item.id));
    const usedCategories = new Set(chosen.map(item => item.category));

    // Score items for occasion, gently deprioritizing excluded items when alternatives exist.
    const ranked = items
        .filter(item => !chosenIds.has(item.id))
        .map((item, index) => ({
            item,
            index,
            score:
                scoreItemForOccasion(item, occasion) -
                (excludeSet.has(item.id) ? 4 : 0)
        }))
        .sort((a, b) => b.score - a.score || a.index - b.index)
        .map(entry => entry.item);

    // First pass: prefer distinct categories so the outfit reads like a complete look.
    for (const item of ranked) {
        if (chosen.length === maxCount) break;
        if (!usedCategories.has(item.category)) {
            chosen.push(item);
            chosenIds.add(item.id);
            usedCategories.add(item.category);
        }
    }

    // Second pass: fill any remaining slots with best remaining items.
    for (const item of ranked) {
        if (chosen.length === maxCount) break;
        if (!chosenIds.has(item.id)) {
            chosen.push(item);
            chosenIds.add(item.id);
        }
    }

    return chosen;
}

/**
 * Parses `{ itemIds: [...], reason: "..." }` (or a JSON array) from the model output
 * and maps IDs (with exact name fallback) strictly against real wardrobe items.
 */
export function parseOutfitResponse(rawText, wardrobeItems, occasion = "everyday wear") {
    if (typeof rawText !== "string" || !Array.isArray(wardrobeItems) || wardrobeItems.length === 0) {
        return { items: [], reason: "" };
    }

    const trimmed = rawText.trim();
    if (!trimmed) return { items: [], reason: "" };

    let rawIds = [];
    let reason = "";

    const objectMatch = trimmed.match(/\{[\s\S]*\}/);
    if (objectMatch) {
        try {
            const parsed = JSON.parse(objectMatch[0]);
            if (Array.isArray(parsed.itemIds)) {
                rawIds = parsed.itemIds;
            } else if (Array.isArray(parsed.ids)) {
                rawIds = parsed.ids;
            } else if (Array.isArray(parsed.items)) {
                rawIds = parsed.items;
            }

            if (typeof parsed.reason === "string") {
                reason = parsed.reason.trim().slice(0, 220);
            }
        } catch {
            // Fall through to array matching.
        }
    }

    if (rawIds.length === 0) {
        const arrayMatch = trimmed.match(/\[[\s\S]*\]/);
        if (arrayMatch) {
            try {
                const parsed = JSON.parse(arrayMatch[0]);
                if (Array.isArray(parsed)) {
                    rawIds = parsed;
                }
            } catch {
                // Ignore malformed JSON.
            }
        }
    }

    const byId = new Map(wardrobeItems.map(item => [item.id, item]));
    const byName = new Map();
    for (const item of wardrobeItems) {
        const key = String(item.name || "").trim().toLowerCase();
        if (key && !byName.has(key)) {
            byName.set(key, item);
        }
    }

    const matched = [];
    const seen = new Set();

    for (const entry of rawIds) {
        if (matched.length === 3) break;
        const token =
            typeof entry === "string"
                ? entry.trim()
                : entry && typeof entry.id === "string"
                  ? entry.id.trim()
                  : "";
        if (!token) continue;

        const found = byId.get(token) || byName.get(token.toLowerCase());
        if (found && !seen.has(found.id)) {
            matched.push(found);
            seen.add(found.id);
        }
    }

    if (matched.length === 0) {
        return { items: [], reason: "" };
    }

    const completed =
        matched.length < Math.min(3, wardrobeItems.length)
            ? pickFallbackOutfit(wardrobeItems, occasion, { existingItems: matched })
            : matched;

    return { items: completed, reason };
}

export default async function handler(req, res) {
    if (req.method !== "GET" && req.method !== "POST") {
        res.setHeader("Allow", "GET, POST");
        return res.status(405).json({ error: "Method not allowed." });
    }

    const { body, occasion } = readRequestOccasion(req);
    const excludeIds = Array.isArray(body.excludeIds)
        ? body.excludeIds.filter(id => typeof id === "string").slice(0, 12)
        : [];

    if (!process.env.MONGODB_URI) {
        return res.status(200).json({
            items: [],
            occasion,
            reason: "",
            source: "empty",
            usedWardrobeCount: 0,
            notice: "Connect MONGODB_URI to load your wardrobe and generate AI outfits."
        });
    }

    let wardrobeItems = [];
    try {
        wardrobeItems = await loadAllWardrobeItems({ includeImages: true });
    } catch (error) {
        console.error("[VISION AI] Could not load wardrobe items for outfit:", error);
        return res.status(500).json({
            error: "Could not load wardrobe items from MongoDB."
        });
    }

    if (wardrobeItems.length === 0) {
        return res.status(200).json({
            items: [],
            occasion,
            reason: "",
            source: "empty",
            usedWardrobeCount: 0,
            notice: "Add items in New Insight to generate today's outfit."
        });
    }

    const fallbackItems = pickFallbackOutfit(wardrobeItems, occasion, { excludeIds });

    const aiConfig = getAiConfig();
    if (!aiConfig) {
        return res.status(200).json({
            items: fallbackItems,
            occasion,
            reason: `Matched from your wardrobe for ${occasion}.`,
            source: "default",
            usedWardrobeCount: wardrobeItems.length,
            notice:
                "Showing smart wardrobe match. Add GEMINI_API_KEY or GROQ_API_KEY for live free AI outfit picks."
        });
    }

    const wardrobeCatalog = formatWardrobeForPrompt(wardrobeItems, { includeIds: true });
    const targetCount = Math.min(3, wardrobeItems.length);
    const excludeNote =
        excludeIds.length > 0 && wardrobeItems.length > targetCount
            ? `Try to pick a fresh combination and avoid repeating these exact item IDs if good alternatives exist: ${excludeIds.join(", ")}.`
            : "";

    const prompt = [
        "You are a practical personal stylist for the VISION Wardrobe app.",
        `Here is the user's FULL wardrobe (${wardrobeItems.length} items):`,
        wardrobeCatalog,
        `Occasion: ${occasion}.`,
        excludeNote,
        `Select EXACTLY ${targetCount} distinct items that form the best cohesive outfit for this occasion.`,
        "Prefer combining complementary categories (for example: Shirts or Outerwear + Pants + Footwear, or Accessories when helpful).",
        "ONLY use exact item IDs from the list above. Do not invent items.",
        'Return ONLY valid JSON with this shape: {"itemIds":["id1","id2","id3"],"reason":"1 short sentence explaining why this outfit suits the occasion."}'
    ]
        .filter(Boolean)
        .join("\n");

    try {
        const { text, provider, providerLabel, model } = await generateAiText({
            prompt,
            maxOutputTokens: 1024,
            jsonMode: true
        });

        const parsed = parseOutfitResponse(text, wardrobeItems, occasion);

        if (parsed.items.length === 0) {
            return res.status(200).json({
                items: fallbackItems,
                occasion,
                reason: `Matched from your wardrobe for ${occasion}.`,
                source: "fallback",
                usedWardrobeCount: wardrobeItems.length,
                notice: `${providerLabel} returned an invalid outfit format. Showing smart wardrobe match.`
            });
        }

        return res.status(200).json({
            items: parsed.items,
            occasion,
            reason:
                parsed.reason ||
                `AI selected these pieces from your wardrobe for ${occasion}.`,
            source: "ai",
            provider,
            providerLabel,
            model,
            usedWardrobeCount: wardrobeItems.length
        });
    } catch (error) {
        console.error(`[VISION AI] Outfit ${aiConfig.providerLabel} request failed:`, error);
        const notice =
            error?.status === 429
                ? `${aiConfig.providerLabel} free-tier rate limit reached. Showing smart wardrobe match.`
                : `Could not reach ${aiConfig.providerLabel}. Showing smart wardrobe match.`;
        return res.status(200).json({
            items: fallbackItems,
            occasion,
            reason: `Matched from your wardrobe for ${occasion}.`,
            source: "fallback",
            usedWardrobeCount: wardrobeItems.length,
            notice
        });
    }
}
