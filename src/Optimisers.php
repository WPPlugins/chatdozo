<?php
namespace Chatdozo;

if ( ! defined( 'ABSPATH' ) ) { exit; }

/**
 * Keeps page optimisers away from the widget. The widget is one small script and one small
 * stylesheet that must arrive exactly as shipped: a stale minified copy, a delayed load or a
 * "remove unused CSS" pass (the panel is built by JavaScript, so a crawler never sees its
 * classes) each leaves the visitor with a chat that cannot send.
 *
 * Covered: WP Rocket, Autoptimize, LiteSpeed Cache, SiteGround Optimizer, Perfmatters,
 * WP-Optimize, Cloudflare Rocket Loader, and anything that honours the generic data-no-* attributes.
 */
class Optimisers {

	const HANDLE = 'chatdozo-widget';

	public static function init() {
		// WP Rocket
		add_filter( 'rocket_exclude_js', array( __CLASS__, 'path_js' ) );
		add_filter( 'rocket_exclude_css', array( __CLASS__, 'path_css' ) );
		add_filter( 'rocket_delay_js_exclusions', array( __CLASS__, 'words' ) );
		add_filter( 'rocket_exclude_defer_js', array( __CLASS__, 'words' ) );
		add_filter( 'rocket_rucss_external_exclusions', array( __CLASS__, 'words' ) );
		add_filter( 'rocket_rucss_safelist', array( __CLASS__, 'safelist' ) );
		// Autoptimize (comma-separated strings)
		add_filter( 'autoptimize_filter_js_exclude', array( __CLASS__, 'comma' ) );
		add_filter( 'autoptimize_filter_css_exclude', array( __CLASS__, 'comma' ) );
		// LiteSpeed Cache
		add_filter( 'litespeed_optimize_js_excludes', array( __CLASS__, 'words' ) );
		add_filter( 'litespeed_optimize_css_excludes', array( __CLASS__, 'words' ) );
		add_filter( 'litespeed_optm_js_defer_exc', array( __CLASS__, 'words' ) );
		add_filter( 'litespeed_optm_ucss_whitelist', array( __CLASS__, 'safelist' ) );
		// SiteGround Optimizer (script and style handles)
		foreach ( array( 'sgo_js_minify_exclude', 'sgo_javascript_combine_exclude', 'sgo_js_async_exclude', 'sgo_css_minify_exclude', 'sgo_css_combine_exclude' ) as $f ) {
			add_filter( $f, array( __CLASS__, 'handles' ) );
		}
		// Perfmatters
		add_filter( 'perfmatters_delay_js_exclusions', array( __CLASS__, 'words' ) );
		add_filter( 'perfmatters_defer_js_exclusions', array( __CLASS__, 'words' ) );
		add_filter( 'perfmatters_minify_js_exclusions', array( __CLASS__, 'words' ) );
		add_filter( 'perfmatters_minify_css_exclusions', array( __CLASS__, 'words' ) );
		add_filter( 'perfmatters_rucss_excluded_stylesheets', array( __CLASS__, 'words' ) );
		// WP-Optimize
		add_filter( 'wp-optimize-minify-default-exclusions', array( __CLASS__, 'words' ) );
		// The tags themselves: Cloudflare Rocket Loader and every optimiser that reads data-no-* attributes.
		add_filter( 'script_loader_tag', array( __CLASS__, 'script_tag' ), 10, 2 );
		add_filter( 'style_loader_tag', array( __CLASS__, 'style_tag' ), 10, 2 );
	}

	/** Strings that identify the widget's files wherever an optimiser matches on the URL or the tag. */
	public static function words( $list ) {
		$list = is_array( $list ) ? $list : array();
		return array_values( array_unique( array_merge( $list, array( '/chatdozo/assets/', '/chatdozo-premium/assets/', 'chatdozo-widget', 'CHATDOZO' ) ) ) );
	}

	public static function comma( $list ) {
		$list = trim( (string) $list );
		return ( $list === '' ? '' : $list . ',' ) . 'chatdozo/assets/,chatdozo-premium/assets/,chatdozo-widget';
	}

	public static function handles( $list ) {
		$list = is_array( $list ) ? $list : array();
		$list[] = self::HANDLE;
		return array_values( array_unique( $list ) );
	}

	public static function path_js( $list ) {
		$list = is_array( $list ) ? $list : array();
		$list[] = self::rel( 'assets/(.*).js' );
		return array_values( array_unique( $list ) );
	}

	public static function path_css( $list ) {
		$list = is_array( $list ) ? $list : array();
		$list[] = self::rel( 'assets/(.*).css' );
		return array_values( array_unique( $list ) );
	}

	/** Every widget class begins cdz-: the safelist for "remove unused CSS" features. */
	public static function safelist( $list ) {
		$list = is_array( $list ) ? $list : array();
		return array_values( array_unique( array_merge( $list, array( '/(.*)cdz-(.*)/', '#cdz-root', '.cdz-launcher', '.cdz-panel' ) ) ) );
	}

	/** The plugin folder as a site-relative path, e.g. /wp-content/plugins/chatdozo/assets/(.*).js */
	private static function rel( $tail ) {
		$path = (string) wp_parse_url( CHATDOZO_URL, PHP_URL_PATH );
		return rtrim( $path, '/' ) . '/' . $tail;
	}

	public static function script_tag( $tag, $handle ) {
		if ( $handle !== self::HANDLE || strpos( $tag, 'data-cfasync' ) !== false ) { return $tag; }
		return str_replace( '<script ', '<script data-cfasync="false" data-no-optimize="1" data-no-minify="1" data-no-defer="1" data-noptimize="1" nowprocket ', $tag );
	}

	public static function style_tag( $tag, $handle ) {
		if ( $handle !== self::HANDLE || strpos( $tag, 'data-no-optimize' ) !== false ) { return $tag; }
		return str_replace( '<link ', '<link data-no-optimize="1" data-no-minify="1" data-noptimize="1" ', $tag );
	}
}
