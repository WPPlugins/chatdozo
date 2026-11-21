<?php

namespace Chatdozo;

if ( !defined( 'ABSPATH' ) ) {
    exit;
}
/**
 * Bootstraps everything. Nothing here depends on WP-Cron or on the site
 * being able to reach its own URL.
 *
 * The free edition boots unconditionally. The Pro edition boots inside the premium-only block,
 * which the build removes from the wordpress.org edition along with the Pro classes themselves.
 */
class Plugin {
    public static function boot() {
        add_action( 'init', array('Chatdozo\\Install', 'maybe_upgrade'), 1 );
        add_action( 'init', array(__CLASS__, 'mark_me') );
        Roles::ensure();
        Roles::init();
        Licence::init();
        add_action( 'rest_api_init', array(VisitorApi::class, 'routes') );
        add_action( 'rest_api_init', array(OperatorApi::class, 'routes') );
        if ( is_admin() ) {
            Admin::init();
        }
        Widget::init();
        Optimisers::init();
        AdminBar::init();
    }

    /**
     * /?chatdozo_me=1 marks this browser as the site owner's for a year, with no sign-in needed (the office PC,
     * a tool that loads the pages): the chat never shows there. =0 clears it.
     */
    public static function mark_me() {
        if ( !isset( $_GET['chatdozo_me'] ) ) {
            return;
        }
        // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- a public opt-out link; it sets one cookie for this browser and nothing else
        $on = sanitize_text_field( wp_unslash( (string) $_GET['chatdozo_me'] ) ) !== '0';
        // phpcs:ignore WordPress.Security.NonceVerification.Recommended
        setcookie(
            'chatdozo_me',
            ( $on ? '1' : '' ),
            ( $on ? time() + YEAR_IN_SECONDS : time() - 3600 ),
            ( COOKIEPATH ? COOKIEPATH : '/' ),
            COOKIE_DOMAIN,
            is_ssl(),
            true
        );
        wp_safe_redirect( home_url( '/' ) );
        exit;
    }

    /** Current UTC time in MySQL format. */
    public static function now() {
        return gmdate( 'Y-m-d H:i:s' );
    }

}
