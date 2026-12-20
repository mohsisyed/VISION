# VISION Wardrobe

VISION Wardrobe connected to **MongoDB Atlas** and **Vercel AI Gateway** through **Vercel Serverless API routes** (`/api/*`).

## Project Structure

```text
vision-wardrobe/
├── index.html                  # Home page (Today Outfit + AI Tips)
├── pages/
│   ├── html/
│   │   ├── wardrobe.html       # View, filter, sort, select, delete items
│   │   └── insight.html        # Add new item (with image compression)
│   ├── css/
│   │   ├── shared.css
│   │   ├── home.css
│   │   ├── wardrobe.css
│   │   └── insight.css
│   └── js/
│       ├── shared.js
│       ├── home.js             # Loads Today Outfit & Vercel AI tips
│       ├── wardrobe.js
│       └── insight.js
├── api/
│   ├── _lib/
│   │   ├── ai.js               # Shared AI Gateway & full-wardrobe helpers
│   │   └── mongodb.js          # Cached MongoClient & validation helpers
│   ├── health.js               # GET /api/health
│   ├── outfit.js               # GET/POST /api/outfit (AI Today Outfit picker)
│   ├── tips.js                 # GET/POST /api/tips (Vercel AI SDK 7)
│   └── wardrobe/
│       ├── index.js            # GET /api/wardrobe, POST /api/wardrobe
│       └── [id].js             # GET, PATCH, DELETE /api/wardrobe/:id
├── scripts/
│   └── seed.js                 # Optional starter data loader
├── .env.example
├── .gitignore
├── package.json
└── vercel.json
```

## API Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Ping MongoDB and return item count |
| `GET` / `POST` | `/api/outfit` | Pick a 3-item Today Outfit from the full wardrobe for the selected occasion via Vercel AI Gateway (with smart occasion fallback) |
| `GET` / `POST` | `/api/tips` | Generate 3 AI styling tips via Vercel AI Gateway (uses all wardrobe items from MongoDB) |
| `GET` | `/api/wardrobe` | List items (supports `?category=` and `?sort=`) |
| `POST` | `/api/wardrobe` | Add a new clothing item (`name`, `category`, `price`, `image`) |
| `GET` | `/api/wardrobe/:id` | Get a single item by MongoDB ObjectId |
| `PATCH` | `/api/wardrobe/:id` | Update fields on an item |
| `DELETE` | `/api/wardrobe/:id` | Delete an item |

## 1. Set Up MongoDB Atlas

1. Create a free cluster at [MongoDB Atlas](https://www.mongodb.com/atlas).
2. Under **Database Access**, create a database user with **Read and write to any database**.
3. Under **Network Access**, allow connections from Vercel (`0.0.0.0/0` for serverless deployments).
4. Click **Connect → Drivers** and copy your connection string (`mongodb+srv://...`).

## 2. Set Up Vercel AI Gateway (for Tips)

1. In your Vercel dashboard, open **AI Gateway → API Keys**.
2. Click **Create key** and copy it (`AI_GATEWAY_API_KEY`).
3. *(Optional)* Change `AI_MODEL` (default: `openai/gpt-5-mini`) to any model listed in Vercel AI Gateway.
   *(Note: When deployed on Vercel, AI Gateway can also authenticate via Vercel OIDC automatically.)*

## 3. Run Locally (Optional)

Requires **Node.js 22+**.

```bash
npm install
cp .env.example .env.local
# Edit .env.local and add MONGODB_URI and AI_GATEWAY_API_KEY

# Optional: load the 6 starter items into MongoDB
npm run seed

# Start local frontend + Vercel API routes
npx vercel dev
```

## 4. Deploy on Vercel

### Option A: GitHub → Vercel (Recommended)
1. Push this `vision-wardrobe` folder to a GitHub repository.
2. Go to [vercel.com/new](https://vercel.com/new) and import the repo.
3. In **Environment Variables**, add:
   - `MONGODB_URI` = your MongoDB Atlas connection string
   - `MONGODB_DB` = `vision_wardrobe` (optional; defaults to `vision_wardrobe`)
   - `AI_GATEWAY_API_KEY` = your Vercel AI Gateway API key
   - `AI_MODEL` = `openai/gpt-5-mini` (optional)
4. Leave **Build Command** and **Output Directory** empty (Vercel auto-serves static files + `/api` serverless functions).
5. Click **Deploy**.

### Option B: Vercel CLI
```bash
npm install -g vercel
vercel login
vercel
vercel env add MONGODB_URI
vercel env add MONGODB_DB
vercel env add AI_GATEWAY_API_KEY
vercel --prod
```

## 5. Verify Deployment

1. Open `https://<your-project>.vercel.app/api/health` — you should see `{"ok":true,"database":"vision_wardrobe","itemCount":...}`.
2. Open `/` — **Today Outfit** loads items from MongoDB, and **Tips** calls `/api/tips` using Vercel AI Gateway (with fallback default tips if no key is configured).
3. Open **New Insight** to add items and **My Wardrobe** to filter, sort, build outfits, and delete items.
