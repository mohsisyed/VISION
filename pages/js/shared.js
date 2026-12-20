const page = document.body.dataset.page;

const homeLink = page === "home" ? "index.html" : "../../index.html";
const wardrobeLink = page === "home" ? "pages/html/wardrobe.html" : "wardrobe.html";
const insightLink = page === "home" ? "pages/html/insight.html" : "insight.html";
const loginLink = page === "home" ? "pages/html/login.html" : "login.html";
const signupLink = page === "home" ? "pages/html/signup.html" : "signup.html";

const headerPlaceholder = document.getElementById("site-header");
const footerPlaceholder = document.getElementById("site-footer");

// Fallback injection only if a page still uses placeholder divs.
if (headerPlaceholder && !headerPlaceholder.querySelector("header")) {
    headerPlaceholder.innerHTML = `
        <header>
            <a href="${homeLink}" class="logo">VISION</a>
            <button class="menu-toggle" type="button" aria-label="Toggle navigation" aria-expanded="false">☰</button>
            <nav>
                <a href="${homeLink}" ${page === "home" ? 'aria-current="page"' : ""}>Home</a>
                <a href="${wardrobeLink}" ${page === "wardrobe" ? 'aria-current="page"' : ""}>Wardrobe</a>
                <a href="${insightLink}" ${page === "insight" ? 'aria-current="page"' : ""}>New Insight</a>
                <a href="${loginLink}" class="nav-auth" ${page === "login" ? 'aria-current="page"' : ""}>Login</a>
                <a href="${signupLink}" class="nav-auth nav-signup" ${page === "signup" ? 'aria-current="page"' : ""}>Sign Up</a>
            </nav>
        </header>
    `;
}

if (footerPlaceholder && !footerPlaceholder.querySelector("footer")) {
    footerPlaceholder.innerHTML = `
        <footer>
            <p>© Vision Wardrobe</p>
        </footer>
    `;
}

const menuButton = document.querySelector("header .menu-toggle");
const nav = document.querySelector("header nav");

if (menuButton && nav) {
    menuButton.addEventListener("click", () => {
        nav.classList.toggle("active");
        menuButton.setAttribute(
            "aria-expanded",
            String(nav.classList.contains("active"))
        );
    });
}

let cachedUserPromise = null;

export async function getCurrentUser() {
    if (!cachedUserPromise) {
        cachedUserPromise = fetch("/api/auth/me", { credentials: "same-origin" })
            .then(async response => {
                if (!response.ok) return null;
                const data = await response.json().catch(() => ({}));
                return data?.user || null;
            })
            .catch(() => null);
    }
    return cachedUserPromise;
}

function renderAuthenticatedNav(user) {
    const headerNav = document.querySelector("header nav");
    if (!headerNav || !user) return;

    headerNav.querySelectorAll(".nav-auth, .nav-user, .nav-logout-btn").forEach(el => el.remove());

    const firstName = String(user.name || "Account").trim().split(/\s+/)[0];
    const badge = document.createElement("span");
    badge.className = "nav-user";
    badge.textContent = `Hi, ${firstName}`;
    badge.title = user.email || user.name || "";

    const logoutBtn = document.createElement("button");
    logoutBtn.type = "button";
    logoutBtn.className = "nav-logout-btn";
    logoutBtn.textContent = "Logout";

    logoutBtn.addEventListener("click", async () => {
        logoutBtn.disabled = true;
        logoutBtn.textContent = "Logging out...";

        try {
            await fetch("/api/auth/logout", {
                method: "POST",
                credentials: "same-origin"
            });
        } catch {
            // Even if network fails, navigate to refresh state cleanly.
        }

        try {
            localStorage.removeItem("vision_selected_items");
        } catch {
            // Ignore storage errors.
        }

        window.location.href = loginLink;
    });

    headerNav.append(badge, logoutBtn);
}

// Keep header navigation in sync with the active session across all pages.
getCurrentUser().then(user => {
    if (user) {
        renderAuthenticatedNav(user);
    }
});

export function loadLazyImages() {
    const images = document.querySelectorAll("img[data-src]");

    if ("IntersectionObserver" in window) {
        const observer = new IntersectionObserver(entries => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    const image = entry.target;
                    image.src = image.dataset.src;
                    image.removeAttribute("data-src");
                    observer.unobserve(image);
                }
            });
        });

        images.forEach(image => observer.observe(image));
    } else {
        images.forEach(image => {
            image.src = image.dataset.src;
            image.removeAttribute("data-src");
        });
    }
}
