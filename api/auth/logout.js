import { clearSessionCookie, deleteSessionFromRequest } from "../_lib/auth.js";
import { handleError } from "../_lib/mongodb.js";

export default async function handler(req, res) {
    if (req.method !== "POST") {
        res.setHeader("Allow", "POST");
        return res.status(405).json({ error: "Method not allowed." });
    }

    try {
        if (process.env.MONGODB_URI) {
            await deleteSessionFromRequest(req);
        }
        clearSessionCookie(res, req);
        return res.status(200).json({ ok: true });
    } catch (error) {
        clearSessionCookie(res, req);
        return handleError(res, error);
    }
}
