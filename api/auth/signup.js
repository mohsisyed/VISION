import {
    createSession,
    hashPassword,
    serializeUser,
    setSessionCookie,
    validateSignupPayload
} from "../_lib/auth.js";
import { getUsersCollection, handleError, parseJsonBody } from "../_lib/mongodb.js";

export default async function handler(req, res) {
    if (req.method !== "POST") {
        res.setHeader("Allow", "POST");
        return res.status(405).json({ error: "Method not allowed." });
    }

    try {
        const body = parseJsonBody(req);
        const { name, email, password } = validateSignupPayload(body);

        const users = await getUsersCollection();
        const existing = await users.findOne({ email }, { projection: { _id: 1 } });
        if (existing) {
            return res.status(409).json({
                error: "An account with this email already exists. Please log in instead."
            });
        }

        const now = new Date();
        const doc = {
            name,
            email,
            passwordHash: hashPassword(password),
            createdAt: now,
            updatedAt: now
        };

        let result;
        try {
            result = await users.insertOne(doc);
        } catch (error) {
            if (error?.code === 11000) {
                return res.status(409).json({
                    error: "An account with this email already exists. Please log in instead."
                });
            }
            throw error;
        }

        const { token } = await createSession(result.insertedId.toString());
        setSessionCookie(res, req, token);

        return res.status(201).json({
            user: serializeUser({ _id: result.insertedId, ...doc })
        });
    } catch (error) {
        return handleError(res, error);
    }
}
