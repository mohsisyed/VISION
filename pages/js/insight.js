import "./shared.js";

const photoInput = document.getElementById("photo");
const preview = document.getElementById("preview");
const form = document.getElementById("upload-form");
const submitBtn = document.getElementById("submit-btn");
const message = document.getElementById("message");

const MAX_IMAGE_DIMENSION = 600;
const JPEG_QUALITY = 0.72;
const MAX_BASE64_LENGTH = 1_400_000;

let previewObjectUrl = null;
let preparedImageData = "";

function setMessage(text, type = "", link = null) {
    message.className = type;
    message.textContent = text;

    if (link) {
        message.append(" ");
        const anchor = document.createElement("a");
        anchor.href = link.href;
        anchor.textContent = link.label;
        message.appendChild(anchor);
    }
}

function revokePreviewUrl() {
    if (previewObjectUrl) {
        URL.revokeObjectURL(previewObjectUrl);
        previewObjectUrl = null;
    }
}

function compressImageToDataUrl(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();

        reader.onerror = () => reject(new Error("Could not read image file."));
        reader.onload = () => {
            const img = new Image();
            img.onerror = () => reject(new Error("Unsupported or invalid image file."));
            img.onload = () => {
                let { width, height } = img;
                const largestSide = Math.max(width, height);

                if (largestSide > MAX_IMAGE_DIMENSION) {
                    const scale = MAX_IMAGE_DIMENSION / largestSide;
                    width = Math.round(width * scale);
                    height = Math.round(height * scale);
                }

                const canvas = document.createElement("canvas");
                canvas.width = width;
                canvas.height = height;

                const ctx = canvas.getContext("2d");
                if (!ctx) {
                    reject(new Error("Canvas image compression is unavailable."));
                    return;
                }

                // Fill white background so transparent PNGs convert cleanly to JPEG.
                ctx.fillStyle = "#ffffff";
                ctx.fillRect(0, 0, width, height);
                ctx.drawImage(img, 0, 0, width, height);

                const dataUrl = canvas.toDataURL("image/jpeg", JPEG_QUALITY);
                if (dataUrl.length > MAX_BASE64_LENGTH) {
                    reject(new Error("Image is still too large after compression. Please choose a smaller photo."));
                    return;
                }

                resolve(dataUrl);
            };
            img.src = reader.result;
        };

        reader.readAsDataURL(file);
    });
}

photoInput.addEventListener("change", async () => {
    const file = photoInput.files[0];

    revokePreviewUrl();
    preparedImageData = "";

    if (!file) {
        preview.removeAttribute("src");
        preview.style.display = "none";
        setMessage("");
        return;
    }

    if (!file.type.startsWith("image/")) {
        photoInput.value = "";
        preview.removeAttribute("src");
        preview.style.display = "none";
        setMessage("Please select a valid image file.", "error");
        return;
    }

    previewObjectUrl = URL.createObjectURL(file);
    preview.src = previewObjectUrl;
    preview.style.display = "block";
    setMessage("Optimizing image for upload...");

    try {
        preparedImageData = await compressImageToDataUrl(file);
        setMessage("Image ready to save.");
    } catch (error) {
        preparedImageData = "";
        setMessage(error.message || "Could not process image.", "error");
    }
});

form.addEventListener("submit", async event => {
    event.preventDefault();

    const name = document.getElementById("name").value.trim();
    const category = document.getElementById("category").value;
    const priceRaw = document.getElementById("price").value;
    const price = Number(priceRaw);

    if (!name) {
        setMessage("Please enter an item name.", "error");
        return;
    }

    if (!category) {
        setMessage("Please select a category.", "error");
        return;
    }

    if (priceRaw === "" || !Number.isFinite(price) || price < 0) {
        setMessage("Please enter a valid non-negative price.", "error");
        return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = "Saving...";
    setMessage("Saving item to MongoDB...");

    try {
        const response = await fetch("/api/wardrobe", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                name,
                category,
                price: Math.round(price),
                image: preparedImageData
            })
        });

        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
            throw new Error(data.error || `Failed to save item (HTTP ${response.status}).`);
        }

        form.reset();
        revokePreviewUrl();
        preparedImageData = "";
        preview.removeAttribute("src");
        preview.style.display = "none";

        setMessage(
            `Saved "${data.item.name}" (${data.item.category}) to your wardrobe!`,
            "success",
            { href: "wardrobe.html", label: "View Wardrobe" }
        );
    } catch (error) {
        setMessage(
            error.message || "Could not save item. Check your API/MongoDB setup.",
            "error"
        );
    } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = "Save to Wardrobe";
    }
});

window.addEventListener("beforeunload", revokePreviewUrl);
