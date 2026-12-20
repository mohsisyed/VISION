import { MongoClient } from "mongodb";

export const ALLOWED_CATEGORIES = [
    "Shirts",
    "Pants",
    "Shoes",
    "Footwear",
    "Outerwear",
    "Accessories"
];

export const ITEMS_COLLECTION = "items";
export const USERS_COLLECTION = "users";
export const SESSIONS_COLLECTION = "sessions";

const MAX_IMAGE_LENGTH = 1_500_000;
const SAFE_DATA_IMAGE_RE = /^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/;
const SAFE_FILENAME_RE = /^[a-zA-Z0-9._-]+$/;

/**
 * Returns a cached MongoClient promise across warm Vercel serverless invocations.
 */
function getClientPromise() {
    const uri = process.env.MONGODB_URI;

    if (!uri) {
        const error = new Error(
            "MONGODB_URI environment variable is not configured."
        );
        error.statusCode = 500;
        throw error;
    }

    if (!globalThis._mongoClientPromise) {
        const client = new MongoClient(uri, {
            maxPoolSize: 10
        });
        globalThis._mongoClientPromise = client.connect().catch(err => {
            globalThis._mongoClientPromise = null;
            throw err;
        });
    }

    return globalThis._mongoClientPromise;
}

export async function getDatabase() {
    const client = await getClientPromise();
    const dbName = process.env.MONGODB_DB || "vision_wardrobe";
    return client.db(dbName);
}

export async function getItemsCollection() {
    const db = await getDatabase();
    return db.collection(ITEMS_COLLECTION);
}

async function ensureAuthIndexes(db) {
    if (!globalThis._authIndexesPromise) {
        globalThis._authIndexesPromise = Promise.all([
            db.collection(USERS_COLLECTION).createIndex({ email: 1 }, { unique: true }),
            db.collection(SESSIONS_COLLECTION).createIndex({ tokenHash: 1 }, { unique: true }),
            db.collection(SESSIONS_COLLECTION).createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
        ]).catch(err => {
            globalThis._authIndexesPromise = null;
            throw err;
        });
    }

    return globalThis._authIndexesPromise;
}

export async function getUsersCollection() {
    const db = await getDatabase();
    await ensureAuthIndexes(db);
    return db.collection(USERS_COLLECTION);
}

export async function getSessionsCollection() {
    const db = await getDatabase();
    await ensureAuthIndexes(db);
    return db.collection(SESSIONS_COLLECTION);
}

export function serializeItem(doc) {
    return {
        id: doc._id.toString(),
        name: doc.name,
        category: doc.category,
        price: doc.price,
        image: doc.image || "",
        createdAt: doc.createdAt || null,
        updatedAt: doc.updatedAt || null
    };
}

export function parseJsonBody(req) {
    if (req.body == null) {
        return {};
    }

    if (typeof req.body === "string") {
        try {
            return JSON.parse(req.body);
        } catch {
            const error = new Error("Request body must be valid JSON.");
            error.statusCode = 400;
            throw error;
        }
    }

    if (typeof req.body === "object") {
        return req.body;
    }

    return {};
}

export function validateImageValue(image) {
    if (image == null || image === "") {
        return "";
    }

    if (typeof image !== "string") {
        const error = new Error("Image must be a string.");
        error.statusCode = 400;
        throw error;
    }

    const trimmed = image.trim();

    if (!trimmed) {
        return "";
    }

    if (trimmed.length > MAX_IMAGE_LENGTH) {
        const error = new Error(
            "Image is too large. Please upload a smaller image."
        );
        error.statusCode = 413;
        throw error;
    }

    if (SAFE_DATA_IMAGE_RE.test(trimmed)) {
        return trimmed;
    }

    if (SAFE_FILENAME_RE.test(trimmed)) {
        return trimmed;
    }

    try {
        const url = new URL(trimmed);
        if (url.protocol === "https:" || url.protocol === "http:") {
            return trimmed;
        }
    } catch {
        // Fall through to validation error.
    }

    const error = new Error(
        "Image must be a base64 image (jpeg/png/webp/gif), an http(s) URL, or a filename."
    );
    error.statusCode = 400;
    throw error;
}

export function validateItemPayload(payload, { partial = false } = {}) {
    const update = {};

    if (!partial || Object.prototype.hasOwnProperty.call(payload, "name")) {
        const name = typeof payload.name === "string" ? payload.name.trim() : "";
        if (!name) {
            const error = new Error("Item name is required.");
            error.statusCode = 400;
            throw error;
        }
        if (name.length > 100) {
            const error = new Error("Item name must be 100 characters or fewer.");
            error.statusCode = 400;
            throw error;
        }
        update.name = name;
    }

    if (!partial || Object.prototype.hasOwnProperty.call(payload, "category")) {
        const category =
            typeof payload.category === "string" ? payload.category.trim() : "";
        if (!ALLOWED_CATEGORIES.includes(category)) {
            const error = new Error(
                `Category must be one of: ${ALLOWED_CATEGORIES.join(", ")}.`
            );
            error.statusCode = 400;
            throw error;
        }
        update.category = category;
    }

    if (!partial || Object.prototype.hasOwnProperty.call(payload, "price")) {
        const priceNumber = Number(payload.price);
        if (
            payload.price === "" ||
            payload.price === null ||
            payload.price === undefined ||
            !Number.isFinite(priceNumber) ||
            priceNumber < 0
        ) {
            const error = new Error("Price must be a valid non-negative number.");
            error.statusCode = 400;
            throw error;
        }
        update.price = Math.round(priceNumber);
    }

    if (!partial || Object.prototype.hasOwnProperty.call(payload, "image")) {
        update.image = validateImageValue(payload.image);
    }

    return update;
}

export function handleError(res, error) {
    const statusCode = error?.statusCode || 500;
    if (statusCode >= 500) {
        console.error("[VISION API]", error);
    }

    return res.status(statusCode).json({
        error: error?.message || "Internal server error."
    });
}
