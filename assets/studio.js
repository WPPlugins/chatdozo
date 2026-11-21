/* Chatdozo Studio — the face picker, the colour boxes, Answering now and Who answers (the free edition), and the
   AI Studio: faces drawn to order, textures, written lines, the Assistant's knowledge and try-out, the phone (Pro).
   The Pro parts sit in the premium-only blocks; the free edition is built without them. */
(function () {
	'use strict';
	if (!window.CHATDOZO_STUDIO) { return; }
	var F = window.CHATDOZO_STUDIO, T = F.i18n;

	function el(tag, cls, html) { var e = document.createElement(tag); if (cls) { e.className = cls; } if (html !== undefined) { e.innerHTML = html; } return e; }
	function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
	function api(path, data) {
		return fetch(F.api + path, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': F.nonce }, body: JSON.stringify(data || {}) })
			.then(function (r) { return r.json().then(function (j) { if (!r.ok || !j.ok) { throw new Error((j && j.message) || T.failed); } return j; }); });
	}
	function colour() { var c = document.querySelector('input[name=colour]'); return c ? c.value : F.colour; }

	/* ---------- brand colour: the swatch and the hex box stay in step; paste #6B1919 or 6B1919 or #6B1 ---------- */
	document.querySelectorAll('.cdz-colour').forEach(function (box) {
		var pick = box.querySelector('.cdz-colour__pick'), hex = box.querySelector('.cdz-colour__hex');
		if (!pick || !hex) { return; }
		function norm(v) {
			v = String(v || '').trim().replace(/^#/, '');
			if (/^[0-9a-f]{3}$/i.test(v)) { v = v.replace(/(.)/g, '$1$1'); }
			return /^[0-9a-f]{6}$/i.test(v) ? '#' + v.toUpperCase() : '';
		}
		pick.addEventListener('input', function () { hex.value = pick.value.toUpperCase(); hex.classList.remove('is-bad'); });
		hex.addEventListener('input', function () { var n = norm(hex.value); hex.classList.toggle('is-bad', !n && hex.value.trim() !== ''); if (n) { pick.value = n; } });
		hex.addEventListener('blur', function () { var n = norm(hex.value); hex.value = n || pick.value.toUpperCase(); hex.classList.remove('is-bad'); });
	});
	var SPARK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/></svg>';

	/* ---------- modal ---------- */
	var modal = null;
	function openModal(title, bodyEl) {
		closeModal();
		modal = el('div', 'cdz-modal', '<div class="cdz-modal__card" role="dialog" aria-label="' + esc(title) + '"><div class="cdz-modal__head"><h3>' + SPARK + esc(title) + '</h3><button type="button" class="cdz-modal__x" aria-label="' + esc(T.close) + '">×</button></div><div class="cdz-modal__body"></div></div>');
		modal.querySelector('.cdz-modal__body').appendChild(bodyEl);
		modal.addEventListener('click', function (e) { if (e.target === modal || e.target.closest('.cdz-modal__x')) { closeModal(); } });
		document.addEventListener('keydown', escClose);
		document.body.appendChild(modal);
		document.body.classList.add('cdz-modal-open');
	}
	function closeModal() { if (modal) { modal.remove(); modal = null; document.body.classList.remove('cdz-modal-open'); document.removeEventListener('keydown', escClose); } }
	function escClose(e) { if (e.key === 'Escape') { closeModal(); } }

	function seg(name, opts, cur) {
		var w = el('div', 'cdz-seg');
		opts.forEach(function (o) { w.innerHTML += '<label><input type="radio" name="' + name + '" value="' + esc(o[0]) + '"' + (o[0] === cur ? ' checked' : '') + '><span>' + esc(o[1]) + '</span></label>'; });
		return w;
	}
	function val(scope, name) { var e = scope.querySelector('[name="' + name + '"]:checked') || scope.querySelector('[name="' + name + '"]'); return e ? e.value : ''; }

	/* ---------- the Pro edition's hooks: no-ops here, filled in by chatdozoStudioPro() below when that code is present ---------- */
	var P = {
		pickerTab: function (row, tabs, panes) {}   // an extra tab in the face picker
	};

	/* ---------- face picker for one person ---------- */
	function setFace(row, url) {
		row.querySelector('input[type=hidden]').value = url;
		var av = row.querySelector('.cdz-person__av');
		av.innerHTML = '<img src="' + esc(url || F.blank) + '" alt="">';
		row.classList.add('is-changed');
	}
	function openPicker(row) {
		var body = el('div', 'cdz-pick');
		var tabs = el('div', 'cdz-pick__tabs', '<button type="button" class="is-on" data-t="faces">' + esc(T.faces) + '</button><button type="button" data-t="upload">' + esc(T.upload) + '</button>');
		var panes = { faces: el('div', 'cdz-pick__pane is-on'), upload: el('div', 'cdz-pick__pane') };
		P.pickerTab(row, tabs, panes);
		body.appendChild(tabs); Object.keys(panes).forEach(function (k) { body.appendChild(panes[k]); });
		tabs.addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) { return; } tabs.querySelectorAll('button').forEach(function (x) { x.classList.toggle('is-on', x === b); }); Object.keys(panes).forEach(function (k) { panes[k].classList.toggle('is-on', k === b.dataset.t); }); });

		// faces
		var grid = el('div', 'cdz-faces');
		F.faces.forEach(function (u) { var b = el('button', 'cdz-faces__b', '<img src="' + esc(u) + '" alt="">'); b.type = 'button'; b.addEventListener('click', function () { setFace(row, u); closeModal(); }); grid.appendChild(b); });
		panes.faces.appendChild(grid);
		var none = el('p', 'cdz-row-btns', '<button type="button" class="cdz-chip cdz-chip--quiet">' + esc(T.none) + '</button>');
		none.querySelector('button').addEventListener('click', function () { setFace(row, ''); closeModal(); });
		panes.faces.appendChild(none);

		// upload
		var up = el('div', '', '<p class="cdz-help">' + esc(T.uploadTip) + '</p><p><button type="button" class="cdz-btn cdz-btn--primary">' + esc(T.uploadBtn) + '</button></p>');
		up.querySelector('button').addEventListener('click', function () {
			if (!window.wp || !wp.media) { return; }
			var frame = wp.media({ title: T.uploadBtn, multiple: false, library: { type: 'image' } });
			frame.on('select', function () { var a = frame.state().get('selection').first().toJSON(); var u = (a.sizes && a.sizes.medium ? a.sizes.medium.url : a.url); setFace(row, u); closeModal(); });
			frame.open();
		});
		panes.upload.appendChild(up);

		openModal(T.title + (row.dataset.name ? ' · ' + row.dataset.name : ''), body);
	}
	document.addEventListener('click', function (e) { var b = e.target.closest('.cdz-face__btn'); if (b) { openPicker(b.closest('.cdz-person')); } });

	/* ---------- Answering now: duty switches save themselves; the sentence follows ---------- */
	var duty = document.getElementById('cdz-duty');
	function paintDuty(j) {
		if (!duty) { return; }
		var dutyLine = duty.querySelector('.cdz-duty__line');
		if (j.situation) { dutyLine.textContent = j.situation.line; duty.className = 'cdz-duty is-' + j.situation.kind; }
		if (j.duty) { j.duty.forEach(function (d) { var l = duty.querySelector('.cdz-duty__p[data-uid="' + d.id + '"]'); if (!l) { return; } l.classList.toggle('is-on', !!d.duty); l.classList.toggle('is-here', !!(d.present || d.phone)); l.querySelector('input').checked = !!d.duty; l.querySelector('small').textContent = (d.duty ? (T.onDuty || 'on duty') : (T.offDuty || 'off duty')) + ' · ' + (d.present ? (T.inboxOpen || 'in WordPress now') : (d.phone ? (T.phonePings || 'phone pings') : (T.inboxClosed || 'not in WordPress'))); }); }
	}
	function tellBar(j) { try { window.dispatchEvent(new CustomEvent('cdz:state', { detail: j })); } catch (e) {} } // the admin bar follows
	function saidDuty(text, bad) { if (!duty) { return; } var dutyMsg = duty.querySelector('.cdz-duty__msg'); dutyMsg.textContent = text; dutyMsg.className = 'cdz-duty__msg' + (bad ? ' is-bad' : ''); if (!bad) { setTimeout(function () { if (dutyMsg.textContent === text) { dutyMsg.textContent = ''; } }, 3000); } }
	if (duty) {
		window.addEventListener('cdz:state', function (e) { if (e.detail && !e.detail.fromStrip && (e.detail.duty || e.detail.situation)) { paintDuty(e.detail); } }); // ...and the strip follows the admin bar and its 10-second beat
		duty.addEventListener('change', function (e) {
			var p = e.target.closest('.cdz-duty__p');
			if (!p) { return; }
			p.classList.add('is-busy');
			api('duty', { uid: p.dataset.uid, on: e.target.checked ? 1 : 0 }).then(function (j) { paintDuty(j); j.fromStrip = true; tellBar(j); saidDuty(T.saved || 'Saved.'); }).catch(function (err) { e.target.checked = !e.target.checked; saidDuty((err && err.message) || T.failed, true); }).then(function () { p.classList.remove('is-busy'); });
		});
	}

	/* ---------- not visitors: add my address to the box; copy the browser link ---------- */
	var notme = document.getElementById('cdz-notme');
	if (notme) {
		var nmTa = notme.querySelector('textarea'), nmMsg = notme.querySelector('.cdz-notme__msg'), nmAdd = notme.querySelector('.cdz-notme__add'), nmCopy = notme.querySelector('.cdz-notme__copy');
		if (nmAdd) { nmAdd.addEventListener('click', function () { var ip = nmAdd.dataset.ip; if (nmTa.value.indexOf(ip) === -1) { nmTa.value = (nmTa.value.trim() ? nmTa.value.trim() + '\n' : '') + ip; } nmAdd.remove(); nmMsg.textContent = T.addedSave || 'Added. Save settings at the bottom.'; }); }
		if (nmCopy) { nmCopy.addEventListener('click', function () { var l = nmCopy.dataset.link; (navigator.clipboard ? navigator.clipboard.writeText(l) : Promise.reject()).then(function () { nmMsg.textContent = T.copied || 'Copied.'; }, function () { window.prompt('Copy this link:', l); }); }); }
	}

	/* ---------- who greets: the chosen tile lights up at once ---------- */
	var greet = document.getElementById('cdz-greet');
	if (greet) { greet.addEventListener('change', function (e) { if (e.target.name !== 'greeter') { return; } greet.querySelectorAll('.cdz-greet__t').forEach(function (t) { t.classList.toggle('is-on', t.contains(e.target)); }); }); }

	/* ---------- who answers: pick a role or search, tick a person, they join the team ---------- */
	function apiGet(path, params) {
		var q = Object.keys(params || {}).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]); }).join('&');
		return fetch(F.api + path + (q ? '?' + q : ''), { credentials: 'same-origin', headers: { 'X-WP-Nonce': F.nonce } })
			.then(function (r) { return r.json().then(function (j) { if (!r.ok || !j.ok) { throw new Error((j && j.message) || T.failed); } return j; }); });
	}
	document.querySelectorAll('.cdz-find').forEach(function (box) {
		var out = box.querySelector('.cdz-find__out'), msg = box.querySelector('.cdz-find__msg'), q = box.querySelector('.cdz-find__q input'), now = box.parentNode.querySelector('.cdz-people--now'), timer = 0, active = null;
		function load(params, label) {
			msg.textContent = '…'; out.innerHTML = '';
			apiGet('users', params).then(function (j) {
				var have = {}; (now ? [].slice.call(now.querySelectorAll('.cdz-person')) : []).forEach(function (r) { have[r.dataset.uid] = true; });
				out.innerHTML = j.rows.join('');
				[].slice.call(out.querySelectorAll('.cdz-person')).forEach(function (r) { if (have[r.dataset.uid]) { r.remove(); } });
				if (!j.rows.length) { msg.textContent = j.found ? (T.findAllIn || 'Everyone here already answers.') : (T.findNone || 'Nobody found.'); }
				else { msg.textContent = (label ? label + ': ' : '') + j.rows.length + (j.more ? (T.findMore || '+ shown. Search by name to narrow it down.') : (T.findTick || '. Tick the ones who should answer.')); }
			}).catch(function (e) { msg.textContent = e.message; });
		}
		box.querySelectorAll('.cdz-find__role').forEach(function (b) {
			b.addEventListener('click', function () {
				if (active) { active.classList.remove('is-on'); }
				active = b; b.classList.add('is-on'); q.value = '';
				load({ role: b.dataset.role }, b.firstChild.textContent.trim());
			});
		});
		q.addEventListener('input', function () {
			clearTimeout(timer); var v = q.value.trim();
			if (active) { active.classList.remove('is-on'); active = null; }
			if (v.length < 2) { out.innerHTML = ''; msg.textContent = ''; return; }
			timer = setTimeout(function () { load({ q: v }); }, 300);
		});
		out.addEventListener('change', function (e) {
			var t = e.target; if (!t.matches('input[type=checkbox]')) { return; }
			var row = t.closest('.cdz-person'); if (!row) { return; }
			if (t.checked) {
				now.appendChild(row); row.classList.add('is-on');
			}
		});
		if (now) {
			now.addEventListener('change', function (e) {
				var t = e.target; if (!t.matches('input[type=checkbox]') || t.checked) { return; }
				var row = t.closest('.cdz-person'); if (row && !row.classList.contains('is-admin')) { row.classList.remove('is-on'); }
			});
		}
	});

	
	if (typeof chatdozoStudioPro === 'function') { chatdozoStudioPro(); }
})();
