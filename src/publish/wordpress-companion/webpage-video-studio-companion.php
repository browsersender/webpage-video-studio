<?php
/**
 * Plugin Name: Webpage Video Studio Companion
 * Description: Owner-qualified conditional page-content embed updates for Webpage Video Studio.
 * Version: 1.0.0
 * Requires at least: 6.5
 * Requires PHP: 8.0
 * License: GPL-2.0-or-later
 */

if (!defined('ABSPATH')) {
    exit;
}

const WVS_COMPANION_VERSION = '1.0.0';
const WVS_COMPANION_NAMESPACE = 'webpage-video-studio/v1';

function wvs_companion_hash($content) {
    return hash('sha256', $content);
}

function wvs_companion_etag($content) {
    return '"wvs-' . wvs_companion_hash($content) . '"';
}

function wvs_companion_page($page_id) {
    $post = get_post($page_id);
    if (!$post || $post->post_type !== 'page' || $post->post_status === 'trash') {
        return new WP_Error('wvs_page_not_found', 'The requested canonical WordPress page was not found.', array('status' => 404));
    }
    return $post;
}

function wvs_companion_oxygen_owned($page_id) {
    return metadata_exists('post', $page_id, 'ct_builder_shortcodes')
        || metadata_exists('post', $page_id, '_ct_builder_shortcodes');
}

function wvs_companion_permission(WP_REST_Request $request) {
    $page_id = absint($request['id']);
    if (!$page_id || !current_user_can('edit_post', $page_id)) {
        return new WP_Error('wvs_forbidden', 'Authentication with permission to edit this page is required.', array('status' => 403));
    }
    return true;
}

function wvs_companion_response($post, $original_revision_id = null) {
    $raw = $post->post_content;
    $response = new WP_REST_Response(array(
        'contract' => 'wvs-companion-v1',
        'pluginVersion' => WVS_COMPANION_VERSION,
        'id' => (int) $post->ID,
        'link' => get_permalink($post),
        'content' => array(
            'raw' => $raw,
            'rendered' => apply_filters('the_content', $raw),
        ),
        'originalRevisionId' => $original_revision_id ? (int) $original_revision_id : null,
    ), 200);
    $response->header('ETag', wvs_companion_etag($raw));
    $response->header('Cache-Control', 'no-store');
    return $response;
}

function wvs_companion_read(WP_REST_Request $request) {
    $post = wvs_companion_page(absint($request['id']));
    if (is_wp_error($post)) {
        return $post;
    }
    if (wvs_companion_oxygen_owned($post->ID)) {
        return new WP_Error('wvs_oxygen_owned', 'Oxygen owns this page; companion updates to builder-managed pages are refused.', array('status' => 409));
    }
    return wvs_companion_response($post);
}

function wvs_companion_escape_title($value) {
    return strtr($value, array(
        '&' => '&amp;',
        '<' => '&lt;',
        '>' => '&gt;',
        '"' => '&quot;',
        "'" => '&#39;',
    ));
}

function wvs_companion_block($video_id, $marker_id, $title) {
    $escaped_title = wvs_companion_escape_title($title);
    $html = '<div class="webpage-video-studio" data-studio-video="' . $video_id . '" data-studio-marker="' . $marker_id . '" style="position:relative;width:100%;aspect-ratio:16 / 9;overflow:hidden;">' . "\n"
        . '  <iframe src="https://www.youtube-nocookie.com/embed/' . $video_id . '" title="' . $escaped_title . '" width="560" height="315" style="position:absolute;inset:0;width:100%;height:100%;border:0;" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe>' . "\n"
        . '</div>';
    return '<!-- WEBPAGE_VIDEO_STUDIO_EMBED_START:' . $marker_id . ' -->' . "\n"
        . '<!-- wp:html -->' . "\n"
        . $html . "\n"
        . '<!-- /wp:html -->' . "\n"
        . '<!-- WEBPAGE_VIDEO_STUDIO_EMBED_END:' . $marker_id . ' -->';
}

function wvs_companion_merge_content($source, $video_id, $marker_id, $title) {
    $start = '<!-- WEBPAGE_VIDEO_STUDIO_EMBED_START:' . $marker_id . ' -->';
    $end = '<!-- WEBPAGE_VIDEO_STUDIO_EMBED_END:' . $marker_id . ' -->';
    $block = wvs_companion_block($video_id, $marker_id, $title);
    $at = strpos($source, $start);
    if ($at === false) {
        return rtrim($source) . "\n\n" . $block . "\n";
    }
    $finish = strpos($source, $end, $at);
    if ($finish === false) {
        return new WP_Error('wvs_invalid_managed_block', 'The existing managed embed block is incomplete.', array('status' => 409));
    }
    return substr($source, 0, $at) . $block . substr($source, $finish + strlen($end));
}

function wvs_companion_update(WP_REST_Request $request) {
    global $wpdb;

    $page_id = absint($request['id']);
    $post = wvs_companion_page($page_id);
    if (is_wp_error($post)) {
        return $post;
    }
    if (wvs_companion_oxygen_owned($page_id)) {
        return new WP_Error('wvs_oxygen_owned', 'Oxygen owns this page; companion updates to builder-managed pages are refused.', array('status' => 409));
    }

    $body_page_id = absint($request->get_param('pageId'));
    $expected_hash = strtolower((string) $request->get_param('expectedContentHash'));
    $video_id = (string) $request->get_param('videoId');
    $marker_id = strtolower((string) $request->get_param('markerId'));
    $title = (string) $request->get_param('title');
    if ($body_page_id !== $page_id) {
        return new WP_Error('wvs_page_mismatch', 'The request page ID does not match the route page ID.', array('status' => 400));
    }
    if (!preg_match('/^[a-f0-9]{64}$/', $expected_hash)) {
        return new WP_Error('wvs_invalid_hash', 'expectedContentHash must be a SHA-256 hex digest.', array('status' => 400));
    }
    if (!preg_match('/^[A-Za-z0-9_-]{11}$/', $video_id)) {
        return new WP_Error('wvs_invalid_video', 'videoId must be a verified YouTube video ID.', array('status' => 400));
    }
    if (!preg_match('/^[a-f0-9]{24}$/', $marker_id)) {
        return new WP_Error('wvs_invalid_marker', 'markerId is invalid.', array('status' => 400));
    }
    if ($title === '' || strlen($title) > 200 || preg_match('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/', $title)) {
        return new WP_Error('wvs_invalid_title', 'title must be 1 to 200 characters without control characters.', array('status' => 400));
    }

    $current = $post->post_content;
    $current_hash = wvs_companion_hash($current);
    $if_match = trim((string) $request->get_header('if-match'));
    if (!hash_equals($current_hash, $expected_hash) || !hash_equals(wvs_companion_etag($current), $if_match)) {
        return new WP_Error('wvs_conflict', 'The page content changed after qualification.', array('status' => 412));
    }
    $next = wvs_companion_merge_content($current, $video_id, $marker_id, $title);
    if (is_wp_error($next)) {
        return $next;
    }
    if ($next === $current) {
        return wvs_companion_response($post);
    }

    if (!wp_revisions_enabled($post)) {
        return new WP_Error('wvs_revisions_required', 'WordPress revisions must be enabled so the original page content is retained before update.', array('status' => 409));
    }
    $original_revision_id = wp_save_post_revision($page_id);
    if (is_wp_error($original_revision_id)) {
        return new WP_Error('wvs_revision_failed', 'The original page revision could not be recorded.', array('status' => 500));
    }
    if (!$original_revision_id) {
        $revisions = wp_get_post_revisions($page_id, array('posts_per_page' => 1, 'order' => 'DESC'));
        $latest_revision = $revisions ? reset($revisions) : null;
        if (!$latest_revision || !hash_equals(wvs_companion_hash($current), wvs_companion_hash($latest_revision->post_content))) {
            return new WP_Error('wvs_revision_failed', 'The original page content was not present in revision history.', array('status' => 500));
        }
        $original_revision_id = $latest_revision->ID;
    }

    $local_time = current_time('mysql');
    $gmt_time = current_time('mysql', true);
    $changed = $wpdb->query($wpdb->prepare(
        "UPDATE {$wpdb->posts} SET post_content = %s, post_modified = %s, post_modified_gmt = %s WHERE ID = %d AND post_type = 'page' AND BINARY post_content = BINARY %s",
        $next,
        $local_time,
        $gmt_time,
        $page_id,
        $current
    ));
    if ($changed !== 1) {
        clean_post_cache($page_id);
        return new WP_Error('wvs_conflict', 'The page content changed during the conditional update.', array('status' => 412));
    }

    clean_post_cache($page_id);
    $updated = get_post($page_id);
    if (!$updated || !hash_equals(wvs_companion_hash($next), wvs_companion_hash($updated->post_content))) {
        return new WP_Error('wvs_readback_failed', 'The conditional update did not read back exactly.', array('status' => 500));
    }
    do_action('edit_post_page', $page_id, $updated);
    do_action('edit_post', $page_id, $updated);
    do_action('post_updated', $page_id, $updated, $post);
    do_action('save_post_page', $page_id, $updated, true);
    do_action('save_post', $page_id, $updated, true);
    do_action('wp_insert_post', $page_id, $updated, true);
    if (function_exists('wp_after_insert_post')) {
        wp_after_insert_post($updated, true, $post);
    }
    do_action('wvs_companion_page_updated', $page_id, $updated, $post);
    clean_post_cache($page_id);
    $final = get_post($page_id);
    if (!$final || !hash_equals(wvs_companion_hash($next), wvs_companion_hash($final->post_content))) {
        return new WP_Error('wvs_post_hook_conflict', 'A post-update hook changed page content after the conditional update.', array('status' => 500));
    }
    return wvs_companion_response($final, $original_revision_id);
}

add_action('rest_api_init', function () {
    register_rest_route(WVS_COMPANION_NAMESPACE, '/pages/(?P<id>\d+)/embed', array(
        array(
            'methods' => WP_REST_Server::READABLE,
            'callback' => 'wvs_companion_read',
            'permission_callback' => 'wvs_companion_permission',
        ),
        array(
            'methods' => WP_REST_Server::CREATABLE,
            'callback' => 'wvs_companion_update',
            'permission_callback' => 'wvs_companion_permission',
        ),
    ));
});
