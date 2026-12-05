//========================================
// BOOKING PAGE - package list database se, live price, form submit
//========================================
(function () {
    const { api, esc, money, session, toast, qs } = Vibe;
    const form = document.querySelector(".booking-form");
    if (!form) return;

    const sel = document.getElementById("bookingPackage");
    const trav = document.getElementById("bookingTravelers");
    const sumPackage = document.getElementById("summaryPackage");
    const sumTravelers = document.getElementById("summaryTravelers");
    const sumPrice = document.getElementById("summaryPrice");
    const sumTotal = document.getElementById("summaryTotal");
    const note = form.querySelector("textarea[name=message]");
    let places = [];

    // pichli date nahi chunni
    const dateField = form.elements.travel_date;
    dateField.min = new Date().toISOString().slice(0, 10);

    // login hai to details bhar do
    const me = session.user();
    if (me) { form.elements.name.value = me.name || ""; form.elements.email.value = me.email || ""; form.elements.phone.value = me.phone || ""; }

    const chosen = () => places.find(p => String(p.id) === sel.value);

    function updateSummary() {
        const p = chosen();
        const count = parseInt(trav.value) || 1;
        sumPackage.textContent = p ? p.title : (sel.value || "-");
        sumTravelers.textContent = count;
        sumPrice.textContent = p ? money(p.price) : "-";
        sumTotal.textContent = p ? money(p.price * count) : "-";
    }

    async function init() {
        try { places = await api("/api/places?limit=100&sort=oldest"); }
        catch (err) { toast(err.message, "err"); }

        if (places.length) {
            sel.innerHTML = places.map(p => `<option value="${p.id}">${esc(p.title)}</option>`).join("");

            // packages / destinations page se aaya hua selection
            const pkg = qs.get("package"), dest = (qs.get("destination") || "").trim().toLowerCase();
            if (pkg && places.some(p => String(p.id) === pkg)) sel.value = pkg;
            else if (dest) {
                const m = places.find(p => (p.location || "").toLowerCase().includes(dest) || p.title.toLowerCase().includes(dest));
                if (m) sel.value = String(m.id);
                else note.value = `Interested in: ${qs.get("destination")} (custom trip)`;
            }
        }
        const g = parseInt(qs.get("guests"));
        if (g >= 1 && g <= 5) trav.value = String(g);
        if (qs.get("date") && qs.get("date") >= dateField.min) dateField.value = qs.get("date");
        updateSummary();
    }

    sel.addEventListener("change", updateSummary);
    trav.addEventListener("change", updateSummary);

    form.addEventListener("submit", async e => {
        e.preventDefault();
        const btn = form.querySelector("button[type=submit]");
        const f = new FormData(form);
        const p = chosen();
        const extra = (f.get("message") || "").trim();
        const oldText = btn.textContent;
        btn.disabled = true;
        btn.textContent = "Sending...";
        try {
            const r = await api("/api/bookings", {
                method: "POST",
                body: {
                    name: f.get("name"), email: f.get("email"), phone: f.get("phone"),
                    travel_date: f.get("travel_date"),
                    guests: parseInt(trav.value) || 1,
                    place_id: p ? p.id : null,
                    message: `Package: ${p ? p.title : sel.value}${extra ? " | " + extra : ""}`
                }
            });
            const where = session.user() ? ` <a href="account.html">My bookings dekho</a>.` : "";
            form.closest(".booking-form-box").innerHTML = `<div class="vt-success">
                <i class="fa-solid fa-circle-check"></i>
                <h3>Request mil gayi! (#${r.id})</h3>
                <p>Hamari team jaldi aapse contact karegi.${where}</p>
                <a href="packages.html" class="package-btn">Aur packages dekho</a></div>`;
        } catch (err) {
            toast(err.message, "err");
            btn.disabled = false;
            btn.textContent = oldText;
        }
    });

    init();
})();
