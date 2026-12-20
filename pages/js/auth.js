import { getCurrentUser } from "./shared.js";

const DEFAULT_REDIRECT = "../../index.html";

function getSafeRedirectUrl() {
    const params = new URLSearchParams(window.location.search);
    const next = (params.get("next") || "").trim();

    if (!next) return DEFAULT_REDIRECT;
    if (next.startsWith("/") && !next.startsWith("//")) return next;
    if (/^[a-zA-Z0-9._/-]+\.html(\?[a-zA-Z0-9._=&-]*)?$/.test(next)) return next;

    return DEFAULT_REDIRECT;
}

function setMessage(el, text, type = "") {
    if (!el) return;
    el.textContent = text;
    el.className = type ? `auth-message ${type}` : "auth-message";
}

function wirePasswordToggles() {
    document.querySelectorAll(".toggle-password").forEach(button => {
        button.addEventListener("click", () => {
            const targetId = button.dataset.target;
            const input = targetId ? document.getElementById(targetId) : null;
            if (!input) return;

            const isHidden = input.type === "password";
            input.type = isHidden ? "text" : "password";
            button.textContent = isHidden ? "Hide" : "Show";
            button.setAttribute("aria-label", isHidden ? "Hide password" : "Show password");
            button.setAttribute("aria-pressed", String(isHidden));
        });
    });
}

async function showSignedInNoticeIfAuthenticated() {
    const notice = document.getElementById("signed-in-notice");
    if (!notice) return;

    const user = await getCurrentUser();
    if (!user) return;

    notice.hidden = false;
    notice.innerHTML = "";
    const text = document.createElement("span");
    text.textContent = `You are currently signed in as ${user.name} (${user.email}). `;
    const link = document.createElement("a");
    link.href = DEFAULT_REDIRECT;
    link.textContent = "Go to Home";
    notice.append(text, link);
}

function setupLoginForm() {
    const form = document.getElementById("login-form");
    if (!form) return;

    const submitBtn = document.getElementById("login-submit");
    const messageEl = document.getElementById("auth-message");

    form.addEventListener("submit", async event => {
        event.preventDefault();

        const email = document.getElementById("email").value.trim();
        const password = document.getElementById("password").value;

        if (!email || !password) {
            setMessage(messageEl, "Please enter your email and password.", "error");
            return;
        }

        submitBtn.disabled = true;
        submitBtn.textContent = "Logging in...";
        setMessage(messageEl, "Checking your account...", "info");

        try {
            const response = await fetch("/api/auth/login", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email, password })
            });

            const data = await response.json().catch(() => ({}));
            if (!response.ok) {
                throw new Error(data.error || `Login failed (HTTP ${response.status}).`);
            }

            setMessage(messageEl, `Welcome back, ${data.user?.name || ""}! Redirecting...`, "success");
            window.location.href = getSafeRedirectUrl();
        } catch (error) {
            setMessage(
                messageEl,
                error.message || "Could not log in right now. Please try again.",
                "error"
            );
            submitBtn.disabled = false;
            submitBtn.textContent = "Log In";
        }
    });
}

function setupSignupForm() {
    const form = document.getElementById("signup-form");
    if (!form) return;

    const submitBtn = document.getElementById("signup-submit");
    const messageEl = document.getElementById("auth-message");

    form.addEventListener("submit", async event => {
        event.preventDefault();

        const name = document.getElementById("name").value.trim();
        const email = document.getElementById("email").value.trim();
        const password = document.getElementById("password").value;
        const confirmPassword = document.getElementById("confirm-password").value;

        if (!name) {
            setMessage(messageEl, "Please enter your full name.", "error");
            return;
        }

        if (!email) {
            setMessage(messageEl, "Please enter a valid email address.", "error");
            return;
        }

        if (password.length < 6) {
            setMessage(messageEl, "Password must be at least 6 characters long.", "error");
            return;
        }

        if (password !== confirmPassword) {
            setMessage(messageEl, "Passwords do not match.", "error");
            return;
        }

        submitBtn.disabled = true;
        submitBtn.textContent = "Creating account...";
        setMessage(messageEl, "Creating your VISION account...", "info");

        try {
            const response = await fetch("/api/auth/signup", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ name, email, password })
            });

            const data = await response.json().catch(() => ({}));
            if (!response.ok) {
                throw new Error(data.error || `Sign up failed (HTTP ${response.status}).`);
            }

            setMessage(
                messageEl,
                `Account created for ${data.user?.name || email}! Redirecting...`,
                "success"
            );
            window.location.href = getSafeRedirectUrl();
        } catch (error) {
            setMessage(
                messageEl,
                error.message || "Could not create account right now. Please try again.",
                "error"
            );
            submitBtn.disabled = false;
            submitBtn.textContent = "Create Account";
        }
    });
}

document.addEventListener("DOMContentLoaded", () => {
    wirePasswordToggles();
    showSignedInNoticeIfAuthenticated();
    setupLoginForm();
    setupSignupForm();
});
