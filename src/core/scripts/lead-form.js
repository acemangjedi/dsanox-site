// Sends LeadForm to the panel without leaving the page. Success goes to the thank-you
// page of the form's language;
// a field the panel refuses shows a message; anything else shows the business contacts.
const UTM = [
	"utm_source",
	"utm_medium",
	"utm_campaign",
	"utm_term",
	"utm_content",
];
const STORE = "lead-utm";

// Keep the campaign of the landing page while the visitor moves through the site.
const params = new URLSearchParams(location.search);
const found = UTM.filter((k) => params.get(k)).map((k) => [k, params.get(k)]);
try {
	if (found.length) sessionStorage.setItem(STORE, JSON.stringify(found));
} catch {}
let utm = found;
try {
	utm = found.length
		? found
		: JSON.parse(sessionStorage.getItem(STORE) ?? "[]");
} catch {}

// The panel's invisible check from Cloudflare (Turnstile), when the site has one:
// the panel gives its key, and the token goes with the message as
// cf-turnstile-response.
const TURNSTILE =
	"https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let loading;
const loadTurnstile = () => {
	loading ??= new Promise((done, fail) => {
		const s = document.createElement("script");
		s.src = TURNSTILE;
		s.async = true;
		s.onload = done;
		s.onerror = fail;
		document.head.append(s);
	});
	return loading;
};

for (const form of document.querySelectorAll("form[data-lead-form]")) {
	form.elements.form_ts.value = String(Date.now());
	for (const [k, v] of utm) {
		const input = document.createElement("input");
		input.type = "hidden";
		input.name = k;
		input.value = v;
		form.append(input);
	}

	const error = form.querySelector(".lead-form-error");
	const fallback = form.querySelector(".lead-form-fallback");
	const button = form.querySelector("button[type=submit]");
	let widget;
	fetch(form.action, { headers: { Accept: "application/json" } })
		.then((r) => r.json())
		.then(async ({ turnstile }) => {
			if (!turnstile) return;
			await loadTurnstile();
			const box = document.createElement("div");
			form.append(box);
			widget = window.turnstile.render(box, { sitekey: turnstile });
		})
		.catch(() => {});
	// A message sent before the check is done waits for it, up to 8 seconds.
	const checked = () =>
		new Promise((done) => {
			const has = () => !widget || window.turnstile.getResponse(widget);
			if (has()) return done();
			const every = setInterval(() => has() && stop(), 200);
			const late = setTimeout(() => stop(), 8000);
			const stop = () => {
				clearInterval(every);
				clearTimeout(late);
				done();
			};
		});

	form.addEventListener("submit", async (e) => {
		e.preventDefault();
		error.hidden = true;
		fallback.hidden = true;
		button.disabled = true;
		await checked();
		let res;
		try {
			res = await fetch(form.action, {
				method: "POST",
				headers: { Accept: "application/json" },
				body: new URLSearchParams(new FormData(form)),
			});
		} catch {
			res = null;
		}
		button.disabled = false;
		// A token counts once: a new one for the next try.
		if (widget) window.turnstile.reset(widget);
		if (res?.ok) {
			location.assign(form.dataset.thanks);
		} else if (res?.status === 400) {
			error.textContent = form.dataset.error;
			error.hidden = false;
		} else {
			fallback.hidden = false;
		}
	});
}
