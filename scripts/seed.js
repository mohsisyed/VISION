import fs from "node:fs";
import path from "node:path";
import { MongoClient } from "mongodb";

function loadEnvFile(filename) {
    const filePath = path.resolve(process.cwd(), filename);
    if (!fs.existsSync(filePath)) return;

    const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
    for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || line.startsWith("#")) continue;

        const eqIndex = line.indexOf("=");
        if (eqIndex === -1) continue;

        const key = line.slice(0, eqIndex).trim();
        let value = line.slice(eqIndex + 1).trim();

        if (
            (value.startsWith("\"") && value.endsWith("\"")) ||
            (value.startsWith("'") && value.endsWith("'"))
        ) {
            value = value.slice(1, -1);
        }

        if (!process.env[key]) {
            process.env[key] = value;
        }
    }
}

loadEnvFile(".env.local");
loadEnvFile(".env");

const STARTER_ITEMS = [
    {
        seedKey: "w-1",
        name: "Blue Shirt",
        category: "Shirts",
        price: 3200,
        image: "blue-shirt.jpg"
    },
    {
        seedKey: "w-2",
        name: "Grey Hoodie",
        category: "Outerwear",
        price: 4800,
        image: "grey-hoodie.jpg"
    },
    {
        seedKey: "w-3",
        name: "Black Jeans",
        category: "Pants",
        price: 4000,
        image: "black-jeans.jpg"
    },
    {
        seedKey: "w-4",
        name: "Khaki Chinos",
        category: "Pants",
        price: 3800,
        image: "khaki-chinos.jpg"
    },
    {
        seedKey: "w-5",
        name: "Black Boots",
        category: "Footwear",
        price: 7500,
        image: "black-boots.jpg"
    },
    {
        seedKey: "w-6",
        name: "Brown Loafers",
        category: "Footwear",
        price: 6200,
        image: "brown-loafers.jpg"
    },
    {
        seedKey: "w-7",
        name: "Classic White Shoes",
        category: "Shoes",
        price: 5500,
        image: "white-shoes.jpg"
    }
];

async function run() {
    const uri = process.env.MONGODB_URI;
    if (!uri) {
        console.error("Missing MONGODB_URI. Add it to .env.local or your environment.");
        process.exit(1);
    }

    const dbName = process.env.MONGODB_DB || "vision_wardrobe";
    const client = new MongoClient(uri);

    try {
        await client.connect();
        const collection = client.db(dbName).collection("items");
        const now = new Date();
        let inserted = 0;

        for (const item of STARTER_ITEMS) {
            const result = await collection.updateOne(
                { seedKey: item.seedKey },
                {
                    $setOnInsert: {
                        ...item,
                        createdAt: now,
                        updatedAt: now
                    }
                },
                { upsert: true }
            );
            if (result.upsertedCount > 0) inserted += 1;
        }

        console.log(
            `Seed complete for "${dbName}.items": ${inserted} inserted, ${STARTER_ITEMS.length - inserted} already present.`
        );
    } finally {
        await client.close();
    }
}

run().catch(err => {
    console.error("Seed failed:", err);
    process.exit(1);
});
