=== Trainiq ===
Contributors: trainiq
Tags: course, booking, calendar, training, schedule
Requires at least: 6.0
Tested up to: 7.1
Requires PHP: 7.4
Stable tag: 2.3.1
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Show the live course schedule from your Trainiq platform on your WordPress website and let visitors book online directly.

== Description ==

Trainiq is a Dutch course-administration platform for training providers (BHV, EHBO, VCA, Code 95, and other professional training). This plugin connects your WordPress site to your Trainiq platform and renders the live course schedule with online booking on any page or block.

= Features =

* Live course schedule per course, category, or location
* Online booking with direct payment (iDEAL, credit card, invoice)
* Automatic availability and capacity tracking
* Works as shortcode (`[trainiq_kalender]` for a single-course calendar, `[trainiq_cursussen]` for a full course overview, `[trainiq_opleidingen]` for the diploma programmes a school takes applications for, with their next start dates), as a Gutenberg block, or as an Elementor widget
* Course snippets in a new design: `[trainiq_courses]` (course cards with a picture and a short text), `[trainiq_upcoming]` (the next dates) and `[trainiq_dates]` (the dates of one course). A card links to the course's own page on your website when you made one, else to the course's page on your Trainiq platform; a date links to your booking page there
* Supports combination courses and stand-alone modules
* Fully localised in Dutch for end-users (the WordPress admin pages are also Dutch since Trainiq's customer base is Dutch)

= For whom =

This plugin is intended for training providers who already use the Trainiq platform. An active Trainiq account is required.

== External services ==

This plugin connects to a Trainiq platform (an instance on a domain chosen by the training provider, for example `https://your-school.trainiq.nl`). This connection is required to display the course schedule and accept bookings.

What is sent:

* On connection: the URL of your WordPress site, in order to exchange an API key.
* On schedule rendering: filter parameters (course slug, category, location). No visitor data is sent.
* For `[trainiq_course]`: your WordPress server asks your Trainiq platform for the course's text, with the course slug and the API key, at most once an hour per course. No visitor data is sent.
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

= How do I show my courses on other pages? =

With the course snippets. They only show; a visitor who clicks a course goes to its page on your Trainiq platform, and a date opens your booking page there on that date. The back link on those pages brings the visitor back to the page of your website they came from.

* `[trainiq_courses]` — a search field and a card per course, with the picture, short text and "featured" you set on the course in Trainiq. `featured="only"` shows the featured courses alone, `category="…"` one category, `limit="3"` at most three, `search="no"` leaves the search field out
* `[trainiq_upcoming]` — the next dates across your courses; `limit="5"` sets how many, `course="…"` keeps it to one course
* `[trainiq_dates course="…"]` — every date of one course, with place, free places and price
* `[trainiq_course course="…"]` — the course's text as you write it in Trainiq (with bold, italic, lists, subheadings and links), the course's facts (duration, Code 95 hours, how long the certificate is valid, your own course fields) and its dates below. The text is part of the page itself, so search engines read it. A change in Trainiq shows within the hour; **Fetch the course texts again** under **Trainiq** in the main menu shows it at once

On each of them `show_price="no"` hides the prices and `locale` pins the language.

Example: `[trainiq_courses featured="only" limit="3" search="no"]`

= Can a course card open a page on my own website? =

Yes, without any setting. A published page with `[trainiq_course course="…"]`, `[trainiq_dates course="…"]` or `[trainiq_kalender cursus="…"]` for a course is that course's page, and its card in `[trainiq_courses]` opens it. The Trainiq course block, the Trainiq course dates block, the Trainiq Kalender block and the Elementor widgets count too. A course without such a page opens its page on your Trainiq platform. When two pages hold the same course, the card opens the one changed last. **Trainiq** in the main menu lists the course pages the plugin found.

In the block editor these are the blocks **Trainiq courses**, **Trainiq upcoming dates**, **Trainiq course dates** and **Trainiq course**.

= Can I place multiple calendars on a single page? =

Yes. Each shortcode or block gets its own container, so you can show different courses or categories side by side.

= What happens when I uninstall the plugin? =

Deactivating preserves the settings. Permanently deleting the plugin automatically removes all Trainiq options (URL, API key, platform name) from your database.

== Screenshots ==

1. Connection screen — enter the URL of your Trainiq platform and authorise the link.
2. Course schedule on a public page, rendered with the shortcode.
3. Trainiq Kalender block in the Gutenberg editor.

== Changelog ==

= 2.3.1 =
* Kiest iemand een cursus op een datum die ook voor een andere cursus geldt, dan boekt het formulier de gekozen cursus, tegen de prijs van die cursus.

= 2.3.0 =
* Was je website verbonden, dan blijft hij dat na de update. Je hoeft de sleutel niet opnieuw in te vullen.
* Weigert Trainiq de sleutel van je website, dan blijft de sleutel bewaard. De instellingen tonen "Verbinding ingetrokken". Neemt Trainiq de sleutel weer aan, dan werken je pagina's meteen weer, zonder opnieuw te verbinden. Wil je de sleutel kwijt, dan klik je op "Sleutel verwijderen".
* Een sleutel hoort bij het Trainiq-adres waarvoor hij is uitgegeven. Vul je een ander adres in, dan gaat de sleutel daar niet heen en verbind je opnieuw. Zet je het oude adres terug, dan werkt de oude sleutel weer.
* De instellingenpagina en de verbindknop zijn in de taal van je WordPress: Nederlands, of anders Engels.
* De eigen teksten van de cursuskaarten en data, zoals "kon niet laden", staan in de taal van je Trainiq, ook als je website een andere taal heeft. Dat geldt ook voor de voorbeeldweergave in de editor.
* Heb je bij de cursuskaarten of data een taal vastgezet (`locale="en"`), dan opent ook de pagina op Trainiq in die taal.
* Na "Verbinding verbreken" kom je terug op de instellingenpagina, niet meer op een lege pagina.
* In het veld voor de kortingscode staat alleen "Kortingscode" als voorbeeldtekst, zonder voorbeeldcode.

= 2.2.0 =
* Nieuw: `[trainiq_course course="…"]`, het blok "Trainiq cursus" en de Elementor-widget "Trainiq cursus". Ze tonen de cursustekst die je in Trainiq schrijft, met de data van de cursus eronder. Je past de tekst aan in Trainiq; die hoef je niet meer op elke pagina over te typen.
* De tekst kan vet, cursief, opsommingen, tussenkoppen en links bevatten; die maak je in Trainiq bij de Omschrijving van de cursus. Onder de tekst staan de gegevens van de cursus: de duur, Code 95-uren, hoe lang het certificaat geldig is en je eigen cursusvelden (zoals KRT-punten). Een gegeven zonder waarde blijft weg.
* De tekst staat in de pagina zelf, zodat zoekmachines hem lezen. Een wijziging in Trainiq is binnen het uur op je website te zien. Met "Cursusteksten opnieuw ophalen" onder Trainiq in het menu zie je hem meteen. Is Trainiq even niet bereikbaar, dan blijft de laatste tekst staan.
* Een pagina met deze shortcode is de pagina van die cursus: de cursuskaart opent die pagina.
* De data van één cursus (`[trainiq_dates course="…"]` of het blok Trainiq data van een cursus): mag je voor die cursus een datum aanvragen (de instelling bij de cursus in Trainiq), dan staat er "Datum aanvragen" als er geen data gepland zijn, en "Andere datum aanvragen" onder de data. Beide openen de aanvraag van die cursus op je Trainiq-platform.
* Mag dat voor de cursus niet, dan verandert er niets.

= 2.1.2 =
* Het boekingsformulier heeft een veld "Kortingscode". Het staat er alleen als je kortingscodes in Trainiq hebt aangezet en er die dag een code geldig is. De klant ziet bij het boeken de korting en het lagere totaal.
* Gebruik je geen kortingscodes, dan verandert er niets.

= 2.1.1 =
* Ook een pagina met de data van één cursus (`[trainiq_dates course="…"]` of het blok Trainiq data van een cursus) is de pagina van die cursus. De cursuskaart opent dan die pagina, net als bij een pagina met de boekingskalender.

= 2.1.0 =
* Een cursuskaart opent de pagina van die cursus op je eigen website. Heeft een gepubliceerde pagina de boekingskalender van een cursus (shortcode, blok of Elementor-widget), dan is dat de pagina van die cursus. Je hoeft niets in te stellen: een nieuwe cursuspagina telt mee zodra je hem publiceert.
* Een cursus zonder eigen pagina opent zoals voorheen zijn pagina op je Trainiq-platform.
* Onder Trainiq in het menu zie je welke cursuspagina's de plugin gevonden heeft.

= 2.0.1 =
* Getest met WordPress 7.1.
* Een cursus die je op factuur laat betalen: na het inschrijven ziet je bezoeker "Inschrijving ontvangen". Jij bevestigt de inschrijving, daarna krijgt de cursist de factuur per e-mail.

= 2.0.0 =
* Nieuw ontwerp en een nieuwe manier van boeken. Je website laat je cursussen zien; boeken gebeurt op je Trainiq-platform, in het nieuwe ontwerp.
* Drie nieuwe blokken: "Trainiq cursussen" (cursuskaarten met afbeelding, korte tekst, prijs en eerstvolgende datum), "Trainiq eerstvolgende data" en "Trainiq data van een cursus". Je stelt ze in via het zijpaneel en ziet in de editor meteen het resultaat. Ze bestaan ook als shortcode: `[trainiq_courses]`, `[trainiq_upcoming]` en `[trainiq_dates]`.
* Een kaart opent de cursuspagina op je platform, een datum opent je boekingspagina daar op die datum. Met "Terug" komt je bezoeker weer op de pagina van je website waar hij vandaan kwam.
* De afbeelding, de korte tekst en "uitgelicht" stel je per cursus in Trainiq in.
* Je bestaande pagina's met `[trainiq_kalender]`, `[trainiq_cursussen]` en `[trainiq_opleidingen]` blijven werken zoals ze zijn.

= 1.1.4 =
* Instellingen als toon_prijs en toon_zoekbalk accepteren nu ook true en false, naast ja en nee. Staat je site in het Engels, dan hoef je niet meer in het Nederlands te schakelen.
* De link naar een opleidingstraject wijst weer naar de juiste aanmeldpagina.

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

== Upgrade Notice ==

= 2.3.0 =
Je verbinding blijft staan na de update. Een geweigerde sleutel blijft bewaard, en de instellingen staan in je eigen taal.

= 2.2.0 =
De cursustekst uit Trainiq op je eigen cursuspagina, met de data eronder.

= 2.1.1 =
Een pagina met de data van een cursus opent nu ook vanaf de cursuskaart.

= 2.1.0 =
Cursuskaarten openen je eigen cursuspagina's, zonder instellingen.

= 2.0.1 =
Getest met WordPress 7.1, en de juiste melding na inschrijven voor een cursus op factuur.

= 2.0.0 =
Nieuwe blokken voor cursuskaarten en data in een nieuw ontwerp. Je bestaande shortcodes en pagina's blijven werken; je hoeft niets aan te passen.
