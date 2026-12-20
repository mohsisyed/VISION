import { ObjectId } from "mongodb";
import { getOptionalSessionUser, getOwnerFilter } from "../_lib/auth.js";
import {
    getItemsCollection,
    handleError,
    parseJsonBody,
    serializeItem,
    validateItemPayload
} from "../_lib/mongodb.js";

function parseObjectId(id) {
    if (typeof id !== "string" || !ObjectId.isValid(id)) {
        const error = new Error("Invalid item ID.");
        error.statusCode = 400;
        throw error;
    }
    return new ObjectId(id);
}

export default async function handler(req, res) {
    try {
        const { id } = req.query || {};
        const objectId = parseObjectId(id);
        const collection = await getItemsCollection();
        const user = await getOptionalSessionUser(req);
        const query = { _id: objectId, ...getOwnerFilter(user) };

        if (req.method === "GET") {
            const doc = await collection.findOne(query);
            if (!doc) {
                return res.status(404).json({ error: "Item not found." });
            }
            return res.status(200).json({ item: serializeItem(doc) });
        }

        if (req.method === "PATCH") {
            const body = parseJsonBody(req);
            const updates = validateItemPayload(body, { partial: true });

            if (Object.keys(updates).length === 0) {
                return res.status(400).json({
                    error: "Provide at least one field to update."
                });
            }

            updates.updatedAt = new Date();

            const result = await collection.findOneAndUpdate(
                query,
                { $set: updates },
                { returnDocument: "after" }
            );

            if (!result) {
                return res.status(404).json({ error: "Item not found." });
            }

            return res.status(200).json({ item: serializeItem(result) });
        }

        if (req.method === "DELETE") {
            const result = await collection.deleteOne(query);

            if (result.deletedCount === 0) {
                return res.status(404).json({ error: "Item not found." });
            }

            return res.status(200).json({ ok: true, id });
        }

        res.setHeader("Allow", "GET, PATCH, DELETE");
        return res.status(405).json({ error: "Method not allowed." });
    } catch (error) {
        return handleError(res, error);
    }
}
