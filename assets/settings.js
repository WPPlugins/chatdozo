/* Chatdozo Settings — the small behaviours of the settings page: the custom text colour, the logo and header
   pickers, the section jump buttons, saved-reply rows and the wallpaper picker. Runs after studio.js. */
(function () {
	'use strict';

	/* a typed custom text colour selects "Custom" by itself */
	var ct = document.querySelector('.cdz-colour--text');
	if (ct) { ct.addEventListener('input', function () { var r = document.querySelector('input[name=text_mode][value=custom]'); if (r) { r.checked = true; } }); }

	/* logo and header picture */
	document.querySelectorAll('.cdz-pic').forEach(function (w) {
		var input = w.querySelector('input[type=hidden]'), p = w.querySelector('.cdz-pic__p');
		w.querySelector('.cdz-pic__choose').addEventListener('click', function () {
			if (!window.wp || !wp.media) { return; }
			var frame = wp.media({ title: w.querySelector('span').textContent, multiple: false, library: { type: 'image' } });
			frame.on('select', function () {
				var a = frame.state().get('selection').first().toJSON();
				var s = w.classList.contains('cdz-pic--round') ? (a.sizes && a.sizes.thumbnail ? a.sizes.thumbnail.url : a.url) : (a.sizes && a.sizes.large ? a.sizes.large.url : a.url);
				input.value = s; p.style.backgroundImage = 'url(' + s + ')'; w.classList.add('has-img');
			});
			frame.open();
		});
		w.querySelector('.cdz-pic__clear').addEventListener('click', function () { input.value = ''; p.style.backgroundImage = ''; w.classList.remove('has-img'); });
	});

	/* the section jump buttons follow the scroll */
	var jumps = [].slice.call(document.querySelectorAll('.cdz-jump')), bands = [].slice.call(document.querySelectorAll('.cdz-band'));
	if (jumps.length && 'IntersectionObserver' in window) {
		var seen = {};
		var io = new IntersectionObserver(function (es) {
			es.forEach(function (e) { seen[e.target.id] = e.isIntersecting ? e.intersectionRatio : 0; });
			var best = null;
			bands.forEach(function (b) { if (seen[b.id] && (!best || seen[b.id] > seen[best.id])) { best = b; } });
			jumps.forEach(function (j) { j.classList.toggle('is-on', !!best && j.getAttribute('href') === '#' + best.id); });
		}, { rootMargin: '-80px 0px -55% 0px', threshold: [0, 0.1, 0.25, 0.5] });
		bands.forEach(function (b) { io.observe(b); });
	}

	/* saved replies: add and remove rows */
	var l = document.getElementById('cdz-canned'), a = document.getElementById('cdz-canned-add');
	var S = window.CHATDOZO_STUDIO || {}, T = S.i18n || {};
	function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
	if (l && a) {
		var wire = function (r) { r.querySelector('.cdz-x').addEventListener('click', function () { r.remove(); }); };
		l.querySelectorAll('.cdz-canned-r').forEach(wire);
		a.addEventListener('click', function () {
			var r = document.createElement('div'); r.className = 'cdz-canned-r';
			r.innerHTML = '<input type="text" name="canned_title[]" placeholder="' + esc(T.shortName || 'Short name') + '" maxlength="40"><textarea name="canned_text[]" rows="2" placeholder="' + esc(T.theReply || 'The reply') + '"></textarea><button type="button" class="cdz-x" aria-label="' + esc(T.remove || 'Remove') + '">×</button>';
			l.appendChild(r); wire(r); r.querySelector('input').focus();
		});
	}

	/* wallpapers: your own image */
	document.querySelectorAll('.cdz-wall__btn').forEach(function (btn) {
		btn.addEventListener('click', function () {
			if (!window.wp || !wp.media) { return; }
			var wrap = btn.closest('.cdz-f'), input = wrap.querySelector('input[type=hidden]'), frame = wp.media({ title: btn.textContent, multiple: false, library: { type: 'image' } });
			frame.on('select', function () {
				var at = frame.state().get('selection').first().toJSON();
				var url = (at.sizes && at.sizes.large ? at.sizes.large.url : at.url);
				input.value = url;
				var custom = wrap.querySelector('.cdz-wall--custom'); custom.querySelector('input').checked = true; custom.querySelector('.cdz-wall__p').style.backgroundImage = 'url(' + url + ')';
			});
			frame.open();
		});
	});
})();
