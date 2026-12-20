import "./shared.js";

let currentOutfitIds = [];
let outfitRequestCounter = 0;
let tipsRequestCounter = 0;

function resolveImageSrc(imageValue) {
    if (!imageValue) return "";

    if (
        imageValue.startsWith("data:image/") ||
        imageValue.startsWith("https://") ||
        imageValue.startsWith("http://")
    ) {
        return imageValue;
    }

    return `assets/images/${encodeURIComponent(imageValue)}`;
}

function renderOutfitSlots(grid, outfit) {
    const slots = grid.querySelectorAll(".pic_s");

    slots.forEach((slot, index) => {
        const item = outfit[index];
        slot.innerHTML = "";
        slot.removeAttribute("title");

        if (!item) {
            slot.textContent = outfit.length === 0 ? "Image" : "Add item";
            return;
        }

        const src = resolveImageSrc(item.image);
        if (src) {
            const img = document.createElement("img");
            img.src = src;
            img.alt = item.name;
            img.onerror = function () {
                this.remove();
            };
            slot.appendChild(img);
        }

        const label = document.createElement("span");
        label.className = "pic_label";
        label.textContent = item.name;

        const category = document.createElement("span");
        category.className = "pic_category";
        category.textContent = item.category;
        label.appendChild(category);

        slot.appendChild(label);
        slot.title = `${item.name} (${item.category}) - Rs. ${Number(item.price || 0).toLocaleString("en-PK")}`;
    });
}

async function loadAiOutfit({ occasion = "everyday wear", userTriggered = false, excludeIds = [] } = {}) {
    const grid = document.getElementById("today-outfit-grid");
    const reasonEl = document.getElementById("today-outfit-reason");
    const summaryEl = document.getElementById("today-outfit-summary");
    const statusEl = document.getElementById("outfit-status");
    const button = document.getElementById("refresh-outfit-btn");
    if (!grid || !reasonEl || !summaryEl || !statusEl || !button) return;

    const requestId = ++outfitRequestCounter;

    button.disabled = true;
    button.textContent = "Picking...";
    grid.classList.add("is-loading");
    statusEl.className = "ai-status";
    statusEl.textContent = userTriggered
        ? `Asking AI for a ${occasion} outfit from your wardrobe...`
        : "Checking AI outfit recommendation...";

    try {
        const response = await fetch("/api/outfit", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ occasion, excludeIds })
        });

        const data = await response.json().catch(() => ({}));
        if (requestId !== outfitRequestCounter) return;

        if (!response.ok) {
            throw new Error(data.error || `Request failed (HTTP ${response.status}).`);
        }

        const outfit = Array.isArray(data.items) ? data.items : [];
        currentOutfitIds = outfit.map(item => item.id).filter(Boolean);
        renderOutfitSlots(grid, outfit);

        if (outfit.length === 0) {
            reasonEl.textContent = "";
            summaryEl.textContent = data.notice || "Add items in New Insight to generate today's outfit.";
            statusEl.className = "ai-status";
            statusEl.textContent = "";
            return;
        }

        reasonEl.textContent = data.reason || "";

        const total = outfit.reduce((sum, item) => sum + Number(item.price || 0), 0);
        const names = outfit.map(item => item.name).join(" + ");
        summaryEl.textContent = `${names} | Total: Rs. ${total.toLocaleString("en-PK")}`;

        if (data.source === "ai") {
            const countText =
                data.usedWardrobeCount > 0
                    ? ` from ${data.usedWardrobeCount} wardrobe items`
                    : "";
            statusEl.className = "ai-status ai-active";
            const providerName = data.providerLabel || "AI";
            statusEl.textContent = `Picked by ${providerName} (${data.model})${countText}.`;
        } else {
            statusEl.className = "ai-status";
            statusEl.textContent = data.notice || "Showing smart wardrobe match.";
        }
    } catch {
        if (requestId !== outfitRequestCounter) return;
        statusEl.className = "ai-status error";
        statusEl.textContent = "Could not load AI outfit right now. Please try again.";
    } finally {
        if (requestId === outfitRequestCounter) {
            grid.classList.remove("is-loading");
            button.disabled = false;
            button.textContent = "New AI Outfit";
        }
    }
}

async function loadAiTips({ occasion = "everyday wear", userTriggered = false } = {}) {
    const tipsList = document.getElementById("ai-tips-list");
    const status = document.getElementById("tips-status");
    const button = document.getElementById("refresh-tips-btn");
    if (!tipsList || !status || !button) return;

    const requestId = ++tipsRequestCounter;

    button.disabled = true;
    button.textContent = "Loading...";
    status.className = "ai-status";
    status.textContent = userTriggered
        ? `Asking AI for ${occasion} tips...`
        : "Checking AI tips...";

    try {
        const response = await fetch("/api/tips", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ occasion })
        });

        const data = await response.json().catch(() => ({}));
        if (requestId !== tipsRequestCounter) return;

        if (!response.ok) {
            throw new Error(data.error || `Request failed (HTTP ${response.status}).`);
        }

        if (Array.isArray(data.tips) && data.tips.length > 0) {
            tipsList.innerHTML = "";
            data.tips.forEach(tipText => {
                const li = document.createElement("li");
                li.textContent = tipText;
                tipsList.appendChild(li);
            });
        }

        if (data.source === "ai") {
            const wardrobeNote =
                data.usedWardrobeCount > 0
                    ? ` using ${data.usedWardrobeCount} wardrobe items`
                    : "";
            const providerName = data.providerLabel || "AI";
            status.className = "ai-status ai-active";
            status.textContent = `Powered by ${providerName} (${data.model})${wardrobeNote}.`;
        } else {
            status.className = "ai-status";
            status.textContent = data.notice || "Showing default styling tips.";
        }
    } catch {
        if (requestId !== tipsRequestCounter) return;
        status.className = "ai-status error";
        status.textContent = "Could not load AI tips. Showing default styling tips.";
    } finally {
        if (requestId === tipsRequestCounter) {
            button.disabled = false;
            button.textContent = "Get AI Tips";
        }
    }
}

document.addEventListener("DOMContentLoaded", () => {
    const occasionSelect = document.getElementById("occasion-select");
    const refreshOutfitBtn = document.getElementById("refresh-outfit-btn");
    const refreshTipsBtn = document.getElementById("refresh-tips-btn");

    const getOccasion = () => (occasionSelect ? occasionSelect.value : "everyday wear");

    if (occasionSelect) {
        occasionSelect.addEventListener("change", () => {
            const occasion = getOccasion();
            currentOutfitIds = [];
            loadAiOutfit({ occasion, userTriggered: true });
            loadAiTips({ occasion, userTriggered: true });
        });
    }

    if (refreshOutfitBtn) {
        refreshOutfitBtn.addEventListener("click", () => {
            loadAiOutfit({
                occasion: getOccasion(),
                userTriggered: true,
                excludeIds: currentOutfitIds
            });
        });
    }

    if (refreshTipsBtn) {
        refreshTipsBtn.addEventListener("click", () => {
            loadAiTips({
                occasion: getOccasion(),
                userTriggered: true
            });
        });
    }

    const initialOccasion = getOccasion();
    loadAiOutfit({ occasion: initialOccasion, userTriggered: false });
    loadAiTips({ occasion: initialOccasion, userTriggered: false });
});
