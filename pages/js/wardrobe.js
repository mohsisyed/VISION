import { loadLazyImages } from "./shared.js";

const SELECTION_STORAGE_KEY = "vision_selected_items";

function loadSavedSelectionIds() {
    try {
        const raw = localStorage.getItem(SELECTION_STORAGE_KEY);
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? new Set(parsed) : new Set();
    } catch {
        return new Set();
    }
}

function saveSelectionIds(selectedIds) {
    try {
        localStorage.setItem(SELECTION_STORAGE_KEY, JSON.stringify([...selectedIds]));
    } catch {
        // Ignore storage quota or privacy mode errors.
    }
}

function resolveImageSrc(imageValue) {
    if (!imageValue) return "";

    if (
        imageValue.startsWith("data:image/") ||
        imageValue.startsWith("https://") ||
        imageValue.startsWith("http://")
    ) {
        return imageValue;
    }

    return `../../assets/images/${encodeURIComponent(imageValue)}`;
}

document.addEventListener("DOMContentLoaded", () => {
    let wardrobeItems = [];
    let selectedIds = loadSavedSelectionIds();
    let currentCategory = "All";
    let currentSort = "default";

    const wardrobeGrid = document.getElementById("wardrobe-grid");
    const wardrobeSummary = document.getElementById("wardrobe-summary");
    const clearSelectionBtn = document.getElementById("clear-selection");
    const statusMessage = document.getElementById("status-message");
    const filterButtons = document.getElementById("filter-buttons");
    const sortOptions = document.getElementById("sort-options");

    function setStatus(text, isError = false) {
        statusMessage.textContent = text;
        statusMessage.classList.toggle("error", isError);
    }

    function filterWardrobe() {
        if (currentCategory === "All") {
            return wardrobeItems;
        }
        return wardrobeItems.filter(item => item.category === currentCategory);
    }

    function sortWardrobe(items) {
        const sortedItems = [...items];

        if (currentSort === "az") {
            sortedItems.sort((a, b) => a.name.localeCompare(b.name));
        } else if (currentSort === "za") {
            sortedItems.sort((a, b) => b.name.localeCompare(a.name));
        } else if (currentSort === "low-high") {
            sortedItems.sort((a, b) => a.price - b.price);
        } else if (currentSort === "high-low") {
            sortedItems.sort((a, b) => b.price - a.price);
        }

        return sortedItems;
    }

    function createEmptyState(text, link = null) {
        const empty = document.createElement("div");
        empty.className = "empty-state";
        empty.textContent = text;

        if (link) {
            empty.append(" ");
            const anchor = document.createElement("a");
            anchor.href = link.href;
            anchor.textContent = link.label;
            empty.appendChild(anchor);
        }

        return empty;
    }

    function renderWardrobe(itemsToRender) {
        wardrobeGrid.innerHTML = "";

        if (itemsToRender.length === 0) {
            const isCompletelyEmpty = wardrobeItems.length === 0;
            wardrobeGrid.appendChild(
                createEmptyState(
                    isCompletelyEmpty
                        ? "Your wardrobe is empty."
                        : "No clothing items found in this category.",
                    isCompletelyEmpty
                        ? { href: "insight.html", label: "Add your first item" }
                        : null
                )
            );
            return;
        }

        itemsToRender.forEach(item => {
            const isSelected = selectedIds.has(item.id);

            const card = document.createElement("div");
            card.className = "clothing";
            card.dataset.id = item.id;
            card.setAttribute("role", "button");
            card.setAttribute("tabindex", "0");
            card.setAttribute("aria-pressed", String(isSelected));

            if (isSelected) {
                card.classList.add("selected");
            }

            const imageBox = document.createElement("div");
            imageBox.className = "image";

            const src = resolveImageSrc(item.image);
            if (src) {
                const image = document.createElement("img");
                image.alt = item.name;
                image.dataset.src = src;
                image.className = "lazy-image";

                image.onerror = function () {
                    this.remove();
                    imageBox.textContent = item.name;
                };

                imageBox.appendChild(image);
            } else {
                imageBox.textContent = item.name;
            }

            const title = document.createElement("h3");
            title.textContent = item.name;

            const category = document.createElement("p");
            category.textContent = `Category: ${item.category}`;

            const cardFooter = document.createElement("div");
            cardFooter.className = "card-footer";

            const price = document.createElement("p");
            price.className = "price";
            price.textContent = `Rs. ${Number(item.price).toLocaleString("en-PK")}`;

            const deleteBtn = document.createElement("button");
            deleteBtn.type = "button";
            deleteBtn.className = "delete-btn";
            deleteBtn.textContent = "Delete";
            deleteBtn.setAttribute("aria-label", `Delete ${item.name}`);

            cardFooter.append(price, deleteBtn);
            card.append(imageBox, title, category, cardFooter);
            wardrobeGrid.appendChild(card);
        });

        loadLazyImages();
    }

    function updateWardrobe() {
        const filteredItems = filterWardrobe();
        const sortedItems = sortWardrobe(filteredItems);
        renderWardrobe(sortedItems);
    }

    function updateWardrobeSummary() {
        const selectedItems = wardrobeItems.filter(item => selectedIds.has(item.id));
        const totalValue = selectedItems.reduce((sum, item) => sum + Number(item.price), 0);
        const itemNames = selectedItems.map(item => item.name).join(", ");
        const details = selectedItems.length > 0 ? ` (${itemNames})` : "";

        wardrobeSummary.textContent =
            `Selected Items: ${selectedItems.length}${details} | ` +
            `Total Outfit Value: Rs. ${totalValue.toLocaleString("en-PK")}`;

        clearSelectionBtn.hidden = selectedItems.length === 0;
    }

    function toggleCardSelection(card) {
        const itemId = card.dataset.id;
        if (!itemId) return;

        if (selectedIds.has(itemId)) {
            selectedIds.delete(itemId);
            card.classList.remove("selected");
            card.setAttribute("aria-pressed", "false");
        } else {
            selectedIds.add(itemId);
            card.classList.add("selected");
            card.setAttribute("aria-pressed", "true");
        }

        saveSelectionIds(selectedIds);
        updateWardrobeSummary();
    }

    async function deleteItem(itemId, button) {
        const item = wardrobeItems.find(entry => entry.id === itemId);
        if (!item) return;

        const confirmed = window.confirm(`Remove "${item.name}" from your wardrobe?`);
        if (!confirmed) return;

        button.disabled = true;
        button.textContent = "Deleting...";

        try {
            const response = await fetch(`/api/wardrobe/${encodeURIComponent(itemId)}`, {
                method: "DELETE"
            });

            const data = await response.json().catch(() => ({}));
            if (!response.ok) {
                throw new Error(data.error || `Delete failed (HTTP ${response.status}).`);
            }

            wardrobeItems = wardrobeItems.filter(entry => entry.id !== itemId);
            selectedIds.delete(itemId);
            saveSelectionIds(selectedIds);
            setStatus(`Deleted "${item.name}".`);
            updateWardrobe();
            updateWardrobeSummary();
        } catch (error) {
            button.disabled = false;
            button.textContent = "Delete";
            setStatus(error.message || "Could not delete item.", true);
        }
    }

    async function loadWardrobeFromApi() {
        setStatus("Loading wardrobe from MongoDB...");

        try {
            const response = await fetch("/api/wardrobe");
            const data = await response.json().catch(() => ({}));

            if (!response.ok) {
                throw new Error(data.error || `Failed to load wardrobe (HTTP ${response.status}).`);
            }

            wardrobeItems = Array.isArray(data.items) ? data.items : [];

            // Drop any saved IDs that no longer exist in the database.
            const validIds = new Set(wardrobeItems.map(item => item.id));
            selectedIds = new Set([...selectedIds].filter(id => validIds.has(id)));
            saveSelectionIds(selectedIds);

            setStatus("");
            updateWardrobe();
            updateWardrobeSummary();
        } catch (error) {
            setStatus(
                error.message || "Unable to reach /api/wardrobe. Run with Vercel dev or deploy to Vercel.",
                true
            );
            wardrobeGrid.innerHTML = "";
            wardrobeGrid.appendChild(
                createEmptyState("Could not load wardrobe items.")
            );
            updateWardrobeSummary();
        }
    }

    filterButtons.addEventListener("click", event => {
        const clickedButton = event.target.closest("button");
        if (!clickedButton) return;

        currentCategory = clickedButton.dataset.category;

        filterButtons.querySelectorAll("button").forEach(button => {
            button.classList.remove("active");
        });
        clickedButton.classList.add("active");

        updateWardrobe();
    });

    sortOptions.addEventListener("change", () => {
        currentSort = sortOptions.value;
        updateWardrobe();
    });

    clearSelectionBtn.addEventListener("click", () => {
        selectedIds.clear();
        saveSelectionIds(selectedIds);
        wardrobeGrid.querySelectorAll(".clothing.selected").forEach(card => {
            card.classList.remove("selected");
            card.setAttribute("aria-pressed", "false");
        });
        updateWardrobeSummary();
    });

    wardrobeGrid.addEventListener("click", event => {
        const deleteBtn = event.target.closest(".delete-btn");
        if (deleteBtn) {
            event.stopPropagation();
            const card = deleteBtn.closest(".clothing");
            if (card) {
                deleteItem(card.dataset.id, deleteBtn);
            }
            return;
        }

        const clickedCard = event.target.closest(".clothing");
        if (!clickedCard) return;

        toggleCardSelection(clickedCard);
    });

    wardrobeGrid.addEventListener("keydown", event => {
        if (event.key !== "Enter" && event.key !== " ") return;
        if (event.target.closest(".delete-btn")) return;

        const card = event.target.closest(".clothing");
        if (!card) return;

        event.preventDefault();
        toggleCardSelection(card);
    });

    loadWardrobeFromApi();
});
