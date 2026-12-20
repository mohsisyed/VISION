import { getOptionalSessionUser, getOwnerFilter } from "./_lib/auth.js";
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
        prefer: /blazer|suit|coat|shirt|dress|formal shoe|dress shoe|leather shoe|oxford|loafer|heel|derby|monk|trouser|chino|slacks|watch|tie|belt|sherwani|waistcoat|kurta/i,
        avoid: /hoodie|gym|jogger|short|flip|slipper|sandal|sneaker|trainer|runner|track/i
    },
    {
        match: /\b(office|work|business|meeting|professional|official)\b/i,
        prefer: /shirt|polo|blazer|coat|chino|trouser|slacks|formal shoe|dress shoe|leather shoe|loafer|oxford|derby|belt|watch|bag/i,
        avoid: /hoodie|gym|jogger|short|flip|slipper|track/i
    },
    {
        match: /traditional|festive|eid|cultural|desi/i,
        prefer: /kurta|shalwar|kameez|waistcoat|sherwani|khussa|peshawari|sandal|loafer|shawl|watch/i,
        avoid: /hoodie|gym|jogger|track/i
    },
    {
        match: /gym|sport|workout|athletic|run/i,
        prefer: /tee|t-shirt|short|jogger|track|hoodie|running shoe|sport shoe|gym shoe|sneaker|runner|trainer|cap|sock/i,
        avoid: /blazer|suit|loafer|oxford|heel|tie/i
    },
    {
        match: /casual|hangout|weekend|coffee|everyday/i,
        prefer: /shirt|tee|t-shirt|polo|hoodie|jacket|jean|chino|\bshoes?\b|sneaker|boot|loafer|cap|bag|sunglass/i,
        avoid: /sherwani|tie/i
    }
];

const CORE_CATEGORY_BONUS = {
    Shirts: 1,
    Pants: 1,
    Shoes: 2,
    Footwear: 1
};

export function getOutfitSlotGroup(category) {
    if (category === "Shoes" || category === "Footwear") {
        return "Shoes";
    }
    return category;
}

function isShoeItem(item) {
    return getOutfitSlotGroup(item?.category) === "Shoes";
}

function scoreItemForOccasion(item, occasion) {
    const text = String(item.name || "");
    const rule = OCCASION_KEYWORDS.find(entry => entry.match.test(occasion));
    let score = CORE_CATEGORY_BONUS[item.category] || 0;
    if (!rule) return score;

    if (rule.prefer.test(text)) score += 3;
    if (rule.avoid.test(text)) score -= 3;
    return score;
}

/**
 * Ensures the outfit contains a Shoes or Footwear item whenever the wardrobe has one.
 */
export function ensureShoesInOutfit(outfit, wardrobeItems, occasion = "everyday wear", { excludeIds = [] } = {}) {
    if (!Array.isArray(outfit) || !Array.isArray(wardrobeItems) || wardrobeItems.length === 0) {
        return outfit || [];
    }

    if (outfit.some(isShoeItem)) {
        return outfit;
    }

    const excludeSet = new Set(excludeIds.filter(Boolean));
    const chosenIds = new Set(outfit.map(item => item.id));
    const bestShoe = wardrobeItems
        .filter(item => isShoeItem(item) && !chosenIds.has(item.id))
        .map((item, index) => ({
            item,
            index,
            score:
                scoreItemForOccasion(item, occasion) -
                (excludeSet.has(item.id) ? 4 : 0)
        }))
        .sort((a, b) => b.score - a.score || a.index - b.index)[0]?.item;

    if (!bestShoe) return outfit;

    const next = [...outfit];
    if (next.length < Math.min(3, wardrobeItems.length)) {
        next.push(bestShoe);
        return next;
    }

    // Prefer replacing a duplicate slot group or a non-core item (e.g., Accessories/Outerwear).
    const groupCounts = new Map();
    for (const item of next) {
        const group = getOutfitSlotGroup(item.category);
        groupCounts.set(group, (groupCounts.get(group) || 0) + 1);
    }

    let replaceIndex = -1;
    for (let i = next.length - 1; i >= 0; i--) {
        if ((groupCounts.get(getOutfitSlotGroup(next[i].category)) || 0) > 1) {
            replaceIndex = i;
            break;
        }
    }

    if (replaceIndex === -1) {
        for (let i = next.length - 1; i >= 0; i--) {
            if (next[i].category !== "Shirts" && next[i].category !== "Pants") {
                replaceIndex = i;
                break;
            }
        }
    }

    if (replaceIndex === -1) {
        replaceIndex = next.length - 1;
    }

    next[replaceIndex] = bestShoe;
    return next;
}

/**
 * Picks up to 3 diverse-category items suited to the occasion.
 * Prioritizes including Shoes/Footwear when available in the wardrobe.
 */
export function pickFallbackOutfit(items, occasion = "everyday wear", { excludeIds = [], existingItems = [] } = {}) {
    if (!Array.isArray(items) || items.length === 0) return [];

    const maxCount = Math.min(3, items.length);
    const excludeSet = new Set(excludeIds.filter(Boolean));
    const chosen = [...existingItems].slice(0, maxCount);
    const chosenIds = new Set(chosen.map(item => item.id));
    const usedGroups = new Set(chosen.map(item => getOutfitSlotGroup(item.category)));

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

    // Reserve a Shoes/Footwear slot first if available and not already chosen.
    if (chosen.length < maxCount && !usedGroups.has("Shoes")) {
        const shoePick = ranked.find(isShoeItem);
        if (shoePick) {
            chosen.push(shoePick);
            chosenIds.add(shoePick.id);
            usedGroups.add("Shoes");
        }
    }

    // First pass: prefer distinct outfit slot groups so the outfit reads like a complete look.
    for (const item of ranked) {
        if (chosen.length === maxCount) break;
        const group = getOutfitSlotGroup(item.category);
        if (!usedGroups.has(group) && !chosenIds.has(item.id)) {
            chosen.push(item);
            chosenIds.add(item.id);
            usedGroups.add(group);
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

    // Keep consistent display order: Tops/Outerwear -> Pants -> Shoes -> Accessories.
    const SLOT_ORDER = {
        Shirts: 1,
        Outerwear: 2,
        Pants: 3,
        Shoes: 4,
        Accessories: 5
    };
    chosen.sort(
        (a, b) =>
            (SLOT_ORDER[getOutfitSlotGroup(a.category)] || 9) -
            (SLOT_ORDER[getOutfitSlotGroup(b.category)] || 9)
    );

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

    return {
        items: ensureShoesInOutfit(completed, wardrobeItems, occasion),
        reason
    };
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
        const user = await getOptionalSessionUser(req);
        wardrobeItems = await loadAllWardrobeItems({
            includeImages: true,
            filter: getOwnerFilter(user)
        });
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
        "Prefer combining complementary categories (for example: Shirts or Outerwear + Pants + Shoes or Footwear, or Accessories when helpful).",
        "If the wardrobe includes any Shoes or Footwear items, always include one in the outfit.",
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
