//========================================
// MY ACCOUNT - profile, my bookings, saved packages
//========================================
(function () {
    const { api, esc, money, session, toast, dateText } = Vibe;
    const root = document.getElementById("accountBox");
    if (!root) return;

    if (!session.user()) { location.replace("login.html?next=account.html"); return; }
    const me = session.user();

    document.getElementById("accName").textContent = me.name;
    document.getElementById("accEmail").textContent = me.email + (me.phone ? " • " + me.phone : "");
    document.getElementById("logoutBtn").addEventListener("click", () => { session.clear(); location.href = "index.html"; });
    if (me.role === "admin") document.getElementById("adminLink").hidden = false;

    const panels = { bookings: document.getElementById("panelBookings"), saved: document.getElementById("panelSaved") };
    const tabs = root.querySelectorAll("[data-tab]");
    tabs.forEach(t => t.addEventListener("click", () => {
        tabs.forEach(x => x.classList.toggle("active", x === t));
        Object.entries(panels).forEach(([k, p]) => { p.hidden = k !== t.dataset.tab; });
    }));

    async function loadBookings() {
        const el = panels.bookings;
        try {
            const rows = await api("/api/bookings/mine");
            el.innerHTML = rows.length ? rows.map(b => `
                <div class="vt-item">
                    <div class="vt-item-main">
                        <h4>${esc(b.place_title || "Custom enquiry")}</h4>
                        <p class="vt-muted">${b.travel_date ? "Travel: " + esc(b.travel_date) + " • " : ""}${b.guests} guest${b.guests > 1 ? "s" : ""} • Requested ${esc(dateText(b.created_at))}</p>
                        ${b.message ? `<p>${esc(b.message)}</p>` : ""}
                    </div>
                    <span class="vt-chip ${esc(b.status)}">${esc(b.status)}</span>
                </div>`).join("")
                : `<div class="vt-empty"><i class="fa-regular fa-calendar"></i><h3>Abhi koi booking nahi</h3><p>Login karke ki hui bookings yahan dikhengi.</p><a href="packages.html" class="package-btn">Packages dekho</a></div>`;
        } catch (err) { el.innerHTML = `<p class="vt-muted">${esc(err.message)}</p>`; if (err.status === 401) location.replace("login.html?next=account.html"); }
    }

    async function loadSaved() {
        const el = panels.saved;
        try {
            const rows = await api("/api/saved");
            el.innerHTML = rows.length ? `<div class="package-container">${rows.map(p => `
                <div class="package-card" data-id="${p.id}">
                    <img src="${esc(p.image_url)}" alt="${esc(p.title)}" loading="lazy">
                    <div class="package-content">
                        <h3>${esc(p.title)}</h3>
                        <p>${esc(p.location || "")}</p>
                        <span class="price">${money(p.price)}</span>
                        <a href="booking.html?package=${p.id}" class="package-btn">Book Now</a>
                        <div class="vt-card-actions"><button type="button" class="vt-icon-btn on" data-unsave="${p.id}"><i class="fa-solid fa-bookmark"></i> Remove</button></div>
                    </div>
                </div>`).join("")}</div>`
                : `<div class="vt-empty"><i class="fa-regular fa-bookmark"></i><h3>Koi saved package nahi</h3><p>Packages page pe bookmark icon dabake save karo.</p><a href="packages.html" class="package-btn">Packages dekho</a></div>`;
        } catch (err) { el.innerHTML = `<p class="vt-muted">${esc(err.message)}</p>`; }
    }

    panels.saved.addEventListener("click", async e => {
        const b = e.target.closest("[data-unsave]");
        if (!b) return;
        try { await api(`/api/places/${b.dataset.unsave}/save`, { method: "POST" }); toast("Removed"); loadSaved(); }
        catch (err) { toast(err.message, "err"); }
    });

    // token abhi bhi valid hai? (expire ho gaya to api.js logout karwa deta hai)
    api("/api/me").then(loadBookings).then(loadSaved).catch(() => location.replace("login.html?next=account.html"));
})();
