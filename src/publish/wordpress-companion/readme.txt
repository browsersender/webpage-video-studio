=== Webpage Video Studio Companion ===
Contributors: webpage-video-studio
Requires at least: 6.5
Requires PHP: 8.0
Stable tag: 1.0.0
License: GPLv2 or later

Owner-controlled companion for one narrow operation: conditionally append or replace a Webpage Video Studio YouTube embed in canonical WordPress page content.

== Contract ==

GET and POST /wp-json/webpage-video-studio/v1/pages/{pageId}/embed require an authenticated user with edit_post capability for that page. GET returns canonical raw/rendered content and an ETag. POST additionally requires the same ETag in If-Match and JSON fields pageId, expectedContentHash, videoId, markerId, and title.

POST validates the page ID, SHA-256 content hash, YouTube ID, stable page marker, and title. It constructs the responsive 16:9 embed itself, replaces that marker on later video revisions while preserving all unrelated content, requires WordPress revisions, records or verifies a revision containing the original content, and uses an atomic SQL compare on the prior post_content. A stale precondition returns HTTP 412. The route updates only post_content and modification timestamps, clears the post cache, fires the standard edit/post_updated/save/wp_insert/after-insert hooks, emits wvs_companion_page_updated, and performs a final exact readback after hooks.

Pages carrying Oxygen builder metadata are refused with HTTP 409. The plugin never reads or writes Oxygen builder data.

== Installation boundary ==

Package this directory as a ZIP or copy it to wp-content/plugins/webpage-video-studio-companion, then an authorized site owner must review, install, and activate it. Webpage Video Studio does not install or activate the plugin. A WordPress Application Password may supply Basic authentication; Bearer authentication requires an owner-provided WordPress authentication layer.

After installation, qualify the destination with conditionalWrite.ownerQualified=true, conditionalWrite.contract="wvs-companion-v1", and conditionalWrite.pluginVersion="1.0.0". Capture the current canonical raw-content SHA-256 before pinning the destination. Installation, authentication, permissions, plugin compatibility, and live route behavior remain site-owner observations.
