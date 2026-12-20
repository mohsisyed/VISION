import { getDatabase, ITEMS_COLLECTION, USERS_COLLECTION, handleError } from "./_lib/mongodb.js";

export default async function handler(req, res) {
    if (req.method !== "GET") {
        res.setHeader("Allow", "GET");
        return res.status(405).json({ error: "Method not allowed." });
    }

    try {
        const db = await getDatabase();
        await db.command({ ping: 1 });
        const [itemCount, userCount] = await Promise.all([
            db.collection(ITEMS_COLLECTION).countDocuments(),
            db.collection(USERS_COLLECTION).countDocuments()
        ]);

        return res.status(200).json({
            ok: true,
            database: db.databaseName,
            itemCount,
            userCount
        });
    } catch (error) {
        return handleError(res, error);
    }
}
