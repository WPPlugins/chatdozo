<?php

/**
 * Plugin Name: Chatdozo
 * Plugin URI:  https://chatdozo.com/#features
 * Description: Live chat that lives on your own WordPress: the widget, the conversations and the inbox. Your logo, your colour, your whole team answering, with notes, tags, saved replies, business hours, files, ratings and transcripts. Nothing leaves your server.
 * Version:     0.13.3
 * Author:      Chatdozo
 * Author URI:  https://chatdozo.com
 * License:     GPL-2.0-or-later
 * License URI: https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain: chatdozo
 * Requires at least: 6.2
 * Requires PHP: 7.4
 *
 */
if ( !defined( 'ABSPATH' ) ) {
    exit;
}
/* ---------- two editions, one codebase (Freemius) ----------
   Chatdozo, the free edition on wordpress.org, is the whole live chat and works with no account at
   all. Chatdozo Pro is a separate plugin from chatdozo.com that adds the Assistant, Who's here,
   Reports and the phone app; it hooks into the free plugin's actions and filters. The free build has
   none of the Pro code in it: the files listed in the header above, the premium-only boot block in
   Plugin.php and the premium-only marker blocks in the scripts are removed when the free edition is built.

   When both editions are installed, the one loaded second only tells Freemius where it lives and stops;
   activating Pro then switches the free edition off (the SDK's documented pattern). */
if ( function_exists( 'chatdozo_fs' ) ) {
    chatdozo_fs()->set_basename( false, __FILE__ );
} else {
    define( 'CHATDOZO_VERSION', '0.13.3' );
    define( 'CHATDOZO_FILE', __FILE__ );
    define( 'CHATDOZO_DIR', plugin_dir_path( __FILE__ ) );
    define( 'CHATDOZO_URL', plugin_dir_url( __FILE__ ) );
    if ( !function_exists( 'chatdozo_fs' ) ) {
        function chatdozo_fs() {
            global $chatdozo_fs;
            if ( !isset( $chatdozo_fs ) ) {
                require_once dirname( __FILE__ ) . '/vendor/freemius/start.php';
                $chatdozo_fs = fs_dynamic_init( array(
                    'id'               => '44233',
                    'slug'             => 'chatdozo',
                    'premium_slug'     => 'chatdozo-premium',
                    'type'             => 'plugin',
                    'public_key'       => 'pk_5ddb52478355f2e66e53f98e284c7',
                    'is_premium'       => false,
                    'premium_suffix'   => 'Pro',
                    'has_paid_plans'   => true,
                    'has_addons'       => false,
                    'is_org_compliant' => true,
                    'trial'            => array(
                        'days'               => 14,
                        'is_require_payment' => false,
                    ),
                    'menu'             => array(
                        'slug'       => 'chatdozo',
                        'first-path' => 'admin.php?page=chatdozo-settings',
                        'account'    => true,
                        'contact'    => false,
                        'support'    => false,
                        'pricing'    => true,
                    ),
                    'is_live'          => true,
                ) );
            }
            return $chatdozo_fs;
        }

        chatdozo_fs();
        do_action( 'chatdozo_fs_loaded' );
    }
    // Deleting the plugin: Freemius records the uninstall, then our clean-up runs (replaces uninstall.php)
    chatdozo_fs()->add_action( 'after_uninstall', function () {
        require_once CHATDOZO_DIR . 'src/Install.php';
        Chatdozo\Install::uninstall();
    } );
    spl_autoload_register( function ( $class ) {
        if ( strpos( $class, 'Chatdozo\\' ) !== 0 ) {
            return;
        }
        $file = CHATDOZO_DIR . 'src/' . str_replace( 'Chatdozo\\', '', $class ) . '.php';
        if ( is_readable( $file ) ) {
            require_once $file;
        }
    } );
    register_activation_hook( __FILE__, array('Chatdozo\\Install', 'activate') );
    register_deactivation_hook( __FILE__, array('Chatdozo\\Install', 'deactivate') );
    add_action( 'plugins_loaded', array('Chatdozo\\Plugin', 'boot') );
}
// end of the one-edition-per-request guard