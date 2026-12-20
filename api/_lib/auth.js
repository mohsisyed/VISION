import crypto from "node:crypto";
import { ObjectId } from "mongodb";
import { getSessionsCollection, getUsersCollection } from "./mongodb.js";

export const SESSION_COOKIE_NAME = "vision_session";
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SCRYPT_KEYLEN = 64;

export function normalizeEmail(email) {
    return typeof email === "string" ? email.trim().toLowerCase() : "";
}

export function validateSignupPayload(payload = {}) {
    const name = typeof payload.name === "string" ? payload.name.trim() : "";
    const email = normalizeEmail(payload.email);
    const password = typeof payload.password === "string" ? payload.password : "";

    if (!name) {
        const error = new Error("Full name is required.");
        error.statusCode = 400;
        throw error;
    }
    if (name.length > 80) {
        const error = new Error("Name must be 80 characters or fewer.");
        error.statusCode = 400;
        throw error;
    }

    if (!email || !EMAIL_RE.test(email) || email.length > 160) {
        const error = new Error("Please enter a valid email address.");
        error.statusCode = 400;
        throw error;
    }

    if (password.length < 6) {
        const error = new Error("Password must be at least 6 characters long.");
        error.statusCode = 400;
        throw error;
    }
    if (password.length > 128) {
        const error = new Error("Password must be 128 characters or fewer.");
        error.statusCode = 400;
        throw error;
    }

    return { name, email, password };
}

export function validateLoginPayload(payload = {}) {
    const email = normalizeEmail(payload.email);
    const password = typeof payload.password === "string" ? payload.password : "";

    if (!email || !EMAIL_RE.test(email)) {
        const error = new Error("Please enter a valid email address.");
        error.statusCode = 400;
        throw error;
    }

    if (!password) {
        const error = new Error("Password is required.");
        error.statusCode = 400;
        throw error;
    }

    return { email, password };
}

export function hashPassword(password) {
    const salt = crypto.randomBytes(16).toString("hex");
    const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN).toString("hex");
    return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
    if (typeof password !== "string" || typeof storedHash !== "string") {
        return false;
    }

    const parts = storedHash.split(":");
    if (parts.length !== 2) return false;

    const [salt, keyHex] = parts;
    if (!salt || !keyHex) return false;

    try {
        const expected = Buffer.from(keyHex, "hex");
        const actual = crypto.scryptSync(password, salt, expected.length);
        if (expected.length !== actual.length) return false;
        return crypto.timingSafeEqual(expected, actual);
    } catch {
        return false;
    }
}

export function hashSessionToken(token) {
    return crypto.createHash("sha256").update(token).digest("hex");
}

export function serializeUser(doc) {
    if (!doc) return null;
    return {
        id: doc._id.toString(),
        name: doc.name,
        email: doc.email,
        createdAt: doc.createdAt || null
    };
}

export function parseCookies(req) {
    const header = req?.headers?.cookie;
    if (!header || typeof header !== "string") return {};

    const cookies = {};
    for (const pair of header.split(";")) {
        const eqIndex = pair.indexOf("=");
        if (eqIndex === -1) continue;
        const key = pair.slice(0, eqIndex).trim();
        const rawValue = pair.slice(eqIndex + 1).trim();
        if (!key) continue;
        try {
            cookies[key] = decodeURIComponent(rawValue);
        } catch {
            cookies[key] = rawValue;
        }
    }
    return cookies;
}

function isSecureRequest(req) {
    const proto = String(req?.headers?.["x-forwarded-proto"] || "").toLowerCase();
    if (proto === "https") return true;
    if (proto === "http") return false;
    return Boolean(process.env.VERCEL) || process.env.NODE_ENV === "production";
}

function appendSetCookie(res, cookieValue) {
    const existing = res.getHeader?.("Set-Cookie");
    if (!existing) {
        res.setHeader("Set-Cookie", cookieValue);
    } else if (Array.isArray(existing)) {
        res.setHeader("Set-Cookie", [...existing, cookieValue]);
    } else {
        res.setHeader("Set-Cookie", [String(existing), cookieValue]);
    }
}

export function setSessionCookie(res, req, token, maxAgeSeconds = Math.floor(SESSION_TTL_MS / 1000)) {
    const attributes = [
        `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
        "Path=/",
        "HttpOnly",
        "SameSite=Lax",
        `Max-Age=${maxAgeSeconds}`
    ];

    if (isSecureRequest(req)) {
        attributes.push("Secure");
    }

    appendSetCookie(res, attributes.join("; "));
}

export function clearSessionCookie(res, req) {
    const attributes = [
        `${SESSION_COOKIE_NAME}=`,
        "Path=/",
        "HttpOnly",
        "SameSite=Lax",
        "Max-Age=0"
    ];

    if (isSecureRequest(req)) {
        attributes.push("Secure");
    }

    appendSetCookie(res, attributes.join("; "));
}

export async function createSession(userId) {
    const token = crypto.randomBytes(32).toString("base64url");
    const tokenHash = hashSessionToken(token);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);

    const sessions = await getSessionsCollection();
    await sessions.insertOne({
        tokenHash,
        userId: String(userId),
        createdAt: now,
        expiresAt
    });

    return { token, expiresAt };
}

export async function deleteSessionFromRequest(req) {
    const token = parseCookies(req)[SESSION_COOKIE_NAME];
    if (!token) return;

    const sessions = await getSessionsCollection();
    await sessions.deleteOne({ tokenHash: hashSessionToken(token) });
}

export async function getSessionUser(req) {
    if (!process.env.MONGODB_URI) return null;

    const token = parseCookies(req)[SESSION_COOKIE_NAME];
    if (!token) return null;

    const sessions = await getSessionsCollection();
    const session = await sessions.findOne({ tokenHash: hashSessionToken(token) });
    if (!session) return null;

    if (session.expiresAt && new Date(session.expiresAt).getTime() <= Date.now()) {
        await sessions.deleteOne({ _id: session._id });
        return null;
    }

    if (typeof session.userId !== "string" || !ObjectId.isValid(session.userId)) {
        await sessions.deleteOne({ _id: session._id });
        return null;
    }

    const users = await getUsersCollection();
    const user = await users.findOne(
        { _id: new ObjectId(session.userId) },
        { projection: { name: 1, email: 1, createdAt: 1 } }
    );

    if (!user) {
        await sessions.deleteOne({ _id: session._id });
        return null;
    }

    return serializeUser(user);
}

/**
 * Safely returns the current user if a session cookie exists, without failing
 * public/guest endpoints when the database is temporarily unavailable.
 */
export async function getOptionalSessionUser(req) {
    try {
        return await getSessionUser(req);
    } catch (error) {
        console.warn("[VISION AUTH] Could not resolve session user:", error.message);
        return null;
    }
}

export function getOwnerFilter(user) {
    return user ? { userId: user.id } : { userId: { $exists: false } };
}
