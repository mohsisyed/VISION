# VISION Wardrobe

VISION Wardrobe connected to **MongoDB Atlas** and **free-tier AI (Google Gemini or Groq)** through **Vercel Serverless API routes** (`/api/*`). No credit card required.

## Project Structure

```text
vision-wardrobe/
├── index.html                  # Home page (Today Outfit + AI Tips)
├── pages/
│   ├── html/
│   │   ├── wardrobe.html       # View, filter, sort, select, delete items (includes Shoes)
│   │   ├── insight.html        # Add new item (with image compression & Shoes category)
│   │   ├── login.html          # User login page
│   │   └── signup.html         # User sign-up page
│   ├── css/
│   │   ├── shared.css
│   │   ├── home.css
│   │   ├── wardrobe.css
│   │   ├── insight.css
│   │   └── auth.css
│   └── js/
│       ├── shared.js           # Nav toggle & session-aware header state
│       ├── home.js             # Loads Today Outfit & AI tips
│       ├── wardrobe.js
│       ├── insight.js
│       └── auth.js             # Login & sign-up form handling
├── api/
│   ├── _lib/
│   │   ├── ai.js               # Direct Google Gemini / Groq REST helpers
│   │   ├── auth.js             # scrypt password hashing & MongoDB session helpers
│   │   └── mongodb.js          # Cached MongoClient & validation helpers
│   ├── auth/
│   │   ├── login.js            # POST /api/auth/login
│   │   ├── logout.js           # POST /api/auth/logout
│   │   ├── me.js               # GET /api/auth/me
│   │   └── signup.js           # POST /api/auth/signup
│   ├── health.js               # GET /api/health
│   ├── outfit.js               # GET/POST /api/outfit (AI Today Outfit picker, includes Shoes)
│   ├── tips.js                 # GET/POST /api/tips (AI Styling Tips)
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
| `GET` | `/api/health` | Ping MongoDB and return item and user counts |
| `POST` | `/api/auth/signup` | Create a new user account and set an HttpOnly session cookie |
| `POST` | `/api/auth/login` | Log in with email and password and set an HttpOnly session cookie |
| `POST` | `/api/auth/logout` | Revoke the active session and clear the session cookie |
| `GET` | `/api/auth/me` | Return the currently signed-in user (or `null`) |
| `GET` / `POST` | `/api/outfit` | Pick a 3-item Today Outfit (including `Shoes` / `Footwear` when available) via Google Gemini or Groq with smart occasion fallback |
| `GET` / `POST` | `/api/tips` | Generate 3 AI styling tips via Google Gemini or Groq (uses the active wardrobe from MongoDB) |
| `GET` | `/api/wardrobe` | List items (supports `?category=` including `Shoes` and `?sort=`) |
| `POST` | `/api/wardrobe` | Add a new clothing item (`name`, `category`, `price`, `image`) |
| `GET` | `/api/wardrobe/:id` | Get a single item by MongoDB ObjectId |
| `PATCH` | `/api/wardrobe/:id` | Update fields on an item |
| `DELETE` | `/api/wardrobe/:id` | Delete an item |

> **Account Wardrobe Scoping:** When signed in, each user's wardrobe items, Today Outfit, and AI tips are scoped to their account. When browsing signed out, legacy items without a `userId` remain accessible.

## 1. Set Up MongoDB Atlas

1. Create a free cluster at [MongoDB Atlas](https://www.mongodb.com/atlas).
2. Under **Database Access**, create a database user with **Read and write to any database**.
3. Under **Network Access**, allow connections from Vercel (`0.0.0.0/0` for serverless deployments).
4. Click **Connect → Drivers** and copy your connection string (`mongodb+srv://...`).

## 2. Get a Free AI API Key (No Credit Card Required)

Pick **either** provider (you only need one):

### Option A: Google Gemini (Google AI Studio)
1. Go to [Google AI Studio](https://aistudio.google.com/apikey) and sign in with a Google account.
2. Click **Create API key** (no billing or credit card required for the free tier).
3. Save it as `GEMINI_API_KEY` in Vercel Environment Variables.
4. Default model: `gemini-3.5-flash-lite` (override with `AI_MODEL` if desired).

### Option B: Groq (Free Tier)
1. Go to [Groq Console](https://console.groq.com/keys) and sign up for a free account.
2. Click **Create API Key** (no credit card required).
3. Save it as `GROQ_API_KEY` in Vercel Environment Variables.
4. Default model: `openai/gpt-oss-120b` (override with `AI_MODEL` if desired, e.g. `openai/gpt-oss-20b` or `qwen/qwen3.8-27b`).

*(If you set both keys, `GEMINI_API_KEY` is used by default; set `AI_PROVIDER=groq` to prefer Groq.)*

## 3. Run Locally (Optional)

Requires **Node.js 22+**.

```bash
npm install
cp .env.example .env.local
# Edit .env.local and add MONGODB_URI plus GEMINI_API_KEY or GROQ_API_KEY

# Optional: load the 7 starter items (including Shoes) into MongoDB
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
   - `GEMINI_API_KEY` = your Google AI Studio key **OR** `GROQ_API_KEY` = your Groq API key
   - `AI_PROVIDER` = `gemini` or `groq` (optional; only needed if both keys are set)
   - `AI_MODEL` = optional model override
   *(If upgrading from the old setup, you can remove `AI_GATEWAY_API_KEY` and `AI_MODEL=openai/gpt-5-mini`, then redeploy.)*
4. Leave **Build Command** and **Output Directory** empty (Vercel auto-serves static files + `/api` serverless functions).
5. Click **Deploy** (or **Redeploy** if already deployed).

### Option B: Vercel CLI
```bash
npm install -g vercel
vercel login
vercel
vercel env add MONGODB_URI
vercel env add MONGODB_DB
vercel env add GEMINI_API_KEY   # or: vercel env add GROQ_API_KEY
vercel --prod
```

## 5. Verify Deployment

1. Open `https://<your-project>.vercel.app/api/health` — you should see `{"ok":true,"database":"vision_wardrobe","itemCount":...}`.
2. Open `/` — **Today Outfit** loads items from MongoDB, and **Tips** calls `/api/tips` using Google Gemini or Groq (with fallback default tips if no key is configured).
3. Open **New Insight** to add items and **My Wardrobe** to filter, sort, build outfits, and delete items.
