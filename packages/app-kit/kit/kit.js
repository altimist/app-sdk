// The kit's shell (@altimist/app-kit): what every game page shares, so that a game is its rules plus a small adapter. It is inlined into the page's one module script, above
// the game (build.mjs, buildGamePage); a game calls Kit.create(adapter) once and takes what it needs from the object it gets back. The adapter's contract is in the package's
// README.md. Nothing here knows a game: the rules, the board's drawing, the words and the computer player stay in the game.
const Kit = (() => {
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const IOS = /iP(hone|ad|od)/.test(navigator.platform) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1); // the silent switch is iOS's alone
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const ghostBtn = '<span class="kit-btn kit-btn--ghost" aria-hidden="true"></span>';
const SHARE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M6 11v8a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-8"/></svg>';
const PLUS_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.5v7M8.5 12h7"/></svg>';
// The tool bar's pictures that every game uses; a game adds its own (hint, offer, resign) with Object.assign(K.IC, {...}).
const IC = {
	back: '<path d="M9 6l-5 5 5 5"/><path d="M4 11h10a5 5 0 0 1 0 10h-3"/>',
	flip: '<path d="M17 3l3 3-3 3"/><path d="M20 6H9a5 5 0 0 0-5 5"/><path d="M7 21l-3-3 3-3"/><path d="M4 18h11a5 5 0 0 0 5-5"/>',
	help: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="M5.6 5.6l3.6 3.6M14.8 14.8l3.6 3.6M18.4 5.6l-3.6 3.6M9.2 14.8l-3.6 3.6"/>',
	new: '<path d="M12 5v14M5 12h14"/>',
	menu: '<path d="M15 6l-6 6 6 6"/>',
	show: '<path d="M8 5l11 7-11 7z"/>',
	pause: '<path d="M9 5v14M15 5v14"/>',
};
/* ---------- templates: the tool bar, the Menu or Back button, a setup card, the end card, the cards that answer a draw offer or a resignation ---------- */
const tool = (act, label, icon, { on = null, disabled = false, primary = false } = {}) => `<button type="button" class="kit-tool${on ? " is-on" : ""}${primary ? " is-primary" : ""}" data-act="${act}"${on !== null ? ` role="switch" aria-checked="${!!on}"` : ""}${disabled ? " disabled" : ""}><svg viewBox="0 0 24 24" aria-hidden="true">${IC[icon]}</svg><span>${esc(label)}</span></button>`;
const topbar = (act, label) => `<div class="kit-topbar"><button type="button" class="kit-back" data-act="${act}"><svg viewBox="0 0 24 24" aria-hidden="true">${IC.menu}</svg>${esc(label)}</button></div>`;
const card = (eyebrow, body, foot = "", aside = "") => `<section class="kit-setup" aria-label="${esc(eyebrow)}"><div class="kit-setup-card glass"><div class="kit-card-top"><p class="kit-eyebrow">${esc(eyebrow)}</p>${aside}</div><div class="kit-step">${body}</div><div class="kit-setup-foot">${foot}</div></div></section>`;
/** The end of a game, as a dialog: "win" is celebrated (sparks), "lose" is kind, "draw" is calm. `pic` is the game's own picture; `speak` (optional) is what Read aloud says; `extra` goes under the words. */
function endCard({ head, line, small, kind, pic, speak = null, extra = "" }) {
	return `<div class="kit-end kit-end--${kind}" role="dialog" aria-modal="true" aria-label="${esc(head)}">${kind === "win" ? `<div class="kit-sparks" aria-hidden="true">${"<i></i>".repeat(14)}</div>` : ""}`
		+ `<div class="kit-end-card glass"><div class="kit-end-pic" aria-hidden="true">${pic}</div><h2>${esc(head)}</h2>${line ? `<p class="kit-end-big">${esc(line)}</p>` : ""}<p class="kit-end-small"${speak === null ? "" : ` data-speak="${esc(speak)}"`}>${esc(small)}</p>`
		+ extra
		+ `<div class="kit-end-acts"><button type="button" class="kit-btn kit-btn--primary" data-act="play-again">Play again</button><button type="button" class="kit-btn" data-act="see-board">Look at the board</button></div></div></div>`;
}
const offerSheet = (friend) => `<div class="kit-sheet" role="dialog" aria-modal="true" aria-label="Draw offered"><div class="glass kit-card"><h2>${friend} offers a draw.</h2><p class="kit-card-note">If you say yes, the game ends and nobody wins.</p><div class="kit-card-acts"><button type="button" class="kit-btn kit-btn--primary" data-act="draw-accept">Yes, a draw</button><button type="button" class="kit-btn" data-act="draw-decline">No thanks</button></div></div></div>`;
const resignSheet = (friend) => `<div class="kit-sheet" role="dialog" aria-modal="true" aria-label="Resign"><div class="glass kit-card"><h2>Resign this game?</h2><p class="kit-card-note">${friend} will win.</p><div class="kit-card-acts"><button type="button" class="kit-btn kit-btn--primary" data-act="resign-yes">Yes, resign</button><button type="button" class="kit-btn" data-act="resign-no">Keep playing</button></div></div></div>`;
/** The tool bar of an online game: offer a draw, turn the board, resign, a new game. */
function onlineTools(o, done) {
	const down = o.link !== "up";
	return `<nav class="kit-tools glass" aria-label="Game">${tool("draw-offer", o.offer === o.you ? "Draw offered" : "Offer draw", "offer", { disabled: done || down || o.offer === o.you })}${tool("flip", "Turn board", "flip")}`
		+ `${tool("resign", "Resign", "resign", { disabled: done || down })}${tool("new", "New game", "new", { primary: done })}</nav>`;
}
/* the pieces of the cards before an online game (the game puts them together with its own words) */
const note = (t) => `<p class="kit-card-note">${esc(t)}</p>`;
const joinForm = (typed) => `<form id="join-form" class="kit-join"><label class="kit-sr" for="code-box">Game code</label><input id="code-box" class="kit-code-box" maxlength="12" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${esc(typed)}"><button type="submit" class="kit-btn kit-btn--primary">Join</button></form>`;
const codeLine = (code) => `<p class="kit-code" aria-label="The code: ${esc(code.split("").join(" "))}">${esc(code)}</p>`;
const waitLine = (text) => `<p class="kit-online-wait" role="status">${text}</p>`;
const retryBtn = (act = "online-retry", label = "Try again") => `<div class="kit-online-btns"><button type="button" class="kit-btn kit-btn--primary" data-act="${act}">${label}</button></div>`;

/* ---------- the people and the saved game: kept on this device only, never sent ---------- */
/** Reads a JSON value kept under `key`, or `fallback` when none is kept or storage is off. */
function recall(key, fallback = null) { try { const v = JSON.parse(localStorage.getItem(key) || "null"); return v === null ? fallback : v; } catch { return fallback; } }
/** Keeps a JSON value under `key`; false when storage is off (a private window): the game just is not kept. */
function keep(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; } }
/** The names kept on this device (at most four, a first name each, and what each has finished) and each name's rating record, under `<store>-people` and `<store>-grow` ("_" when no name has been added). */
function people(store, record) {
	const PEOPLE_KEY = `${store}-people`, GROW_KEY = `${store}-grow`;
	function all() {
		try {
			const p = JSON.parse(localStorage.getItem(PEOPLE_KEY) || "null");
			if (p && Array.isArray(p.list)) return { current: typeof p.current === "string" ? p.current : null, list: p.list.filter((x) => x && typeof x.id === "string" && typeof x.name === "string").slice(0, 4).map((x) => ({ id: x.id, name: x.name.slice(0, 20), done: Array.isArray(x.done) ? x.done.filter((d) => typeof d === "string") : [] })) };
		} catch { /* none kept */ }
		return { list: [], current: null };
	}
	function save(p) { try { localStorage.setItem(PEOPLE_KEY, JSON.stringify(p)); } catch { /* not kept */ } }
	const id = () => { const p = all(); return p.list.some((x) => x.id === p.current) ? p.current : "_"; };
	const name = () => { const p = all(); return p.list.find((x) => x.id === p.current)?.name || ""; };
	const nameOf = (i) => all().list.find((x) => x.id === i)?.name || "";
	function growAll() { try { const g = JSON.parse(localStorage.getItem(GROW_KEY) || "null"); return g && typeof g === "object" && !Array.isArray(g) ? g : {}; } catch { return {}; } }
	const growOf = (i = id()) => { const a = growAll(); return record(Object.prototype.hasOwnProperty.call(a, i) ? a[i] : null); };
	function saveGrow(rec, i = id()) { const a = growAll(); a[i] = rec; try { localStorage.setItem(GROW_KEY, JSON.stringify(a)); } catch { /* not kept: this game still counts now */ } }
	/** Takes a name off this device: the name, what they finished and their record under `-grow`. A game's own keys for them are the game's to clear. */
	function forget(i) {
		const p = all(); p.list = p.list.filter((x) => x.id !== i); if (p.current === i) p.current = null; save(p);
		const g = growAll(); if (Object.prototype.hasOwnProperty.call(g, i)) { delete g[i]; try { localStorage.setItem(GROW_KEY, JSON.stringify(g)); } catch { /* not kept */ } }
	}
	return { people: all, savePeople: save, learnerId: id, learnerName: name, nameOf, growAll, growOf, saveGrow, forget, GROW_KEY };
}

function create(a) {
	const { S, app } = a, root = document.documentElement, store = a.store;
	/* ---------- sound: tock(kind), a soft wooden tock as a piece is set down ("move"), fuller for a capture ("capture"), a double tap for a move of two pieces at once ("double"),
	   a gentle chime for a warning ("alert"), a rising chord for a win ("win"). Made on the device (Web Audio: no files, no network), only while the sound is on. ---------- */
	const SOUND_KEY = `${store}-sound`;
	const soundOn = () => { try { return localStorage.getItem(SOUND_KEY) !== "off"; } catch { return true; } }; // on until switched off
	let actx = null;
	function audio() { if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch { actx = null; } } return actx; }
	function tock(kind) {
		if (!soundOn()) return; const au = audio(); if (!au) return;
		try {
			if (au.state === "suspended") au.resume().catch(() => {});
			const t = au.currentTime;
			const hit = (at, freq, gain, dur, type = "triangle") => {
				const o = au.createOscillator(), g = au.createGain(), f = au.createBiquadFilter();
				o.type = type; o.frequency.setValueAtTime(freq, t + at); o.frequency.exponentialRampToValueAtTime(freq * 0.62, t + at + dur);
				f.type = "lowpass"; f.frequency.value = 1700;
				g.gain.setValueAtTime(0.0001, t + at); g.gain.exponentialRampToValueAtTime(gain, t + at + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + at + dur);
				o.connect(f); f.connect(g); g.connect(au.destination); o.start(t + at); o.stop(t + at + dur + 0.03);
			};
			if (kind === "capture") { hit(0, 520, 0.22, 0.12); hit(0.06, 360, 0.2, 0.16); }
			else if (kind === "double") { hit(0, 560, 0.18, 0.1); hit(0.17, 470, 0.18, 0.11); }
			else if (kind !== "win") hit(0, 560, 0.2, 0.11);
			if (kind === "alert") hit(0.14, 880, 0.07, 0.55, "sine");
			if (kind === "win") [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => { const o = au.createOscillator(), g = au.createGain(), at = t + 0.12 * i; o.type = "sine"; o.frequency.value = f; g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.09, at + 0.04); g.gain.exponentialRampToValueAtTime(0.0001, at + 2.2); o.connect(g); g.connect(au.destination); o.start(at); o.stop(at + 2.3); });
		} catch { /* no sound here */ }
	}
	/* iOS: sound starts only from a tap, and it is put to sleep again when the app goes to the background or the screen locks. So every tap wakes it if it is asleep (not only the first), with one
	   silent sample so iOS counts the tap as starting sound; and the audio session is "playback", so the pieces are heard with the iPhone's ring/silent switch on silent. Only while the sound is on.
	   The ring/silent switch mutes Web Audio on iOS, but not a media element. A silent, looping <audio> started from a tap moves the page's sound onto the media channel. Paused whenever the page is
	   hidden, and when the sound is switched off, so nothing is left playing. Half a second of silence, made here: no file, no network. */
	let unmuteTag = null, unmuteIdle = 0;
	function silentWav() {
		const n = 4000, b = new Uint8Array(44 + n), dv = new DataView(b.buffer), w = (o, t) => { for (let i = 0; i < t.length; i++) b[o + i] = t.charCodeAt(i); };
		w(0, "RIFF"); dv.setUint32(4, 36 + n, true); w(8, "WAVE"); w(12, "fmt "); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
		dv.setUint32(24, 8000, true); dv.setUint32(28, 8000, true); dv.setUint16(32, 1, true); dv.setUint16(34, 8, true); w(36, "data"); dv.setUint32(40, n, true); b.fill(128, 44);
		let str = ""; for (const x of b) str += String.fromCharCode(x); return "data:audio/wav;base64," + btoa(str);
	}
	function unmute() {
		if (!IOS || !soundOn() || document.hidden) return;
		clearTimeout(unmuteIdle); unmuteIdle = setTimeout(() => unmuteTag?.pause(), 20000); // paused after 20 s with no tap, so music elsewhere comes back; the next tap starts it again
		try {
			if (!unmuteTag) { unmuteTag = document.createElement("audio"); unmuteTag.src = silentWav(); unmuteTag.loop = true; unmuteTag.setAttribute("playsinline", ""); unmuteTag.setAttribute("x-webkit-airplay", "deny"); unmuteTag.preload = "auto"; }
			if (unmuteTag.paused) unmuteTag.play().catch(() => {});
		} catch { /* no media here */ }
	}
	document.addEventListener("visibilitychange", () => { if (document.hidden) unmuteTag?.pause(); });
	function wakeSound() {
		if (!soundOn()) return;
		unmute();
		try { if (navigator.audioSession && navigator.audioSession.type !== "playback") navigator.audioSession.type = "playback"; } catch { /* older iOS: the switch decides */ }
		const au = audio(); if (!au || au.state === "running") return;
		try { au.resume().catch(() => {}); const src = au.createBufferSource(); src.buffer = au.createBuffer(1, 1, 22050); src.connect(au.destination); src.start(0); } catch { /* no sound here */ }
	}
	/** Every tap wakes the sound. A game calls it once, among its own window listeners (the order of two listeners on one tap is the order they were added). */
	const wakeOnTap = () => { for (const ev of ["touchend", "pointerup", "click", "keydown"]) window.addEventListener(ev, wakeSound, { passive: true }); };
	function paintSound() {
		const b = document.getElementById("sound"); if (!b) return; const on = soundOn();
		b.classList.toggle("is-off", !on); b.setAttribute("aria-pressed", String(on)); b.setAttribute("aria-label", on ? "Sound on: tap to mute" : "Sound off: tap to turn on");
	}
	function toggleSound() {
		const on = !soundOn();
		try { localStorage.setItem(SOUND_KEY, on ? "on" : "off"); } catch { /* not kept */ }
		if (!on) { a.onSoundOff?.(); unmuteTag?.pause(); }
		paintSound(); a.onSoundChange?.(on);
		if (on) tock("move");
	}
	document.getElementById("sound")?.addEventListener("click", toggleSound);
	paintSound();

	/* ---------- light or dark: dark on every launch, whatever the device; light only once the person taps the switch, and that choice is kept on this device.
	   The head script sets it before the first paint. The browser's bar takes the page colour (--page) of the theme now showing. ---------- */
	const THEME_KEY = `${store}-theme`;
	if (root.dataset.theme !== "light") root.dataset.theme = "dark"; // in case the head script could not run
	const darkNow = () => root.dataset.theme === "dark";
	function paintTheme() {
		const dark = darkNow();
		const bar = getComputedStyle(root).getPropertyValue("--page").trim();
		if (bar) for (const m of document.querySelectorAll('meta[name="theme-color"]')) m.setAttribute("content", bar);
		document.querySelector('meta[name="color-scheme"]')?.setAttribute("content", dark ? "dark" : "light"); // dark from the first paint; light only when chosen
		document.getElementById("theme")?.setAttribute("aria-label", dark ? "Switch to light" : "Switch to dark");
	}
	function toggleTheme() {
		const next = darkNow() ? "light" : "dark";
		root.dataset.theme = next;
		try { localStorage.setItem(THEME_KEY, next); } catch { /* not kept: it still changes now */ }
		paintTheme(); view3d?.setDark(darkNow());
	}
	document.getElementById("theme")?.addEventListener("click", toggleTheme);
	matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", paintTheme);
	paintTheme();

	/* ---------- 3D: a switch in the settings pill, on until switched to 2D and remembered. The 3D board and three.js are loaded only then, from the App's own /<app>/3d/ (kept for offline use by each page's own
	   worker). The flat board's buttons stay underneath, unseen, for the keyboard and VoiceOver; the 3D board only draws. ---------- */
	const THREE_KEY = `${store}-3d`, T = a.three;
	let view3d = null, view3dLoading = null, no3d = false, seatNext = false;
	// "unsupported" is for good, unless the game asks (three.retryAfterDays) for it to be tried again that many days after the kit first saw it here (a new browser, a new driver): `-3d-retry` is that day
	if (T?.retryAfterDays > 0) try { // `three` is not read before 3D loads, so a game without it still starts
		const since = `${store}-3d-retry`;
		if (localStorage.getItem(THREE_KEY) === "unsupported") {
			const t = Number(localStorage.getItem(since));
			if (!t) localStorage.setItem(since, String(Date.now()));
			else if (Date.now() - t > T.retryAfterDays * 86400e3) { localStorage.removeItem(THREE_KEY); localStorage.removeItem(since); }
		} else localStorage.removeItem(since);
	} catch { /* no storage: nothing to forget */ }
	try { const v = localStorage.getItem(THREE_KEY); S.three = v !== "off" && v !== "unsupported"; no3d = v === "unsupported"; } catch { S.three = true; } // 3D unless switched to 2D; a device that cannot draw it is remembered
	const on3d = () => S.three && !!view3d;
	const want3d = () => S.three && !no3d; // the flat board is drawn without its frame while 3D is wanted (also while it loads, so the flat board does not flash first)
	function load3d() {
		if (view3d || view3dLoading || no3d) return;
		view3dLoading = import(T.module)
			.then((m) => { view3d = m.createBoard3d({ onTap: T.onTap, onHold: T.onHold, dark: darkNow(), reduce: still() }); window[T.handle] = view3d; /* the tests read where things are drawn */ })
			.catch((e) => { no3d = true; S.three = false; if (e && e.name !== "TypeError") { try { localStorage.setItem(THREE_KEY, "unsupported"); } catch { /* not kept */ } } }) // no WebGL here (remembered), or the files could not load (tried again next time): the flat board
			.finally(() => { view3dLoading = null; paint3d(); a.render(); });
	}
	function mount3d() {
		if (!S.three) return;
		if (!view3d) { load3d(); return; }
		const board = app.querySelector("#board"); if (!board) return;
		if (view3d.canvas.parentElement !== app) app.prepend(view3d.canvas); // the same canvas, put back after each redraw: it keeps its drawing and its camera. It fills the screen, behind the glass.
		view3d.setReduce(still());
		const r = board.getBoundingClientRect();
		let top = 0, bottom = innerHeight; // the free band the board may be drawn in: below whatever glass is above it, above whatever is below it (not the player rows: they are words)
		for (const el of app.querySelectorAll(".kit-head, .kit-tools, .kit-topbar")) { const e = el.getBoundingClientRect(); if (e.right <= r.left || e.left >= r.right) continue; if (e.bottom <= r.top + r.height / 2) top = Math.max(top, e.bottom); else bottom = Math.min(bottom, e.top); }
		view3d.update({ ...T.state(), box: { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), top: Math.round(top), bottom: Math.round(bottom) } });
		if (seatNext) { seatNext = false; view3d.seat(); } // a new game starts from the player's own side, however the board was turned
	}
	let refit = 0; // a turned iPad, a resized window or Safari's bar folding away: the 3D board follows the flat board's box
	const follow = () => { cancelAnimationFrame(refit); refit = requestAnimationFrame(() => { if (on3d() && S.screen === "game") mount3d(); }); };
	window.addEventListener("resize", follow); window.visualViewport?.addEventListener("resize", follow);
	function paint3d() {
		const b = document.getElementById("three"); if (!b) return;
		b.setAttribute("aria-pressed", String(S.three)); b.disabled = no3d;
		b.textContent = S.three ? "2D" : "3D"; // the switch names where it goes: in 3D it offers the flat board
		b.setAttribute("aria-label", no3d ? "3D is not available on this device" : S.three ? "3D board: tap for the flat board" : "Flat board: tap for 3D");
	}
	function toggle3d() {
		if (no3d) return;
		S.three = !S.three;
		try { localStorage.setItem(THREE_KEY, S.three ? "on" : "off"); } catch { /* not kept: it still changes now */ }
		a.finishGlides(); paint3d(); a.render();
	}
	document.getElementById("three")?.addEventListener("click", toggle3d);
	app.addEventListener("focusin", (e) => { if (on3d() && e.target.dataset?.sq) view3d.update({ focus: e.target.matches(":focus-visible") ? e.target.dataset.sq : null }); });
	app.addEventListener("focusout", (e) => { if (on3d() && e.target.dataset?.sq) view3d.update({ focus: null }); });
	paint3d();

	/* ---------- toast, share, Add to Home Screen: in the settings pill. + asks the browser to add the app where it can (Chrome and Edge: one tap). Where no page may (an iPhone, an iPad, Safari on a
	   Mac) it shows the two steps in Safari's own controls (installHtml): the share sheet a page can open is not Safari's, and has no Add to Home Screen. Share opens the device's share sheet
	   with the link alone (a title and the address, no text, so the sheet treats it as a link), or copies the link where there is no sheet. ---------- */
	let installPrompt = null, toastTimer = 0;
	const installed = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
	function macSafari() { const ua = navigator.userAgent; return /Macintosh/.test(ua) && /Safari/.test(ua) && !/Chrome|Chromium|Edg|Firefox/.test(ua) && navigator.maxTouchPoints <= 1; }
	function paintInstall() {
		const show = !installed() && (!!installPrompt || IOS || macSafari());
		for (const el of document.querySelectorAll("#install, .kit-install-rule")) el.hidden = !show;
		const share = document.getElementById("share"); if (share) share.hidden = false; // sharing the link is useful installed or not
	}
	window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installPrompt = e; paintInstall(); });
	window.addEventListener("appinstalled", () => { installPrompt = null; paintInstall(); });
	const SHARE = { title: a.name, url: new URL(a.scope, location.origin).href };
	function toast(words) {
		let t = document.getElementById("toast"); if (!t) { t = document.createElement("p"); t.id = "toast"; t.className = "kit-toast glass"; t.setAttribute("role", "status"); document.body.append(t); }
		t.textContent = words; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 3200);
	}
	async function copyText(text, said) { try { await navigator.clipboard.writeText(text); toast(said); } catch { toast(text); } }
	/** Opens the device's share sheet with a link (the page's own, unless another is given); copies the link where there is no sheet. */
	async function shareLink(url = SHARE.url, title = SHARE.title) {
		if (navigator.share) { try { await navigator.share({ title, url }); } catch { /* closed: nothing to do */ } return; }
		return copyText(url, "Link copied.");
	}
	document.getElementById("install")?.addEventListener("click", async () => {
		if (installPrompt && !IOS && !macSafari()) { const p = installPrompt; installPrompt = null; try { await p.prompt(); } catch { /* the browser said no */ } paintInstall(); return; }
		S.sheet = "install"; a.render(); // the two steps in Safari's own controls (no page can open the sheet that has Add to Home Screen)
	});
	document.getElementById("share")?.addEventListener("click", () => shareLink());
	/* The settings pill is as wide as the buttons showing (Add to Home Screen comes and goes); a phone on its side puts Back beside it, so the width is published for the CSS (kit.css: --settings-w). */
	{ const pill = document.querySelector(".kit-settings"); if (pill && window.ResizeObserver) new ResizeObserver(() => document.documentElement.style.setProperty("--settings-w", `${Math.ceil(pill.getBoundingClientRect().width)}px`)).observe(pill); }
	paintInstall();
	/** Add to Home Screen, explained (iPhone, iPad and Safari on a Mac, where no page may do it in one tap): two steps, with the icons the person will see. */
	function installHtml() {
		if (S.sheet !== "install") return "";
		const mac = macSafari(), pad = /iPad/.test(navigator.platform) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
		const steps = mac ? [[SHARE_ICON, "In the menu bar, choose File."], [PLUS_ICON, "Then Add to Dock, and Add."]]
			: [[SHARE_ICON, pad ? "Tap Safari's Share button, at the top right." : "Tap Safari's Share button. On a newer iPhone, tap ··· at the bottom first."], [PLUS_ICON, "Choose Add to Home Screen (under View More if it is not there), then Add."]];
		return `<div class="kit-sheet" role="dialog" aria-modal="true" aria-label="Add to your ${mac ? "Dock" : "Home Screen"}"><div class="glass kit-card kit-install-card"><h2>Put ${a.name} on your ${mac ? "Dock" : "Home Screen"}</h2>`
			+ `<ol class="kit-steps">${steps.map(([icon, words]) => `<li><span class="kit-step-ic">${icon}</span><span>${esc(words)}</span></li>`).join("")}</ol>`
			+ `<p class="kit-card-note">${a.installNote}</p>`
			+ `<button type="button" class="kit-btn kit-btn--primary" data-act="close-install">Got it</button></div></div>`;
	}

	/* ---------- welcome: the App's lockup and name, on every opening; it fades by itself after 3 s, or at once on a tap or a key. A game whose first menu has a Back button
	   (a.welcomeReturns) keeps the card, to bring it back; the other takes it out of the page once it has faded. ---------- */
	const welcome = document.getElementById("welcome");
	let welcomeHidden = false;
	function hideWelcome() {
		if (!welcome) return;
		if (a.welcomeReturns) { if (welcome.classList.contains("is-gone")) return; welcome.classList.add("is-gone"); welcome.inert = true; app.focus({ preventScroll: true }); return; }
		if (welcomeHidden) return; welcomeHidden = true; welcome.classList.add("is-gone"); setTimeout(() => welcome.remove(), 500); app.focus({ preventScroll: true }); // the page, not a button: no focus ring appears on a touch screen
	}
	function showWelcome() { if (!welcome) return; welcome.classList.remove("is-gone"); welcome.inert = false; welcome.focus({ preventScroll: true }); }
	if (welcome) {
		welcome.addEventListener("click", hideWelcome);
		welcome.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " " || e.key === "Escape") { e.preventDefault(); hideWelcome(); } });
		setTimeout(hideWelcome, 3000);
		welcome.focus({ preventScroll: true });
	}

	/* ---------- play by code: the transport. A game page makes a request only here, only once the person chooses it. The game's room (@altimist/game-room) holds the two seats, an append-only list of
	   moves and the result, and checks the seat (a device key in an HttpOnly cookie), the turn, the expected length and append-only; it does NOT know the game: the rules are in the page. ---------- */
	const API = a.api, CODE_RE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;
	let sock = null, sockGen = 0, retryTimer = 0, pingTimer = 0, pendTimer = 0, deviceOk = false;
	function closeSock() {
		sockGen++; clearTimeout(retryTimer); clearInterval(pingTimer); clearTimeout(pendTimer);
		const s = sock; sock = null;
		if (s) { s.onclose = s.onmessage = s.onerror = s.onopen = null; try { s.close(); } catch { /* already closed */ } }
	}
	const send = (f) => { if (sock && sock.readyState === 1) { try { sock.send(JSON.stringify(f)); return true; } catch { return false; } } return false; };
	const showOnline = () => { if (S.screen === "online" || (S.mode === "online" && S.screen === "game")) a.render(); };
	/** Asks for this device's game pass (an HttpOnly cookie, kept; the page never sees it): "ok", "blocked" (the server says "new" twice in a row: this browser keeps no cookies) or "down". With
	    `cache`, it is asked once for each opening of the page (forgetDevice() asks again). */
	async function ensureDevice(cache = false) {
		if (cache && deviceOk) return "ok";
		try {
			for (let i = 0; i < 2; i++) {
				const res = await fetch(`${API}/device`, { method: "POST", cache: "no-store" });
				if (res.status !== 204) return "down";
				if (res.headers.get("x-device") !== "new") { if (cache) deviceOk = true; return "ok"; }
			}
			return "blocked";
		} catch { return "down"; }
	}
	function connect(code) {
		closeSock();
		const o = S.on, gen = sockGen; o.code = code; o.link = "down";
		const closed = (opened, why) => { if (gen !== sockGen) return; clearInterval(pingTimer); sock = null; a.online.onClosed(opened, why); };
		let ws;
		try { ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}${API}/games/${code}/ws?v=2`); } catch { return closed(false, 0); }
		sock = ws; let opened = false;
		ws.onopen = () => { if (gen !== sockGen) return; opened = true; clearInterval(pingTimer); pingTimer = setInterval(() => { try { ws.send('{"t":"ping"}'); } catch { /* closing */ } }, 25000); };
		ws.onmessage = (e) => { if (gen !== sockGen) return; let f = null; try { f = JSON.parse(e.data); } catch { return; } if (f && typeof f.t === "string") a.online.onFrame(f); };
		ws.onclose = (e) => closed(opened, e.code);
		ws.onerror = () => { /* the close that follows says what to do */ };
	}
	function retrySoon() {
		clearTimeout(retryTimer);
		const wait = Math.min(15000, 1000 * 2 ** Math.min(S.on.failed, 4));
		retryTimer = setTimeout(() => { if (S.on.code) connect(S.on.code); }, wait);
	}
	function gone() {
		closeSock();
		S.on.phase = "gone"; S.on.link = "down"; S.screen = "online"; S.sheet = null; S.ending = false;
		a.render();
	}
	/** The own move was sent: if no answer has come in 8 s (`unanswered()` still true), reconnect, and the list comes back. */
	function awaitAnswer(o, unanswered) { clearTimeout(pendTimer); pendTimer = setTimeout(() => { if (S.on === o && unanswered() && sock) sock.close(); }, 8000); }
	const answered = () => clearTimeout(pendTimer);
	window.addEventListener("online", () => { if (S.on.code && !sock && S.on.phase !== "gone") { S.on.failed = Math.min(S.on.failed, 1); connect(S.on.code); } });
	document.addEventListener("visibilitychange", () => { if (!document.hidden && S.on.code && !sock && S.on.phase !== "gone") connect(S.on.code); });

	/* ---------- the offline worker, and the reload that follows a newer page ---------- */
	/** Registers the page's worker. A newer page that has been fetched (a new offline copy took over) would be kept out by a Home Screen app that is never closed, so the page reloads itself
	    when `idle()` says it is between moves: the game is saved after every move, so it comes back as it was. Not on a first visit, where there was no copy before. */
	function registerWorker({ sw, idle, after }) {
		if (!("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost"))) return;
		navigator.serviceWorker.register(sw, { scope: a.scope }).catch(() => { /* no offline copy: the page still works while there is signal */ });
		after?.();
		const hadCopy = !!navigator.serviceWorker.controller;
		let reloadWhenIdle = false;
		const reloadIfIdle = () => { if (reloadWhenIdle && idle()) location.reload(); };
		navigator.serviceWorker.addEventListener("controllerchange", () => { if (hadCopy && !reloadWhenIdle) { reloadWhenIdle = true; reloadIfIdle(); setInterval(reloadIfIdle, 5000); } });
	}

	return {
		esc, IC, still, ghostBtn, tool, topbar, card, endCard, offerSheet, resignSheet, onlineTools, note, joinForm, codeLine, waitLine, retryBtn, CODE_RE,
		soundOn, tock, wakeOnTap, toast, copyText, shareLink, installHtml, showWelcome,
		on3d, want3d, mount3d, view: () => view3d, seat3d: () => { seatNext = true; },
		sock: () => sock, gen: () => sockGen, closeSock, send, showOnline, ensureDevice, forgetDevice: () => { deviceOk = false; }, connect, retrySoon, gone, awaitAnswer, answered,
		registerWorker,
	};
}
return { esc, endCard, offerSheet, resignSheet, onlineTools, recall, keep, people, create };
})();
