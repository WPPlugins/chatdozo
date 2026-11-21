/* Chatdozo widget — the visitor's side. No framework, no network until the panel opens.
   The Pro edition's parts (the Assistant's turn, automatic messages, the quiet presence ping) sit in the
   premium-only block near the end and plug into the P hooks; the free edition is built without that block. */
(function () {
	'use strict';
	if (!window.CHATDOZO) { return; }

	var C = window.CHATDOZO, cfg = C.config, T = C.i18n;
	var root = document.getElementById('cdz-root');
	if (!root) { root = document.createElement('div'); root.id = 'cdz-root'; root.dataset.pos = cfg.position || 'right'; document.body.appendChild(root); }

	/* ---------- storage (localStorage can throw; cookie is the fallback) ---------- */
	function load(k) {
		try { var v = localStorage.getItem(k); if (v) { return v; } } catch (e) {}
		var m = null; try { m = document.cookie.match(new RegExp('(?:^|; )' + k + '=([^;]*)')); } catch (e) { m = null; } // sandboxed or opaque origins deny cookies
		return m ? decodeURIComponent(m[1]) : '';
	}
	function save(k, v) {
		try { localStorage.setItem(k, v); } catch (e) {}
		try { document.cookie = k + '=' + encodeURIComponent(v) + '; path=/; max-age=31536000; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : ''); } catch (e) {}
	}

	var state = {
		token: load('chatdozo_t') || load('cdz_t') || '', // cdz_t: the key before 0.13, so a returning visitor keeps their chat
		fresh: false,
		open: false,
		conv: null,
		online: true, people: true,
		msgs: [],
		lastId: 0,
		readId: parseInt(load('chatdozo_r') || load('cdz_r') || '0', 10) || 0,
		unread: 0,
		started: false,
		timer: null,
		typingAt: 0,
		sending: false,
		banned: false,
		preShown: false,
		rated: false,
		copySent: false
	};
	if (!state.token) { state.token = makeToken(); state.fresh = true; }
	save('chatdozo_t', state.token);

	/* ---------- the Pro edition's hooks: no-ops here, filled in by chatdozoPro() below when that code is present ---------- */
	var P = {
		softLine: function (line) { return line; },          // the line under the welcome when nobody is here
		pendingLine: function () { return null; },           // an automatic line waiting for the visitor's first reply
		msgMark: function (m) { return ''; },                // a mark after the sender's name (the AI badge)
		typingRow: function () { return null; },             // a typing row that beats the operator's
		sendPayload: function (payload) {},                  // extra fields on send / upload
		afterSend: function (j) {},                          // the answer to send / upload
		newChat: function () {},
		visible: function () {},
		hidden: function () {},
		resume: function (hasConv) {}
	};

	/* ---------- helpers ---------- */
	function makeToken() { var a = new Uint8Array(20); try { crypto.getRandomValues(a); } catch (e) { for (var i = 0; i < 20; i++) { a[i] = Math.random() * 256 | 0; } } return Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
	function el(tag, cls, html) { var e = document.createElement(tag); if (cls) { e.className = cls; } if (html !== undefined) { e.innerHTML = html; } return e; }
	function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
	function linkify(s) {
		return esc(s).replace(/(https?:\/\/[^\s<]+)/g, function (u) {
			var trail = ''; var m = u.match(/[.,;:!?)]+$/); if (m) { trail = m[0]; u = u.slice(0, -trail.length); }
			return '<a href="' + u + '" target="_blank" rel="noopener nofollow">' + u + '</a>' + trail;
		}).replace(/\n/g, '<br>');
	}
	function timeOf(iso) { var d = new Date(iso); return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
	function isEmail(v) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v); }
	function base(data) {
		data = data || {};
		data.token = state.token;
		data.page = location.href;
		data.title = document.title;
		data.ref = document.referrer || '';
		try { data.tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { data.tz = ''; }
		return data;
	}
	function api(path, data) {
		return fetch(C.api + path, {
			method: 'POST', credentials: 'same-origin',
			headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
			body: JSON.stringify(base(data))
		}).then(function (r) { return r.json().then(function (j) { if (!r.ok) { throw j; } return j; }); });
	}
	function apiForm(path, fd) {
		var d = base({});
		Object.keys(d).forEach(function (k) { fd.append(k, d[k]); });
		return fetch(C.api + path, { method: 'POST', credentials: 'same-origin', headers: { 'Accept': 'application/json' }, body: fd })
			.then(function (r) { return r.json().then(function (j) { if (!r.ok) { throw j; } return j; }); });
	}

	/* ---------- build ---------- */
	var ICON_CHAT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3C7 3 3 6.4 3 10.6c0 2.3 1.2 4.3 3.1 5.7L5 21l4.6-2.3c.8.2 1.6.3 2.4.3 5 0 9-3.4 9-7.6S17 3 12 3z"/><circle cx="8.5" cy="10.8" r="1" fill="currentColor" stroke="none"/><circle cx="12" cy="10.8" r="1" fill="currentColor" stroke="none"/><circle cx="15.5" cy="10.8" r="1" fill="currentColor" stroke="none"/></svg>';
	var ICON_X = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
	var ICON_SEND = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 3 10.5 13.5"/><path d="M21 3 14 21l-3.5-7.5L3 10z"/></svg>';
	var ICON_CLIP = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5 12.5 20a5.5 5.5 0 0 1-7.8-7.8l8.5-8.5a3.5 3.5 0 0 1 5 5L9.7 17.2a1.5 1.5 0 0 1-2.1-2.1L15.5 7"/></svg>';
	var ICON_UP = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 11v9H4v-9zM7 11l4-7a2 2 0 0 1 2 2v4h5a2 2 0 0 1 2 2.3l-1.2 6A2 2 0 0 1 16.8 20H7"/></svg>';
	var ICON_DOWN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 13V4h3v9zM17 13l-4 7a2 2 0 0 1-2-2v-4H6a2 2 0 0 1-2-2.3l1.2-6A2 2 0 0 1 7.2 4H17"/></svg>';
	var ICON_REFRESH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4v5h-5"/></svg>';
	var ICON_FILE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>';

	root.style.setProperty('--cdz-brand', cfg.colour);
	root.style.setProperty('--cdz-brand-2', cfg.brand2 || cfg.colour);
	root.style.setProperty('--cdz-on', cfg.text);
	if (cfg.font === 'site') { root.style.setProperty('--cdz-font', 'inherit'); }
	if (cfg.wall) { root.style.setProperty('--cdz-wall', cfg.wall); root.classList.toggle('has-cover', !!cfg.wallCustom); }

	/** The brand mark: the logo when one is set, otherwise initials. */
	function mark() { return cfg.logo ? '<img src="' + esc(cfg.logo) + '" alt="">' : esc(cfg.initial); }
	function opAvatar(url, name) {
		var fb = cfg.logo ? '<img src="' + esc(cfg.logo) + '" alt="">' : esc((name || cfg.initial || '?').trim().charAt(0));
		if (url) { return '<span class="cdz-m__av"><img src="' + esc(url) + '" alt="" data-fb="1"></span>'; }
		return '<span class="cdz-m__av">' + fb + '</span>';
	}
	/** A profile photo that fails to load falls back to the logo or an initial. */
	function fixAvatars(scope, name) {
		scope.querySelectorAll('.cdz-m__av img[data-fb]').forEach(function (img) {
			img.addEventListener('error', function () { img.parentNode.innerHTML = cfg.logo ? '<img src="' + esc(cfg.logo) + '" alt="">' : esc((name || cfg.initial || '?').trim().charAt(0)); });
		});
	}

	var audioCtx = null;
	function chime() {
		if (!cfg.sound) { return; }
		try {
			audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
			if (audioCtx.state === 'suspended') { audioCtx.resume(); }
			var t = audioCtx.currentTime, o = audioCtx.createOscillator(), g = audioCtx.createGain();
			o.type = 'sine'; o.frequency.setValueAtTime(880, t); o.frequency.setValueAtTime(1175, t + 0.1);
			g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.07, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
			o.connect(g); g.connect(audioCtx.destination); o.start(t); o.stop(t + 0.4);
		} catch (e) {}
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

	var launcher = el('button', 'cdz-launch' + (cfg.launcher ? ' cdz-launch--text' : ''), '<span class="cdz-launch__ic cdz-launch__ic--chat">' + (cfg.logo ? '<img src="' + esc(cfg.logo) + '" alt="">' : ICON_CHAT) + '</span><span class="cdz-launch__ic cdz-launch__ic--x">' + ICON_X + '</span>' + (cfg.launcher ? '<span class="cdz-launch__txt">' + esc(cfg.launcher) + '</span>' : '') + '<span class="cdz-launch__dot"></span><span class="cdz-launch__badge" hidden></span>');
	launcher.type = 'button';
	launcher.setAttribute('aria-label', T.open);
	launcher.setAttribute('aria-expanded', 'false');

	var panel = el('div', 'cdz-panel');
	panel.setAttribute('role', 'dialog');
	panel.setAttribute('aria-label', cfg.business);
	panel.hidden = true;
	panel.innerHTML =
		'<div class="cdz-head' + (cfg.banner ? ' cdz-head--banner' : '') + '">' +
			(cfg.banner ? '<div class="cdz-head__bg" style="background-image:url(' + esc(cfg.banner) + ')"></div>' : '') +
			'<div class="cdz-head__av">' + mark() + '<span class="cdz-head__dot"></span></div>' +
			'<div class="cdz-head__txt"><div class="cdz-head__name">' + esc(cfg.business) + '</div><div class="cdz-head__status"></div></div>' +
			'<button type="button" class="cdz-head__close cdz-head__refresh" aria-label="' + esc(T.refresh) + '" title="' + esc(T.refresh) + '">' + ICON_REFRESH + '</button>' +
			'<button type="button" class="cdz-head__close" aria-label="' + esc(T.close) + '">' + ICON_X + '</button>' +
		'</div>' +
		'<div class="cdz-body"><div class="cdz-msgs"></div></div>' +
		'<div class="cdz-foot">' +
			'<div class="cdz-pre" hidden>' +
				'<label class="cdz-pre__f"><span>' + esc(T.name) + '</span><input type="text" name="chatdozo_name" autocomplete="name" maxlength="120"></label>' +
				'<label class="cdz-pre__f cdz-pre__f--mail"><span>' + esc(T.email) + '</span><input type="email" name="chatdozo_email" autocomplete="email" maxlength="190"></label>' +
			'</div>' +
			'<div class="cdz-note" hidden></div>' +
			'<div class="cdz-compose">' +
				'<div class="cdz-bar">' +
					(cfg.files ? '<button type="button" class="cdz-clip" aria-label="' + esc(T.attach) + '">' + ICON_CLIP + '</button><input type="file" class="cdz-file" accept="image/jpeg,image/png,image/gif,image/webp,application/pdf" hidden>' : '') +
					'<label class="cdz-sr" for="cdz-in">' + esc(T.placeholder) + '</label>' +
					'<textarea id="cdz-in" rows="1" placeholder="' + esc(T.placeholder) + '" maxlength="4000"></textarea>' +
				'</div>' +
				'<button type="button" class="cdz-send" aria-label="' + esc(T.send) + '">' + ICON_SEND + '</button>' +
			'</div>' +
			'<div class="cdz-hint"></div>' +
			(cfg.privacy ? '<div class="cdz-privacy">' + (cfg.privacyUrl ? '<a href="' + esc(cfg.privacyUrl) + '" target="_blank" rel="noopener">' + esc(cfg.privacy) + '</a>' : esc(cfg.privacy)) + '</div>' : '') +
		'</div>';

	root.appendChild(panel);
	root.appendChild(launcher);

	var $ = function (s) { return panel.querySelector(s); };
	var msgsEl = $('.cdz-msgs'), bodyEl = $('.cdz-body'), input = $('#cdz-in'), sendBtn = $('.cdz-send'), pre = $('.cdz-pre'), note = $('.cdz-note'), hint = $('.cdz-hint'), statusEl = $('.cdz-head__status'), dot = $('.cdz-head__dot'), badge = launcher.querySelector('.cdz-launch__badge'), footEl = $('.cdz-foot');
	var nameIn = pre.querySelector('[name=chatdozo_name]'), mailIn = pre.querySelector('[name=chatdozo_email]'), clipBtn = $('.cdz-clip'), fileIn = $('.cdz-file');

	/* ---------- pre-chat rule ---------- */
	var member = C.known || null; // a logged-in member of the site: name and email already known
	if (member) { if (member.name) { nameIn.value = member.name; } if (member.email) { mailIn.value = member.email; } }
	function haveMail() { return !!((state.conv && isEmail(state.conv.email)) || isEmail(mailIn.value.trim())); }
	function preVisible() {
		if (state.banned) { return false; }
		if (member && member.name && isEmail(member.email || '') && !state.preShown) { return false; }
		if (cfg.prechat === 'off') { return state.preShown; }
		if (cfg.prechat === 'required' && !(state.conv && state.conv.invited)) { return !((state.conv && state.conv.name && isEmail(state.conv.email))) || state.preShown; }
		// optional: never before the first message. Afterwards only when nobody is on duty and we have no email
		// (the last line of defence, so the reply can reach them), or when they ask for it.
		var sent = state.msgs.some(function (m) { return m.from === 'visitor'; });
		if (!sent) { return false; }
		if (!state.online && !haveMail()) { return true; }
		return state.preShown;
	}

	/* ---------- render ---------- */
	function setStatus() {
		var on = state.online;
		var closedLine = !on && cfg.closed;
		statusEl.textContent = on ? T.online : (closedLine ? T.closedNow : T.away);
		dot.classList.toggle('is-on', !!on);
		launcher.classList.toggle('is-on', !!on && state.started);
		var hasMail = haveMail();
		if (!pre.hidden && cfg.prechat === 'required') { hint.textContent = ''; } // the fields say it already
		else if (hasMail || !pre.hidden) { hint.innerHTML = (hasMail ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/></svg>' : '') + esc(hasMail ? T.leave : T.addEmail); }
		else {
			hint.innerHTML = '<a href="#" class="cdz-hint__a">' + esc(T.addEmail) + '</a>';
			hint.querySelector('a').addEventListener('click', function (e) { e.preventDefault(); state.preShown = true; render(); mailIn.focus(); });
		}
	}

	function fileHtml(f) {
		if (!f) { return ''; }
		if (f.type === 'image') { return '<a class="cdz-m__img" href="' + esc(f.url) + '" target="_blank" rel="noopener"><img src="' + esc(f.url) + '" alt="' + esc(f.name || T.photo) + '" loading="lazy"></a>'; }
		return '<a class="cdz-m__file" href="' + esc(f.url) + '" target="_blank" rel="noopener">' + ICON_FILE + '<span>' + esc(f.name || 'file') + '</span></a>';
	}

	/** One line from the business with the greeter's face: the welcome, or an automatic line. */
	function greeterRow(text) {
		var row = el('div', 'cdz-m cdz-m--op cdz-m--nt');
		row.innerHTML = opAvatar(cfg.face || '', cfg.faceName || cfg.business) + '<div class="cdz-m__who">' + esc(cfg.faceName || cfg.business) + (cfg.faceName && cfg.faceTitle ? '<i>' + esc(cfg.faceTitle) + '</i>' : '') + '</div><div class="cdz-m__b">' + linkify(text) + '</div>';
		fixAvatars(row, cfg.faceName || cfg.business);
		return row;
	}

	function render() {
		msgsEl.innerHTML = '';
		if (state.banned) {
			msgsEl.appendChild(el('div', 'cdz-day', esc(T.banned)));
			footEl.hidden = true; bodyEl.scrollTop = 0; return;
		}
		footEl.hidden = false;
		msgsEl.appendChild(greeterRow(cfg.welcome));
		var softLine = P.softLine(!state.online ? (cfg.closed || cfg.offline) : '');
		if (softLine) {
			var off = el('div', 'cdz-m cdz-m--op cdz-m--nt cdz-m--noav');
			off.innerHTML = '<div class="cdz-m__b cdz-m__b--soft">' + linkify(softLine) + '</div>';
			msgsEl.appendChild(off);
		}
		var pendingLine = state.msgs.length ? null : P.pendingLine();
		if (pendingLine) { msgsEl.appendChild(greeterRow(pendingLine)); }
		var lastDay = '', lastVisitorId = 0, list = state.msgs;
		function same(a, b) { return a && b && a.from === 'operator' && b.from === 'operator' && !!a.ai === !!b.ai && (a.name || '') === (b.name || '') && new Date(a.at).toDateString() === new Date(b.at).toDateString() && Math.abs(new Date(a.at) - new Date(b.at)) < 300000; }
		list.forEach(function (m, i) {
			var day = new Date(m.at).toDateString();
			if (day !== lastDay) {
				lastDay = day;
				msgsEl.appendChild(el('div', 'cdz-day', day === new Date().toDateString() ? esc(T.today) : esc(new Date(m.at).toLocaleDateString([], { day: 'numeric', month: 'short' }))));
			}
			var row = el('div', 'cdz-m cdz-m--' + (m.from === 'visitor' ? 'me' : m.from === 'system' ? 'sys' : 'op'));
			var bubble = (m.body ? '<div class="cdz-m__b">' + linkify(m.body) + '</div>' : '') + fileHtml(m.file);
			if (m.from === 'operator') {
				if (same(list[i - 1], m)) { row.classList.add('cdz-m--grp'); }   // a run from the same person: one label
				if (same(m, list[i + 1]) && !(state.conv && state.conv.operatorTyping && i === list.length - 1)) { row.classList.add('cdz-m--more'); } // photo and time on the last one
				row.innerHTML = opAvatar(m.avatar, m.name || cfg.business) + '<div class="cdz-m__who">' + esc(m.name || cfg.business) + (m.title ? '<i>' + esc(m.title) + '</i>' : '') + P.msgMark(m) + '</div>' + bubble + '<div class="cdz-m__t">' + esc(timeOf(m.at)) + '</div>';
				fixAvatars(row, m.name || cfg.business);
			} else if (m.from === 'system') {
				row.innerHTML = '<div class="cdz-m__b">' + linkify(m.body) + '</div>';
			} else {
				row.innerHTML = bubble + '<div class="cdz-m__t">' + esc(timeOf(m.at)) + '</div>';
				lastVisitorId = m.id; row.dataset.id = m.id;
			}
			msgsEl.appendChild(row);
		});
		if (lastVisitorId && state.conv && state.conv.operatorRead >= lastVisitorId) {
			var seen = msgsEl.querySelector('[data-id="' + lastVisitorId + '"] .cdz-m__t');
			if (seen) { seen.textContent = T.seen + ' · ' + seen.textContent; seen.insertAdjacentHTML('beforeend', '<span class="cdz-seen" aria-hidden="true">✓✓</span>'); }
		}
		var typingRow = P.typingRow();
		if (typingRow) { msgsEl.appendChild(typingRow); }
		else if (state.conv && state.conv.operatorTyping) {
			var lastOp = null; state.msgs.forEach(function (m) { if (m.from === 'operator') { lastOp = m; } });
			var ty = el('div', 'cdz-m cdz-m--op cdz-m--nt cdz-m--typing', opAvatar(lastOp ? lastOp.avatar : '', lastOp ? lastOp.name : cfg.business) + '<div class="cdz-m__b"><span></span><span></span><span></span></div>');
			fixAvatars(ty, lastOp ? lastOp.name : cfg.business); msgsEl.appendChild(ty);
		}
		if (state.conv && state.conv.status === 'closed' && state.msgs.length) {
			msgsEl.appendChild(el('div', 'cdz-day', esc(T.closed)));
			msgsEl.appendChild(afterChat());
		}
		bodyEl.scrollTop = bodyEl.scrollHeight;
		pre.hidden = !preVisible();
		setStatus();
	}

	/** Rating + "email me a copy", shown once the chat is closed. */
	function afterChat() {
		var box = el('div', 'cdz-after');
		var rated = state.rated || (state.conv && state.conv.rating > 0);
		if (cfg.rating && !rated) {
			box.innerHTML = '<div class="cdz-after__q">' + esc(T.rateQ) + '</div><div class="cdz-after__r"><button type="button" class="cdz-rate" data-r="1">' + ICON_UP + esc(T.rateUp) + '</button><button type="button" class="cdz-rate" data-r="2">' + ICON_DOWN + esc(T.rateDown) + '</button></div>';
			box.querySelectorAll('.cdz-rate').forEach(function (b) {
				b.addEventListener('click', function () {
					var r = parseInt(b.dataset.r, 10);
					box.innerHTML = '<div class="cdz-after__q">' + esc(T.rateNote) + '</div><div class="cdz-after__n"><input type="text" maxlength="500"><button type="button" class="cdz-send cdz-send--sm" aria-label="' + esc(T.send) + '">' + ICON_SEND + '</button></div>';
					var inp = box.querySelector('input');
					function done() { api('rate', { rating: r, note: inp.value }).catch(function () {}); state.rated = true; box.innerHTML = '<div class="cdz-after__q">' + esc(T.rateThanks) + '</div>'; addCopy(box); }
					box.querySelector('button').addEventListener('click', done);
					inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); done(); } });
					inp.focus();
				});
			});
		} else if (cfg.rating && rated) {
			box.innerHTML = '<div class="cdz-after__q">' + esc(T.rateThanks) + '</div>';
		}
		addCopy(box);
		var nb = el('button', 'cdz-after__new', esc(T.newChat)); nb.type = 'button';
		nb.addEventListener('click', newChat);
		box.appendChild(nb);
		return box;
	}
	/** Pull everything again from the server (the visitor's refresh button). */
	function refresh() {
		var b = $('.cdz-head__refresh'); b.classList.add('is-spin');
		api('start').then(function (j) {
			if (j.banned) { state.banned = true; render(); return; }
			state.token = j.token || state.token; save('chatdozo_t', state.token);
			state.conv = j.conv || null; state.online = !!j.online; state.people = j.people !== undefined ? !!j.people : state.people; state.started = true;
			state.msgs = []; state.lastId = 0; merge(j.messages || []);
			render(); markRead(); schedule();
		}).catch(function () {}).then(function () { setTimeout(function () { b.classList.remove('is-spin'); }, 400); });
	}
	/** Leave the closed chat behind and start a fresh one (new token, same name and email). */
	function newChat() {
		clearTimeout(state.timer);
		var name = (state.conv && state.conv.name) || nameIn.value, mail = (state.conv && state.conv.email) || mailIn.value;
		state.token = makeToken(); save('chatdozo_t', state.token); save('chatdozo_r', '0');
		state.conv = null; state.msgs = []; state.lastId = 0; state.readId = 0; state.rated = false; state.copySent = false; state.started = true; state.preShown = false;
		P.newChat();
		nameIn.value = name || ''; mailIn.value = mail || '';
		render(); setBadge(0);
		setTimeout(function () { (pre.hidden ? input : (nameIn.value ? (mailIn.value ? input : mailIn) : nameIn)).focus(); }, 30);
	}
	function addCopy(box) {
		if (!cfg.copy) { return; }
		if (state.copySent || (state.conv && state.conv.transcript)) { box.appendChild(el('div', 'cdz-after__ok', esc(T.copySent))); return; }
		var b = el('button', 'cdz-after__copy', esc(T.copy)); b.type = 'button';
		b.addEventListener('click', function () {
			var email = (state.conv && state.conv.email) || mailIn.value.trim();
			if (!isEmail(email)) { state.preShown = true; render(); mailIn.focus(); note.textContent = T.needEmail; note.hidden = false; return; }
			b.disabled = true;
			api('transcript', { email: email }).then(function (j) { if (j.ok) { state.copySent = true; b.replaceWith(el('div', 'cdz-after__ok', esc(T.copySent))); } else { b.disabled = false; } }).catch(function () { b.disabled = false; });
		});
		box.appendChild(b);
	}

	function setBadge(n) {
		state.unread = n;
		badge.hidden = !n;
		badge.textContent = n > 9 ? '9+' : n;
		launcher.classList.toggle('has-unread', n > 0);
	}
	function unread() { var n = 0; state.msgs.forEach(function (m) { if (m.from !== 'visitor' && m.id > state.readId) { n++; } }); return n; }

	/* ---------- data ---------- */
	function merge(list) {
		var added = 0;
		list.forEach(function (m) { if (m.id > state.lastId) { state.msgs.push(m); state.lastId = m.id; added++; } });
		return added;
	}
	/** Take the server's view of the conversation. */
	function takeConv(conv) {
		if (!conv) { return; }
		state.conv = conv; state.online = !!conv.online; if (conv.people !== undefined) { state.people = !!conv.people; }
	}

	function start() {
		if (state.started) { return Promise.resolve(); }
		state.started = true;
		return api('start').then(function (j) {
			state.token = j.token; save('chatdozo_t', j.token);
			if (j.banned) { state.banned = true; render(); return; }
			state.conv = j.conv || null;
			state.online = !!j.online; if (j.people !== undefined) { state.people = !!j.people; }
			state.msgs = []; state.lastId = 0; merge(j.messages || []);
			var known = j.conv || j.known || {};
			if (known.name && !nameIn.value) { nameIn.value = known.name; }
			if (known.email && !mailIn.value) { mailIn.value = known.email; }
			render();
			markRead();
			schedule();
		}).catch(function () { state.started = false; });
	}

	function poll() {
		if (!state.token || !state.conv) { return; }
		var typing = state.open && (Date.now() - state.typingAt) < 2500;
		var payload = { after: state.lastId, typing: typing ? 1 : 0 };
		if (typing) { payload.draft = input.value.slice(0, 500); }
		api('poll', payload).then(function (j) {
			if (j.banned) { state.banned = true; render(); return; }
			if (j.gone) { state.conv = null; state.msgs = []; state.lastId = 0; state.readId = 0; state.rated = false; state.copySent = false; state.preShown = false; state.online = !!j.online; if (j.people !== undefined) { state.people = !!j.people; } state.token = makeToken(); save('chatdozo_t', state.token); save('chatdozo_r', '0'); render(); return; } // the chat was deleted in the inbox: a clean slate, as a new visitor
			var p = state.conv;
			takeConv(j.conv);
			var before = state.lastId;
			var added = merge(j.messages || []);
			var fresh = added ? state.msgs.filter(function (m) { return m.id > before && m.from === 'operator'; }) : [];
			if (fresh.length) { chime(); if (!state.open) { var lm = fresh[fresh.length - 1]; showCard(lm.avatar || cfg.face || '', lm.name || '', lm.body || (lm.file ? T.photo : ''), true); } }
			if (added || p.operatorTyping !== j.conv.operatorTyping || p.operatorRead !== j.conv.operatorRead || p.online !== j.conv.online || p.status !== j.conv.status) { render(); }
			if (added) {
				if (state.open && !document.hidden) { markRead(); }
				else { setBadge(unread()); }
			}
		}).catch(function () {}).then(schedule);
	}

	function schedule() {
		clearTimeout(state.timer);
		if (!state.conv || document.hidden || state.banned) { return; }
		var ms = state.open ? 2000 : (state.msgs.length ? 6000 : 0);
		if (!ms) { return; }
		state.timer = setTimeout(poll, ms);
	}

	function markRead() {
		if (!state.conv) { setBadge(0); return; }
		var last = 0; state.msgs.forEach(function (m) { if (m.from !== 'visitor') { last = Math.max(last, m.id); } });
		setBadge(0);
		if (last > state.readId) { state.readId = last; save('chatdozo_r', String(last)); api('read', { id: last }).catch(function () {}); }
	}

	function checkPrechat() {
		note.hidden = true;
		if (pre.hidden) { return true; }
		var name = nameIn.value.trim(), email = mailIn.value.trim();
		if (cfg.prechat === 'required' && !(state.conv && state.conv.invited) && (!name || !isEmail(email))) {
			note.textContent = T.needBoth; note.hidden = false; (name ? mailIn : nameIn).focus(); return false;
		}
		if (email && !isEmail(email)) { note.textContent = T.needEmail; note.hidden = false; mailIn.focus(); return false; }
		return true;
	}

	function afterSend(j) {
		takeConv(j.conv);
		if (j.message) { merge([j.message]); }
		if (state.preShown && haveMail()) { state.preShown = false; }
		P.afterSend(j);
		render(); schedule();
	}

	function send() {
		var body = input.value.trim();
		if (!body || state.sending) { return; }
		if (!checkPrechat()) { return; }
		state.sending = true; sendBtn.disabled = true;
		state.msgs.push({ id: 0, from: 'visitor', body: body, at: new Date().toISOString(), name: '' }); render();
		input.value = ''; autosize();
		var payload = { body: body };
		P.sendPayload(payload);
		if (!pre.hidden || member) { payload.name = nameIn.value.trim(); payload.email = mailIn.value.trim(); }
		api('send', payload).then(function (j) {
			state.msgs = state.msgs.filter(function (m) { return m.id !== 0; });
			if (j.banned) { state.banned = true; render(); return; }
			afterSend(j);
		}).catch(function (e) {
			state.msgs = state.msgs.filter(function (m) { return m.id !== 0; });
			input.value = body;
			note.textContent = (e && e.message) ? e.message : T.failed; note.hidden = false;
			if (e && e.error === 'prechat') { state.preShown = true; }
			render();
		}).then(function () { state.sending = false; sendBtn.disabled = false; input.focus(); });
	}

	function sendFile(file) {
		if (!file || state.sending) { return; }
		if (file.size > 8388608) { note.textContent = T.tooBig; note.hidden = false; return; }
		if (!checkPrechat()) { return; }
		state.sending = true; sendBtn.disabled = true;
		var caption = input.value.trim(), name = nameIn.value.trim(), email = mailIn.value.trim(), askPre = !pre.hidden || !!member;
		var tmp = el('div', 'cdz-m cdz-m--me cdz-m--sending', '<div class="cdz-m__b"><span class="cdz-spin"></span>' + esc(T.uploading) + '</div>');
		msgsEl.appendChild(tmp); bodyEl.scrollTop = bodyEl.scrollHeight;
		shrink(file).then(function (f) {
			var fd = new FormData(), extra = {};
			fd.append('file', f, f.name);
			fd.append('body', caption);
			P.sendPayload(extra); Object.keys(extra).forEach(function (k) { fd.append(k, extra[k]); });
			if (askPre) { fd.append('name', name); fd.append('email', email); }
			return apiForm('upload', fd);
		}).then(function (j) {
			note.hidden = true; input.value = ''; autosize();
			if (j.banned) { state.banned = true; render(); return; }
			afterSend(j);
		}).catch(function (e) {
			tmp.remove();
			note.textContent = (e && e.message) ? e.message : T.failed; note.hidden = false;
		}).then(function () { state.sending = false; sendBtn.disabled = false; fileIn.value = ''; });
	}

	/* ---------- open / close ---------- */
	function open() {
		hideCard();
		state.open = true;
		panel.hidden = false;
		root.classList.add('is-open');
		launcher.setAttribute('aria-expanded', 'true');
		launcher.setAttribute('aria-label', T.close);
		try { sessionStorage.setItem('chatdozo_open', '1'); } catch (e) {}
		start().then(function () { markRead(); schedule(); });
		setTimeout(function () { if (window.innerWidth > 640) { (pre.hidden ? input : nameIn).focus(); } bodyEl.scrollTop = bodyEl.scrollHeight; }, 50);
	}
	function close() {
		state.open = false;
		panel.hidden = true;
		root.classList.remove('is-open');
		launcher.setAttribute('aria-expanded', 'false');
		launcher.setAttribute('aria-label', T.open);
		try { sessionStorage.removeItem('chatdozo_open'); } catch (e) {}
		schedule();
	}

	launcher.addEventListener('click', function () { if (state.open) { close(); } else { open(); } });

	/* ---------- for the site's own buttons: window.Chatdozo.open('text') and any element with data-chatdozo ---------- */
	function openWith(text) {
		open();
		if (text) { input.value = String(text).slice(0, 4000); input.dispatchEvent(new Event('input', { bubbles: true })); setTimeout(function () { if (window.innerWidth > 640 && pre.hidden) { input.focus(); input.selectionStart = input.selectionEnd = input.value.length; } }, 80); }
	}
	window.Chatdozo = { open: openWith, close: close, toggle: function () { if (state.open) { close(); } else { open(); } }, isOpen: function () { return state.open; } };
	document.addEventListener('click', function (e) {
		var b = e.target.closest('[data-chatdozo]'); if (!b) { return; }
		e.preventDefault(); openWith(b.getAttribute('data-chatdozo'));
	});
	document.dispatchEvent(new CustomEvent('chatdozo:ready'));
	$('.cdz-head__close:not(.cdz-head__refresh)').addEventListener('click', close);
	$('.cdz-head__refresh').addEventListener('click', refresh);
	sendBtn.addEventListener('click', send);
	input.addEventListener('keydown', function (e) {
		if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
		else if (e.key === 'Escape') { close(); }
	});
	input.addEventListener('input', function () { state.typingAt = Date.now(); autosize(); });
	nameIn.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); mailIn.focus(); } });
	mailIn.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); input.focus(); } });
	mailIn.addEventListener('input', setStatus);
	/* An email typed after the first message is kept straight away, so a reply can reach them even if they close the tab now. */
	function savePre() {
		var name = nameIn.value.trim(), email = mailIn.value.trim();
		if (!state.conv || !isEmail(email) || state.sending) { return; }
		if (state.conv.email === email && (!name || state.conv.name === name)) { return; }
		api('send', { body: '', name: name, email: email }).then(function (j) { takeConv(j.conv); if (state.preShown && haveMail()) { state.preShown = false; } render(); }).catch(function () {});
	}
	mailIn.addEventListener('change', savePre);
	nameIn.addEventListener('change', savePre);
	if (clipBtn) {
		clipBtn.addEventListener('click', function () { fileIn.click(); });
		fileIn.addEventListener('change', function () { sendFile(fileIn.files[0]); });
	}
	document.addEventListener('visibilitychange', function () {
		if (document.hidden) { clearTimeout(state.timer); P.hidden(); }
		else { if (state.conv) { poll(); } P.visible(); }
	});
	function autosize() { input.style.height = 'auto'; var h = Math.min(Math.max(input.scrollHeight, 40), 120); input.style.height = h + 'px'; input.classList.toggle('is-tall', input.scrollHeight > 120); }

	/* ---------- the little card by the button: the greeting, or a reply that arrived while the panel was closed ---------- */
	var tease = null;
	function showCard(avatarUrl, name, text, live) {
		if (state.open) { return; }
		hideCard();
		text = text.length > 140 ? text.slice(0, 137) + '…' : text;
		tease = el('div', 'cdz-tease' + (live ? ' cdz-tease--live' : ''), '<div class="cdz-tease__av">' + (avatarUrl ? '<img src="' + esc(avatarUrl) + '" alt="" data-fb="1">' : mark()) + '</div><div class="cdz-tease__t"><div class="cdz-tease__n">' + esc(name && name !== cfg.business ? name + ' · ' + cfg.business : cfg.business) + '</div><div class="cdz-tease__m">' + esc(text) + '</div></div><button type="button" class="cdz-tease__x" aria-label="' + esc(T.close) + '">' + ICON_X + '</button>');
		tease.setAttribute('role', 'status');
		var im = tease.querySelector('img[data-fb]'); if (im) { im.addEventListener('error', function () { im.parentNode.innerHTML = mark(); }); }
		tease.addEventListener('click', function (e) { if (e.target.closest('.cdz-tease__x')) { e.stopPropagation(); hideCard(); return; } hideCard(); open(); });
		root.insertBefore(tease, panel);
	}
	function hideCard() { if (tease) { tease.remove(); tease = null; } }
	function showTease() {
		if (state.open || state.conv || tease || P.pendingLine()) { return; }
		var seen = false; try { seen = sessionStorage.getItem('chatdozo_teased') === '1'; } catch (e) {}
		if (seen) { return; }
		showCard(cfg.face || '', cfg.faceName || '', cfg.welcome);
		try { sessionStorage.setItem('chatdozo_teased', '1'); } catch (e) {}
	}

	
	if (typeof chatdozoPro === 'function') { chatdozoPro(); }

	/* ---------- resume ---------- */
	render();
	var wasOpen = false; try { wasOpen = sessionStorage.getItem('chatdozo_open') === '1'; } catch (e) {}
	if (wasOpen) { open(); }
	else if (state.fresh) { if (cfg.teaseDelay > 0) { setTimeout(showTease, cfg.teaseDelay * 1000); } }
	else {
		// A returning visitor with a conversation: check quietly for replies so the badge is right.
		api('poll', { after: 0 }).then(function (j) {
			if (j.banned) { state.banned = true; return; }
			if (j.gone || !j.conv) { if (cfg.teaseDelay > 0) { setTimeout(showTease, cfg.teaseDelay * 1000); } return; }
			state.started = true; takeConv(j.conv); merge(j.messages || []);
			setBadge(unread());
			render(); schedule();
		}).catch(function () {});
	}
})();
