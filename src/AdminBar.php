<?php
namespace Chatdozo;

if ( ! defined( 'ABSPATH' ) ) { exit; }

/**
 * The operator's corner of the admin bar: "● Chat · N" with a drop-down to go
 * Online or Offline in one click, open the inbox, and open it on a phone.
 * Kept fresh every 10 seconds anywhere in wp-admin or on the site.
 */
class AdminBar {

	public static function init() {
		add_action( 'admin_bar_menu', array( __CLASS__, 'node' ), 80 );
		add_action( 'admin_enqueue_scripts', array( __CLASS__, 'script' ) );
		add_action( 'wp_enqueue_scripts', array( __CLASS__, 'script' ) );
	}

	public static function node( $bar ) {
		if ( ! Roles::can() ) { return; }
		$uid   = get_current_user_id();
		$n     = Store::counts( $uid )['needs'];
		$away  = Store::is_away( $uid );
		$inbox = admin_url( 'admin.php?page=chatdozo' );
		$sit   = Store::situation();
		$short = $sit['short'];
		$bar->add_node( array(
			'id'    => 'cdz-bar',
			'title' => '<span class="cdz-bar__dot cdz-bar__dot--' . esc_attr( $sit['kind'] ) . '"></span><span class="ab-label">' . esc_html__( 'Chat', 'chatdozo' ) . '</span><span class="cdz-bar__sit">' . esc_html( $short ) . '</span><span class="cdz-bar__n' . ( $n ? ' is-on' : '' ) . '">' . (int) $n . '</span>',
			'href'  => $inbox,
			'meta'  => array( 'title' => __( 'Chatdozo', 'chatdozo' ) ),
		) );
		$bar->add_node( array(
			'id'     => 'cdz-bar-state',
			'parent' => 'cdz-bar',
			'title'  => '<span class="cdz-bar__state">' . esc_html( $sit['line'] ) . '</span><span class="cdz-bar__you' . ( $away ? ' is-off' : '' ) . '">' . ( $away ? esc_html__( 'You are off duty', 'chatdozo' ) : esc_html__( 'You are on duty', 'chatdozo' ) ) . '</span>',
			'href'   => false,
			'meta'   => array( 'class' => 'cdz-bar__row cdz-bar__row--state' ),
		) );
		$bar->add_node( array(
			'id'     => 'cdz-bar-on',
			'parent' => 'cdz-bar',
			'title'  => '<span class="cdz-bar__pill cdz-bar__pill--on' . ( $away ? '' : ' is-cur' ) . '">' . esc_html__( 'On duty', 'chatdozo' ) . '</span><small>' . esc_html__( 'Visitors see "Online now" and chats reach you here', 'chatdozo' ) . '</small>',
			'href'   => '#cdz-online',
			'meta'   => array( 'class' => 'cdz-bar__row' ),
		) );
		$bar->add_node( array(
			'id'     => 'cdz-bar-off',
			'parent' => 'cdz-bar',
			'title'  => '<span class="cdz-bar__pill cdz-bar__pill--off' . ( $away ? ' is-cur' : '' ) . '">' . esc_html__( 'Off duty', 'chatdozo' ) . '</span><small>' . esc_html__( 'Visitors leave a message and you reply by email', 'chatdozo' ) . '</small>',
			'href'   => '#cdz-offline',
			'meta'   => array( 'class' => 'cdz-bar__row' ),
		) );
		$bar->add_node( array(
			'id'     => 'cdz-bar-inbox',
			'parent' => 'cdz-bar',
			'title'  => esc_html__( 'Open the inbox', 'chatdozo' ),
			'href'   => $inbox,
			'meta'   => array( 'class' => 'cdz-bar__row cdz-bar__row--link' ),
		) );
		do_action( 'chatdozo_adminbar', $bar, $inbox ); // Pro adds Who's on the site and the phone app
	}

	public static function script() {
		if ( ! is_admin_bar_showing() || ! Roles::can() ) { return; }
		$css = '#wpadminbar .cdz-bar__dot{display:inline-block;width:9px;height:9px;border-radius:50%;background:#22C55E;margin:0 7px 0 0;vertical-align:middle;box-shadow:0 0 0 2px rgba(34,197,94,.3)}#wpadminbar .cdz-bar__dot.is-off{background:#9AA3A0;box-shadow:none}#wpadminbar .cdz-bar__dot--ai{background:#A78BFA;box-shadow:0 0 0 2px rgba(167,139,250,.3)}#wpadminbar .cdz-bar__dot--away{background:#9AA3A0;box-shadow:none}#wpadminbar .cdz-bar__sit{margin-left:7px;font-weight:700;color:#fff}#wpadminbar .cdz-bar__you{display:block;font-weight:700;color:#4ade80;font-size:11px;margin-top:3px}#wpadminbar .cdz-bar__you.is-off{color:#a7aaad}'
			. '#wpadminbar .cdz-bar__n{display:inline-block;min-width:18px;height:18px;line-height:18px;margin-left:6px;padding:0 5px;border-radius:9px;background:#50575e;color:#fff;font-size:11px;font-weight:700;text-align:center;vertical-align:middle}#wpadminbar .cdz-bar__n.is-on{background:#E8552B}#wpadminbar .cdz-bar__n.is-here{background:#13A5A0}#wpadminbar .cdz-bar__n.is-new{animation:cdz-pulse 1s ease 3}@keyframes cdz-pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.35)}}'
			. '#wpadminbar #wp-admin-bar-cdz-bar .ab-submenu{min-width:270px;padding:6px 0}#wpadminbar .cdz-bar__row .ab-item{height:auto!important;line-height:1.35!important;padding:7px 12px!important;white-space:normal}#wpadminbar .cdz-bar__row small{display:block;font-size:11px;color:#a7aaad;margin-top:2px}'
			. '#wpadminbar .cdz-bar__row--state .ab-item{color:#fff!important;font-weight:700;cursor:default}'
			. '#wpadminbar .cdz-bar__pill{display:inline-block;padding:2px 10px;border-radius:999px;border:2px solid #50575e;color:#fff;font-weight:700;font-size:12px;line-height:18px}#wpadminbar .cdz-bar__pill--on.is-cur{background:#22C55E;border-color:#22C55E;color:#0b2e18}#wpadminbar .cdz-bar__pill--off.is-cur{background:#9AA3A0;border-color:#9AA3A0;color:#1d2327}'
			. '#wpadminbar .cdz-bar__row--link .ab-item{color:#72aee6!important}';
		wp_register_style( 'chatdozo-bar', false, array(), CHATDOZO_VERSION );
		wp_enqueue_style( 'chatdozo-bar' );
		wp_add_inline_style( 'chatdozo-bar', $css );
		$on_inbox = is_admin() && isset( $_GET['page'] ) && sanitize_key( wp_unslash( $_GET['page'] ) ) === 'chatdozo'; // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- only decides whether the bar's own counter runs on the inbox screen
		$js = '(function(){var bar=document.getElementById("wp-admin-bar-cdz-bar");if(!bar)return;var n=bar.querySelector(".cdz-bar__n"),dot=bar.querySelector(".cdz-bar__dot"),sit=bar.querySelector(".cdz-bar__sit"),st=bar.querySelector(".cdz-bar__state"),you=bar.querySelector(".cdz-bar__you"),on=bar.querySelector(".cdz-bar__pill--on"),off=bar.querySelector(".cdz-bar__pill--off");'
			. 'var last=parseInt(n.textContent,10)||0,ctx=null,sound=' . ( Options::get( 'sound' ) ? 'true' : 'false' ) . ',inbox=' . wp_json_encode( admin_url( 'admin.php?page=chatdozo' ) ) . ',api=' . wp_json_encode( esc_url_raw( rest_url( 'chatdozo/v1/op/heartbeat' ) ) ) . ',nonce=' . wp_json_encode( wp_create_nonce( 'wp_rest' ) ) . ',tOn=' . wp_json_encode( __( 'You are on duty', 'chatdozo' ) ) . ',tOff=' . wp_json_encode( __( 'You are off duty', 'chatdozo' ) ) . ',tag=' . wp_json_encode( Admin::state_tags() ) . ';'
			// paint(j): the whole node follows the server's answer — the coloured dot and short label in the bar, the sentence, your own line and the two pills
			. 'function paint(j){if(!j)return;if(typeof j.away!=="undefined"){var away=!!j.away;you.textContent=away?tOff:tOn;you.classList.toggle("is-off",away);on.classList.toggle("is-cur",!away);off.classList.toggle("is-cur",away);}if(j.situation){dot.className="cdz-bar__dot cdz-bar__dot--"+j.situation.kind;sit.textContent=j.situation.short||"";st.textContent=j.situation.line||"";var mb=document.querySelector(".cdz-menu-state");if(mb&&tag[j.situation.kind]){mb.textContent=tag[j.situation.kind][0];mb.style.background=tag[j.situation.kind][1];mb.title=j.situation.line||"";}}if(j.counts){var c=j.counts.needs;n.textContent=c;n.classList.toggle("is-on",c>0);if(c>last&&!j.quiet){ping();n.classList.remove("is-new");void n.offsetWidth;n.classList.add("is-new");if(window.Notification&&Notification.permission==="granted"){try{var x=new Notification(' . wp_json_encode( __( 'New chat message', 'chatdozo' ) ) . ',{body:' . wp_json_encode( Options::get( 'business' ) ) . ',tag:"cdz-bar"});x.onclick=function(){window.focus();location.href=inbox}}catch(e){}}}last=c;}}'
			. 'function beat(body){var b=body||{};if(document.getElementById("cdz-duty")){b.duty=1;}return fetch(api,{method:"POST",credentials:"same-origin",headers:{"X-WP-Nonce":nonce,"Content-Type":"application/json"},body:JSON.stringify(b)}).then(function(r){return r.json()}).then(function(j){paint(j);window.dispatchEvent(new CustomEvent("cdz:state",{detail:j}));return j;})}'
			. 'function ping(){if(!sound)return;try{ctx=ctx||new (window.AudioContext||window.webkitAudioContext)();var t=ctx.currentTime;[[660,0],[880,.12]].forEach(function(p){var o=ctx.createOscillator(),g=ctx.createGain();o.type="sine";o.frequency.value=p[0];g.gain.setValueAtTime(.0001,t+p[1]);g.gain.exponentialRampToValueAtTime(.08,t+p[1]+.02);g.gain.exponentialRampToValueAtTime(.0001,t+p[1]+.25);o.connect(g);g.connect(ctx.destination);o.start(t+p[1]);o.stop(t+p[1]+.3)})}catch(e){}}'
			// the strip on Settings and the inbox both announce what they changed; the bar repaints from that without a second request
			. 'window.addEventListener("cdz:state",function(e){paint(e.detail);});'
			. 'bar.addEventListener("click",function(e){var a=e.target.closest("a");if(!a)return;var h=a.getAttribute("href")||"";if(h!=="#cdz-online"&&h!=="#cdz-offline")return;e.preventDefault();var away=h==="#cdz-offline";paint({away:away});beat({away:away?1:0}).then(function(j){if(window.CDZI&&window.CDZI.setAway){window.CDZI.setAway(!!j.away);}}).catch(function(){});});'
			. ( $on_inbox ? '' : 'function tick(){beat().catch(function(){})}setInterval(tick,10000);' )
			. '})();';
		wp_register_script( 'chatdozo-bar', false, array(), CHATDOZO_VERSION, true ); // phpcs:ignore
		wp_enqueue_script( 'chatdozo-bar' );
		wp_add_inline_script( 'chatdozo-bar', $js );
	}
}
