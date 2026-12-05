//========================================
// ADMIN DASHBOARD
//========================================
(function () {
    const { api, esc, money, session, toast, dateText } = Vibe;
    const root = document.getElementById("adminBox");
    if (!root) return;

    const me = session.user();
    if (!me) { location.replace("login.html?next=admin.html"); return; }
    if (me.role !== "admin") {
        root.innerHTML = `<div class="vt-empty"><i class="fa-solid fa-lock"></i><h3>Sirf admin ke liye</h3><p>Is account ke paas admin access nahi hai. api/.env ke ADMIN_EMAIL wale email se signup karo.</p><a href="index.html" class="package-btn">Go home</a></div>`;
        return;
    }

    const panel = document.getElementById("adminPanel");
    const tabs = root.querySelectorAll("[data-tab]");
    const loaders = { overview, bookings, packages, messages, subscribers };
    const fail = err => { if (err.status === 401 || err.status === 403) { location.replace("login.html?next=admin.html"); } else panel.innerHTML = `<p class="vt-muted">${esc(err.message)}</p>`; };
    let current = "overview";

    function open(name) {
        current = name;
        tabs.forEach(t => t.classList.toggle("active", t.dataset.tab === name));
        panel.innerHTML = `<p class="vt-muted">Loading...</p>`;
        loaders[name]().catch(fail);
    }
    tabs.forEach(t => t.addEventListener("click", () => open(t.dataset.tab)));

    const table = (heads, rows) => `<div class="vt-table-wrap"><table class="vt-table"><thead><tr>${heads.map(h => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`;
    const empty = msg => `<div class="vt-empty"><p>${msg}</p></div>`;

    //---------- overview ----------
    async function overview() {
        const s = await api("/api/admin/stats");
        const cards = [["Pending bookings", s.pending_bookings, "fa-hourglass-half"], ["Total bookings", s.bookings, "fa-suitcase-rolling"], ["Packages", s.places, "fa-map-location-dot"],
            ["Users", s.users, "fa-users"], ["Messages", s.contacts, "fa-envelope"], ["Reviews", s.reviews, "fa-star"], ["Subscribers", s.subscribers, "fa-newspaper"]];
        panel.innerHTML = `<div class="vt-stats">${cards.map(([l, n, i]) => `<div class="vt-stat"><i class="fa-solid ${i}"></i><strong>${n}</strong><span>${l}</span></div>`).join("")}</div>`;
    }

    //---------- bookings ----------
    async function bookings() {
        const status = panel.dataset.filter || "";
        const rows = await api("/api/admin/bookings" + (status ? "?status=" + status : ""));
        const opts = ["pending", "confirmed", "completed", "cancelled"];
        panel.innerHTML = `<div class="vt-toolbar"><label>Status
            <select id="bkFilter"><option value="">All</option>${opts.map(o => `<option ${o === status ? "selected" : ""}>${o}</option>`).join("")}</select></label></div>` +
            (rows.length ? table(["#", "Customer", "Package", "Travel", "Guests", "Message", "Status", "Received"], rows.map(b => `<tr>
                <td>${b.id}</td>
                <td><strong>${esc(b.name)}</strong><br><a href="tel:${esc(b.phone)}">${esc(b.phone)}</a>${b.email ? `<br><a href="mailto:${esc(b.email)}">${esc(b.email)}</a>` : ""}</td>
                <td>${esc(b.place_title || "—")}</td><td>${esc(b.travel_date || "—")}</td><td>${b.guests}</td>
                <td class="vt-wrap">${esc(b.message || "")}</td>
                <td><select data-bk="${b.id}" class="vt-chip-select ${esc(b.status)}">${opts.map(o => `<option ${o === b.status ? "selected" : ""}>${o}</option>`).join("")}</select></td>
                <td>${esc(dateText(b.created_at))}</td></tr>`)) : empty("Koi booking nahi mili."));
        panel.querySelector("#bkFilter").addEventListener("change", e => { panel.dataset.filter = e.target.value; open("bookings"); });
    }
    panel.addEventListener("change", async e => {
        const s = e.target.closest("[data-bk]");
        if (!s) return;
        try { await api(`/api/admin/bookings/${s.dataset.bk}`, { method: "PATCH", body: { status: s.value } }); s.className = "vt-chip-select " + s.value; toast("Status: " + s.value); }
        catch (err) { toast(err.message, "err"); }
    });

    //---------- packages ----------
    async function packages(editing) {
        const rows = await api("/api/places?all=1&limit=100&sort=oldest");
        const e = editing || {};
        panel.innerHTML = `
        <form class="vt-form vt-grid-form" id="pkgForm">
            <h3 class="full">${e.id ? "Edit package #" + e.id : "Add new package"}</h3>
            <label>Title<input name="title" required maxlength="200" value="${esc(e.title)}"></label>
            <label>Location<input name="location" maxlength="200" value="${esc(e.location)}"></label>
            <label>Category<input name="category" list="cats" maxlength="50" value="${esc(e.category)}" placeholder="budget / popular / luxury"></label>
            <datalist id="cats"><option>budget</option><option>popular</option><option>luxury</option></datalist>
            <label>Price (₹)<input name="price" type="number" min="0" required value="${e.price ?? ""}"></label>
            <label>Old price (₹, optional)<input name="old_price" type="number" min="0" value="${e.old_price ?? ""}"></label>
            <label>Days<input name="duration_days" type="number" min="1" max="60" value="${e.duration_days ?? ""}"></label>
            <label>Badge (optional)<input name="badge" maxlength="30" value="${esc(e.badge)}" placeholder="Best Seller"></label>
            <label>Image URL<input name="image_url" type="url" maxlength="500" value="${esc(e.image_url)}"></label>
            <label class="full">Includes (comma se alag)<input name="includes" value="${esc((e.includes || []).join(", "))}" placeholder="🏨 Hotel, 🍳 Breakfast, 🚗 Transfers"></label>
            <label class="full">Description<textarea name="description" maxlength="5000">${esc(e.description)}</textarea></label>
            <label class="vt-check"><input type="checkbox" name="active" ${e.id && !e.active ? "" : "checked"}> Website pe dikhao (active)</label>
            <div class="full vt-row"><button type="submit" class="package-btn">${e.id ? "Save changes" : "Add package"}</button>${e.id ? `<button type="button" class="vt-ghost-btn" id="cancelEdit">Cancel</button>` : ""}</div>
        </form>
        <h3 class="vt-sub">All packages (${rows.length})</h3>` +
        (rows.length ? table(["Title", "Category", "Price", "Days", "Status", ""], rows.map(p => `<tr>
            <td><strong>${esc(p.title)}</strong><br><span class="vt-muted">${esc(p.location || "")}</span></td><td>${esc(p.category || "—")}</td>
            <td>${money(p.price)}</td><td>${p.duration_days || "—"}</td>
            <td>${p.active ? "Active" : "<span class='vt-muted'>Hidden</span>"}</td>
            <td class="vt-actions-cell"><button type="button" class="vt-link-btn" data-edit="${p.id}">Edit</button><button type="button" class="vt-link-btn danger" data-del="${p.id}">Delete</button></td></tr>`)) : empty("Koi package nahi."));

        const form = panel.querySelector("#pkgForm");
        const cancel = panel.querySelector("#cancelEdit");
        if (cancel) cancel.addEventListener("click", () => packages().catch(fail));
        form.addEventListener("submit", async ev => {
            ev.preventDefault();
            const f = new FormData(form);
            const body = {
                title: f.get("title"), location: f.get("location"), category: f.get("category").trim().toLowerCase(),
                price: +f.get("price") || 0, old_price: +f.get("old_price") || null, duration_days: f.get("duration_days") ? +f.get("duration_days") : null,
                badge: f.get("badge"), image_url: f.get("image_url"), description: f.get("description"),
                includes: f.get("includes").split(",").map(x => x.trim()).filter(Boolean),
                active: form.elements.active.checked
            };
            try {
                await api(e.id ? `/api/places/${e.id}` : "/api/places", { method: e.id ? "PUT" : "POST", body });
                toast(e.id ? "Package update ho gaya ✔" : "Package add ho gaya ✔");
                packages().catch(fail);
            } catch (err) { toast(err.message, "err"); }
        });
        panel._rows = rows;
    }
    panel.addEventListener("click", async ev => {
        const ed = ev.target.closest("[data-edit]"), del = ev.target.closest("[data-del]");
        if (ed && current === "packages") { const p = (panel._rows || []).find(x => String(x.id) === ed.dataset.edit); if (p) { packages(p).catch(fail); window.scrollTo({ top: root.offsetTop, behavior: "smooth" }); } }
        if (del && current === "packages") {
            if (!confirm("Ye package delete karna hai? Iske reviews bhi delete ho jayenge. (Sirf chhupana ho to Edit me 'active' band karo.)")) return;
            try { await api(`/api/places/${del.dataset.del}`, { method: "DELETE" }); toast("Deleted"); packages().catch(fail); } catch (err) { toast(err.message, "err"); }
        }
        const cd = ev.target.closest("[data-delmsg]");
        if (cd) {
            if (!confirm("Ye message delete karna hai?")) return;
            try { await api(`/api/admin/contacts/${cd.dataset.delmsg}`, { method: "DELETE" }); toast("Deleted"); messages().catch(fail); } catch (err) { toast(err.message, "err"); }
        }
    });

    //---------- messages ----------
    async function messages() {
        const rows = await api("/api/admin/contacts");
        panel.innerHTML = rows.length ? table(["From", "Subject", "Message", "Received", ""], rows.map(c => `<tr>
            <td><strong>${esc(c.name)}</strong><br><a href="mailto:${esc(c.email)}">${esc(c.email)}</a>${c.phone ? `<br>${esc(c.phone)}` : ""}</td>
            <td>${esc(c.subject || "—")}</td><td class="vt-wrap">${esc(c.message)}</td><td>${esc(dateText(c.created_at))}</td>
            <td><button type="button" class="vt-link-btn danger" data-delmsg="${c.id}">Delete</button></td></tr>`)) : empty("Koi message nahi aaya.");
    }

    //---------- subscribers ----------
    async function subscribers() {
        const rows = await api("/api/admin/newsletter");
        panel.innerHTML = rows.length ? table(["Email", "Subscribed"], rows.map(r => `<tr><td>${esc(r.email)}</td><td>${esc(dateText(r.created_at))}</td></tr>`)) : empty("Abhi koi subscriber nahi.");
    }

    document.getElementById("adminLogout").addEventListener("click", () => { session.clear(); location.href = "index.html"; });
    open("overview");
})();
