//========================================
// VIBE TOURISM JAVASCRIPT (common UI - har page pe)
// Booking / packages / login / admin ka logic alag files me hai: booking.js, packages.js, auth.js, account.js, admin.js
//========================================

//==============================
// Sticky Navbar
//==============================
const header = document.querySelector("header");

if (header) {
    const paintHeader = () => {
        if (window.scrollY > 80) {
            header.style.background = "#023047";
            header.style.boxShadow = "0 5px 20px rgba(0,0,0,.2)";
        } else {
            header.style.background = "transparent";
            header.style.boxShadow = "none";
        }
    };
    window.addEventListener("scroll", paintHeader);
    paintHeader();
}

//==============================
// Back To Top Button
//==============================
const topBtn = document.getElementById("topBtn");

if (topBtn) {
    window.addEventListener("scroll", () => {
        topBtn.style.display = window.scrollY > 400 ? "block" : "none";
    });
    topBtn.onclick = () => window.scrollTo({ top: 0, behavior: "smooth" });
}

//========================================
// Mobile Menu
//========================================
const menuToggle = document.querySelector(".menu-toggle");
const navMenu = document.querySelector(".nav-menu");

if (menuToggle && navMenu) {
    menuToggle.addEventListener("click", () => navMenu.classList.toggle("show"));
}

//========================================
// Active Navigation (highlight current page)
//========================================
// (nav links baad me api.js se bhi add hote hain, isliye click par delegation use kiya)
const currentPage = window.location.pathname.split("/").pop() || "index.html";

document.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll(".nav-menu a").forEach(link => {
        link.classList.toggle("active", link.getAttribute("href") === currentPage);
    });
});

document.addEventListener("click", e => {
    if (e.target.closest(".nav-menu a") && navMenu) navMenu.classList.remove("show");
});

//========================================
// Dark Mode (button navbar me api.js add karta hai, choice yaad rehti hai)
//========================================
if (localStorage.getItem("vibe_dark") === "1") document.body.classList.add("dark");

document.addEventListener("click", e => {
    const btn = e.target.closest(".dark-mode");
    if (!btn) return;
    const on = document.body.classList.toggle("dark");
    localStorage.setItem("vibe_dark", on ? "1" : "0");
    document.querySelectorAll(".dark-mode").forEach(b => { b.innerHTML = on ? '<i class="fa-solid fa-sun"></i>' : '<i class="fa-solid fa-moon"></i>'; });
});

//========================================
// Simple Scroll Animation
//========================================
const sections = document.querySelectorAll("section");

const revealSection = () => {
    sections.forEach(section => {
        if (section.getBoundingClientRect().top < window.innerHeight - 100) {
            section.classList.add("show-section");
        }
    });
};

window.addEventListener("scroll", revealSection);
window.addEventListener("load", revealSection);
revealSection();

//========================================
// Language (English / हिन्दी / मराठी)
//========================================
const I18N = {
    "Home": { hi: "होम", mr: "मुख्यपृष्ठ" },
    "Destinations": { hi: "गंतव्य", mr: "ठिकाणे" },
    "Packages": { hi: "पैकेज", mr: "पॅकेजेस" },
    "Gallery": { hi: "गैलरी", mr: "गॅलरी" },
    "About": { hi: "हमारे बारे में", mr: "आमच्याबद्दल" },
    "Contact": { hi: "संपर्क", mr: "संपर्क" },
    "Book Now": { hi: "अभी बुक करें", mr: "आत्ता बुक करा" },
    "Login": { hi: "लॉगिन", mr: "लॉगिन" },
    "Admin": { hi: "एडमिन", mr: "अ‍ॅडमिन" }
};

const HERO = {
    en: ["Explore The World <br><span>With Vibe Tourism</span>", "Discover breathtaking destinations and unforgettable travel experiences."],
    hi: ["दुनिया घूमिए <br><span>Vibe Tourism के साथ</span>", "खूबसूरत जगहों की खोज करें और यादगार यात्रा का आनंद लें।"],
    mr: ["जग फिरा <br><span>Vibe Tourism सोबत</span>", "सुंदर पर्यटन स्थळांचा आनंद घ्या आणि अविस्मरणीय आठवणी तयार करा."]
};
const LANG_NAMES = { en: "English", hi: "हिन्दी", mr: "मराठी" };

let currentLang = localStorage.getItem("vibe_lang") || "en";
const isHome = !!document.querySelector(".hero .welcome-text");

function applyLanguage(code) {
    currentLang = code;
    localStorage.setItem("vibe_lang", code);

    const select = document.querySelector(".language");
    if (select) select.value = LANG_NAMES[code];

    // navbar wagairah (sirf wahi elements jinka translation hai)
    document.querySelectorAll(".nav-menu a, .book-btn, [data-i18n]").forEach(el => {
        const key = el.dataset.en || el.dataset.i18n || el.textContent.trim();
        if (!I18N[key]) return;
        el.dataset.en = key;
        el.textContent = code === "en" ? key : I18N[key][code];
    });

    // hero text sirf home page pe badlo (baaki pages ka title na chhede)
    if (isHome) {
        const title = document.querySelector(".hero-content h1");
        const subtitle = document.querySelector(".hero-content p");
        if (title && subtitle) {
            title.innerHTML = HERO[code][0];
            subtitle.innerHTML = HERO[code][1];
        }
    }
}

const languageSelect = document.querySelector(".language");
if (languageSelect) {
    languageSelect.addEventListener("change", function () {
        const code = Object.keys(LANG_NAMES).find(k => LANG_NAMES[k] === this.value) || "en";
        applyLanguage(code);
    });
}

// api.js ne navbar me jo links jode wo bhi translate ho jayein
document.addEventListener("DOMContentLoaded", () => { if (currentLang !== "en") applyLanguage(currentLang); else if (languageSelect) languageSelect.value = "English"; });

//========================================
// Hero Text Animation (home page, sirf English me)
//========================================
const heroTitle = document.querySelector(".hero-content h1");
const texts = ["Explore The World", "Discover Hidden Places", "Travel Without Limits", "Create Beautiful Memories"];
let index = 0;

if (heroTitle && isHome) {
    setInterval(() => {
        if (currentLang !== "en") return;      // Hindi/Marathi chuni ho to text mat badlo
        index = (index + 1) % texts.length;
        heroTitle.innerHTML = `${texts[index]} <br><span>With Vibe Tourism</span>`;
    }, 3000);
}

//========================================
// Home page Search -> packages page pe results
//========================================
const searchForm = document.querySelector(".search-form");

if (searchForm) {
    const dateInput = searchForm.querySelector("input[type=date]");
    if (dateInput) dateInput.min = new Date().toISOString().slice(0, 10);

    searchForm.addEventListener("submit", e => {
        e.preventDefault();
        const q = searchForm.querySelector("input[type=text]").value.trim();
        const date = dateInput ? dateInput.value : "";
        const guests = parseInt(searchForm.querySelector("select").value) || 1;
        const p = new URLSearchParams();
        if (q) p.set("q", q);
        if (date) p.set("date", date);
        p.set("guests", guests);
        location.href = "packages.html?" + p.toString();
    });
}

//========================================
// Newsletter Form (ab database me save hota hai)
//========================================
const newsletter = document.querySelector(".newsletter-form");

if (newsletter) {
    newsletter.addEventListener("submit", async e => {
        e.preventDefault();
        const btn = newsletter.querySelector("button");
        const email = newsletter.querySelector("input[type=email]").value;
        btn.disabled = true;
        try {
            const r = await Vibe.api("/api/newsletter", { method: "POST", body: { email } });
            Vibe.toast("🎉 " + r.message);
            newsletter.reset();
        } catch (err) {
            Vibe.toast(err.message, "err");
        } finally {
            btn.disabled = false;
        }
    });
}

//========================================
// Contact Form
//========================================
const contactForm = document.querySelector(".contact-form");

if (contactForm) {
    contactForm.addEventListener("submit", async e => {
        e.preventDefault();
        const btn = contactForm.querySelector("button[type=submit]");
        const f = new FormData(contactForm);
        const oldText = btn.textContent;
        btn.disabled = true;
        btn.textContent = "Sending...";
        try {
            await Vibe.api("/api/contact", {
                method: "POST",
                body: { name: f.get("name"), email: f.get("email"), phone: f.get("phone"), subject: f.get("subject"), message: f.get("message") }
            });
            Vibe.toast("📩 Thank you for reaching out! We'll get back to you within 24 hours.");
            contactForm.reset();
        } catch (err) {
            Vibe.toast(err.message, "err");
        } finally {
            btn.disabled = false;
            btn.textContent = oldText;
        }
    });
}

//========================================
// Destination / Package Filter Buttons (delegation: dynamic buttons/cards pe bhi chalta hai)
//========================================
document.addEventListener("click", e => {
    const btn = e.target.closest(".filter-btn");
    if (!btn) return;
    document.querySelectorAll(".filter-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");

    const filter = btn.getAttribute("data-filter");
    document.querySelectorAll("[data-category]").forEach(card => {
        card.style.display = (filter === "all" || card.getAttribute("data-category") === filter) ? "" : "none";
    });
});

//========================================
// Gallery Lightbox
//========================================
const galleryItems = document.querySelectorAll(".gallery-item img");
const lightbox = document.querySelector(".lightbox");
const lightboxImg = document.querySelector(".lightbox img");
const lightboxClose = document.querySelector(".lightbox-close");

if (galleryItems.length && lightbox && lightboxImg) {
    galleryItems.forEach(img => {
        img.addEventListener("click", () => {
            lightboxImg.src = img.src;
            lightbox.classList.add("active");
        });
    });

    if (lightboxClose) lightboxClose.addEventListener("click", () => lightbox.classList.remove("active"));

    lightbox.addEventListener("click", e => {
        if (e.target === lightbox) lightbox.classList.remove("active");
    });

    document.addEventListener("keydown", e => {
        if (e.key === "Escape") lightbox.classList.remove("active");
    });
}
