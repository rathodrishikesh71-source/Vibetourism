//========================================
// VIBE TOURISM - shared helpers (API, login session, toast, navbar)
// Har page pe config.js ke baad aur script.js se pehle load hota hai.
//========================================
(function () {
    const API = (window.VIBE_API || "").replace(/\/$/, "");
    const KEY = "vibe_session";

    //---------- session (login state) ----------
    const session = {
        get() { try { return JSON.parse(localStorage.getItem(KEY)); } catch (_) { return null; } },
        set(data) { localStorage.setItem(KEY, JSON.stringify(data)); },
        clear() { localStorage.removeItem(KEY); },
        user() { const s = this.get(); return s ? s.user : null; },
        isAdmin() { const u = this.user(); return !!u && u.role === "admin"; }
    };

    //---------- API call ----------
    async function api(path, opts = {}) {
        const s = session.get();
        const headers = { "Content-Type": "application/json" };
        if (s && s.token) headers.Authorization = "Bearer " + s.token;
        let res;
        try {
            res = await fetch(API + path, {
                method: opts.method || "GET",
                headers,
                body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined
            });
        } catch (_) {
            throw new Error("Server se connect nahi ho paya. Check karo ki server chal raha hai (npm start).");
        }
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            // token expire/galat ho gaya -> logout kar do
            if (res.status === 401 && s) { session.clear(); }
            const err = new Error(data.error || "Kuch gadbad ho gayi, dobara try karo");
            err.status = res.status;
            throw err;
        }
        return data;
    }

    //---------- small utils ----------
    const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const money = n => "₹" + Number(n || 0).toLocaleString("en-IN");
    const stars = r => { const f = Math.round(r); return "★".repeat(f) + "☆".repeat(5 - f); };
    const dateText = d => { const t = new Date(d.includes("T") ? d : d.replace(" ", "T") + "Z"); return isNaN(t) ? d : t.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }); };
    const qs = new URLSearchParams(location.search);
    // login ke baad sirf apni site ke page pe wapas bhejo (open redirect se bachne ke liye)
    const safeNext = v => (/^[a-z0-9_-]+\.html(\?[\w=&%.-]*)?$/i.test(v || "") ? v : "");

    //---------- toast message ----------
    function toast(msg, type) {
        let box = document.getElementById("vtToast");
        if (!box) { box = document.createElement("div"); box.id = "vtToast"; box.setAttribute("role", "status"); document.body.appendChild(box); }
        const t = document.createElement("div");
        t.className = "vt-toast " + (type || "ok");
        t.textContent = msg;
        box.appendChild(t);
        setTimeout(() => t.classList.add("hide"), 3800);
        setTimeout(() => t.remove(), 4300);
    }

    //---------- navbar: Login / Account / Admin ----------
    function setupNav() {
        const u = session.user();
        const right = document.querySelector(".nav-right");
        const menu = document.querySelector(".nav-menu");
        const label = u ? u.name.split(" ")[0] : "Login";
        const href = u ? "account.html" : "login.html";
        const icon = u ? "fa-solid fa-circle-user" : "fa-regular fa-user";
        const current = location.pathname.split("/").pop() || "index.html";

        if (right) {
            const dm = document.createElement("button");
            dm.className = "dark-mode";
            dm.type = "button";
            dm.setAttribute("aria-label", "Dark mode");
            dm.innerHTML = localStorage.getItem("vibe_dark") === "1" ? '<i class="fa-solid fa-sun"></i>' : '<i class="fa-solid fa-moon"></i>';
            right.insertBefore(dm, right.firstChild);

            const a = document.createElement("a");
            a.className = "nav-login";
            a.href = href;
            a.innerHTML = `<i class="${icon}"></i> <span ${u ? "" : 'data-i18n="Login"'}>${esc(label)}</span>`;
            right.insertBefore(a, right.querySelector(".book-btn"));
        }
        if (menu) {
            // mobile me .nav-right chhup jata hai, isliye menu me bhi daalo
            const li = document.createElement("li");
            li.className = "nav-auth-li";
            li.innerHTML = `<a href="${href}" ${u ? "" : 'data-i18n="Login"'}>${esc(u ? u.name : "Login")}</a>`;
            menu.appendChild(li);
            if (session.isAdmin()) {
                const adm = document.createElement("li");
                adm.innerHTML = `<a href="admin.html" class="${current === "admin.html" ? "active" : ""}" data-i18n="Admin">Admin</a>`;
                menu.appendChild(adm);
            }
            const dmLi = document.createElement("li");
            dmLi.className = "nav-auth-li";
            dmLi.innerHTML = `<button type="button" class="dark-mode" aria-label="Dark mode">${localStorage.getItem("vibe_dark") === "1" ? '<i class="fa-solid fa-sun"></i>' : '<i class="fa-solid fa-moon"></i>'}</button>`;
            menu.appendChild(dmLi);
            const book = document.createElement("li");
            book.className = "nav-auth-li";
            book.innerHTML = `<a href="booking.html" data-i18n="Book Now">Book Now</a>`;
            menu.appendChild(book);
        }
    }

    window.Vibe = { API, api, session, esc, money, stars, dateText, qs, safeNext, toast };
    document.addEventListener("DOMContentLoaded", setupNav);
})();
