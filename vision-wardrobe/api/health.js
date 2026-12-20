import { getDatabase, ITEMS_COLLECTION, handleError } from "./_lib/mongodb.js";

export default async function handler(req, res) {
    if (req.method !== "GET") {
        res.setHeader("Allow", "GET");
        return res.status(405).json({ error: "Method not allowed." });
    }

    try {
        const db = await getDatabase();
        await db.command({ ping: 1 });
        const itemCount = await db.collection(ITEMS_COLLECTION).countDocuments();

        return res.status(200).json({
            ok: true,
            database: db.databaseName,
            itemCount
        });
    } catch (error) {
        return handleError(res, error);
    }
}
