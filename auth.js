//========================================
// LOGIN / SIGNUP PAGE
//========================================
(function () {
    const { api, session, toast, qs, safeNext } = Vibe;
    const box = document.getElementById("authBox");
    if (!box) return;

    const go = user => { location.href = safeNext(qs.get("next")) || (user.role === "admin" ? "admin.html" : "account.html"); };
    if (session.user()) { go(session.user()); return; }

    const tabs = box.querySelectorAll("[data-tab]");
    const forms = { login: document.getElementById("loginForm"), signup: document.getElementById("signupForm") };
    function show(name) {
        tabs.forEach(t => t.classList.toggle("active", t.dataset.tab === name));
        Object.entries(forms).forEach(([k, f]) => { f.hidden = k !== name; });
    }
    tabs.forEach(t => t.addEventListener("click", () => show(t.dataset.tab)));
    show(qs.get("mode") === "signup" ? "signup" : "login");

    async function submit(e, path, pick) {
        e.preventDefault();
        const form = e.target, btn = form.querySelector("button[type=submit]");
        const f = new FormData(form), body = {};
        pick.forEach(k => { body[k] = f.get(k); });
        btn.disabled = true;
        try {
            const r = await api(path, { method: "POST", body });
            session.set({ token: r.token, user: r.user });
            toast("Welcome, " + r.user.name.split(" ")[0] + "!");
            setTimeout(() => go(r.user), 500);
        } catch (err) {
            toast(err.message, "err");
            btn.disabled = false;
        }
    }
    forms.login.addEventListener("submit", e => submit(e, "/api/auth/login", ["email", "password"]));
    forms.signup.addEventListener("submit", e => submit(e, "/api/auth/signup", ["name", "email", "phone", "password"]));
})();
