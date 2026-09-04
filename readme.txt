=== Trainiq ===
Contributors: trainiq
Tags: course, booking, calendar, training, schedule
Requires at least: 6.0
Tested up to: 7.0
Requires PHP: 7.4
Stable tag: 1.1.3
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Show the live course schedule from your Trainiq platform on your WordPress website and let visitors book online directly.

== Description ==

Trainiq is a Dutch course-administration platform for training providers (BHV, EHBO, VCA, Code 95, and other professional training). This plugin connects your WordPress site to your Trainiq platform and renders the live course schedule with online booking on any page or block.

= Features =

* Live course schedule per course, category, or location
* Online booking with direct payment (iDEAL, credit card, invoice)
* Automatic availability and capacity tracking
* Works as shortcode (`[trainiq_kalender]` for a single-course calendar, `[trainiq_cursussen]` for a full course overview), as a Gutenberg block, or as an Elementor widget
* Supports combination courses and stand-alone modules
* Fully localised in Dutch for end-users (the WordPress admin pages are also Dutch since Trainiq's customer base is Dutch)

= For whom =

This plugin is intended for training providers who already use the Trainiq platform. An active Trainiq account is required.

== External services ==

This plugin connects to a Trainiq platform (an instance on a domain chosen by the training provider, for example `https://your-school.trainiq.nl`). This connection is required to display the course schedule and accept bookings.

What is sent:

* On connection: the URL of your WordPress site, in order to exchange an API key.
* On schedule rendering: filter parameters (course slug, category, location). No visitor data is sent.
* On booking via the widget: data the visitor enters themselves (name, email, phone, date of birth) is sent directly from the visitor's browser to the Trainiq platform.

Terms of service: https://trainiq.nl/voorwaarden
Privacy policy: https://trainiq.nl/privacybeleid

== Installation ==

1. Upload the plugin folder `trainiq` to `/wp-content/plugins/`, or install via Plugins → Add New.
2. Activate the plugin via the **Plugins** menu in WordPress.
3. Go to **Trainiq** in the main menu and enter the URL of your Trainiq platform.
4. Click **Connect** and confirm the link on your Trainiq platform.
5. Add the shortcode `[trainiq_kalender cursus="course-slug"]` to a page, or use the **Trainiq Kalender** block in the block editor.

== Frequently Asked Questions ==

= Do I need a Trainiq account? =

Yes. This plugin is a connector to the Trainiq platform. Without an active account you cannot display courses or accept bookings. See https://trainiq.nl for more information.

= Which shortcode parameters are supported? =

* `cursus` — slug of a specific course (e.g. `bhv-basis`)
* `categorie` — slug of a course category
* `locatie` — slug of a location
* `toon_prijs` — `ja` (default) or `nee`

Example: `[trainiq_kalender categorie="code-95" locatie="amsterdam"]`

= Can I place multiple calendars on a single page? =

Yes. Each shortcode or block gets its own container, so you can show different courses or categories side by side.

= What happens when I uninstall the plugin? =

Deactivating preserves the settings. Permanently deleting the plugin automatically removes all Trainiq options (URL, API key, platform name) from your database.

== Screenshots ==

1. Connection screen — enter the URL of your Trainiq platform and authorise the link.
2. Course schedule on a public page, rendered with the shortcode.
3. Trainiq Kalender block in the Gutenberg editor.

== Changelog ==

= 1.1.3 =
* De widget spreekt nu Engels mee: staat je pagina in het Engels, dan verschijnt de widget in het Engels, inclusief de datums en bedragen.

= 1.1.2 =
* Ondersteuning voor meerdaagse cursussen: de widget toont een "N dagen"-label met het volledige dagrooster, en boekt de hele cursus als één inschrijving.
* De widget toont nu geplande cursussen tot een jaar vooruit (voorheen ongeveer een kwartaal).

= 1.1.1 =
* Kleine bronvermelding ("via Trainiq") onder de widget, met een link naar trainiq.nl.

= 1.1.0 =
* Extra opties bij het boeken: optionele extra's per cursus (bijv. CBR-registratie) die de bezoeker kan aanvinken en die als aparte regel op de factuur komen.

= 1.0.0 =
* Initial release.
