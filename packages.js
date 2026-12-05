//========================================
// PACKAGES - database se cards, like / save / reviews
// Agar server band ho to HTML me likhe hue purane cards dikhte rehte hain.
//========================================
(function () {
    const { api, esc, money, stars, session, toast, qs, dateText } = Vibe;
    const box = document.querySelector(".package-container[data-live]");
    if (!box) return;

    const compact = box.hasAttribute("data-compact");            // home page: chhote cards
    const limit = parseInt(box.dataset.limit) || 100;
    const query = (qs.get("q") || "").trim();
    const carry = new URLSearchParams();                         // search se aayi date/guests booking tak le jao
    if (qs.get("date")) carry.set("date", qs.get("date"));
    if (qs.get("guests")) carry.set("guests", qs.get("guests"));

    const daysText = d => d ? `${d} Day${d > 1 ? "s" : ""} • ${d - 1} Night${d - 1 === 1 ? "" : "s"}` : "";
    const ratingHTML = p => p.review_count
        ? `${stars(p.avg_rating)} (${p.avg_rating}) <span class="vt-muted">· ${p.review_count} review${p.review_count > 1 ? "s" : ""}</span>`
        : `<span class="vt-muted">No reviews yet</span>`;

    function cardHTML(p) {
        const link = new URLSearchParams(carry); link.set("package", p.id);
        const incl = !compact && p.includes.length
            ? `<div class="package-includes">${p.includes.map(i => `<span>${esc(i)}</span>`).join("")}</div>` : "";
        const old = p.old_price ? `<small>${money(p.old_price)}</small> ` : "";
        const actions = compact ? "" : `
            <div class="vt-card-actions">
                <button type="button" class="vt-icon-btn ${p.liked ? "on" : ""}" data-act="like" aria-label="Like"><i class="fa-solid fa-heart"></i> <span>${p.likes}</span></button>
                <button type="button" class="vt-icon-btn ${p.saved ? "on" : ""}" data-act="save" aria-label="Save"><i class="fa-solid fa-bookmark"></i></button>
                <button type="button" class="vt-icon-btn" data-act="reviews"><i class="fa-solid fa-comment"></i> Reviews</button>
            </div>`;
        return `
        <div class="package-card" data-category="${esc(p.category)}" data-id="${p.id}">
            ${p.badge ? `<span class="package-badge">${esc(p.badge)}</span>` : ""}
            <img src="${esc(p.image_url)}" alt="${esc(p.title)}" loading="lazy">
            <div class="package-content">
                <h3>${esc(p.title)}</h3>
                <p>${esc(daysText(p.duration_days))}${p.location ? " • " + esc(p.location) : ""}</p>
                ${incl}
                <span class="price">${old}${money(p.price)}</span>
                <div class="package-rating">${ratingHTML(p)}</div>
                <a href="booking.html?${link.toString()}" class="package-btn">Book Now</a>
                ${actions}
            </div>
        </div>`;
    }

    function buildFilters(places) {
        const bar = document.querySelector(".filter-bar");
        if (!bar || compact) return;
        const cats = [...new Set(places.map(p => p.category).filter(Boolean))];
        bar.innerHTML = `<button class="filter-btn active" data-filter="all">All</button>` +
            cats.map(c => `<button class="filter-btn" data-filter="${esc(c)}">${esc(c.charAt(0).toUpperCase() + c.slice(1))}</button>`).join("");
    }

    async function load() {
        const p = new URLSearchParams({ limit, sort: "oldest" });
        if (query) p.set("q", query);
        let places;
        try { places = await api("/api/places?" + p.toString()); }
        catch (err) { console.warn("Packages API nahi mili, purane cards dikh rahe hain:", err.message); return; }

        if (query && !compact) {
            const note = document.createElement("div");
            note.className = "vt-search-note";
            note.innerHTML = `Results for “${esc(query)}” — ${places.length} package${places.length === 1 ? "" : "s"} · <a href="packages.html">Show all packages</a>`;
            box.parentNode.insertBefore(note, box);
        }
        if (!places.length) {
            box.innerHTML = `<div class="vt-empty"><i class="fa-regular fa-compass"></i>
                <h3>${query ? "Is naam ka koi package nahi mila" : "Abhi koi package available nahi hai"}</h3>
                <p>${query ? "Doosra naam try karo ya hamse custom trip ke liye baat karo." : "Thodi der baad wapas aao."}</p>
                <a href="${query ? "contact.html" : "index.html"}" class="package-btn">${query ? "Contact us" : "Go home"}</a></div>`;
            buildFilters([]);
            return;
        }
        box.innerHTML = places.map(cardHTML).join("");
        buildFilters(places);
    }

    //---------- like / save / reviews ----------
    box.addEventListener("click", async e => {
        const btn = e.target.closest("[data-act]");
        if (!btn) return;
        const cardEl = btn.closest(".package-card");
        const id = +cardEl.dataset.id, act = btn.dataset.act;
        if (act === "reviews") return openReviews(id, cardEl);

        if (!session.user()) {
            toast("Pehle login karo", "err");
            setTimeout(() => { location.href = "login.html?next=packages.html"; }, 900);
            return;
        }
        try {
            const r = await api(`/api/places/${id}/${act}`, { method: "POST" });
            const on = act === "like" ? r.liked : r.saved;
            btn.classList.toggle("on", on);
            if (act === "like") { const c = btn.querySelector("span"); c.textContent = Math.max(0, +c.textContent + (on ? 1 : -1)); }
            else toast(on ? "Saved ✔" : "Removed from saved");
        } catch (err) { toast(err.message, "err"); }
    });

    async function openReviews(id, cardEl) {
        const modal = document.createElement("div");
        modal.className = "vt-modal";
        modal.innerHTML = `<div class="vt-modal-panel" role="dialog" aria-modal="true">
            <button type="button" class="vt-modal-close" aria-label="Close">&times;</button>
            <h3>Reviews</h3><div class="vt-reviews"><p class="vt-muted">Loading...</p></div><div class="vt-review-form"></div></div>`;
        document.body.appendChild(modal);
        const close = () => { modal.remove(); document.removeEventListener("keydown", onKey); };
        const onKey = ev => { if (ev.key === "Escape") close(); };
        document.addEventListener("keydown", onKey);
        modal.addEventListener("click", ev => { if (ev.target === modal || ev.target.closest(".vt-modal-close")) close(); });

        const list = modal.querySelector(".vt-reviews"), formBox = modal.querySelector(".vt-review-form");
        const me = session.user();

        async function refresh() {
            try {
                const rows = await api(`/api/places/${id}/reviews`);
                list.innerHTML = rows.length ? rows.map(r => `
                    <div class="vt-review">
                        <div><strong>${esc(r.user_name)}</strong> <span class="vt-stars">${stars(r.rating)}</span>
                        <span class="vt-muted">${esc(dateText(r.created_at))}</span>
                        ${me && (me.id === r.user_id || me.role === "admin") ? `<button type="button" class="vt-link-btn" data-del="${r.id}">Delete</button>` : ""}</div>
                        ${r.comment ? `<p>${esc(r.comment)}</p>` : ""}
                    </div>`).join("") : `<p class="vt-muted">Abhi koi review nahi hai. Pehle review aap likho!</p>`;
                // card ki rating bhi update karo
                const p = await api(`/api/places/${id}`);
                const el = cardEl.querySelector(".package-rating");
                if (el) el.innerHTML = ratingHTML(p);
            } catch (err) { list.innerHTML = `<p class="vt-muted">${esc(err.message)}</p>`; }
        }

        list.addEventListener("click", async ev => {
            const d = ev.target.closest("[data-del]");
            if (!d) return;
            try { await api(`/api/reviews/${d.dataset.del}`, { method: "DELETE" }); toast("Review delete ho gaya"); refresh(); }
            catch (err) { toast(err.message, "err"); }
        });

        if (me) {
            formBox.innerHTML = `<form class="vt-form">
                <label>Your rating
                    <select name="rating"><option value="5">★★★★★ Excellent</option><option value="4">★★★★ Good</option><option value="3">★★★ Okay</option><option value="2">★★ Poor</option><option value="1">★ Bad</option></select>
                </label>
                <label>Comment <textarea name="comment" maxlength="1000" placeholder="Trip kaisa raha?"></textarea></label>
                <button type="submit" class="package-btn">Post review</button></form>`;
            formBox.querySelector("form").addEventListener("submit", async ev => {
                ev.preventDefault();
                const f = new FormData(ev.target);
                try {
                    await api(`/api/places/${id}/reviews`, { method: "POST", body: { rating: +f.get("rating"), comment: f.get("comment") } });
                    toast("Review save ho gaya ✔"); ev.target.reset(); refresh();
                } catch (err) { toast(err.message, "err"); }
            });
        } else {
            formBox.innerHTML = `<p class="vt-muted"><a href="login.html?next=packages.html">Login karo</a> review likhne ke liye.</p>`;
        }
        refresh();
    }

    load();
})();
