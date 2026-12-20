import { getOptionalSessionUser, getOwnerFilter } from "../_lib/auth.js";
import {
    ALLOWED_CATEGORIES,
    getItemsCollection,
    handleError,
    parseJsonBody,
    serializeItem,
    validateItemPayload
} from "../_lib/mongodb.js";

function getSortOption(sortParam) {
    switch (sortParam) {
        case "az":
            return { name: 1 };
        case "za":
            return { name: -1 };
        case "low-high":
            return { price: 1 };
        case "high-low":
            return { price: -1 };
        default:
            return { createdAt: -1, _id: -1 };
    }
}

export default async function handler(req, res) {
    try {
        const collection = await getItemsCollection();
        const user = await getOptionalSessionUser(req);
        const ownerFilter = getOwnerFilter(user);

        if (req.method === "GET") {
            const { category, sort } = req.query || {};
            const filter = { ...ownerFilter };

            if (
                typeof category === "string" &&
                category !== "All" &&
                ALLOWED_CATEGORIES.includes(category)
            ) {
                filter.category = category;
            }

            const docs = await collection
                .find(filter)
                .sort(getSortOption(sort))
                .toArray();

            return res.status(200).json({
                items: docs.map(serializeItem)
            });
        }

        if (req.method === "POST") {
            const body = parseJsonBody(req);
            const itemData = validateItemPayload(body);
            const now = new Date();

            const doc = {
                ...itemData,
                ...(user ? { userId: user.id } : {}),
                createdAt: now,
                updatedAt: now
            };

            const result = await collection.insertOne(doc);

            return res.status(201).json({
                item: serializeItem({ _id: result.insertedId, ...doc })
            });
        }

        res.setHeader("Allow", "GET, POST");
        return res.status(405).json({ error: "Method not allowed." });
    } catch (error) {
        return handleError(res, error);
    }
}
