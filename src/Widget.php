<?php
namespace Chatdozo;

if ( ! defined( 'ABSPATH' ) ) { exit; }

/**
 * Puts the widget on the front end. One small script, one small stylesheet,
 * and no network call at all until a visitor opens the panel.
 */
class Widget {

	public static function init() {
		add_action( 'wp_enqueue_scripts', array( __CLASS__, 'assets' ) );
		add_action( 'wp_footer', array( __CLASS__, 'root' ), 1 );
	}

	public static function should_show() {
		if ( is_admin() || wp_doing_ajax() ) { return false; }
		if ( ! Options::get( 'enabled' ) ) { return false; }
		if ( is_user_logged_in() && Roles::can() ) { return false; } // operators do not chat with themselves
		if ( ! empty( $_COOKIE['chatdozo_me'] ) || Options::ignored_ip( Util::ip() ) ) { return false; } // "that's me": this browser or address is never a visitor
		if ( Options::get( 'hide_mobile' ) && wp_is_mobile() ) { return false; }
		$hide = trim( (string) Options::get( 'hide_paths' ) );
		if ( $hide !== '' ) {
			$path = (string) wp_parse_url( home_url( add_query_arg( array() ) ), PHP_URL_PATH );
			$path = '/' . trim( $path, '/' ) . '/';
			foreach ( preg_split( '/\r\n|\r|\n/', $hide ) as $line ) {
				$line = trim( $line );
				if ( $line === '' ) { continue; }
				$line = '/' . trim( $line, '/' ) . '/';
				if ( $line === '//' ) { if ( is_front_page() ) { return false; } continue; }
				if ( strpos( $path, $line ) === 0 ) { return false; }
			}
		}
		return apply_filters( 'chatdozo_show_widget', true );
	}

	public static function assets() {
		if ( ! self::should_show() ) { return; }
		// Manrope ships inside the plugin (assets/fonts, SIL OFL): no Google Fonts call, nothing for a privacy plugin or optimiser to block.
		wp_enqueue_style( 'chatdozo-widget', CHATDOZO_URL . 'assets/widget.css', array(), CHATDOZO_VERSION );
		wp_enqueue_script( 'chatdozo-widget', CHATDOZO_URL . 'assets/widget.js', array(), CHATDOZO_VERSION, true );
		Util::script_data( 'chatdozo-widget', 'CHATDOZO', array(
			'api'    => esc_url_raw( rest_url( 'chatdozo/v1/v/' ) ),
			'config' => Options::widget_config(),
			'known'  => self::known(),
			'i18n'   => array_merge( (array) apply_filters( 'chatdozo_widget_i18n', array(
				'open'        => __( 'Open chat', 'chatdozo' ),
				'close'       => __( 'Close chat', 'chatdozo' ),
				'online'      => __( 'Online now', 'chatdozo' ),
				'away'        => __( "We'll reply by email", 'chatdozo' ),
				'closedNow'   => __( 'Closed right now', 'chatdozo' ),
				'placeholder' => __( 'Write a message', 'chatdozo' ),
				'send'        => __( 'Send', 'chatdozo' ),
				'attach'      => __( 'Send a photo or file', 'chatdozo' ),
				'name'        => __( 'Your name', 'chatdozo' ),
				'email'       => __( 'Your email', 'chatdozo' ),
				'needBoth'    => __( 'Please add your name and email so we can reply.', 'chatdozo' ),
				'needEmail'   => __( 'Please add your email so we can reply.', 'chatdozo' ),
				'leave'       => __( "We'll reply by email if you leave the page.", 'chatdozo' ),
				'addEmail'    => __( 'Add your email so we can reply even if you leave.', 'chatdozo' ),
				'typing'      => __( 'typing…', 'chatdozo' ),
				'seen'        => __( 'Seen', 'chatdozo' ),
				'you'         => __( 'You', 'chatdozo' ),
				'closed'      => __( 'This chat was closed. Write again to start a new one.', 'chatdozo' ),
				'failed'      => __( "Couldn't send. Check your connection and try again.", 'chatdozo' ),
				'uploading'   => __( 'Sending…', 'chatdozo' ),
				'tooBig'      => __( 'Images and PDFs up to 8 MB.', 'chatdozo' ),
				'today'       => __( 'Today', 'chatdozo' ),
				'rateQ'       => __( 'How was this chat?', 'chatdozo' ),
				'rateUp'      => __( 'Good', 'chatdozo' ),
				'rateDown'    => __( 'Not good', 'chatdozo' ),
				'rateNote'    => __( 'Anything we should know? (optional)', 'chatdozo' ),
				'rateThanks'  => __( 'Thanks for letting us know.', 'chatdozo' ),
				'copy'        => __( 'Email me a copy of this chat', 'chatdozo' ),
				'copySent'    => __( 'Copy sent to your email.', 'chatdozo' ),
				'banned'      => __( 'Chat is not available for this connection.', 'chatdozo' ),
				'photo'       => __( 'Photo', 'chatdozo' ),
				'refresh'     => __( 'Refresh', 'chatdozo' ),
				'newChat'     => __( 'Start a new chat', 'chatdozo' ),
			) ), (array) Options::get( 'words' ) ),
		) );
	}

	/** A logged-in member's name and email, so they skip the form. */
	private static function known() {
		if ( ! is_user_logged_in() ) { return null; }
		$u = wp_get_current_user();
		return array( 'name' => $u->display_name, 'email' => $u->user_email );
	}

	public static function root() {
		if ( ! self::should_show() ) { return; }
		echo '<div id="cdz-root" data-pos="' . esc_attr( Options::get( 'position' ) ) . '" style="--cdz-edge:' . (int) Options::get( 'offset' ) . 'px"></div>';
	}
}
