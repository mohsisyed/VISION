const page = document.body.dataset.page;

const homeLink = page === "home" ? "index.html" : "../../index.html";
const wardrobeLink = page === "home" ? "pages/html/wardrobe.html" : "wardrobe.html";
const insightLink = page === "home" ? "pages/html/insight.html" : "insight.html";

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
