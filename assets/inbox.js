/* Chatdozo inbox — the operator's side. One engine, three homes: wp-admin, the phone app, and the Hub
   (one app for every site), which makes one instance per site with ChatdozoInbox(rootEl, config).
   The Pro edition's parts (Who's here, arrival pings, the Assistant's take-over bar) sit in the
   premium-only block near the end and plug into the P hooks; the free edition is built without that block. */
function ChatdozoInbox(rootEl, C) {
	'use strict';
	var T = C.i18n;
	var dead = false; // set by destroy(): every poll loop checks it before scheduling the next round

	var S = {
		tab: 'needs', q: '', items: [], counts: { needs: 0, mine: 0, open: 0, closed: 0 }, online: [], away: false, operators: [], canned: [], hours: null,
		cur: null, msgs: [], lastId: 0, listTimer: null, convTimer: null, typingSentAt: 0, sending: false, noteMode: false,
		seenIds: {}, firstList: true, cardOpen: window.innerWidth >= 1100, baseTitle: document.title,
		view: 'chats',
		selMode: false, sel: {}
	};
	function phone() { return window.innerWidth < 900; }

	/* ---------- the Pro edition's hooks: no-ops here, filled in by chatdozoInboxPro() below when that code is present ---------- */
	var P = {
		tabs: function () { return ''; },                 // extra tab buttons in the shell
		onTab: function (tab) { return false; },          // a click on one of them; true when handled
		leave: function () {},                            // the operator went back to a chats tab
		altView: function () { return false; },           // a view of Pro's is open instead of the chat list
		onList: function (j) {},                          // every list answer
		tabCount: function (tab) { return null; },        // the number under a Pro tab
		countsDetail: function (detail) {},               // extra numbers for the cdz:counts event
		listChip: function (it) { return ''; },           // a chip on a list row
		convBar: function (c) { return ''; },             // a bar above the conversation
		msgRow: function (m, bubble) { return ''; },      // a message drawn Pro's way (the Assistant's), or '' for the usual row
		wireConv: function (c) {},                        // after the conversation is drawn
		refresh: function () { return false; },           // the phone app came to the front; true when handled
		visible: function () { return false; },           // the tab became visible; true when handled
		search: function () { return false; },            // the search box changed; true when handled
		start: function () {},                            // after the first list
		destroy: function () {}
	};

	/* ---------- helpers ---------- */
	function el(tag, cls, html) { var e = document.createElement(tag); if (cls) { e.className = cls; } if (html !== undefined) { e.innerHTML = html; } return e; }
	function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
	function linkify(s) {
		return esc(s).replace(/(https?:\/\/[^\s<]+)/g, function (u) { var t = ''; var m = u.match(/[.,;:!?)]+$/); if (m) { t = m[0]; u = u.slice(0, -t.length); } return '<a href="' + u + '" target="_blank" rel="noopener">' + u + '</a>' + t; }).replace(/\n/g, '<br>');
	}
	function fmt(s, v) { return s.replace('%s', v); }
	/** What to say when a call failed: the site's own words when it answered, ours when it could not be reached (a browser's "Failed to fetch" tells an operator nothing). */
	function why(e, ours) { return (e && typeof e === 'object' && !(e instanceof Error) && typeof e.message === 'string' && e.message) ? e.message : (ours || T.failed); }
	function timeOf(iso) { return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
	function hue(id) { return 'cdz-av--' + (id % 6); }
	function flag(cc) { cc = String(cc || '').toUpperCase(); if (!/^[A-Z]{2}$/.test(cc)) { return ''; } return String.fromCodePoint(cc.charCodeAt(0) + 127397, cc.charCodeAt(1) + 127397); }
	function countryName(cc) {
		cc = String(cc || '').toUpperCase(); if (!cc) { return ''; }
		var n = ''; try { n = new Intl.DisplayNames([navigator.language || 'en'], { type: 'region' }).of(cc) || ''; } catch (e) {}
		if (!n || n === cc) { n = (window.CHATDOZO_WORLD && window.CHATDOZO_WORLD.names && window.CHATDOZO_WORLD.names[cc]) || cc; }
		return n;
	}
	function shrink(file) {
		return new Promise(function (resolve) {
			if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size < 400000) { resolve(file); return; }
			var img = new Image(), url = URL.createObjectURL(file);
			img.onload = function () {
				var max = 1600, w = img.width, h = img.height, s = Math.min(1, max / Math.max(w, h));
				var c = document.createElement('canvas'); c.width = Math.round(w * s); c.height = Math.round(h * s);
				c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
				c.toBlob(function (b) { resolve(b ? new File([b], file.name.replace(/\.\w+$/, '.jpg'), { type: 'image/jpeg' }) : file); }, 'image/jpeg', 0.85);
			};
			img.onerror = function () { resolve(file); };
			img.src = url;
		});
	}
	function api(path, data, method) {
		var opt = { method: method || 'POST', credentials: C.auth ? 'omit' : 'same-origin', headers: { 'Accept': 'application/json' } };
		if (C.auth) { opt.headers['Authorization'] = C.auth; } else { opt.headers['X-WP-Nonce'] = C.nonce; } // the Hub signs in with an application password; wp-admin with its nonce
		var url = C.api + path;
		if (opt.method === 'GET') { url += (url.indexOf('?') > -1 ? '&' : '?') + new URLSearchParams(data || {}).toString(); }
		else if (data instanceof FormData) { opt.body = data; }
		else { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(data || {}); }
		return fetch(url, opt).then(function (r) { return r.json().then(function (j) { if (!r.ok) { throw j; } return j; }); });
	}

	var I = {
		spark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/></svg>',
		globe: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.8 3 2.8 15 0 18M12 3c-2.8 3-2.8 15 0 18"/></svg>',
		wave: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 11V6a1.5 1.5 0 0 1 3 0v5M10 10V4a1.5 1.5 0 0 1 3 0v6M13 10V5a1.5 1.5 0 0 1 3 0v6M16 11V8a1.5 1.5 0 0 1 3 0v6a7 7 0 0 1-7 7h-1a7 7 0 0 1-6-3.4L4.4 14a1.6 1.6 0 0 1 2.7-1.7L8 13"/></svg>',
		pin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-6-5.3-6-11a6 6 0 0 1 12 0c0 5.7-6 11-6 11z"/><circle cx="12" cy="10" r="2.3"/></svg>',
		eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
		back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
		send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 3 10.5 13.5"/><path d="M21 3 14 21l-3.5-7.5L3 10z"/></svg>',
		card: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="12" r="2.5"/><path d="M14 10h4M14 14h4"/></svg>',
		search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>',
		clip: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5 12.5 20a5.5 5.5 0 0 1-7.8-7.8l8.5-8.5a3.5 3.5 0 0 1 5 5L9.7 17.2a1.5 1.5 0 0 1-2.1-2.1L15.5 7"/></svg>',
		note: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 4h16v12H9l-5 4z"/><path d="M8 9h8M8 12h5"/></svg>',
		bolt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 2 4 14h7l-1 8 9-12h-7z"/></svg>',
		inbox: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z"/></svg>',
		user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>',
		open: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7h18v12H3z"/><path d="M3 7l9 6 9-6"/></svg>',
		done: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7"/></svg>',
		up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 11v9H4v-9zM7 11l4-7a2 2 0 0 1 2 2v4h5a2 2 0 0 1 2 2.3l-1.2 6A2 2 0 0 1 16.8 20H7"/></svg>',
		down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 13V4h3v9zM17 13l-4 7a2 2 0 0 1-2-2v-4H6a2 2 0 0 1-2-2.3l1.2-6A2 2 0 0 1 7.2 4H17"/></svg>',
		trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/><path d="M10 11v6M14 11v6"/></svg>',
		undo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10h11a5 5 0 0 1 0 10h-4"/><path d="M8 6l-4 4 4 4"/></svg>',
		check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7"/></svg>',
		file: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>',
		empty: '<svg viewBox="0 0 120 90" fill="none" aria-hidden="true"><rect x="10" y="18" width="70" height="44" rx="12" fill="#FFF4EF" stroke="#E8552B" stroke-width="3"/><circle cx="30" cy="40" r="4" fill="#E8552B"/><circle cx="45" cy="40" r="4" fill="#E8552B"/><circle cx="60" cy="40" r="4" fill="#E8552B"/><path d="M26 62l-6 12 16-12z" fill="#FFF4EF" stroke="#E8552B" stroke-width="3" stroke-linejoin="round"/><rect x="58" y="34" width="52" height="36" rx="12" fill="#E6EAF2" stroke="#0F1E3A" stroke-width="3"/><path d="M84 70l6 10 2-10z" fill="#E6EAF2" stroke="#0F1E3A" stroke-width="3" stroke-linejoin="round"/><path d="M70 48h28M70 56h18" stroke="#0F1E3A" stroke-width="3" stroke-linecap="round"/></svg>'
	};

	if (typeof chatdozoInboxPro === 'function') { chatdozoInboxPro(); }

	/* ---------- shell ---------- */
	rootEl.innerHTML =
		'<div class="cdz-ib">' +
			'<aside class="cdz-ib__list">' +
				'<div class="cdz-net cdz-ib__net" role="status" hidden></div>' +
				'<div class="cdz-ib__top"><div><div class="cdz-ib__h1">Inbox</div><div class="cdz-ib__biz">' + esc(C.business) + '</div></div><button type="button" class="cdz-online" aria-pressed="true"><span class="cdz-online__dot"></span><span class="cdz-online__t">' + esc(T.online) + '</span></button></div>' +
				'<div class="cdz-ib__sub"><span class="cdz-ib__also"></span><span class="cdz-ib__hours"></span></div>' +
				'<div class="cdz-ib__alerts"><button type="button" class="cdz-chip cdz-alerts" hidden></button></div>' +
				'<div class="cdz-tabs" role="tablist">' +
					'<button type="button" class="cdz-tab cdz-tab--needs is-on" data-tab="needs" role="tab">' + I.bolt + esc(T.needs) + ' <b>0</b></button>' +
					'<button type="button" class="cdz-tab cdz-tab--mine" data-tab="mine" role="tab">' + I.user + esc(T.mine) + ' <b>0</b></button>' +
					'<button type="button" class="cdz-tab cdz-tab--open" data-tab="open" role="tab">' + I.open + esc(T.open) + ' <b>0</b></button>' +
					'<button type="button" class="cdz-tab cdz-tab--closed" data-tab="closed" role="tab">' + I.done + esc(T.closed) + ' <b>0</b></button>' +
					P.tabs() +
				'</div>' +
				'<label class="cdz-search">' + I.search + '<input type="search" placeholder="' + esc(T.search) + '" aria-label="' + esc(T.search) + '"></label>' +
				'<div class="cdz-note" role="status" hidden></div>' +
				'<div class="cdz-bulk"></div>' +
				'<div class="cdz-items"></div>' +
			'</aside>' +
			'<section class="cdz-ib__conv"><div class="cdz-empty">' + I.empty + '<div>' + esc(T.pick) + '</div></div></section>' +
			'<aside class="cdz-ib__card" hidden></aside>' +
		'</div>';

	var bulkEl = rootEl.querySelector('.cdz-bulk');
	/* A line above the list that says what just happened to a chat and where it is now (0.13.5). A closed chat leaves
	   Needs you and Open; with nothing said, closing one looked exactly like deleting it. Closing says "kept under
	   Closed" in green with Reopen beside it; deleting says "deleted" in red. */
	var noteEl = rootEl.querySelector('.cdz-note'), noteTimer;
	function say(text, kind, btns) {
		clearTimeout(noteTimer);
		noteEl.className = 'cdz-note' + (kind === 'del' ? ' cdz-note--del' : '');
		noteEl.innerHTML = '<span>' + esc(text) + '</span>' + (btns || []).map(function (b) { return '<button type="button" data-a="' + b.a + '"' + (b.id ? ' data-id="' + b.id + '"' : '') + '>' + esc(b.t) + '</button>'; }).join('');
		noteEl.hidden = false;
		noteTimer = setTimeout(function () { noteEl.hidden = true; }, 15000);
	}
	noteEl.addEventListener('click', function (e) {
		var b = e.target.closest('button'); if (!b) { return; }
		noteEl.hidden = true;
		if (b.dataset.a === 'reopen') { bulk('reopen', [parseInt(b.dataset.id, 10)]); }
		else if (b.dataset.a === 'closed') { var t = rootEl.querySelector('.cdz-tab--closed'); if (t) { t.click(); } }
	});
	var saidOf = {}; // names of chats a note was about: a closed chat has left the list by the time its Reopen is pressed
	function nameOf(id) { var it = S.items.filter(function (x) { return x.id === id; })[0]; return (it && it.name) || (S.cur && S.cur.id === id && S.cur.name) || saidOf[id] || T.visitor; }
	function many(s, n) { return String(s || '').replace('%d', n); }
	/** Say what became of the chats just closed, reopened or deleted. */
	function sayDone(act, ids, who) {
		var one = ids.length === 1;
		if (one) { saidOf[ids[0]] = who; }
		if (act === 'close') { say(one ? fmt(T.closedNote1 || '%s', who) : many(T.closedMany, ids.length), 'ok', (one ? [{ t: T.rowReopen, a: 'reopen', id: ids[0] }] : []).concat(S.tab === 'closed' ? [] : [{ t: T.seeClosed || T.closed, a: 'closed' }])); }
		else if (act === 'reopen') { say(one ? fmt(T.reopenedNote || '%s', who) : many(T.reopenedMany, ids.length), 'ok'); }
		else if (act === 'delete') { say(one ? fmt(T.deletedNote || '%s', who) : many(T.deletedMany, ids.length), 'del'); }
	}
	var listEl = rootEl.querySelector('.cdz-items'), convEl = rootEl.querySelector('.cdz-ib__conv'), cardEl = rootEl.querySelector('.cdz-ib__card'), alsoEl = rootEl.querySelector('.cdz-ib__also'), hoursEl = rootEl.querySelector('.cdz-ib__hours'), ib = rootEl.querySelector('.cdz-ib'), onlineBtn = rootEl.querySelector('.cdz-online'), netEl = rootEl.querySelector('.cdz-ib__net');

	rootEl.querySelectorAll('.cdz-tab').forEach(function (b) {
		b.addEventListener('click', function () {
			rootEl.querySelectorAll('.cdz-tab').forEach(function (x) { x.classList.toggle('is-on', x === b); });
			if (P.onTab(b.dataset.tab)) { return; }
			if (P.altView()) { P.leave(); }
			S.tab = b.dataset.tab;
			loadList();
		});
	});
	var searchIn = rootEl.querySelector('.cdz-search input'), searchT;
	searchIn.addEventListener('input', function () { clearTimeout(searchT); searchT = setTimeout(function () { S.q = searchIn.value.trim(); if (!P.search()) { loadList(); } }, 250); });

	/* away toggle */
	onlineBtn.addEventListener('click', function () {
		S.away = !S.away; renderOnline();
		api('heartbeat', { away: S.away ? 1 : 0 }).then(function (j) { S.away = !!j.away; S.online = j.online || []; renderOnline(); tellBar(j); }).catch(function () {});
	});
	function tellBar(j) { if (!j || typeof window.CustomEvent !== 'function') { return; } try { window.dispatchEvent(new CustomEvent('cdz:state', { detail: { away: j.away, counts: j.counts, situation: j.situation, quiet: true } })); } catch (e) {} } // the admin bar repaints from the inbox's own polling instead of beating on its own
	C.setAway = function (away) { S.away = !!away; renderOnline(); }; // the admin-bar switch keeps this in step
	C.refresh = function () { if (dead) { return; } if (!P.refresh()) { loadList(); if (S.cur) { pollConv(); } } };  // the phone app and the Hub call this when they come to the front
	C.open = C.open || 0;
	C.openConv = function (id) { if (!dead) { openConv(parseInt(id, 10)); } };
	C.destroy = function () { dead = true; clearTimeout(S.listTimer); clearTimeout(S.convTimer); dropV(); P.destroy(); document.removeEventListener('visibilitychange', onVisible); rootEl.innerHTML = ''; };
	function renderOnline() {
		onlineBtn.classList.toggle('is-away', S.away);
		onlineBtn.setAttribute('aria-pressed', S.away ? 'false' : 'true');
		onlineBtn.querySelector('.cdz-online__t').textContent = S.away ? T.away : T.online;
		var others = S.online.filter(function (n) { return n !== C.me.name; });
		alsoEl.textContent = others.length ? fmt(T.alsoOn, others.join(', ')) : '';
		hoursEl.textContent = (S.hours && S.hours.on && !S.hours.open) ? fmt(T.outsideHours, S.hours.next) : '';
	}

	/* ---------- desktop alerts ---------- */
	var alertsBtn = rootEl.querySelector('.cdz-alerts');
	function alertsState() {
		if (!('Notification' in window)) { alertsBtn.hidden = true; return; }
		alertsBtn.hidden = false;
		var on = Notification.permission === 'granted';
		alertsBtn.textContent = on ? T.alertsOn : (Notification.permission === 'denied' ? T.alertsBlocked : T.alertsOff);
		alertsBtn.classList.toggle('is-on', on);
		alertsBtn.disabled = Notification.permission === 'denied';
	}
	alertsBtn.addEventListener('click', function () { if (Notification.permission !== 'granted') { Notification.requestPermission().then(alertsState); } });
	alertsState();
	function notify(title, body, id) {
		if (!('Notification' in window) || Notification.permission !== 'granted' || !document.hidden) { return; }
		try { var n = new Notification(title, { body: body, tag: 'cdz-' + id, renotify: true }); n.onclick = function () { window.focus(); if (id) { openConv(id); } n.close(); }; } catch (e) {}
	}

	/* ---------- sound + title ---------- */
	var audioCtx = null;
	function ping() {
		if (!C.sound) { return; }
		try {
			audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
			var t = audioCtx.currentTime;
			[[660, 0], [880, 0.12]].forEach(function (p) {
				var o = audioCtx.createOscillator(), g = audioCtx.createGain();
				o.type = 'sine'; o.frequency.value = p[0];
				g.gain.setValueAtTime(0.0001, t + p[1]); g.gain.exponentialRampToValueAtTime(0.08, t + p[1] + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + p[1] + 0.25);
				o.connect(g); g.connect(audioCtx.destination); o.start(t + p[1]); o.stop(t + p[1] + 0.3);
			});
		} catch (e) {}
	}
	function title() { if (C.noTitle) { return; } document.title = (S.counts.needs ? '(' + S.counts.needs + ') ' : '') + S.baseTitle; }

	/* ---------- list ---------- */
	function loadList() {
		clearTimeout(S.listTimer);
		return api('list', { tab: S.tab, q: S.q }, 'GET').then(function (j) {
			var prevNeeds = S.counts.needs;
			S.items = j.items || []; S.counts = j.counts || S.counts; S.online = j.online || []; S.away = !!j.away; S.operators = j.operators || []; S.canned = j.canned || []; S.hours = j.hours || null;
			tellBar(j);
			P.onList(j);
			if (S.cur && S.cur.initials && S.tab === 'needs' && S.cur.status === 'open' && !S.items.some(function (it) { return it.id === S.cur.id; })) { S.items.unshift(S.cur); }
			renderTabs(); if (!P.altView()) { renderBulk(); renderList(); } renderOnline(); title();
			var fresh = false;
			S.items.forEach(function (it) { if (it.needs && it.lastFrom === 'visitor') { var k = it.id + ':' + it.lastAt; if (!S.seenIds[k]) { if (!S.firstList) { fresh = true; notify(it.name + ' · ' + C.business, it.preview, it.id); } S.seenIds[k] = 1; } } });
			if (fresh || (!S.firstList && S.counts.needs > prevNeeds)) { ping(); }
			S.firstList = false;
			S.listFails = 0; if (!S.convFails) { net(''); }
		}).catch(function (e) { S.listFails = (S.listFails || 0) + 1; if (S.listFails >= 2) { net(why(e, T.unreachable || T.failed)); } })
			.then(function () { if (!dead) { S.listTimer = setTimeout(loadList, document.hidden ? 15000 : (S.cur && phone() ? 8000 : 4000)); } });
	}
	function renderTabs() {
		var detail = { needs: S.counts.needs || 0, view: S.view };
		P.countsDetail(detail);
		C.lastCounts = detail;
		try { rootEl.dispatchEvent(new CustomEvent('cdz:counts', { detail: detail })); } catch (e) {}
		rootEl.querySelectorAll('.cdz-tab').forEach(function (b) {
			var pro = P.tabCount(b.dataset.tab);
			var n = pro !== null ? pro : (S.counts[b.dataset.tab] || 0);
			b.querySelector('b').textContent = n;
			if (pro !== null) { b.classList.toggle('is-live', n > 0); }
		});
	}
	function sourceChip(src) {
		var cls = 'cdz-src';
		if (/google|bing|duckduckgo|yahoo/i.test(src)) { cls += ' cdz-src--search'; }
		else if (/instagram|facebook|threads|tiktok|pinterest|linkedin|bluesky|youtube|reddit|\bx\b/i.test(src)) { cls += ' cdz-src--social'; }
		else if (/chatgpt|claude|perplexity/i.test(src)) { cls += ' cdz-src--ai'; }
		return '<span class="' + cls + '">' + esc(src) + '</span>';
	}
	/* ---------- the select bar: Select / Select all / N selected · Done · Reopen · Take it · Delete · Cancel ---------- */
	function selCount() { return Object.keys(S.sel).length; }
	function renderBulk() {
		if (P.altView()) { bulkEl.innerHTML = ''; return; }
		if (!S.items.length && !S.selMode) { bulkEl.innerHTML = ''; return; }
		if (!S.selMode) {
			bulkEl.innerHTML = '<button type="button" class="cdz-chip cdz-chip--quiet cdz-bulk__sel">' + I.check + esc(T.select) + '</button>';
			bulkEl.querySelector('.cdz-bulk__sel').addEventListener('click', function () { S.selMode = true; S.sel = {}; renderBulk(); renderList(); });
			return;
		}
		var n = selCount(), all = S.items.length && S.items.every(function (it) { return S.sel[it.id]; });
		bulkEl.innerHTML =
			'<label class="cdz-bulk__all"><input type="checkbox"' + (all ? ' checked' : '') + '><span>' + esc(T.selectAll) + '</span></label>' +
			'<span class="cdz-bulk__n">' + esc(fmt(T.selected, n)) + '</span>' +
			'<span class="cdz-bulk__acts">' +
				(S.tab === 'closed' ? '<button type="button" class="cdz-chip cdz-chip--go" data-act="reopen"' + (n ? '' : ' disabled') + '>' + I.undo + esc(T.rowReopen) + '</button>' : '<button type="button" class="cdz-chip cdz-chip--go" data-act="close"' + (n ? '' : ' disabled') + '>' + I.done + esc(T.rowDone) + '</button>') +
				'<button type="button" class="cdz-chip" data-act="take"' + (n ? '' : ' disabled') + '>' + I.user + esc(T.takeIt) + '</button>' +
				'<button type="button" class="cdz-chip cdz-chip--warn" data-act="delete"' + (n ? '' : ' disabled') + '>' + I.trash + esc(T.delete) + '</button>' +
				'<button type="button" class="cdz-chip cdz-chip--quiet" data-act="cancel">' + esc(T.cancel) + '</button>' +
			'</span>';
		bulkEl.querySelector('.cdz-bulk__all input').addEventListener('change', function (e) { S.sel = {}; if (e.target.checked) { S.items.forEach(function (it) { S.sel[it.id] = 1; }); } renderBulk(); renderList(); });
		bulkEl.querySelectorAll('[data-act]').forEach(function (b) {
			b.addEventListener('click', function () {
				var act = b.dataset.act;
				if (act === 'cancel') { S.selMode = false; S.sel = {}; renderBulk(); renderList(); return; }
				bulk(act, Object.keys(S.sel).map(Number));
			});
		});
	}
	/** One action on one or many chats: delete, close, reopen, take. Confirms a delete first. */
	function bulk(act, ids) {
		if (!ids.length) { return; }
		if (act === 'delete' && !window.confirm(ids.length === 1 ? T.deleteConfirm : fmt(T.deleteMany, ids.length))) { return; }
		var who = nameOf(ids[0]);
		api('bulk', { action: act, ids: ids }).then(function (j) {
			if (j.counts) { S.counts = j.counts; }
			sayDone(act, ids, who);
			if (S.cur && ids.indexOf(S.cur.id) > -1) {
				if (act === 'delete') { closeConv(); }
				else { S.lastId = 0; S.msgs = []; pollConv(true); }
			}
			if (act === 'delete') { S.items = S.items.filter(function (it) { return ids.indexOf(it.id) === -1; }); }
			S.selMode = false; S.sel = {};
			renderTabs(); title(); renderBulk(); renderList(); loadList();
		}).catch(function (e) { window.alert(why(e)); });
	}
	/** The open conversation is gone (deleted): back to the empty state. */
	function closeConv() {
		clearTimeout(S.convTimer); S.cur = null; dropV(); ib.classList.remove('is-conv');
		convEl.innerHTML = '<div class="cdz-empty">' + I.empty + '<div>' + esc(T.pick) + '</div></div>';
		renderCard();
	}
	function word(s) { return String(s || '').split(' ')[0]; } // "Close chat" on the row's small button is "Close"
	function rowActs(it) {
		var done = S.tab === 'closed' || it.status === 'closed';
		return '<span class="cdz-item__acts">' +
			(done ? '<button type="button" class="cdz-ra cdz-ra--go cdz-ra--word" data-act="reopen" title="' + esc(T.rowReopen) + '" aria-label="' + esc(T.rowReopen) + '">' + I.undo + '<span>' + esc(word(T.rowReopen)) + '</span></button>' : '<button type="button" class="cdz-ra cdz-ra--go cdz-ra--word" data-act="close" title="' + esc(T.rowDone) + '" aria-label="' + esc(T.rowDone) + '">' + I.done + '<span>' + esc(word(T.rowDone)) + '</span></button>') +
			(it.assignedId === C.me.id ? '' : '<button type="button" class="cdz-ra" data-act="take" title="' + esc(T.takeIt) + '" aria-label="' + esc(T.takeIt) + '">' + I.user + '</button>') +
			'<button type="button" class="cdz-ra cdz-ra--warn" data-act="delete" title="' + esc(T.deleteChat) + '" aria-label="' + esc(T.deleteChat) + '">' + I.trash + '</button>' +
		'</span>';
	}
	function renderList() {
		if (P.altView()) { return; }
		// the list is asked for every few seconds: it is only built again when something in it changed (a rebuild
		// under a finger can swallow the tap). The mark sits on the first row itself, so anything else that has
		// drawn into this box since (Who's here) is always replaced.
		var sig = JSON.stringify([S.tab, S.selMode, S.sel, S.cur ? S.cur.id : 0, S.items]);
		if (listEl.firstChild && listEl.firstChild.__sig === sig) { return; }
		listEl.innerHTML = '';
		if (!S.items.length) { listEl.appendChild(el('div', 'cdz-items__empty', I.empty + '<div>' + esc(T.empty) + '</div>')); listEl.firstChild.__sig = sig; return; }
		S.items.forEach(function (it) {
			var a = el('div', 'cdz-item' + (it.needs ? ' is-needs' : '') + (S.cur && S.cur.id === it.id ? ' is-cur' : '') + (S.selMode ? ' is-selmode' : '') + (S.sel[it.id] ? ' is-pick' : ''));
			a.setAttribute('role', 'button'); a.tabIndex = 0;
			var prev = it.draft ? '<em>' + esc(it.draft) + '</em>' : (it.typing ? '<em>' + esc(T.typing) + '</em>' : esc((it.lastFrom === 'operator' ? T.you + ': ' : '') + (it.preview || '')));
			a.innerHTML =
				(S.selMode ? '<label class="cdz-item__ck"><input type="checkbox"' + (S.sel[it.id] ? ' checked' : '') + ' aria-label="' + esc(T.select) + '"></label>' : '') +
				'<span class="cdz-av ' + hue(it.id) + (it.needs ? ' cdz-av--hot' : '') + '">' + esc(it.initials) + (it.here ? '<i class="cdz-av__here"></i>' : '') + '</span>' +
				'<span class="cdz-item__b">' +
					'<span class="cdz-item__r"><span class="cdz-item__n">' + esc(it.name) + (it.rating ? '<i class="cdz-rt cdz-rt--' + it.rating + '">' + (it.rating === 1 ? I.up : I.down) + '</i>' : '') + '</span><span class="cdz-item__ago">' + esc(it.ago) + '</span>' + (it.unread > 0 ? '<b class="cdz-item__un" title="' + esc(fmt(T.unreadN || '%d', it.unread).replace('%d', it.unread)) + '">' + (it.unread > 99 ? '99+' : it.unread) + '</b>' : '') + '</span>' +
					'<span class="cdz-item__p">' + prev + '</span>' +
					'<span class="cdz-item__m">' + sourceChip(it.source) + '<span class="cdz-pg">' + esc(it.page) + '</span>' + P.listChip(it) + (it.assigned ? '<span class="cdz-asg">' + esc(it.assigned) + '</span>' : '') + it.tags.map(function (t) { return '<span class="cdz-tag">' + esc(t) + '</span>'; }).join('') + '</span>' +
				'</span>' +
				(S.selMode ? '' : rowActs(it));
			var ck = a.querySelector('.cdz-item__ck input');
			if (ck) { ck.addEventListener('change', function () { if (ck.checked) { S.sel[it.id] = 1; } else { delete S.sel[it.id]; } a.classList.toggle('is-pick', !!ck.checked); renderBulk(); }); }
			a.querySelectorAll('.cdz-ra').forEach(function (b) { b.addEventListener('click', function (e) { e.stopPropagation(); bulk(b.dataset.act, [it.id]); }); });
			a.addEventListener('click', function (e) {
				if (e.target.closest('.cdz-ra')) { return; }
				if (S.selMode) { if (!e.target.closest('.cdz-item__ck')) { ck.checked = !ck.checked; ck.dispatchEvent(new Event('change')); } return; }
				openConv(it.id);
			});
			a.addEventListener('keydown', function (e) { if ((e.key === 'Enter' || e.key === ' ') && e.target === a) { e.preventDefault(); a.click(); } });
			listEl.appendChild(a);
		});
		if (listEl.firstChild) { listEl.firstChild.__sig = sig; }
	}

	/* ---------- conversation ----------
	   The conversation is built once and then kept up to date in place (0.13.4). Until 0.13.3 every change, a new
	   message, the visitor typing, a "Seen", threw the whole thing away and built it again. The reply box was a new
	   box each time, so it lost the cursor and, on a phone, the keyboard; and the message area came back parked at
	   the top until the next message sent it to the bottom again: the screen jumped up and down while an operator
	   was replying. Now the reply box is never replaced, messages are only ever added, and the view stays where the
	   operator left it. V holds the open conversation's own elements and what was last drawn into each. */
	var V = null;
	function waitHtml(inner) { return '<div class="cdz-c__wait"><button type="button" class="cdz-ic cdz-c__back" aria-label="Back">' + I.back + '</button></div><div class="cdz-empty">' + inner + '</div>'; }
	function openConv(id) {
		clearTimeout(S.convTimer);
		dropV();
		S.cur = { id: id }; S.msgs = []; S.lastId = 0; S.noteMode = false; S.convFails = 0;
		ib.classList.add('is-conv');
		convEl.innerHTML = waitHtml('…'); // with its own Back: a phone is never left on a blank screen
		convEl.querySelector('.cdz-c__back').addEventListener('click', backToList);
		renderList();
		pollConv(true);
	}
	/** Back to the list (the phone's Back, and after Close chat on a phone). */
	function backToList() { ib.classList.remove('is-conv'); clearTimeout(S.convTimer); S.cur = null; dropV(); renderList(); renderCard(); }
	function dropV() { if (V && V.ro) { try { V.ro.disconnect(); } catch (e) {} } V = null; }
	/** The "cannot reach the site" strip, on the list and on the open conversation. '' takes it away. */
	function net(msg) { S.netMsg = msg || ''; [netEl, V ? V.net : null].forEach(function (n) { if (n) { n.hidden = !S.netMsg; n.textContent = S.netMsg; } }); }
	function pollConv(full) {
		if (!S.cur) { return; }
		var id = S.cur.id;
		clearTimeout(S.convTimer);
		api('conversation', { id: id, after: full ? 0 : S.lastId }, 'GET').then(function (j) {
			if (!S.cur || S.cur.id !== id) { return; }
			S.convFails = 0; net('');
			if (full) { S.msgs = []; S.lastId = 0; }
			S.cur = j.conv;
			var added = 0, newVisitor = false;
			(j.messages || []).forEach(function (m) { if (m.id > S.lastId) { S.msgs.push(m); S.lastId = m.id; added++; if (m.from === 'visitor') { newVisitor = true; } } });
			renderConv(full ? 'full' : (added ? 'added' : ''), newVisitor);
			if (newVisitor && !full) { ping(); }
			if (added && !document.hidden) { markRead(); }
			renderCard();
		}).catch(function (e) {
			if (!S.cur || S.cur.id !== id) { return; }
			// the chat was deleted (a notification can outlive it): say so and go back, instead of asking for it for ever
			if (e && e.error === 'missing') { clearTimeout(S.convTimer); S.cur = null; dropV(); convEl.innerHTML = waitHtml(esc(T.chatGone || T.failed)); convEl.querySelector('.cdz-c__back').addEventListener('click', backToList); if (!phone()) { ib.classList.remove('is-conv'); } loadList(); return; }
			S.convFails = (S.convFails || 0) + 1; if (S.convFails >= 2) { net(why(e, T.unreachable || T.failed)); }
		}).then(function () { if (!dead && S.cur && S.cur.id === id) { S.convTimer = setTimeout(function () { pollConv(false); }, document.hidden ? 8000 : 2000); } });
	}
	/** Looked at: the row's unread number goes. The chat stays under Needs you until it is answered or closed. */
	function markRead() {
		if (!S.cur || !S.lastId) { return; }
		var id = S.cur.id;
		api('read', { id: id, last: S.lastId }).then(function (j) {
			if (j.counts) { S.counts = j.counts; renderTabs(); title(); }
			S.items.forEach(function (it) { if (it.id === id) { it.unread = 0; } });
			if (S.cur && S.cur.id === id) { S.cur.unread = 0; }
			renderList();
		}).catch(function () {});
	}
	function fileHtml(f) {
		if (!f) { return ''; }
		if (f.type === 'image') { return '<a class="cdz-cm__img" href="' + esc(f.url) + '" target="_blank" rel="noopener"><img src="' + esc(f.url) + '" alt="" loading="lazy"></a>'; }
		return '<a class="cdz-cm__file" href="' + esc(f.url) + '" target="_blank" rel="noopener">' + I.file + '<span>' + esc(f.name || 'file') + '</span></a>';
	}
	/** After an action on the open chat (take over, hand back, assign): take the server's row and read the chat again from the top. */
	function tookConv(j) { S.cur = j.conv; if (j.counts) { S.counts = j.counts; renderTabs(); } pollConv(true); loadList(); }

	/** Put html into a part of the conversation only when it differs from what is there. True when it changed. */
	function put(node, html) { if (node.__html === html) { return false; } node.innerHTML = html; node.__html = html; return true; }
	function nearBottom(b) { return b.scrollHeight - b.scrollTop - b.clientHeight < 80; }
	function toBottom() { if (!V) { return; } V.body.scrollTop = V.body.scrollHeight; V.stick = true; V.newBtn.hidden = true; }

	function headHtml(c) {
		var assignOpts = '<option value="0">' + esc(T.unassigned) + '</option>' + S.operators.map(function (o) { return '<option value="' + o.id + '"' + (o.id === c.assignedId ? ' selected' : '') + '>' + esc(o.name) + '</option>'; }).join('');
		return '<button type="button" class="cdz-ic cdz-c__back" aria-label="Back">' + I.back + '</button>' +
			'<span class="cdz-av ' + hue(c.id) + (c.needs ? ' cdz-av--hot' : '') + '">' + esc(c.initials) + (c.here ? '<i class="cdz-av__here"></i>' : '') + '</span>' +
			'<div class="cdz-c__who"><div class="cdz-c__n">' + esc(c.name) + (c.email ? ' <small>' + esc(c.email) + '</small>' : '') + (c.banned ? ' <span class="cdz-badge cdz-badge--ban">' + esc(T.banned) + '</span>' : '') + '</div><div class="cdz-c__m">' + esc([c.country ? (flag(c.country) + ' ' + (c.city || countryName(c.country))) : '', c.source, T.page.toLowerCase() + ' ' + c.page, c.device].filter(Boolean).join(' · ')) + (c.visits > 1 ? ' · ' + c.visits + ' ' + esc(T.visits.toLowerCase()) : '') + '</div></div>' +
			'<label class="cdz-assign"><span>' + I.user + '</span><select aria-label="' + esc(T.assign) + '">' + assignOpts + '</select></label>' +
			'<span class="cdz-here ' + (c.here ? 'is-here' : '') + '">' + esc(c.here ? T.here : T.gone) + '</span>' +
			'<button type="button" class="cdz-ic cdz-c__card" aria-label="Visitor card">' + I.card + '</button>';
	}
	function stripHtml(c) {
		return '<span class="cdz-chip2 ' + (c.here ? 'is-good' : '') + '"><i></i>' + esc(c.here ? T.here : T.gone) + '</span>' +
			(c.country ? '<span class="cdz-chip2">' + flag(c.country) + ' ' + esc(c.city || countryName(c.country)) + '</span>' : '') +
			(c.page ? '<a class="cdz-chip2 cdz-chip2--link" href="' + esc(c.pageUrl || '#') + '" target="_blank" rel="noopener">' + I.eye + esc(c.page) + '</a>' : '') +
			(c.source ? '<span class="cdz-chip2">' + esc(c.source) + '</span>' : '') +
			(c.device ? '<span class="cdz-chip2">' + esc([c.device, c.browser].filter(Boolean).join(' · ')) + '</span>' : '') +
			(c.visits > 1 ? '<span class="cdz-chip2">' + esc(c.visits + ' ' + T.visits.toLowerCase()) + '</span>' : '<span class="cdz-chip2 is-new">' + esc(T.firstChat) + '</span>') +
			(c.assigned ? '<span class="cdz-chip2">' + I.user + esc(c.assigned) + '</span>' : '');
	}
	/** One message as html; .op is true for a line from the site's side (a person or the assistant), which can carry "Seen". */
	function msgHtml(m) {
		var bubble = (m.body ? '<div class="cdz-cm__b">' + linkify(m.body) + '</div>' : '') + fileHtml(m.file);
		if (m.from === 'visitor') { return { html: '<div class="cdz-cm cdz-cm--v">' + bubble + '<div class="cdz-cm__t">' + esc(timeOf(m.at)) + '</div></div>' }; }
		if (m.from === 'note') { return { html: '<div class="cdz-cm cdz-cm--n"><div class="cdz-cm__who">' + I.note + esc(T.note) + ' · ' + esc(m.name || '') + '</div><div class="cdz-cm__b">' + linkify(m.body) + '</div><div class="cdz-cm__t">' + esc(timeOf(m.at)) + '</div></div>' }; }
		if (m.from === 'system') { return { html: '<div class="cdz-cm cdz-cm--s"><div class="cdz-cm__b">' + linkify(m.body) + '</div></div>' }; }
		var pro = P.msgRow(m, bubble);
		if (pro) { return { html: pro, op: true }; }
		return { html: '<div class="cdz-cm cdz-cm--o" data-id="' + m.id + '"><div class="cdz-cm__who">' + esc(m.name === C.me.name ? T.you : (m.name || C.business)) + '</div>' + bubble + '<div class="cdz-cm__t">' + esc(timeOf(m.at)) + (m.emailed ? ' · ' + esc(T.emailed) : '') + '</div></div>', op: true };
	}
	/** What follows the last message: what the visitor is typing right now, and the rating on a closed chat. */
	function tailHtml(c) {
		var h = '';
		if (c.draft) { h += '<div class="cdz-cm cdz-cm--v cdz-cm--draft"><div class="cdz-cm__who">' + esc(T.typing) + '</div><div class="cdz-cm__b">' + esc(c.draft) + '</div></div>'; }
		else if (c.typing) { h += '<div class="cdz-cm cdz-cm--v cdz-cm--typing"><div class="cdz-cm__b"><span></span><span></span><span></span></div></div>'; }
		if (c.status === 'closed' && c.rating) { h += '<div class="cdz-cm cdz-cm--s"><div class="cdz-cm__b cdz-rating cdz-rating--' + c.rating + '">' + (c.rating === 1 ? I.up + esc(T.ratedGood) : I.down + esc(T.ratedBad)) + (c.ratingNote ? ' · “' + esc(c.ratingNote) + '”' : '') + '</div></div>'; }
		return h;
	}
	/** The buttons above the reply box. Close chat is the one that finishes a chat; Delete removes it for good. */
	function actsHtml(c) {
		var note = c.status === 'closed' ? '' : (!c.here ? (c.email ? T.willmail : T.cantmail) : ''); // closed: the strip above the buttons says so
		return '<button type="button" class="cdz-chip cdz-chip--go cdz-c__status">' + (c.status === 'closed' ? I.undo : I.done) + '<span>' + esc(c.status === 'closed' ? T.reopen : T.close) + '</span></button>' +
			'<button type="button" class="cdz-chip cdz-c__note' + (S.noteMode ? ' is-on' : '') + '" aria-pressed="' + (S.noteMode ? 'true' : 'false') + '" aria-label="' + esc(T.note) + '">' + I.note + '<span>' + esc(T.note) + '</span></button>' +
			(C.files ? '<button type="button" class="cdz-chip cdz-c__clip" aria-label="' + esc(T.attach) + '">' + I.clip + '<span>' + esc(T.attach) + '</span></button>' : '') +
			'<button type="button" class="cdz-chip cdz-chip--warn cdz-c__del" aria-label="' + esc(T.deleteChat) + '">' + I.trash + '<span>' + esc(T['delete'] || T.deleteChat) + '</span></button>' +
			(note ? '<span class="cdz-c__note-t">' + esc(note) + '</span>' : '');
	}
	/** Build the open conversation's frame, once. Everything that can be clicked is wired here, on parts that are never replaced. */
	function buildConv(c) {
		convEl.innerHTML =
			'<div class="cdz-c__head"></div>' +
			'<div class="cdz-c__strip"></div>' +
			'<div class="cdz-c__bar"></div>' +
			'<div class="cdz-net cdz-c__net" role="status" hidden></div>' +
			'<div class="cdz-c__body' + (C.wallCustom ? ' is-cover' : '') + '"' + (C.wall ? ' style="background-image:' + esc(C.wall) + '"' : '') + '><div class="cdz-c__msgs"><div class="cdz-c__log"></div><div class="cdz-c__tail"></div><div class="cdz-c__pend"></div></div></div>' +
			'<div class="cdz-c__closed" role="status" hidden></div>' +
			'<div class="cdz-c__foot">' +
				'<button type="button" class="cdz-c__new" hidden>' + esc(T.newBelow || '') + ' ↓</button>' +
				'<div class="cdz-c__acts"></div>' +
				'<div class="cdz-c__compose"><div class="cdz-canned" hidden></div><textarea rows="1"></textarea><button type="button" class="cdz-send" aria-label="' + esc(T.send) + '">' + I.send + '</button>' +
					(C.files ? '<input type="file" class="cdz-c__file" accept="image/jpeg,image/png,image/gif,image/webp,application/pdf" hidden>' : '') + '</div>' +
				'<div class="cdz-c__tip"></div>' +
			'</div>';
		V = { id: c.id, drawn: 0, lastDay: '', lastOp: null, seenEl: null, stick: true,
			head: convEl.querySelector('.cdz-c__head'), strip: convEl.querySelector('.cdz-c__strip'), bar: convEl.querySelector('.cdz-c__bar'), net: convEl.querySelector('.cdz-c__net'),
			body: convEl.querySelector('.cdz-c__body'), log: convEl.querySelector('.cdz-c__log'), tail: convEl.querySelector('.cdz-c__tail'), pend: convEl.querySelector('.cdz-c__pend'),
			closedEl: convEl.querySelector('.cdz-c__closed'), newBtn: convEl.querySelector('.cdz-c__new'), acts: convEl.querySelector('.cdz-c__acts'), compose: convEl.querySelector('.cdz-c__compose'), ta: convEl.querySelector('.cdz-c__compose textarea'), tip: convEl.querySelector('.cdz-c__tip'), fileIn: convEl.querySelector('.cdz-c__file') };
		var v = V, ta = v.ta;
		v.net.hidden = !S.netMsg; v.net.textContent = S.netMsg || '';
		// the message area remembers whether the operator is at the bottom; only then does anything new pull the view down
		v.body.addEventListener('scroll', function () { v.stick = nearBottom(v.body); if (v.stick) { v.newBtn.hidden = true; } });
		v.log.addEventListener('load', function () { if (v.stick && V === v) { toBottom(); } }, true); // a photo that finishes loading makes the list taller
		if (typeof ResizeObserver === 'function') { v.ro = new ResizeObserver(function () { if (v.stick && V === v) { v.body.scrollTop = v.body.scrollHeight; } }); v.ro.observe(v.body); } // the phone's keyboard, a taller reply box
		v.newBtn.addEventListener('click', toBottom);
		ta.addEventListener('keydown', onKey);
		ta.addEventListener('input', function () { autosize(ta); cannedFilter(ta); if (!S.noteMode && S.cur && Date.now() - S.typingSentAt > 3000) { S.typingSentAt = Date.now(); api('typing', { id: S.cur.id }).catch(function () {}); } });
		var sendBtn = v.compose.querySelector('.cdz-send');
		sendBtn.addEventListener('mousedown', function (e) { e.preventDefault(); }); // a tap on Send must not take the cursor out of the reply box: on a phone that closes the keyboard
		sendBtn.addEventListener('click', reply);
		if (v.fileIn) { v.fileIn.addEventListener('change', function () { sendFile(v.fileIn.files[0]); v.fileIn.value = ''; }); }
		v.head.addEventListener('click', function (e) {
			if (e.target.closest('.cdz-c__back')) { backToList(); }
			else if (e.target.closest('.cdz-c__card')) { S.cardOpen = !S.cardOpen; renderCard(); }
		});
		v.head.addEventListener('change', function (e) {
			if (!e.target.closest('.cdz-assign') || !S.cur) { return; }
			api('assign', { id: S.cur.id, user: parseInt(e.target.value, 10) }).then(tookConv).catch(function () {});
		});
		v.acts.addEventListener('click', function (e) {
			var cur = S.cur; if (!cur) { return; }
			if (e.target.closest('.cdz-c__status')) {
				var b = e.target.closest('.cdz-c__status'); b.disabled = true;
				api('status', { id: cur.id, status: cur.status === 'closed' ? 'open' : 'closed' }).then(function (j) {
					S.counts = j.counts; renderTabs(); title();
					if (!S.cur || S.cur.id !== cur.id) { loadList(); return; }
					S.cur = j.conv;
					// the chat stays in front, now marked Closed with Reopen chat on the button: it is plainly still there.
					// (0.13.4 sent a phone straight back to the list, where the chat was gone from view: it looked deleted.)
					renderConv('');
					sayDone(j.conv.status === 'closed' ? 'close' : 'reopen', [cur.id], j.conv.name);
					loadList();
				}).catch(function (x) { b.disabled = false; window.alert(why(x)); });
			}
			else if (e.target.closest('.cdz-c__note')) { S.noteMode = !S.noteMode; renderConv(''); ta.focus(); }
			else if (e.target.closest('.cdz-c__clip')) { if (v.fileIn) { v.fileIn.click(); } }
			else if (e.target.closest('.cdz-c__del')) { bulk('delete', [cur.id]); }
		});
	}
	/**
	 * Bring the open conversation up to date. mode: 'full' (opened, or read again from the top), 'added' (new messages
	 * came in), 'mine' (the operator just sent one) or '' (only its state changed). The view follows to the bottom when
	 * it was there already, or the operator just sent; otherwise it stays put and a "New message" button appears.
	 */
	function renderConv(mode, newVisitor) {
		var c = S.cur;
		if (!c || !c.initials) { return; }
		var fresh = !V || V.id !== c.id || !convEl.contains(V.body);
		if (fresh) { dropV(); buildConv(c); }
		var wasBottom = fresh || V.stick;
		if (mode === 'full' && !fresh) { V.log.innerHTML = ''; V.drawn = 0; V.lastDay = ''; V.lastOp = null; V.seenEl = null; }
		if (!V.head.contains(document.activeElement) || fresh) { put(V.head, headHtml(c)); } // not while the Assign box is being used
		put(V.strip, stripHtml(c));
		if (put(V.bar, P.convBar(c))) { P.wireConv(c); }
		// only the messages not drawn yet are added
		for (var i = V.drawn; i < S.msgs.length; i++) {
			var m = S.msgs[i], day = new Date(m.at).toDateString();
			if (day !== V.lastDay) { V.lastDay = day; V.log.appendChild(el('div', 'cdz-day', esc(day === new Date().toDateString() ? T.today : new Date(m.at).toLocaleDateString([], { day: 'numeric', month: 'short' })))); }
			var r = msgHtml(m), box = document.createElement('div'); box.innerHTML = r.html;
			while (box.firstChild) { V.log.appendChild(box.firstChild); }
			if (r.op) { V.lastOp = m; }
		}
		V.drawn = S.msgs.length;
		// "Seen" sits on the last line from the site's side, once the visitor has read that far
		var want = (V.lastOp && c.visitorRead >= V.lastOp.id) ? V.log.querySelector('[data-id="' + V.lastOp.id + '"] .cdz-cm__t') : null;
		if (want !== V.seenEl) {
			if (V.seenEl) { V.seenEl.textContent = V.seenEl.getAttribute('data-t') || V.seenEl.textContent; }
			if (want) { want.setAttribute('data-t', want.textContent); want.textContent = T.seen + ' · ' + want.textContent; }
			V.seenEl = want;
		}
		put(V.tail, tailHtml(c));
		put(V.closedEl, c.status === 'closed' ? I.done + '<span>' + esc(T.closedBar || T.closedNote || '') + '</span>' : ''); V.closedEl.hidden = c.status !== 'closed';
		put(V.acts, actsHtml(c));
		V.compose.classList.toggle('is-note', !!S.noteMode);
		var ph = S.noteMode ? T.notePh : fmt(T.reply, c.name);
		if (V.ta.getAttribute('placeholder') !== ph) { V.ta.setAttribute('placeholder', ph); V.ta.setAttribute('aria-label', fmt(T.reply, c.name)); }
		put(V.tip, S.canned.length ? esc(T.cannedTip) : ''); V.tip.hidden = !S.canned.length;
		if (fresh) { autosize(V.ta); }
		if (mode === 'full' || mode === 'mine' || wasBottom) { toBottom(); }
		else if (mode === 'added' && newVisitor) { V.newBtn.hidden = false; }
	}

	function autosize(ta) { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 160) + 'px'; }

	/* ---------- saved replies ("/" picker) ---------- */
	function cannedBox() { return convEl.querySelector('.cdz-canned'); }
	function cannedFilter(ta) {
		var box = cannedBox(); if (!box || !S.canned.length) { return; }
		var m = ta.value.match(/(?:^|\s)\/([^\s]*)$/);
		if (!m) { box.hidden = true; return; }
		var q = m[1].toLowerCase();
		var hits = S.canned.filter(function (cn) { return !q || cn.title.toLowerCase().indexOf(q) > -1 || cn.text.toLowerCase().indexOf(q) > -1; }).slice(0, 8);
		if (!hits.length) { box.hidden = true; return; }
		box.innerHTML = hits.map(function (cn, i) { return '<button type="button" class="cdz-canned__i' + (i === 0 ? ' is-on' : '') + '" data-i="' + S.canned.indexOf(cn) + '"><b>' + esc(cn.title) + '</b><span>' + esc(cn.text.slice(0, 90)) + '</span></button>'; }).join('');
		box.hidden = false;
		box.querySelectorAll('.cdz-canned__i').forEach(function (b) { b.addEventListener('mousedown', function (e) { e.preventDefault(); insertCanned(ta, parseInt(b.dataset.i, 10)); }); });
	}
	function insertCanned(ta, i) {
		var cn = S.canned[i]; if (!cn) { return; }
		var text = cn.text.replace(/\{name\}/g, S.cur && S.cur.rawName ? S.cur.rawName.split(' ')[0] : '').replace(/\{me\}/g, C.me.name);
		ta.value = ta.value.replace(/(?:^|\s)\/[^\s]*$/, function (s) { return (s[0] === ' ' || s[0] === '\n') ? s[0] + text : text; });
		cannedBox().hidden = true; autosize(ta); ta.focus();
	}
	function onKey(e) {
		var ta = e.target, box = cannedBox();
		if (box && !box.hidden) {
			var items = box.querySelectorAll('.cdz-canned__i'), on = box.querySelector('.is-on'), idx = Array.prototype.indexOf.call(items, on);
			if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); items[idx].classList.remove('is-on'); idx = (idx + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length; items[idx].classList.add('is-on'); return; }
			if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); insertCanned(ta, parseInt(items[idx].dataset.i, 10)); return; }
			if (e.key === 'Escape') { box.hidden = true; return; }
		}
		if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); reply(); }
	}

	/* A reply shows at once as "Sending…" and is swapped for the real line when the site has it. Replies go one after
	   the other, in the order written. One that does not go is put back in the box and the operator is told. */
	function reply() {
		var ta = V && V.ta; if (!ta || !S.cur) { return; }
		var body = ta.value.trim(); if (!body) { return; }
		var c = S.cur, v = V, note = S.noteMode, path = note ? 'note' : 'reply';
		ta.value = ''; autosize(ta); var box = cannedBox(); if (box) { box.hidden = true; }
		var tmp = el('div', 'cdz-cm ' + (note ? 'cdz-cm--n' : 'cdz-cm--o') + ' cdz-cm--pending', '<div class="cdz-cm__b">' + linkify(body) + '</div><div class="cdz-cm__t"><span class="cdz-spin"></span>' + esc(T.sendingMsg || '…') + '</div>');
		v.pend.appendChild(tmp); toBottom();
		S.sendQ = (S.sendQ || Promise.resolve()).then(function () {
			return api(path, { id: c.id, body: body }).then(function (j) {
				tmp.remove();
				if (S.cur && S.cur.id === c.id && j.message) {
					if (j.message.id > S.lastId) { S.msgs.push(j.message); S.lastId = j.message.id; }
					if (!note) { S.cur.status = 'open'; S.cur.needs = false; }
					renderConv('mine');
				}
				loadList();
			}).catch(function (e) {
				tmp.remove();
				if (V === v && S.cur && S.cur.id === c.id) { ta.value = body + (ta.value ? '\n' + ta.value : ''); autosize(ta); }
				window.alert(why(e, T.notSent));
			});
		});
	}
	function sendFile(file) {
		if (!file || S.sending || !V || !S.cur) { return; }
		var c = S.cur, v = V;
		S.sending = true;
		var tmp = el('div', 'cdz-cm cdz-cm--o cdz-cm--sending', '<div class="cdz-cm__b"><span class="cdz-spin"></span>' + esc(T.sending) + '</div>');
		v.pend.appendChild(tmp); toBottom();
		var ta = v.ta, caption = ta.value.trim(); ta.value = ''; autosize(ta);
		shrink(file).then(function (f) {
			var fd = new FormData(); fd.append('id', c.id); fd.append('file', f, f.name); if (caption) { fd.append('body', caption); }
			return api('upload', fd);
		}).then(function (j) {
			tmp.remove();
			if (S.cur && S.cur.id === c.id && j.message) { if (j.message.id > S.lastId) { S.msgs.push(j.message); S.lastId = j.message.id; } renderConv('mine'); }
			loadList();
		}).catch(function (e) { tmp.remove(); if (caption && V === v) { ta.value = caption; autosize(ta); } window.alert(why(e)); }).then(function () { S.sending = false; });
	}

	/* ---------- visitor card ---------- */
	function renderCard() {
		var c = S.cur;
		if (!c || !S.cardOpen) { cardEl.hidden = true; ib.classList.remove('is-card'); return; }
		cardEl.hidden = false; ib.classList.add('is-card');
		if (cardEl.dataset.for === String(c.id) && document.activeElement && cardEl.contains(document.activeElement)) { return; }
		var cardSig = JSON.stringify([c.id, c.name, c.rawName, c.email, c.page, c.pageUrl, c.source, c.referrer, c.city, c.region, c.country, c.tz, c.device, c.browser, c.os, c.lang, c.ip, c.firstSeen, c.visits, c.tags, c.banned, c.transcript, c.here, new Date().getMinutes()]);
		if (cardEl.dataset.for === String(c.id) && cardEl.__sig === cardSig) { return; }
		cardEl.__sig = cardSig;
		cardEl.dataset.for = c.id;
		var place = [c.city, c.region, c.country ? countryName(c.country) : ''].filter(function (v, i, a) { return v && a.indexOf(v) === i; }).join(', ');
		if (c.country) { place = flag(c.country) + ' ' + place; }
		var local = '';
		if (c.tz) { try { local = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', timeZone: c.tz }) + ' · ' + c.tz.replace(/_/g, ' '); } catch (e) { local = c.tz; } }
		var refHost = ''; try { refHost = c.referrer ? new URL(c.referrer).hostname.replace(/^www\./, '') : ''; } catch (e) {}
		var rows = [
			[T.email, c.email ? '<a href="mailto:' + esc(c.email) + '">' + esc(c.email) + '</a>' : '<i>' + esc(T.noemail) + '</i>'],
			[T.page, c.pageUrl ? '<a href="' + esc(c.pageUrl) + '" target="_blank" rel="noopener">' + esc(c.page) + '</a>' : esc(c.page)],
			[T.source, esc(c.source) + (refHost ? ' <a href="' + esc(c.referrer) + '" target="_blank" rel="noopener">' + esc(refHost) + '</a>' : '')],
			[T.location, place ? esc(place) : '<i>' + esc(T.unknown) + '</i>'],
			[T.localTime, local ? esc(local) : '<i>' + esc(T.unknown) + '</i>'],
			[T.device, esc([c.device, c.browser, c.os].filter(Boolean).join(' · '))],
			[T.language, c.lang ? esc(c.lang) : '<i>' + esc(T.unknown) + '</i>'],
			[T.ip, c.ip ? '<code>' + esc(c.ip) + '</code>' : '<i>' + esc(T.unknown) + '</i>'],
			[T.first, esc(c.firstSeen)],
			[T.visits, c.visits]
		];
		cardEl.innerHTML =
			'<div class="cdz-card__h"><span class="cdz-av ' + hue(c.id) + '">' + esc(c.initials) + '</span><div><div class="cdz-c__n">' + esc(c.name) + '</div><div class="cdz-c__m">' + esc(c.here ? T.here : T.gone) + '</div></div></div>' +
			'<div class="cdz-tags"><div class="cdz-tags__l">' + c.tags.map(function (t) { return '<button type="button" class="cdz-tag cdz-tag--x" data-t="' + esc(t) + '">' + esc(t) + ' ×</button>'; }).join('') + '</div><input type="text" class="cdz-tags__in" placeholder="' + esc(T.addTag) + '" maxlength="30"></div>' +
			'<dl class="cdz-dl">' + rows.map(function (r) { return '<dt>' + esc(r[0]) + '</dt><dd>' + r[1] + '</dd>'; }).join('') + '</dl>' +
			'<form class="cdz-card__f"><label><span>' + esc(T.name) + '</span><input type="text" name="name" value="' + esc(c.rawName || '') + '" maxlength="120"></label><label><span>' + esc(T.email) + '</span><input type="email" name="email" value="' + esc(c.email) + '"></label><button type="submit" class="cdz-btn cdz-btn--line">' + esc(T.save) + '</button></form>' +
			'<div class="cdz-card__more">' +
				(c.email ? '<button type="button" class="cdz-chip cdz-card__tx">' + esc(c.transcript ? T.transcriptSent : T.transcript) + '</button>' : '') +
				'<button type="button" class="cdz-chip cdz-card__export">' + esc(T.export) + '</button>' +
				'<button type="button" class="cdz-chip cdz-chip--warn cdz-card__ban">' + esc(c.banned ? T.unban : T.ban) + '</button>' +
				'<button type="button" class="cdz-chip cdz-chip--warn cdz-card__del">' + esc(T.deleteChat) + '</button>' +
			'</div>';
		cardEl.querySelector('form').addEventListener('submit', function (e) {
			e.preventDefault(); var f = e.target;
			api('visitor', { id: c.id, name: f.name.value, email: f.email.value }).then(function (j) { S.cur = j.conv; cardEl.dataset.for = ''; renderConv(''); renderCard(); loadList(); }).catch(function () {});
		});
		cardEl.querySelector('.cdz-card__export').addEventListener('click', function () {
			// the transcript arrives as text; the browser makes the file, so no page ever prints it
			api('export', { id: c.id }, 'GET').then(function (j) {
				var blob = new Blob([j.text || ''], { type: 'text/plain;charset=utf-8' });
				var a = document.createElement('a');
				a.href = URL.createObjectURL(blob); a.download = j.name || ('chat-' + c.id + '.txt');
				document.body.appendChild(a); a.click();
				setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
			}).catch(function () {});
		});
		var tagIn = cardEl.querySelector('.cdz-tags__in');
		function saveTags(tags) { api('tags', { id: c.id, tags: tags }).then(function (j) { S.cur = j.conv; cardEl.dataset.for = ''; renderCard(); loadList(); }).catch(function () {}); }
		tagIn.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); var v = tagIn.value.trim().replace(/,/g, ''); if (v) { saveTags(c.tags.concat([v])); } } });
		cardEl.querySelectorAll('.cdz-tag--x').forEach(function (b) { b.addEventListener('click', function () { saveTags(c.tags.filter(function (t) { return t !== b.dataset.t; })); }); });
		var tx = cardEl.querySelector('.cdz-card__tx');
		if (tx) { tx.addEventListener('click', function () { tx.disabled = true; api('transcript', { id: c.id }).then(function (j) { tx.textContent = j.ok ? T.transcriptSent : T.failed; }).catch(function () { tx.disabled = false; }); }); }
		cardEl.querySelector('.cdz-card__ban').addEventListener('click', function () {
			if (!c.banned && !window.confirm(T.banConfirm)) { return; }
			api(c.banned ? 'unban' : 'ban', { id: c.id }).then(function (j) { if (j.conv) { S.cur = j.conv; } if (j.counts) { S.counts = j.counts; renderTabs(); } cardEl.dataset.for = ''; renderConv(''); renderCard(); loadList(); }).catch(function () {});
		});
		cardEl.querySelector('.cdz-card__del').addEventListener('click', function () {
			if (!window.confirm(T.deleteConfirm)) { return; }
			api('delete', { id: c.id }).then(function (j) { S.counts = j.counts || S.counts; renderTabs(); title(); closeConv(); loadList(); }).catch(function () {});
		});
	}

	

	/* ---------- go ---------- */
	function onVisible() { if (dead || document.hidden) { return; } if (!P.visible()) { loadList(); if (S.cur) { markRead(); } } }
	document.addEventListener('visibilitychange', onVisible);
	loadList().then(function () { if (C.open) { openConv(C.open); } P.start(); });
	return C;
}
window.ChatdozoInbox = ChatdozoInbox;

/* wp-admin and the phone app: one inbox, configured by CHATDOZO_INBOX. The Hub calls ChatdozoInbox itself. */
(function () {
	var root = document.getElementById('cdz-inbox');
	var cfg = window.CHATDOZO_INBOX;
	if (root && cfg && !cfg.hub) { ChatdozoInbox(root, cfg); }
})();
