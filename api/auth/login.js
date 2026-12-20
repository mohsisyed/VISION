import {
    createSession,
    serializeUser,
    setSessionCookie,
    validateLoginPayload,
    verifyPassword
} from "../_lib/auth.js";
import { getUsersCollection, handleError, parseJsonBody } from "../_lib/mongodb.js";

export default async function handler(req, res) {
    if (req.method !== "POST") {
        res.setHeader("Allow", "POST");
        return res.status(405).json({ error: "Method not allowed." });
    }

    try {
        const body = parseJsonBody(req);
        const { email, password } = validateLoginPayload(body);

        const users = await getUsersCollection();
        const user = await users.findOne({ email });

        if (!user || !verifyPassword(password, user.passwordHash)) {
            return res.status(401).json({
                error: "Invalid email or password."
            });
        }

        const { token } = await createSession(user._id.toString());
        setSessionCookie(res, req, token);

        return res.status(200).json({
            user: serializeUser(user)
        });
    } catch (error) {
        return handleError(res, error);
    }
}
