<?php
namespace Chatdozo;

if ( ! defined( 'ABSPATH' ) ) { exit; }

/**
 * The Inbox (operators) and Settings (administrators) screens.
 *
 * Everything drawn here works in the free edition. The Pro edition draws its own cards into the spots
 * left for it (chatdozo_card_<key> and the other actions below) and adds its menu items; when it is not
 * installed those spots are simply empty, and one card at the foot of Settings says what Pro adds.
 */
class Admin {

	const ICON = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjYTdhYWFkIiBzdHJva2Utd2lkdGg9IjIuNCIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIiBzdHJva2UtbGluZWpvaW49InJvdW5kIj48cGF0aCBkPSJNNCA1aDE2djExSDlsLTUgNHoiLz48L3N2Zz4=';

	public static function init() {
		add_action( 'admin_menu', array( __CLASS__, 'menu' ) );
		add_action( 'admin_enqueue_scripts', array( __CLASS__, 'assets' ) );
		add_action( 'admin_post_chatdozo_save_settings', array( __CLASS__, 'save_settings' ) );
		add_action( 'admin_post_chatdozo_unban', array( __CLASS__, 'unban' ) );
		add_action( 'admin_post_chatdozo_pro_seen', array( __CLASS__, 'pro_seen' ) );
		add_action( 'show_user_profile', array( __CLASS__, 'profile_field' ) );
		add_action( 'edit_user_profile', array( __CLASS__, 'profile_field' ) );
		add_action( 'personal_options_update', array( __CLASS__, 'profile_save' ) );
		add_action( 'edit_user_profile_update', array( __CLASS__, 'profile_save' ) );
		add_filter( 'plugin_action_links_' . plugin_basename( CHATDOZO_FILE ), array( __CLASS__, 'links' ) );
	}

	public static function links( $links ) {
		array_unshift( $links,
			'<a href="' . esc_url( admin_url( 'admin.php?page=chatdozo' ) ) . '">' . esc_html__( 'Inbox', 'chatdozo' ) . '</a>',
			'<a href="' . esc_url( admin_url( 'admin.php?page=chatdozo-settings' ) ) . '">' . esc_html__( 'Settings', 'chatdozo' ) . '</a>'
		);
		return $links;
	}

	/** The states as a word and a colour: the side-menu badge, and the admin bar repaints the badge from these. */
	public static function state_tags() {
		return (array) apply_filters( 'chatdozo_state_tags', array( 'live' => array( __( 'Live', 'chatdozo' ), '#1E9E63' ), 'away' => array( __( 'Away', 'chatdozo' ), '#8A8F99' ) ) );
	}

	/** The menu: Chatdozo sits just under Comments, where the other inboxes of a site live. */
	public static function menu() {
		$op     = Roles::can();
		$cap    = $op ? Roles::CAP : 'manage_options';
		$counts = $op ? Store::counts() : array( 'needs' => 0 );
		$bubble = $counts['needs'] ? ' <span class="awaiting-mod cdz-menu-bubble">' . (int) $counts['needs'] . '</span>' : '';
		$sit   = Store::situation();
		$tag   = self::state_tags();
		$t     = isset( $tag[ $sit['kind'] ] ) ? $tag[ $sit['kind'] ] : $tag['away'];
		$state = ' <span class="cdz-menu-state" title="' . esc_attr( $sit['line'] ) . '" style="display:inline-block;margin-left:6px;padding:0 7px;border-radius:999px;background:' . esc_attr( $t[1] ) . ';color:#fff;font-size:10px;font-weight:800;line-height:17px;vertical-align:top;letter-spacing:.03em">' . esc_html( $t[0] ) . '</span>';
		add_menu_page( 'Chatdozo', 'Chatdozo' . $state . $bubble, $cap, 'chatdozo', array( __CLASS__, 'inbox' ), self::ICON, 26 );
		add_submenu_page( 'chatdozo', __( 'Inbox / Notifications', 'chatdozo' ), __( 'Inbox / Notifications', 'chatdozo' ) . $bubble, $cap, 'chatdozo', array( __CLASS__, 'inbox' ) );
		do_action( 'chatdozo_admin_menu', $cap ); // the Pro edition adds Reports here
		add_submenu_page( 'chatdozo', __( 'Settings', 'chatdozo' ), __( 'Settings', 'chatdozo' ), 'manage_options', 'chatdozo-settings', array( __CLASS__, 'settings' ) );
	}

	public static function assets( $hook ) {
		$profile = in_array( $hook, array( 'profile.php', 'user-edit.php' ), true );
		if ( strpos( (string) $hook, 'chatdozo' ) === false && ! $profile ) { return; }
		wp_enqueue_style( 'chatdozo-admin', CHATDOZO_URL . 'assets/admin.css', array(), CHATDOZO_VERSION ); // Manrope is bundled in there
		if ( strpos( (string) $hook, 'chatdozo-settings' ) !== false || $profile ) {
			wp_enqueue_media();
			wp_enqueue_script( 'chatdozo-studio', CHATDOZO_URL . 'assets/studio.js', array(), CHATDOZO_VERSION, true );
			$data = array(
				'api'    => esc_url_raw( rest_url( 'chatdozo/v1/op/' ) ),
				'nonce'  => wp_create_nonce( 'wp_rest' ),
				'faces'  => array_values( Util::faces() ),
				'blank'  => Util::blank_face(),
				'colour' => (string) Options::get( 'colour' ),
				'canAi'  => current_user_can( 'manage_options' ) ? 1 : 0,
				'i18n'   => array(
					'title'       => __( 'Choose a face', 'chatdozo' ),
					'faces'       => __( 'Faces', 'chatdozo' ),
					'upload'      => __( 'Upload', 'chatdozo' ),
					'uploadBtn'   => __( 'Choose from the Media library', 'chatdozo' ),
					'uploadTip'   => __( 'A square photo works best. It is cropped to a circle.', 'chatdozo' ),
					'none'        => __( 'No picture (show the logo)', 'chatdozo' ),
					'change'      => __( 'Change face', 'chatdozo' ),
					'remove'      => __( 'Remove', 'chatdozo' ),
					'close'       => __( 'Close', 'chatdozo' ),
					'failed'      => __( 'That did not work. Try again.', 'chatdozo' ),
					'saved'       => __( 'Saved.', 'chatdozo' ),
					'onDuty'      => __( 'on duty', 'chatdozo' ),
					'offDuty'     => __( 'off duty', 'chatdozo' ),
					'inboxOpen'   => __( 'in WordPress now', 'chatdozo' ),
					'inboxClosed' => __( 'not in WordPress', 'chatdozo' ),
					'phonePings'  => __( 'phone pings', 'chatdozo' ),
					'findNone'    => __( 'Nobody found.', 'chatdozo' ),
					'findAllIn'   => __( 'Everyone here already answers.', 'chatdozo' ),
					'findMore'    => __( '+ shown. Search by name to narrow it down.', 'chatdozo' ),
					'findTick'    => __( '. Tick the ones who should answer.', 'chatdozo' ),
					'addedSave'   => __( 'Added. Save settings at the bottom.', 'chatdozo' ),
					'copied'      => __( 'Copied.', 'chatdozo' ),
					'shortName'   => __( 'Short name', 'chatdozo' ),
					'theReply'    => __( 'The reply', 'chatdozo' ),
				),
			);
			Util::script_data( 'chatdozo-studio', 'CHATDOZO_STUDIO', apply_filters( 'chatdozo_studio_data', $data ) );
			if ( strpos( (string) $hook, 'chatdozo-settings' ) !== false ) {
				wp_enqueue_script( 'chatdozo-settings', CHATDOZO_URL . 'assets/settings.js', array( 'chatdozo-studio' ), CHATDOZO_VERSION, true );
				do_action( 'chatdozo_settings_assets' );
			}
		}
		if ( $hook === 'toplevel_page_chatdozo' && Roles::can() ) {
			do_action( 'chatdozo_inbox_assets' ); // the Pro edition's globe, registered first so the inbox can depend on it
			wp_enqueue_script( 'chatdozo-inbox', CHATDOZO_URL . 'assets/inbox.js', (array) apply_filters( 'chatdozo_inbox_deps', array() ), CHATDOZO_VERSION, true );
			Util::script_data( 'chatdozo-inbox', 'CHATDOZO_INBOX', self::inbox_data() );
		}
	}

	/** Everything inbox.js needs, shared by the wp-admin inbox and (Pro) the phone app and the Hub. */
	public static function inbox_data() {
		$me = wp_get_current_user();
		$data = array(
			'api'      => esc_url_raw( rest_url( 'chatdozo/v1/op/' ) ),
			'nonce'    => wp_create_nonce( 'wp_rest' ),
			'admin'    => current_user_can( 'manage_options' ) ? 1 : 0,
			'me'       => array( 'id' => $me->ID, 'name' => Util::op_name( $me->ID ) ),
			'business' => Options::get( 'business' ),
			'logo'     => (string) Options::get( 'logo_url' ),
			'sound'    => (int) Options::get( 'sound' ),
			'files'    => (int) Options::get( 'files' ),
			'wall'     => Util::wallpaper( Options::get( 'inbox_bg' ), Options::get( 'inbox_bg_url' ) ),
			'wallCustom' => Options::get( 'inbox_bg' ) === 'custom' ? 1 : 0,
			'version'  => CHATDOZO_VERSION,
			'open'     => isset( $_GET['c'] ) ? absint( $_GET['c'] ) : 0, // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- a link into the inbox (admin.php?page=chatdozo&c=12); it only chooses which chat opens first
			'i18n'     => array(
				'needs'    => __( 'Needs you', 'chatdozo' ),
				'mine'     => __( 'Mine', 'chatdozo' ),
				'open'     => __( 'Open', 'chatdozo' ),
				'closed'   => __( 'Closed', 'chatdozo' ),
				'visitor'  => __( 'Visitor', 'chatdozo' ),
				'you'      => __( 'You', 'chatdozo' ),
				'empty'    => __( 'Nothing here. When a visitor writes, it appears at the top.', 'chatdozo' ),
				'pick'     => __( 'Pick a conversation on the left.', 'chatdozo' ),
				/* translators: %s: the visitor's name */
				'reply'    => __( 'Reply to %s', 'chatdozo' ),
				'send'     => __( 'Send', 'chatdozo' ),
				'close'    => __( 'Close chat', 'chatdozo' ),
				'reopen'   => __( 'Reopen chat', 'chatdozo' ),
				'here'     => __( 'On the site now', 'chatdozo' ),
				'gone'     => __( 'Left the site', 'chatdozo' ),
				'typing'   => __( 'typing…', 'chatdozo' ),
				'seen'     => __( 'Seen', 'chatdozo' ),
				'emailed'  => __( 'also sent by email', 'chatdozo' ),
				'noemail'  => __( 'No email given', 'chatdozo' ),
				'willmail' => __( 'Left the site: your reply goes to their email too.', 'chatdozo' ),
				'cantmail' => __( 'Left the site and gave no email: they will see your reply if they come back.', 'chatdozo' ),
				'page'     => __( 'Now on', 'chatdozo' ),
				'source'   => __( 'Came', 'chatdozo' ),
				'device'   => __( 'Device', 'chatdozo' ),
				'first'    => __( 'First chat', 'chatdozo' ),
				'firstChat' => __( 'First chat', 'chatdozo' ),
				'visits'   => __( 'Chats', 'chatdozo' ),
				'search'   => __( 'Search name, email, page, tag or city', 'chatdozo' ),
				'online'   => __( "You're on duty", 'chatdozo' ),
				'away'     => __( "You're off duty", 'chatdozo' ),
				/* translators: %s: names, comma separated */
				'alsoOn'   => __( 'Also online: %s', 'chatdozo' ),
				/* translators: %s: the next opening time */
				'outsideHours' => __( 'Outside business hours · back %s', 'chatdozo' ),
				'name'     => __( 'Name', 'chatdozo' ),
				'email'    => __( 'Email', 'chatdozo' ),
				'save'     => __( 'Save', 'chatdozo' ),
				'today'    => __( 'Today', 'chatdozo' ),
				'closedNote' => __( 'This chat is closed. Replying reopens it.', 'chatdozo' ),
				'location' => __( 'Location', 'chatdozo' ),
				'localTime'=> __( 'Local time', 'chatdozo' ),
				'language' => __( 'Language', 'chatdozo' ),
				'ip'       => __( 'IP', 'chatdozo' ),
				'unknown'  => __( 'not known', 'chatdozo' ),
				'alertsOn' => __( 'Desktop alerts on', 'chatdozo' ),
				'alertsOff'=> __( 'Turn on desktop alerts', 'chatdozo' ),
				'alertsBlocked' => __( 'Desktop alerts blocked in the browser', 'chatdozo' ),
				'note'     => __( 'Note', 'chatdozo' ),
				'notePh'   => __( 'Private note, the visitor never sees this', 'chatdozo' ),
				'attach'   => __( 'Attach', 'chatdozo' ),
				'assign'   => __( 'Assign to', 'chatdozo' ),
				'unassigned' => __( 'Nobody yet', 'chatdozo' ),
				'addTag'   => __( '+ tag', 'chatdozo' ),
				'ratedGood'=> __( 'Rated good', 'chatdozo' ),
				'ratedBad' => __( 'Rated not good', 'chatdozo' ),
				'transcript' => __( 'Email them a copy', 'chatdozo' ),
				'transcriptSent' => __( 'Copy sent', 'chatdozo' ),
				'export'   => __( 'Download', 'chatdozo' ),
				'ban'      => __( 'Block visitor', 'chatdozo' ),
				'unban'    => __( 'Unblock', 'chatdozo' ),
				'banned'   => __( 'Blocked', 'chatdozo' ),
				'banConfirm' => __( 'Block this visitor? They will not be able to chat from this connection again, and this chat closes.', 'chatdozo' ),
				'deleteChat' => __( 'Delete chat', 'chatdozo' ),
				'deleteConfirm' => __( 'Delete this conversation and its files for good?', 'chatdozo' ),
				/* translators: %s: number of chats */
				'deleteMany' => __( 'Delete %s chats and their files for good?', 'chatdozo' ),
				'select'   => __( 'Select', 'chatdozo' ),
				'selectAll'=> __( 'Select all', 'chatdozo' ),
				/* translators: %s: number of chats */
				'selected' => __( '%s selected', 'chatdozo' ),
				'cancel'   => __( 'Cancel', 'chatdozo' ),
				'takeIt'   => __( 'Take it', 'chatdozo' ),
				'delete'   => __( 'Delete', 'chatdozo' ),
				'rowDone'  => __( 'Close chat', 'chatdozo' ),
				'rowReopen'=> __( 'Reopen chat', 'chatdozo' ),
				'cannedTip'=> __( 'Type / for a saved reply. {name} and {me} fill in automatically.', 'chatdozo' ),
				'failed'   => __( 'That did not go through. Try again.', 'chatdozo' ),
				'closedBar' => __( 'This chat is closed. It is kept under Closed; a reply reopens it.', 'chatdozo' ),
				/* translators: %s: the visitor's name */
				'closedNote1' => __( '%s: chat closed. It is kept under Closed.', 'chatdozo' ),
				/* translators: %d: how many chats */
				'closedMany' => __( '%d chats closed. They are kept under Closed.', 'chatdozo' ),
				/* translators: %s: the visitor's name */
				'reopenedNote' => __( '%s: chat reopened. It is under Open.', 'chatdozo' ),
				/* translators: %d: how many chats */
				'reopenedMany' => __( '%d chats reopened. They are under Open.', 'chatdozo' ),
				/* translators: %s: the visitor's name */
				'deletedNote' => __( '%s: chat deleted for good.', 'chatdozo' ),
				/* translators: %d: how many chats */
				'deletedMany' => __( '%d chats deleted for good.', 'chatdozo' ),
				'seeClosed' => __( 'See closed chats', 'chatdozo' ),
				'newBelow' => __( 'New message', 'chatdozo' ),
				'sendingMsg' => __( 'Sending…', 'chatdozo' ),
				'notSent'  => __( 'Not sent. Your words are back in the box; try again.', 'chatdozo' ),
				'unreachable' => __( 'Cannot reach the site. Trying again…', 'chatdozo' ),
				'chatGone' => __( 'That chat is no longer there. It was deleted.', 'chatdozo' ),
				/* translators: %d: how many messages in the chat have not been read yet */
				'unreadN'  => __( '%d not read yet', 'chatdozo' ),
				'sending'  => __( 'Sending photo…', 'chatdozo' ),
			),
		);
		return (array) apply_filters( 'chatdozo_inbox_data', $data );
	}

	public static function inbox() {
		echo '<div class="wrap cdz-wrap"><div id="cdz-inbox" class="cdz-inbox" aria-live="polite"></div></div>';
	}

	/* ---------- settings ---------- */

	public static function save_settings() {
		if ( ! current_user_can( 'manage_options' ) ) { wp_die( esc_html__( 'You are not allowed to do that.', 'chatdozo' ) ); }
		check_admin_referer( 'chatdozo_settings' );
		$before = Options::all();
		// Every value is cleaned here, before anything reads it; Options::save() then validates field by field
		// and the chatdozo_save_settings filter only ever sees this cleaned copy.
		$in = (array) map_deep( wp_unslash( $_POST ), 'sanitize_textarea_field' );
		Options::save( $in );
		$after  = Options::all();
		do_action( 'chatdozo_settings_saved', $before, $after );
		wp_safe_redirect( admin_url( 'admin.php?page=chatdozo-settings&saved=1' ) );
		exit;
	}

	public static function unban() {
		if ( ! current_user_can( 'manage_options' ) ) { wp_die( esc_html__( 'You are not allowed to do that.', 'chatdozo' ) ); }
		check_admin_referer( 'chatdozo_unban' );
		Store::unban( preg_replace( '/[^a-f0-9]/', '', sanitize_text_field( wp_unslash( (string) ( $_GET['hash'] ?? '' ) ) ) ) );
		wp_safe_redirect( admin_url( 'admin.php?page=chatdozo-settings&saved=1' ) );
		exit;
	}

	/** "Not now" on the Pro card: away for 30 days. */
	public static function pro_seen() {
		if ( ! current_user_can( 'manage_options' ) ) { wp_die( esc_html__( 'You are not allowed to do that.', 'chatdozo' ) ); }
		check_admin_referer( 'chatdozo_pro_seen' );
		update_user_meta( get_current_user_id(), 'chatdozo_pro_seen', time() + 30 * DAY_IN_SECONDS );
		wp_safe_redirect( wp_get_referer() ? wp_get_referer() : admin_url( 'admin.php?page=chatdozo-settings' ) );
		exit;
	}

	/** The plugin's own inline SVG icons. The output is fixed markup from this list, so it is printed as is. */
	public static function icon( $name ) {
		$paths = array(
			'chat'   => '<path d="M4 5h16v11H9l-5 4z"/>',
			'form'   => '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 9h8M8 13h5"/>',
			'people' => '<circle cx="9" cy="8" r="3.5"/><path d="M3 19a6 6 0 0 1 12 0"/><circle cx="17" cy="9" r="2.5"/><path d="M15.5 19a5 5 0 0 1 5.5-5"/>',
			'clock'  => '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
			'bolt'   => '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
			'shield' => '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
			'bell'   => '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
			'ban'    => '<circle cx="12" cy="12" r="9"/><path d="M6 6l12 12"/>',
			'spark'  => '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>',
			'phone'  => '<rect x="7" y="2" width="10" height="20" rx="2.5"/><path d="M11 18h2"/>',
			'globe'  => '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.8 3 2.8 15 0 18M12 3c-2.8 3-2.8 15 0 18"/>',
			'lock'   => '<rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
		);
		return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' . ( isset( $paths[ $name ] ) ? $paths[ $name ] : '' ) . '</svg>';
	}

	/** Prints an icon. Kept in one place so every template line that shows one reads the same. */
	public static function the_icon( $name, $wrap = '' ) {
		$svg = self::icon( $name );
		echo wp_kses( $wrap !== '' ? '<i class="' . esc_attr( $wrap ) . '">' . $svg . '</i>' : $svg, self::svg_tags() );
	}

	/** The tags an inline icon may carry. */
	public static function svg_tags() {
		return array(
			'i'      => array( 'class' => true ),
			'svg'    => array( 'viewbox' => true, 'fill' => true, 'stroke' => true, 'stroke-width' => true, 'stroke-linecap' => true, 'stroke-linejoin' => true, 'aria-hidden' => true, 'class' => true, 'width' => true, 'height' => true ),
			'path'   => array( 'd' => true, 'fill' => true, 'stroke' => true ),
			'circle' => array( 'cx' => true, 'cy' => true, 'r' => true, 'fill' => true ),
			'rect'   => array( 'x' => true, 'y' => true, 'width' => true, 'height' => true, 'rx' => true, 'fill' => true ),
			'line'   => array( 'x1' => true, 'y1' => true, 'x2' => true, 'y2' => true ),
		);
	}

	/** The tags a field helper (the Pro edition's "Write it for me" button) may carry. */
	public static function tool_tags() {
		return array_merge( self::svg_tags(), array(
			'button' => array( 'type' => true, 'class' => true, 'data-kind' => true, 'data-target' => true, 'title' => true, 'aria-label' => true ),
			'span'   => array( 'class' => true ),
			'a'      => array( 'href' => true, 'class' => true, 'target' => true, 'rel' => true ),
		) );
	}

	/** A small helper button a field can carry (the Pro edition's "Write it for me"). Empty in the free edition. */
	public static function field_tool( $kind, $target ) {
		return (string) apply_filters( 'chatdozo_field_tool', '', $kind, $target );
	}

	/** Logo / banner picker: preview, Choose, Remove. $shape round|wide. */
	public static function picture( $name, $url, $label, $help, $shape ) {
		echo '<div class="cdz-f cdz-pic cdz-pic--' . esc_attr( $shape ) . ( $url ? ' has-img' : '' ) . '"><span>' . esc_html( $label ) . '</span>';
		echo '<input type="hidden" name="' . esc_attr( $name ) . '" value="' . esc_attr( $url ) . '">';
		echo '<div class="cdz-pic__row"><span class="cdz-pic__p" style="' . ( $url ? 'background-image:url(' . esc_url( $url ) . ')' : '' ) . '"></span>';
		echo '<span class="cdz-pic__b"><button type="button" class="cdz-chip cdz-pic__choose">' . esc_html__( 'Choose', 'chatdozo' ) . '</button> <button type="button" class="cdz-chip cdz-chip--quiet cdz-pic__clear">' . esc_html__( 'Remove', 'chatdozo' ) . '</button></span></div>';
		echo '<i class="cdz-help cdz-help--tight">' . esc_html( $help ) . '</i></div>';
	}

	/** One person's row: the tick, face, the name visitors see, the role line, Change face. */
	public static function person_row( $u, $isOp, $admin, $tick = true ) {
		$cur  = (string) get_user_meta( $u->ID, 'chatdozo_avatar', true );
		$role = Roles::label( $u );
		?>
		<div class="cdz-person <?php echo $admin ? 'is-admin' : ''; ?> <?php echo $isOp ? 'is-on' : ''; ?>" data-uid="<?php echo (int) $u->ID; ?>" data-name="<?php echo esc_attr( Util::op_name( $u->ID ) ); ?>" data-who="<?php echo esc_attr( $u->display_name . ( $role ? ' · ' . $role : '' ) ); ?>">
			<?php if ( $tick ) : ?><label class="cdz-person__tick"><input type="checkbox" name="operators[]" value="<?php echo (int) $u->ID; ?>" <?php checked( $isOp ); ?> <?php disabled( $admin ); ?>></label><?php endif; ?>
			<input type="hidden" name="op_avatar[<?php echo (int) $u->ID; ?>]" value="<?php echo esc_attr( $cur ); ?>">
			<span class="cdz-person__av"><img src="<?php echo esc_url( $cur ? $cur : Util::blank_face() ); ?>" alt=""></span>
			<span class="cdz-person__n" title="<?php echo esc_attr( $u->user_email ); ?>">
				<b class="cdz-person__who"><?php echo esc_html( $u->display_name ); ?><?php if ( $role ) : ?> <small><?php echo esc_html( $role ); ?></small><?php endif; ?></b>
				<label class="cdz-person__fld"><i><?php esc_html_e( 'Name visitors see', 'chatdozo' ); ?></i><input type="text" name="op_name[<?php echo (int) $u->ID; ?>]" value="<?php echo esc_attr( (string) get_user_meta( $u->ID, 'chatdozo_name', true ) ); ?>" placeholder="<?php echo esc_attr( $u->display_name ); ?>" maxlength="60"></label>
				<label class="cdz-person__fld"><i><?php esc_html_e( 'Role (optional)', 'chatdozo' ); ?></i><input type="text" class="cdz-person__role" name="op_title[<?php echo (int) $u->ID; ?>]" value="<?php echo esc_attr( (string) get_user_meta( $u->ID, 'chatdozo_title', true ) ); ?>" placeholder="<?php echo esc_attr( $admin ? __( 'e.g. Owner', 'chatdozo' ) : __( 'e.g. Sales', 'chatdozo' ) ); ?>" maxlength="40"></label>
			</span>
			<button type="button" class="cdz-chip cdz-face__btn"><?php esc_html_e( 'Change face', 'chatdozo' ); ?></button>
		</div>
		<?php
	}

	/** The operator's own photo on their WordPress profile. */
	public static function profile_field( $user ) {
		if ( ! Roles::can( $user->ID ) || ! current_user_can( 'edit_user', $user->ID ) ) { return; } // operators and admins only
		$cur = (string) get_user_meta( $user->ID, 'chatdozo_avatar', true );
		?>
		<h2>Chatdozo</h2>
		<table class="form-table" role="presentation"><tr>
			<th><?php esc_html_e( 'Your chat photo', 'chatdozo' ); ?></th>
			<td>
				<div class="cdz-person cdz-person--profile" data-uid="<?php echo (int) $user->ID; ?>">
					<input type="hidden" name="chatdozo_avatar" value="<?php echo esc_attr( $cur ); ?>">
					<span class="cdz-person__av"><img src="<?php echo esc_url( $cur ? $cur : Util::blank_face() ); ?>" alt=""></span>
					<span class="cdz-person__n">
						<label class="cdz-person__fld"><i><?php esc_html_e( 'Name visitors see', 'chatdozo' ); ?></i><input type="text" name="chatdozo_name" value="<?php echo esc_attr( (string) get_user_meta( $user->ID, 'chatdozo_name', true ) ); ?>" placeholder="<?php echo esc_attr( $user->display_name ); ?>" maxlength="60"></label>
						<label class="cdz-person__fld"><i><?php esc_html_e( 'Role (optional)', 'chatdozo' ); ?></i><input type="text" class="cdz-person__role" name="chatdozo_title" value="<?php echo esc_attr( (string) get_user_meta( $user->ID, 'chatdozo_title', true ) ); ?>" placeholder="<?php esc_attr_e( 'e.g. Sales', 'chatdozo' ); ?>" maxlength="40"></label>
					</span>
					<button type="button" class="cdz-chip cdz-face__btn"><?php esc_html_e( 'Change face', 'chatdozo' ); ?></button>
				</div>
				<p class="description"><?php esc_html_e( 'Type the name you want visitors to see (your first name, "Support", or the company), then pick a face or upload a photo.', 'chatdozo' ); ?></p>
			</td>
		</tr></table>
		<?php
		wp_nonce_field( 'chatdozo_profile', 'chatdozo_profile_nonce' );
	}

	public static function profile_save( $uid ) {
		if ( ! current_user_can( 'edit_user', $uid ) ) { return; }
		if ( ! isset( $_POST['chatdozo_profile_nonce'] ) || ! wp_verify_nonce( sanitize_key( wp_unslash( $_POST['chatdozo_profile_nonce'] ) ), 'chatdozo_profile' ) ) { return; }
		if ( ! isset( $_POST['chatdozo_avatar'] ) ) { return; }
		$url = esc_url_raw( wp_unslash( $_POST['chatdozo_avatar'] ) );
		if ( $url === '' ) { delete_user_meta( $uid, 'chatdozo_avatar' ); } else { update_user_meta( $uid, 'chatdozo_avatar', $url ); }
		$name = isset( $_POST['chatdozo_name'] ) ? mb_substr( trim( sanitize_text_field( wp_unslash( $_POST['chatdozo_name'] ) ) ), 0, 60 ) : '';
		if ( $name === '' ) { delete_user_meta( $uid, 'chatdozo_name' ); } else { update_user_meta( $uid, 'chatdozo_name', $name ); }
		$title = isset( $_POST['chatdozo_title'] ) ? mb_substr( trim( sanitize_text_field( wp_unslash( $_POST['chatdozo_title'] ) ) ), 0, 40 ) : '';
		if ( $title === '' ) { delete_user_meta( $uid, 'chatdozo_title' ); } else { update_user_meta( $uid, 'chatdozo_title', $title ); }
	}

	/**
	 * Answering now: the one loud place that says who answers a visitor this minute, with the switches that change it.
	 * Everything here saves itself the moment it is clicked; it is outside the settings form on purpose.
	 */
	public static function duty_strip( array $o ) {
		$sit = Store::situation();
		?>
		<section class="cdz-duty is-<?php echo esc_attr( $sit['kind'] ); ?>" id="cdz-duty">
			<div class="cdz-duty__h">
				<span class="cdz-duty__k"><?php esc_html_e( 'Answering now', 'chatdozo' ); ?></span>
				<p class="cdz-duty__line"><?php echo esc_html( $sit['line'] ); ?></p>
			</div>
			<div class="cdz-duty__cols">
				<div class="cdz-duty__box cdz-duty__box--live">
					<h3><i></i><?php esc_html_e( 'Live help', 'chatdozo' ); ?></h3>
					<p><?php esc_html_e( 'Switch people on and off duty. Someone on duty is "there" while they are anywhere in WordPress (the admin bar pings them); otherwise a chat waits for them by email. A switch here changes the admin bar and the inbox at once, and the other way round.', 'chatdozo' ); ?></p>
					<div class="cdz-duty__people">
						<?php foreach ( Store::duty() as $d ) : ?>
						<label class="cdz-duty__p <?php echo $d['duty'] ? 'is-on' : ''; ?> <?php echo $d['present'] || $d['phone'] ? 'is-here' : ''; ?>" data-uid="<?php echo (int) $d['id']; ?>">
							<input type="checkbox" <?php checked( $d['duty'] ); ?>>
							<span class="cdz-duty__sw"></span>
							<span><b><?php echo esc_html( $d['name'] ); ?><?php if ( $d['account'] ) : ?> <i><?php /* translators: %s: the WordPress display name behind the persona */ echo esc_html( sprintf( __( '(%s\'s login)', 'chatdozo' ), $d['account'] ) ); ?></i><?php endif; ?></b><small><?php echo $d['duty'] ? esc_html__( 'on duty', 'chatdozo' ) : esc_html__( 'off duty', 'chatdozo' ); ?> · <?php echo $d['present'] ? esc_html__( 'in WordPress now', 'chatdozo' ) : ( $d['phone'] ? esc_html__( 'phone pings', 'chatdozo' ) : esc_html__( 'not in WordPress', 'chatdozo' ) ); ?></small></span>
						</label>
						<?php endforeach; ?>
					</div>
				</div>
				<?php do_action( 'chatdozo_duty_boxes', $o ); ?>
			</div>
			<p class="cdz-duty__msg" aria-live="polite"></p>
		</section>
		<?php
	}

	/**
	 * Who greets visitors: big face tiles, one chosen. The logo and everyone who can answer; the Pro edition adds its Assistant.
	 * This is what fronts the welcome line, the greeting card and the first bubble, so it is loud on purpose.
	 */
	public static function greeter_tiles( array $o, array $people ) {
		$g    = (int) $o['greeter'];
		$logo = (string) $o['logo_url'];
		?>
		<div class="cdz-greet" id="cdz-greet">
			<div class="cdz-greet__h"><b><?php esc_html_e( 'Who greets visitors', 'chatdozo' ); ?></b><span><?php esc_html_e( 'This face and name front the welcome line, the greeting card and the first bubble of every chat. Tap one, then Save settings.', 'chatdozo' ); ?></span></div>
			<div class="cdz-greet__tiles">
				<label class="cdz-greet__t <?php echo $g === 0 ? 'is-on' : ''; ?>"><input type="radio" name="greeter" value="0" <?php checked( $g, 0 ); ?>>
					<span class="cdz-greet__face cdz-greet__face--logo"><?php if ( $logo ) : ?><img src="<?php echo esc_url( $logo ); ?>" alt=""><?php else : ?><b><?php echo esc_html( mb_substr( (string) $o['business'], 0, 1 ) ); ?></b><?php endif; ?></span>
					<b><?php esc_html_e( 'The logo', 'chatdozo' ); ?></b><small><?php echo esc_html( $o['business'] ); ?></small></label>
				<?php do_action( 'chatdozo_greeter_tiles', $o, $g ); ?>
				<?php foreach ( $people as $u ) : $id = (int) $u->ID; $title = (string) get_user_meta( $id, 'chatdozo_title', true ); $face = Util::avatar( $id, 96 ); ?>
				<label class="cdz-greet__t <?php echo $g === $id ? 'is-on' : ''; ?>"><input type="radio" name="greeter" value="<?php echo (int) $id; ?>" <?php checked( $g, $id ); ?>>
					<span class="cdz-greet__face"><img src="<?php echo esc_url( $face ? $face : Util::blank_face() ); ?>" alt=""></span>
					<b><?php echo esc_html( Util::op_name( $id ) ); ?></b><small><?php echo esc_html( $title !== '' ? $title : $u->display_name ); ?></small></label>
				<?php endforeach; ?>
			</div>
		</div>
		<?php
	}

	/** The finder under the people list: role pills with real counts, then a search; results arrive from the REST route. */
	public static function finder() {
		$roles = Roles::role_counts();
		?>
		<div class="cdz-find" data-mode="check">
			<p class="cdz-find__t"><?php esc_html_e( 'Add people', 'chatdozo' ); ?></p>
			<div class="cdz-find__roles">
				<?php foreach ( $roles as $slug => $r ) : ?>
				<button type="button" class="cdz-chip cdz-find__role" data-role="<?php echo esc_attr( $slug ); ?>"><?php echo esc_html( $r['label'] ); ?> <em><?php echo esc_html( number_format_i18n( $r['count'] ) ); ?></em></button>
				<?php endforeach; ?>
			</div>
			<label class="cdz-f cdz-find__q"><span><?php esc_html_e( 'Or find by name or email', 'chatdozo' ); ?></span><input type="search" placeholder="<?php esc_attr_e( 'Start typing…', 'chatdozo' ); ?>" autocomplete="off"></label>
			<p class="cdz-help cdz-find__msg"></p>
			<div class="cdz-people cdz-find__out"></div>
		</div>
		<?php
	}

	/** Who answers: the whole team, each with a name and a face. */
	public static function team_card( array $o, array $users ) {
		$ops = array_map( 'intval', (array) $o['operators'] );
		?>
		<section class="cdz-card" id="cdz-who">
			<h2><?php self::the_icon( 'people', 'cdz-i--green' ); ?><?php esc_html_e( 'Who answers', 'chatdozo' ); ?></h2>
			<p class="cdz-help"><?php esc_html_e( 'Administrators always can. To add anyone else, pick their role or search for them below and tick them; they get the Chatdozo operator capability and nothing more. Type the name visitors should see (a first name, "Support", or the company) and give each person a face: pick one of the sixteen or upload a photo.', 'chatdozo' ); ?></p>
			<p class="cdz-find__t"><?php esc_html_e( 'The team: everyone who can answer', 'chatdozo' ); ?></p>
			<div class="cdz-people cdz-people--now" data-empty="<?php esc_attr_e( 'Nobody yet. Pick a role below.', 'chatdozo' ); ?>">
		<?php foreach ( $users as $u ) : $admin = in_array( 'administrator', (array) $u->roles, true ); self::person_row( $u, $admin || in_array( (int) $u->ID, $ops, true ), $admin ); endforeach; ?>
			</div>
			<?php self::finder(); ?>
			<?php do_action( 'chatdozo_team_tools', $o ); ?>
			<?php self::greeter_tiles( $o, array_values( array_filter( $users, function ( $u ) use ( $ops ) { return in_array( 'administrator', (array) $u->roles, true ) || in_array( (int) $u->ID, $ops, true ); } ) ) ); ?>
			<label class="cdz-f"><span><?php esc_html_e( 'Email new chats to (when nobody is online)', 'chatdozo' ); ?></span><input type="email" name="notify_email" value="<?php echo esc_attr( $o['notify_email'] ); ?>"></label>
			<label class="cdz-switch"><input type="checkbox" name="sound" value="1" <?php checked( $o['sound'] ); ?>><span></span><b><?php esc_html_e( 'Play a soft sound when a visitor writes', 'chatdozo' ); ?></b><i><?php esc_html_e( 'In the inbox and anywhere else in wp-admin.', 'chatdozo' ); ?></i></label>
		</section>
		<?php
	}

	/** Business hours. */
	public static function hours_card( array $o ) {
		$days = array( 'mon' => __( 'Monday', 'chatdozo' ), 'tue' => __( 'Tuesday', 'chatdozo' ), 'wed' => __( 'Wednesday', 'chatdozo' ), 'thu' => __( 'Thursday', 'chatdozo' ), 'fri' => __( 'Friday', 'chatdozo' ), 'sat' => __( 'Saturday', 'chatdozo' ), 'sun' => __( 'Sunday', 'chatdozo' ) );
		?>
		<section class="cdz-card">
			<h2><?php self::the_icon( 'clock', 'cdz-i--amber' ); ?><?php esc_html_e( 'Business hours', 'chatdozo' ); ?></h2>
			<label class="cdz-switch"><input type="checkbox" name="hours_on" value="1" <?php checked( $o['hours_on'] ); ?>><span></span><b><?php esc_html_e( 'Tell visitors when you are closed', 'chatdozo' ); ?></b><i><?php /* translators: %s: the site's timezone name */ echo esc_html( sprintf( __( 'Site timezone: %s. Outside these hours the widget shows the closed line below, unless someone is in the inbox anyway.', 'chatdozo' ), wp_timezone_string() ) ); ?></i></label>
			<div class="cdz-hours">
		<?php foreach ( $days as $k => $label ) : $h = $o['hours'][ $k ]; ?>
		<div class="cdz-hours__r">
			<label><input type="checkbox" name="hours[<?php echo esc_attr( $k ); ?>][on]" value="1" <?php checked( $h['on'] ); ?>><?php echo esc_html( $label ); ?></label>
			<input type="time" name="hours[<?php echo esc_attr( $k ); ?>][from]" value="<?php echo esc_attr( $h['from'] ); ?>">
			<span>–</span>
			<input type="time" name="hours[<?php echo esc_attr( $k ); ?>][to]" value="<?php echo esc_attr( $h['to'] ); ?>">
		</div>
		<?php endforeach; ?>
			</div>
			<label class="cdz-f"><span><?php esc_html_e( 'Closed line ({time} becomes the next opening time)', 'chatdozo' ); ?> <?php echo wp_kses( self::field_tool( 'closed', 'closed_line' ), self::tool_tags() ); ?></span><textarea name="closed_line" rows="2" maxlength="300"><?php echo esc_textarea( $o['closed_line'] ); ?></textarea></label>
		</section>
		<?php
	}

	/** Saved replies. */
	public static function canned_card( array $o ) {
		?>
		<section class="cdz-card">
			<h2><?php self::the_icon( 'bolt', 'cdz-i--violet' ); ?><?php esc_html_e( 'Saved replies', 'chatdozo' ); ?></h2>
			<p class="cdz-help"><?php esc_html_e( 'In the inbox, type / and pick one. {name} becomes the visitor\'s first name, {me} becomes yours.', 'chatdozo' ); ?></p>
			<div class="cdz-canned-l" id="cdz-canned">
		<?php foreach ( (array) $o['canned'] as $cn ) : ?>
		<div class="cdz-canned-r"><input type="text" name="canned_title[]" value="<?php echo esc_attr( $cn['title'] ); ?>" placeholder="<?php esc_attr_e( 'Short name', 'chatdozo' ); ?>" maxlength="40"><textarea name="canned_text[]" rows="2" placeholder="<?php esc_attr_e( 'The reply', 'chatdozo' ); ?>"><?php echo esc_textarea( $cn['text'] ); ?></textarea><button type="button" class="cdz-x" aria-label="<?php esc_attr_e( 'Remove', 'chatdozo' ); ?>">×</button></div>
		<?php endforeach; ?>
			</div>
			<p class="cdz-row-btns"><button type="button" class="cdz-chip" id="cdz-canned-add">+ <?php esc_html_e( 'Add a saved reply', 'chatdozo' ); ?></button> <?php do_action( 'chatdozo_canned_tools', $o ); ?></p>
		</section>
		<?php
	}

	/** After a chat: ratings and transcripts. */
	public static function after_card( array $o ) {
		?>
		<section class="cdz-card">
			<h2><?php self::the_icon( 'bell', 'cdz-i--teal' ); ?><?php esc_html_e( 'After a chat', 'chatdozo' ); ?></h2>
			<label class="cdz-switch"><input type="checkbox" name="ask_rating" value="1" <?php checked( $o['ask_rating'] ); ?>><span></span><b><?php esc_html_e( 'Ask visitors to rate the chat when it is closed', 'chatdozo' ); ?></b><i><?php esc_html_e( 'Good or not good, with an optional line. Shows in the inbox.', 'chatdozo' ); ?></i></label>
			<label class="cdz-switch"><input type="checkbox" name="auto_transcript" value="1" <?php checked( $o['auto_transcript'] ); ?>><span></span><b><?php esc_html_e( 'Email visitors a copy of the chat when it is closed', 'chatdozo' ); ?></b><i><?php esc_html_e( 'Visitors can also ask for one themselves.', 'chatdozo' ); ?></i></label>
		</section>
		<?php
	}

	/** The wallpaper tiles for the chat window or the inbox. */
	public static function wallpapers( $name, $cur, $url, $colour, $label ) {
		echo '<div class="cdz-f"><span>' . esc_html( $label ) . '</span><div class="cdz-walls" data-name="' . esc_attr( $name ) . '">';
		foreach ( Util::wallpaper_keys() as $k => $lab ) {
			$bg = $k === 'custom' ? ( $url ? 'url(' . esc_url( $url ) . ')' : '' ) : Util::wallpaper( $k, '', $colour );
			echo '<label class="cdz-wall' . ( $k === 'custom' ? ' cdz-wall--custom' : '' ) . '"><input type="radio" name="' . esc_attr( $name ) . '" value="' . esc_attr( $k ) . '" ' . checked( $cur, $k, false ) . '><span class="cdz-wall__p" style="background-image:' . esc_attr( $bg ) . ';background-size:' . ( $k === 'custom' ? 'cover' : 'auto' ) . '"></span><b>' . esc_html( $lab ) . '</b></label>';
		}
		echo '</div>';
		echo '<div class="cdz-wall__pick"><input type="hidden" name="' . esc_attr( $name ) . '_url" value="' . esc_attr( $url ) . '"><button type="button" class="cdz-chip cdz-wall__btn">' . esc_html__( 'Choose an image from the Media library', 'chatdozo' ) . '</button> <span class="cdz-help cdz-help--tight">' . esc_html__( 'Light, low-contrast images work best behind text.', 'chatdozo' ) . '</span></div>';
		do_action( 'chatdozo_after_wallpapers', $name ); // the Pro edition's AI texture maker
		echo '</div>';
	}

	/** A Pro card while the Pro edition is here; nothing otherwise. */
	public static function card( $key, array $o ) {
		if ( has_action( 'chatdozo_card_' . $key ) ) { do_action( 'chatdozo_card_' . $key, $o ); }
	}

	/**
	 * The one place the free edition mentions Pro: a card at the foot of Settings saying what the separate plugin adds,
	 * with a button to chatdozo.com. "Not now" keeps it away for 30 days. Never shown while Pro is installed and on.
	 */
	public static function pro_card() {
		if ( has_action( 'chatdozo_card_ai' ) || ! Licence::fs() ) { return; }
		if ( (int) get_user_meta( get_current_user_id(), 'chatdozo_pro_seen', true ) > time() ) { return; }
		?>
		<section class="cdz-card cdz-card--trial">
			<div class="cdz-trialc">
				<div>
					<h2><?php esc_html_e( 'Chatdozo Pro, a separate plugin', 'chatdozo' ); ?></h2>
					<p><?php esc_html_e( 'An AI receptionist that answers from your own website day and night and hands over to a person when it matters; a live globe of who is on your site with a Say hello button and automatic messages; Reports and a Monday email; the inbox as an app on your phone with a ping when a visitor writes. It installs beside this plugin and uses everything you have set up here.', 'chatdozo' ); ?></p>
				</div>
				<div class="cdz-trialc__act">
					<a class="cdz-btn cdz-btn--primary cdz-btn--big" href="<?php echo esc_url( Licence::pro_url() ); ?>"><?php echo esc_html( Licence::pro_label() ); ?></a>
					<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>"><?php wp_nonce_field( 'chatdozo_pro_seen' ); ?><input type="hidden" name="action" value="chatdozo_pro_seen"><button type="submit" class="cdz-chip cdz-chip--quiet"><?php esc_html_e( 'Not now', 'chatdozo' ); ?></button></form>
				</div>
			</div>
		</section>
		<?php
	}

	public static function settings() {
		$o      = Options::all();
		$users  = Roles::answering( $o ); // only the people who answer; everyone else arrives through the finder
		$saved  = isset( $_GET['saved'] ); // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- only shows the "Saved" line after the redirect
		$banned = Store::banned_list();
		$has_ai = has_action( 'chatdozo_card_ai' );
		?>
		<div class="wrap cdz-wrap cdz-settings">
			<div class="cdz-set__head">
				<div>
					<h1 class="cdz-set__title">Chatdozo</h1>
					<div class="cdz-set__sub"><?php esc_html_e( 'Settings', 'chatdozo' ); ?> · v<?php echo esc_html( CHATDOZO_VERSION ); ?><?php if ( Licence::fs() ) : $plan = Licence::plan_line(); ?> · <a class="cdz-set__plan <?php echo esc_attr( $plan['class'] ); ?>" href="<?php echo esc_url( $plan['url'] ); ?>"><?php echo esc_html( $plan['text'] ); ?></a><?php endif; ?></div>
				</div>
				<a class="cdz-btn cdz-btn--line" href="<?php echo esc_url( admin_url( 'admin.php?page=chatdozo' ) ); ?>"><?php esc_html_e( 'Open the inbox', 'chatdozo' ); ?></a>
			</div>
			<?php if ( $saved ) : ?><div class="cdz-flash"><?php esc_html_e( 'Saved. The widget updates on the next page load.', 'chatdozo' ); ?></div><?php endif; ?>

			<?php self::duty_strip( $o ); ?>

			<nav class="cdz-set__nav" aria-label="<?php esc_attr_e( 'Sections', 'chatdozo' ); ?>">
				<a class="cdz-jump cdz-jump--sky" href="#cdz-brand"><?php self::the_icon( 'chat' ); ?><?php esc_html_e( 'Your brand', 'chatdozo' ); ?></a>
				<a class="cdz-jump cdz-jump--green" href="#cdz-people"><?php self::the_icon( 'people' ); ?><?php esc_html_e( 'Live support', 'chatdozo' ); ?></a>
				<?php if ( $has_ai ) : ?><a class="cdz-jump cdz-jump--violet" href="#cdz-ai"><?php self::the_icon( 'spark' ); ?><?php esc_html_e( 'AI support', 'chatdozo' ); ?></a><?php endif; ?>
				<a class="cdz-jump cdz-jump--coral" href="#cdz-house"><?php self::the_icon( 'shield' ); ?><?php esc_html_e( 'Housekeeping', 'chatdozo' ); ?></a>
			</nav>

			<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" class="cdz-form" id="cdz-form">
				<?php wp_nonce_field( 'chatdozo_settings' ); ?>
				<input type="hidden" name="action" value="chatdozo_save_settings">

				<div class="cdz-band cdz-band--sky" id="cdz-brand">
					<div class="cdz-band__h"><i><?php self::the_icon( 'chat' ); ?></i><div><h2><?php esc_html_e( 'Your brand', 'chatdozo' ); ?></h2><p><?php esc_html_e( 'What visitors see: your name, colour, logo, button and every line of wording.', 'chatdozo' ); ?></p></div></div>
					<div class="cdz-band__cols">
						<div class="cdz-band__col">
				<section class="cdz-card">
					<h2><?php self::the_icon( 'chat', 'cdz-i--sky' ); ?><?php esc_html_e( 'Look', 'chatdozo' ); ?></h2>
					<div class="cdz-row2">
						<label class="cdz-f"><span><?php esc_html_e( 'Business name', 'chatdozo' ); ?></span><input type="text" name="business" value="<?php echo esc_attr( $o['business'] ); ?>" maxlength="80"></label>
						<label class="cdz-f cdz-f--colour"><span><?php esc_html_e( 'Brand colour', 'chatdozo' ); ?></span><span class="cdz-colour"><input type="color" class="cdz-colour__pick" value="<?php echo esc_attr( $o['colour'] ); ?>" aria-label="<?php esc_attr_e( 'Pick a colour', 'chatdozo' ); ?>"><input type="text" name="colour" class="cdz-colour__hex" value="<?php echo esc_attr( $o['colour'] ); ?>" maxlength="7" spellcheck="false" autocomplete="off" placeholder="#E8552B" aria-label="<?php esc_attr_e( 'Hex colour code', 'chatdozo' ); ?>"></span></label>
					</div>
					<?php $tm = $o['colour_text'] === '' ? 'auto' : ( strtoupper( $o['colour_text'] ) === '#FFFFFF' ? 'white' : ( strtoupper( $o['colour_text'] ) === '#0F1E3A' ? 'dark' : 'custom' ) ); ?>
					<div class="cdz-f"><span><?php esc_html_e( 'Text on your colour', 'chatdozo' ); ?></span>
						<div class="cdz-seg cdz-seg--text">
							<label><input type="radio" name="text_mode" value="auto" <?php checked( $tm, 'auto' ); ?>><span><?php esc_html_e( 'Auto', 'chatdozo' ); ?></span></label>
							<label><input type="radio" name="text_mode" value="white" <?php checked( $tm, 'white' ); ?>><span><?php esc_html_e( 'White', 'chatdozo' ); ?></span></label>
							<label><input type="radio" name="text_mode" value="dark" <?php checked( $tm, 'dark' ); ?>><span><?php esc_html_e( 'Dark', 'chatdozo' ); ?></span></label>
							<label><input type="radio" name="text_mode" value="custom" <?php checked( $tm, 'custom' ); ?>><span><?php esc_html_e( 'Custom', 'chatdozo' ); ?></span></label>
							<span class="cdz-colour cdz-colour--text"><input type="color" class="cdz-colour__pick" value="<?php echo esc_attr( $tm === 'custom' ? $o['colour_text'] : '#FFFFFF' ); ?>" aria-label="<?php esc_attr_e( 'Pick a text colour', 'chatdozo' ); ?>"><input type="text" name="colour_text" class="cdz-colour__hex" value="<?php echo esc_attr( $tm === 'custom' ? $o['colour_text'] : '' ); ?>" maxlength="7" spellcheck="false" autocomplete="off" placeholder="#FFFFFF" aria-label="<?php esc_attr_e( 'Hex colour code', 'chatdozo' ); ?>"></span>
						</div>
						<i class="cdz-help"><?php esc_html_e( 'The writing on the header, the launcher and the visitor’s own bubbles. Auto picks white or dark for the colour above; set it by hand if your colour sits in between.', 'chatdozo' ); ?></i>
					</div>
					<div class="cdz-row2">
						<?php self::picture( 'logo_url', $o['logo_url'], __( 'Logo', 'chatdozo' ), __( 'Square works best. Shown on the chat button, in the header and beside your welcome line.', 'chatdozo' ), 'round' ); ?>
						<?php self::picture( 'banner_url', $o['banner_url'], __( 'Header picture (optional)', 'chatdozo' ), __( 'A wide photo behind the header, darkened so the name stays readable.', 'chatdozo' ), 'wide' ); ?>
					</div>
					<div class="cdz-f"><span><?php esc_html_e( 'Font', 'chatdozo' ); ?></span>
						<div class="cdz-seg">
							<label><input type="radio" name="font" value="manrope" <?php checked( $o['font'], 'manrope' ); ?>><span><?php esc_html_e( 'Manrope (modern, included)', 'chatdozo' ); ?></span></label>
							<label><input type="radio" name="font" value="site" <?php checked( $o['font'], 'site' ); ?>><span><?php esc_html_e( "Use the site's font", 'chatdozo' ); ?></span></label>
						</div>
					</div>
					<?php self::wallpapers( 'widget_bg', $o['widget_bg'], $o['widget_bg_url'], $o['colour'], __( 'Chat window texture', 'chatdozo' ) ); ?>
					<?php self::wallpapers( 'inbox_bg', $o['inbox_bg'], $o['inbox_bg_url'], '#0F1E3A', __( 'Conversation wallpaper in the inbox', 'chatdozo' ) ); ?>
				</section>
				<section class="cdz-card">
					<h2><?php self::the_icon( 'form', 'cdz-i--sky' ); ?><?php esc_html_e( 'Before the first message', 'chatdozo' ); ?></h2>
					<div class="cdz-f"><span><?php esc_html_e( 'Name and email', 'chatdozo' ); ?></span>
						<div class="cdz-seg">
							<label><input type="radio" name="prechat" value="required" <?php checked( $o['prechat'], 'required' ); ?>><span><?php esc_html_e( 'Required', 'chatdozo' ); ?></span></label>
							<label><input type="radio" name="prechat" value="optional" <?php checked( $o['prechat'], 'optional' ); ?>><span><?php esc_html_e( 'Asked, but optional', 'chatdozo' ); ?></span></label>
							<label><input type="radio" name="prechat" value="off" <?php checked( $o['prechat'], 'off' ); ?>><span><?php esc_html_e( 'Not asked', 'chatdozo' ); ?></span></label>
						</div>
					</div>
					<p class="cdz-help"><?php esc_html_e( 'Required means every chat comes with a name and an email you can reply to. Visitors who have chatted before are not asked again.', 'chatdozo' ); ?></p>
					<div class="cdz-row2">
						<label class="cdz-f"><span><?php esc_html_e( 'Privacy line under the chat (optional)', 'chatdozo' ); ?></span><input type="text" name="privacy_text" value="<?php echo esc_attr( $o['privacy_text'] ); ?>" maxlength="160" placeholder="<?php esc_attr_e( 'We keep your messages private. Privacy policy', 'chatdozo' ); ?>"></label>
						<label class="cdz-f"><span><?php esc_html_e( 'Link it to', 'chatdozo' ); ?></span><input type="url" name="privacy_url" value="<?php echo esc_attr( $o['privacy_url'] ); ?>" placeholder="<?php echo esc_attr( home_url( '/privacy-policy/' ) ); ?>"></label>
					</div>
				</section>
						</div>
						<div class="cdz-band__col">
				<section class="cdz-card">
					<h2><?php self::the_icon( 'chat', 'cdz-i--orange' ); ?><?php esc_html_e( 'The chat button', 'chatdozo' ); ?></h2>
					<label class="cdz-switch"><input type="checkbox" name="enabled" value="1" <?php checked( $o['enabled'] ); ?>><span></span><b><?php esc_html_e( 'Show the chat on the site', 'chatdozo' ); ?></b></label>
					<div class="cdz-row2">
						<div class="cdz-f"><span><?php esc_html_e( 'Corner', 'chatdozo' ); ?></span>
							<div class="cdz-seg">
								<label><input type="radio" name="position" value="right" <?php checked( $o['position'], 'right' ); ?>><span><?php esc_html_e( 'Bottom right', 'chatdozo' ); ?></span></label>
								<label><input type="radio" name="position" value="left" <?php checked( $o['position'], 'left' ); ?>><span><?php esc_html_e( 'Bottom left', 'chatdozo' ); ?></span></label>
							</div>
						</div>
						<label class="cdz-f"><span><?php esc_html_e( 'Text on the button (optional)', 'chatdozo' ); ?> <?php echo wp_kses( self::field_tool( 'launcher', 'launcher_text' ), self::tool_tags() ); ?></span><input type="text" name="launcher_text" value="<?php echo esc_attr( $o['launcher_text'] ); ?>" maxlength="30" placeholder="<?php esc_attr_e( 'Chat with us', 'chatdozo' ); ?>"></label>
					</div>
					<label class="cdz-f"><span><?php esc_html_e( 'Hide the chat on these pages (one path per line, e.g. /checkout/)', 'chatdozo' ); ?></span><textarea name="hide_paths" rows="2"><?php echo esc_textarea( $o['hide_paths'] ); ?></textarea></label>
					<div class="cdz-row2">
						<label class="cdz-f"><span><?php esc_html_e( 'Greeting card pops up after (seconds, 0 = never)', 'chatdozo' ); ?></span><input type="number" name="tease_delay" min="0" max="120" value="<?php echo (int) $o['tease_delay']; ?>"></label>
						<label class="cdz-f"><span><?php esc_html_e( 'Distance from the screen edge (px)', 'chatdozo' ); ?></span><input type="number" name="offset" min="0" max="120" value="<?php echo (int) $o['offset']; ?>"></label>
					</div>
					<label class="cdz-switch"><input type="checkbox" name="hide_mobile" value="1" <?php checked( $o['hide_mobile'] ); ?>><span></span><b><?php esc_html_e( 'Hide the chat on phones', 'chatdozo' ); ?></b><i><?php esc_html_e( 'Some sites prefer a clean mobile page. Visitors on phones then see no chat at all.', 'chatdozo' ); ?></i></label>
					<p class="cdz-help"><?php esc_html_e( 'Logged-in members of your site skip the name and email form: Chatdozo already knows them.', 'chatdozo' ); ?></p>
					<label class="cdz-switch"><input type="checkbox" name="files" value="1" <?php checked( $o['files'] ); ?>><span></span><b><?php esc_html_e( 'Visitors can send photos and PDFs', 'chatdozo' ); ?></b><i><?php esc_html_e( 'Up to 8 MB, stored in your own uploads folder.', 'chatdozo' ); ?></i></label>
					<label class="cdz-switch"><input type="checkbox" name="visitor_sound" value="1" <?php checked( $o['visitor_sound'] ); ?>><span></span><b><?php esc_html_e( 'Soft chime for visitors when you reply', 'chatdozo' ); ?></b></label>
				</section>
				<section class="cdz-card">
					<h2><?php self::the_icon( 'chat', 'cdz-i--amber' ); ?><?php esc_html_e( 'Wording', 'chatdozo' ); ?></h2>
					<p class="cdz-help"><?php esc_html_e( 'Every line a visitor reads, in your words or your language. Leave a box as it is to keep the standard line.', 'chatdozo' ); ?></p>
					<label class="cdz-f"><span><?php esc_html_e( 'First line visitors see', 'chatdozo' ); ?> <?php echo wp_kses( self::field_tool( 'welcome', 'welcome' ), self::tool_tags() ); ?></span><textarea name="welcome" rows="2" maxlength="300"><?php echo esc_textarea( $o['welcome'] ); ?></textarea></label>
					<label class="cdz-f"><span><?php esc_html_e( 'Line shown when nobody is online', 'chatdozo' ); ?> <?php echo wp_kses( self::field_tool( 'offline', 'offline' ), self::tool_tags() ); ?></span><textarea name="offline" rows="2" maxlength="300"><?php echo esc_textarea( $o['offline'] ); ?></textarea></label>
					<?php do_action( 'chatdozo_wording_fields', $o ); ?>
					<div class="cdz-row2 cdz-words">
						<?php $words = (array) $o['words']; foreach ( Options::words() as $k => $w ) : ?>
						<label class="cdz-f"><span><?php echo esc_html( $w[1] ); ?></span><input type="text" name="words[<?php echo esc_attr( $k ); ?>]" value="<?php echo esc_attr( isset( $words[ $k ] ) ? $words[ $k ] : $w[0] ); ?>" maxlength="160"></label>
						<?php endforeach; ?>
					</div>
				</section>
						</div>
					</div>
				</div>

				<div class="cdz-band cdz-band--green" id="cdz-people">
					<div class="cdz-band__h"><i><?php self::the_icon( 'people' ); ?></i><div><h2><?php esc_html_e( 'Live support', 'chatdozo' ); ?></h2><p><?php esc_html_e( 'The people who answer: who they are, when they are in, their saved replies.', 'chatdozo' ); ?></p></div></div>
					<?php self::team_card( $o, $users ); ?>
					<div class="cdz-band__cols">
						<div class="cdz-band__col">
							<?php self::hours_card( $o ); ?>
							<?php self::canned_card( $o ); ?>
						</div>
						<div class="cdz-band__col">
							<?php self::card( 'phone', $o ); ?>
							<?php self::card( 'here', $o ); ?>
							<?php self::after_card( $o ); ?>
				<section class="cdz-card cdz-card--status">
					<h2><?php self::the_icon( 'chat', 'cdz-i--green' ); ?><?php esc_html_e( 'Right now', 'chatdozo' ); ?></h2>
					<div class="cdz-stat"><b><?php echo $o['enabled'] ? esc_html__( 'Widget is live', 'chatdozo' ) : esc_html__( 'Widget is off', 'chatdozo' ); ?></b><span class="cdz-pill <?php echo $o['enabled'] ? 'is-on' : 'is-off'; ?>"></span></div>
					<p class="cdz-help"><?php esc_html_e( 'Who answers this minute is set in Answering now at the top of this page.', 'chatdozo' ); ?></p>
					<p class="cdz-help"><?php esc_html_e( 'Operators do not see the widget on their own site, so open a private browser window to see what visitors get.', 'chatdozo' ); ?></p>
					<a class="cdz-btn cdz-btn--line" href="<?php echo esc_url( home_url( '/' ) ); ?>" target="_blank" rel="noopener"><?php esc_html_e( 'Open the site', 'chatdozo' ); ?></a>
				</section>
						</div>
					</div>
				</div>

				<?php if ( $has_ai ) : ?>
				<div class="cdz-band cdz-band--violet" id="cdz-ai">
					<div class="cdz-band__h"><i><?php self::the_icon( 'spark' ); ?></i><div><h2><?php esc_html_e( 'AI support', 'chatdozo' ); ?></h2><p><?php esc_html_e( 'The assistant that answers when nobody is in: what it knows, how it behaves, and what it runs on.', 'chatdozo' ); ?></p></div></div>
					<?php self::card( 'ai', $o ); ?>
					<?php self::card( 'aistudio', $o ); ?>
				</div>
				<?php endif; ?>

				<div class="cdz-band cdz-band--coral" id="cdz-house">
					<div class="cdz-band__h"><i><?php self::the_icon( 'shield' ); ?></i><div><h2><?php esc_html_e( 'Housekeeping', 'chatdozo' ); ?></h2><p><?php esc_html_e( 'How long chats are kept, and who is blocked.', 'chatdozo' ); ?></p></div></div>
					<div class="cdz-band__cols">
						<div class="cdz-band__col">
				<section class="cdz-card">
					<h2><?php self::the_icon( 'shield', 'cdz-i--coral' ); ?><?php esc_html_e( 'Privacy and retention', 'chatdozo' ); ?></h2>
					<label class="cdz-f"><span><?php esc_html_e( 'Delete closed chats after this many days (0 keeps everything)', 'chatdozo' ); ?></span><input type="number" name="retention_days" min="0" max="3650" value="<?php echo (int) $o['retention_days']; ?>" class="cdz-f__short"></label>
					<p class="cdz-help"><?php esc_html_e( 'Any single conversation can be deleted from the inbox. Everything stays in your own database and uploads folder; nothing is sent to Chatdozo.', 'chatdozo' ); ?></p>
				</section>
						</div>
						<div class="cdz-band__col">
				<section class="cdz-card">
					<h2><?php self::the_icon( 'ban', 'cdz-i--coral' ); ?><?php esc_html_e( 'Blocked visitors', 'chatdozo' ); ?></h2>
					<?php if ( ! $banned ) : ?><p class="cdz-help"><?php esc_html_e( 'Nobody. Block from a visitor card in the inbox.', 'chatdozo' ); ?></p>
					<?php else : ?><div class="cdz-banned"><?php foreach ( $banned as $hash => $b ) : ?>
						<div class="cdz-banned__r"><span><?php echo esc_html( ( $b['name'] ? $b['name'] : __( 'Visitor', 'chatdozo' ) ) . ( $b['ip'] ? ' · ' . $b['ip'] : '' ) ); ?></span><a class="cdz-chip" href="<?php echo esc_url( wp_nonce_url( admin_url( 'admin-post.php?action=chatdozo_unban&hash=' . rawurlencode( $hash ) ), 'chatdozo_unban' ) ); ?>"><?php esc_html_e( 'Unblock', 'chatdozo' ); ?></a></div>
					<?php endforeach; ?></div><?php endif; ?>
				</section>
				<section class="cdz-card" id="cdz-notme">
					<h2><?php self::the_icon( 'people', 'cdz-i--coral' ); ?><?php esc_html_e( 'Not visitors: you and your team', 'chatdozo' ); ?></h2>
					<p class="cdz-help"><?php esc_html_e( 'Anyone signed in who can answer chats is never counted. For a browser that is not signed in (a second browser, a tool that loads your pages, the office PC), either list its address here or open this link in that browser once; it marks the browser as yours for a year and the chat never shows there.', 'chatdozo' ); ?></p>
					<?php $me = Util::ip(); ?>
					<label class="cdz-f"><span><?php esc_html_e( 'Addresses never counted (one per line; end a line with a dot to match a range, e.g. 203.0.113.)', 'chatdozo' ); ?></span><textarea name="ignore_ips" rows="3" placeholder="<?php echo esc_attr( $me ); ?>"><?php echo esc_textarea( $o['ignore_ips'] ); ?></textarea></label>
					<p class="cdz-row-btns"><?php if ( $me && ! Options::ignored_ip( $me ) ) : ?><button type="button" class="cdz-chip cdz-notme__add" data-ip="<?php echo esc_attr( $me ); ?>"><?php /* translators: %s: this computer's IP address */ echo esc_html( sprintf( __( 'Add my address now (%s)', 'chatdozo' ), $me ) ); ?></button><?php endif; ?>
						<button type="button" class="cdz-chip cdz-notme__copy" data-link="<?php echo esc_url( home_url( '/?chatdozo_me=1' ) ); ?>"><?php esc_html_e( 'Copy the "this browser is mine" link', 'chatdozo' ); ?></button><em class="cdz-notme__msg" aria-live="polite"></em></p>
					<p class="cdz-help"><?php esc_html_e( 'To undo on a browser, open the same link with =0 at the end.', 'chatdozo' ); ?></p>
				</section>
						</div>
					</div>
				</div>

				<div class="cdz-form__foot"><button type="submit" class="cdz-btn cdz-btn--primary"><?php esc_html_e( 'Save settings', 'chatdozo' ); ?></button></div>
			</form>
			<?php do_action( 'chatdozo_side_cards', $o ); ?>
			<?php self::pro_card(); ?>
		</div>
		<?php
		do_action( 'chatdozo_settings_footer', $o );
	}
}
