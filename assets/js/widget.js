(function () {
    'use strict';

    // Module-level render language. Seeded from the host page's <html lang> so
    // something sensible renders before any network call, then corrected to the
    // TENANT's language by setWidgetLocale() once /api/widget-config answers —
    // a Dutch WordPress page in front of an English tenant is the normal case
    // for a reseller, and <html lang> is wrong there. Drives the date/month
    // names below. Only nl/en exist; anything else falls back to nl.
    var WLOCALE = normaliseLocale(
        (typeof document !== 'undefined' && document.documentElement && document.documentElement.lang) || 'nl'
    );

    function normaliseLocale(raw) {
        var code = String(raw || '').toLowerCase().split(/[-_]/)[0];
        return code === 'en' || code === 'de' ? code : 'nl';
    }

    // State-less translate — for the few date/calendar helpers that render before
    // (or without) a per-embed `state`. Uses the module locale; same %param%
    // substitution as t(). (I18N is defined below but this only runs at call time.)
    function wt(key, params) {
        var msg = (I18N[WLOCALE] && I18N[WLOCALE][key]) || I18N.nl[key] || key;
        if (params) {
            for (var k in params) {
                if (Object.prototype.hasOwnProperty.call(params, k)) {
                    msg = msg.split('%' + k + '%').join(params[k]);
                }
            }
        }
        return msg;
    }

    // Locale-aware month/weekday names (kept under the historical *_NL names —
    // callers index them by getMonth()/getDay(), so only the contents change).
    // `var`, not `const`: setWidgetLocale() reassigns all three when the tenant
    // language turns out to differ from the host page's.
    var MONTHS_NL, DAYS_NL, DAY_NAMES_NL;

    function buildDateNames() {
        MONTHS_NL = Array.from({ length: 12 }, function (_, i) {
            return new Intl.DateTimeFormat(WLOCALE, { month: 'long' }).format(new Date(2024, i, 1));
        });
        // Mon-first short weekday headers for the calendar grid (2024-01-01 = Monday).
        DAYS_NL = Array.from({ length: 7 }, function (_, i) {
            var d = new Intl.DateTimeFormat(WLOCALE, { weekday: 'short' }).format(new Date(2024, 0, 1 + i));
            return d.charAt(0).toUpperCase() + d.slice(1);
        });
        // Sun-first short weekday names — matches JS Date.getDay() (0=Sun) for the
        // list-view grouped-by-date headers (e.g. "ma 5 mei"). 2024-01-07 = Sunday.
        DAY_NAMES_NL = Array.from({ length: 7 }, function (_, i) {
            return new Intl.DateTimeFormat(WLOCALE, { weekday: 'short' }).format(new Date(2024, 0, 7 + i)).toLowerCase();
        });
    }
    buildDateNames();

    /**
     * Switch the module render language. Returns true when it actually changed,
     * so the caller knows whether anything already on screen has to be redrawn.
     */
    function setWidgetLocale(raw) {
        var next = normaliseLocale(raw);
        if (next === WLOCALE) return false;
        WLOCALE = next;
        buildDateNames();
        return true;
    }

    // Delivery-mode badge — flags the online component before booking, so a
    // cursist doesn't discover it only after paying. Falls back to the older
    // is_elearning flag when the instance still runs a build without
    // delivery_mode in /api/cursussen.
    function tiqDeliveryBadge(state, course) {
        if (!course) return '';
        const mode = course.delivery_mode || (course.is_elearning ? 'elearning' : '');
        if (mode === 'elearning') {
            return ' <span class="tiq-w-delivery tiq-w-delivery--elearning">' + t(state, 'badge_elearning') + '</span>';
        }
        if (mode === 'hybrid') {
            return ' <span class="tiq-w-delivery tiq-w-delivery--hybrid">' + t(state, 'badge_hybrid') + '</span>';
        }
        return '';
    }

    // Blended: the date list alone hides the online half of the course, so
    // say it before the cursist picks a date.
    function tiqBlendedNoteHtml(state, course) {
        if (!course || course.delivery_mode !== 'hybrid') return '';
        return '<div class="tiq-w-delivery-note">'
             + '<span class="tiq-w-delivery tiq-w-delivery--hybrid">' + t(state, 'badge_hybrid') + '</span>'
             + '<div>' + t(state, 'blended_explainer') + '</div>'
             + '</div>';
    }

    // Multi-day sessions: booked as one block (one booking). Helpers render the
    // period + a "N dagen" badge + a collapsed per-day schedule.
    function tiqPeriodLabel(s) {
        const d1 = new Date(s.date + 'T00:00:00');
        const d2 = new Date((s.end_date || s.date) + 'T00:00:00');
        if (d1.getMonth() === d2.getMonth() && d1.getFullYear() === d2.getFullYear()) {
            return d1.getDate() + '–' + d2.getDate() + ' ' + MONTHS_NL[d2.getMonth()];
        }
        return d1.getDate() + ' ' + MONTHS_NL[d1.getMonth()] + ' – ' + d2.getDate() + ' ' + MONTHS_NL[d2.getMonth()];
    }
    function tiqWhenHtml(s) {
        if (s && s.is_multi_day) {
            return '<span class="tiq-w-multiday-badge">' + wt('days_count_plural', { n: s.day_count }) + '</span> ' + tiqPeriodLabel(s);
        }
        return s.start_time + ' – ' + s.end_time;
    }
    function tiqDaysDetails(s) {
        if (!s || !s.is_multi_day || !s.days || !s.days.length) return '';
        const rows = s.days.map(function (day, i) {
            const dd = new Date(day.date + 'T00:00:00');
            return '<div class="tiq-w-dayrow">' + wt('day_row_prefix', { n: i + 1 }) + ': ' + dd.getDate() + ' ' + MONTHS_NL[dd.getMonth()] + ' · ' + day.start_time + '–' + day.end_time + '</div>';
        }).join('');
        return '<details class="tiq-w-days"><summary>' + wt('view_days', { n: s.day_count }) + '</summary>' + rows + '</details>';
    }
    const CATEGORY_LABELS = {
        safety: 'Veiligheid', logistics: 'Logistiek', healthcare: 'Zorg',
        code95: 'Code 95', inspection: 'Keuring'
    };
    const CATEGORY_LABEL_KEYS = {
        safety: 'cat_safety', logistics: 'cat_logistics', healthcare: 'cat_healthcare',
        code95: 'cat_code95', inspection: 'cat_inspection',
    };
    // Locale-aware category display name — used wherever a course's
    // category is shown as a heading (catalog groups, grid sections).
    // The CATEGORY_LABELS map above stays NL-only; it's still used as a
    // search haystack where translation doesn't matter.
    function categoryLabel(state, code) {
        if (!code) return t(state, 'category_other');
        const key = CATEGORY_LABEL_KEYS[code];
        return key ? t(state, key) : code;
    }

    // ─── i18n ─────────────────────────────────────────────────────────
    // Inline string table — keeps the widget self-contained (no async
    // round-trip just to fetch UI labels). Keys missing from a non-NL
    // catalog fall through to the NL bron at lookup time, so a partial
    // catalog still works in production. Locale is resolved once at
    // init from data-tiq-locale (set by the WP shortcode / Joomla
    // module from the host page's <html lang>) and clamped to the
    // tenant's enabled languages on the backend's first config call.
    const I18N = {
        nl: {
            'state_loading': 'Laden...',
            'state_submitting': 'Bezig...',
            'state_no_sessions': 'Geen geplande sessies.',
            'state_config_missing': 'Trainiq widget: configuratie ontbreekt.',
            'cta_book': 'Boeken',
            'cta_book_and_pay': 'Boeken & Betalen',
            'cta_close': 'Sluiten',
            'cta_back': 'Terug',
            'cta_all_courses': '← Alle cursussen',
            'field_first_name': 'Voornaam',
            'field_last_name': 'Achternaam',
            'field_email': 'E-mail',
            'field_phone': 'Telefoon',
            'field_company_name': 'Bedrijf (optioneel)',
            'field_date_of_birth': 'Geboortedatum',
            'field_street': 'Straat',
            'field_house_number': 'Huisnr.',
            'field_house_number_suffix': 'Toev.',
            'field_postal_code': 'Postcode',
            'field_city': 'Plaats',
            'field_note': 'Opmerking (optioneel)',
            'field_note_placeholder': 'Bijv. dieet- of toegankelijkheidswensen, of een referentie voor je werkgever.',
            'placeholder_first_name': 'Jan',
            'placeholder_last_name': 'de Vries',
            'placeholder_email': 'jan@voorbeeld.nl',
            'placeholder_phone': '0612345678',
            'placeholder_company_name': 'Mijn Bedrijf',
            'placeholder_dob_pick': 'Kies datum',
            'placeholder_street': 'Dorpsstraat',
            'placeholder_house_number': '12',
            'placeholder_house_number_suffix': 'A',
            'placeholder_postal_code': '1234AB',
            'placeholder_city': 'Amsterdam',
            'summary_total_excl_vat': 'Totaal excl. BTW',
            'discount_label': 'Kortingscode',
            'discount_placeholder': 'Kortingscode',
            'discount_apply': 'Toepassen',
            'discount_remove': 'Verwijderen',
            'discount_applied_all': 'Kortingscode %code% toegepast: %pct%% korting op de cursusprijs.',
            'discount_applied_some': 'Kortingscode %code% toegepast op %applied%: %pct%% korting. Geldt niet voor: %others%.',
            'discount_line': 'Korting %code% (%pct%%)',
            'discount_check_failed': 'De kortingscode kon niet worden gecontroleerd. Probeer het nog een keer.',
            'error_generic': 'Er ging iets mis. Probeer opnieuw.',
            'traj_load_error': 'Er ging iets mis bij het laden van de opleidingen.',
            'traj_empty': 'Er zijn op dit moment geen opleidingen open voor aanmelding.',
            'traj_leerweg_derde': 'Derde leerweg',
            'traj_level': 'Niveau %n%',
            'traj_duration_year': '%n% jaar',
            'traj_duration_years': '%n% jaar',
            'price_on_request_long': 'Prijs op aanvraag',
            'traj_apply_cta': 'Aanmelden',
            'traj_starts': 'Start op %dates%',
            'traj_starts_more': 'en %n% meer',
            'traj_form_note': 'Dit is een aanmelding, nog geen definitieve inschrijving. Wij nemen contact met je op om je plek in een klas en je leerbedrijf te bevestigen.',
            'traj_field_dob': 'Geboortedatum',
            'traj_field_start_choice': 'Wanneer wil je starten?',
            'traj_field_start_free': 'Gewenste startdatum',
            'traj_field_prior': 'Heb je een vooropleiding gevolgd?',
            'traj_prior_yes': 'Ja',
            'traj_prior_no': 'Nee',
            'traj_field_prior_which': 'Welke vooropleiding?',
            'traj_prior_which_placeholder': 'Bijvoorbeeld Verzorgende IG, niveau 3',
            'traj_prior_which_hint': 'Alleen invullen als je ja hebt gekozen.',
            'traj_field_note': 'Leerbedrijf / werkgever + opmerking',
            'traj_note_placeholder': 'Bij welk leerbedrijf ga je (of wil je) werken? Andere vragen kun je hier ook kwijt.',
            'traj_field_payment': 'Hoe wil je betalen?',
            'traj_pay_once': 'In één keer: %amount%',
            'traj_pay_instalments': 'In %n% termijnen van %each% (totaal %total%)',
            'traj_price_line': 'Kosten: %amount%',
            'traj_terms': 'Ik ga akkoord met de',
            'traj_terms_link': 'algemene voorwaarden',
            'traj_submit': 'Aanmelding versturen',
            'traj_sending': 'Versturen…',
            'traj_thanks_title': 'Bedankt voor je aanmelding, %name%!',
            'traj_thanks_body': 'We hebben je aanmelding voor %programme% ontvangen. Je krijgt een bevestiging per e-mail. Daarna nemen we contact met je op.',
            'traj_date_hint': 'dd-mm-jjjj',
            'err_courses_load': 'Kon cursussen niet laden.',
            'err_availability_load': 'Kon beschikbaarheid niet laden.',
            'course_options_heading': 'Extra opties',
            'course_options_excl_vat': 'excl. btw',
            'after_add_title': 'Toegevoegd aan je boeking',
            'after_add_sub': 'Nog een cursus toevoegen?',
            'after_add_checkout_btn': 'Nee, direct afrekenen',
            'after_add_more_btn': 'Ja, nog een cursus',
            'cart_chip_aria': 'Bekijk boeking',
            'cart_title': 'Jouw boeking',
            'cart_item_one': '%n% item',
            'cart_item_other': '%n% items',
            'cart_elearning_online': 'E-learning · online',
            'days_count_plural': '%n% dagen',
            'day_row_prefix': 'Dag %n%',
            'view_days': 'Bekijk %n% dagen',
            'dp_month_tooltip': 'Klik voor maand/jaar',
            'combi_badge': 'Combi',
            'n_courses_one': '%n% cursus',
            'n_courses_other': '%n% cursussen',
            'addon_count_one': ' + %n% add-on',
            'addon_count_other': ' + %n% add-ons',
            'aria_remove': 'Verwijderen',
            'search_placeholder': 'Zoek cursus...',
            'search_aria': 'Zoek cursus',
            'filter_chip_label': 'Filter:',
            'combi_section_heading': 'Combicursussen',
            'discount_badge': 'korting',
            'combi_card_badge': 'Combicursus',
            'combi_contents_label': 'Inhoud (%count%)',
            'more_suffix': '+ %n% meer',
            'savings_prefix': 'Bespaar %amount%',
            'cta_view': 'Bekijken',
            'no_courses_found': 'Geen cursussen gevonden.',
            'cta_request': 'Aanvragen',
            'price_on_request_short': 'Op aanvraag',
            'upcoming_dates_label': 'Eerstvolgende data',
            'slots_free_suffix': '%n% vrij',
            'more_dates_one': '+%n% meer datum',
            'more_dates_other': '+%n% meer datums',
            'elearning_direct': 'E-learning — direct te volgen',
            'no_dates_request': 'Nog geen geplande data — vraag een datum aan',
            'custom_quote': 'Maatwerk — vraag een offerte aan',
            'coming_soon': 'Binnenkort beschikbaar',
            'catalog_title': 'Cursus kiezen',
            'invalid_course_slug': 'Cursus <code>%slug%</code> niet gevonden. Controleer de slug in je Trainiq-beheer.',
            'combi_discount_heading': 'Combi\'s met korting',
            'advantage_suffix': '%amount% voordeel',
            'category_other': 'Overig',
            'cat_safety': 'Veiligheid',
            'cat_logistics': 'Logistiek',
            'cat_healthcare': 'Zorg',
            'cat_code95': 'Code 95',
            'cat_inspection': 'Keuring',
            'online_start_now': 'Online — direct te starten',
            'max_participants': 'max %n% deelnemers',
            'badge_elearning': 'E-learning',
            'badge_hybrid': 'Blended',
            'practical_day_badge': 'praktijkdag',
            'blended_explainer': '<strong>Deze cursus heeft een online deel en een praktijkdag.</strong> Je volgt het theoriedeel online, in je eigen tempo. Daarna kom je één keer langs voor de praktijkdag — kies hieronder de datum. Toegang tot het online deel krijg je direct na je boeking.',
            'elearning_explainer': '<strong>E-learning.</strong> Je volgt deze cursus online, in je eigen tempo. Na je betaling ontvang je je inloggegevens per e-mail.',
            'in_cart_btn': 'In winkelmandje',
            'book_now_btn': 'Direct boeken',
            'elearning_not_bookable': 'Deze e-learning is nog niet beschikbaar voor boeking.',
            'price_request_intro': '<strong>Prijs op aanvraag.</strong> Vul je gegevens in, we nemen zo snel mogelijk contact met je op.',
            'honeypot_label': 'Website (laat leeg)',
            'field_number_of_people': 'Aantal personen',
            'field_preferred_date_optional': 'Voorkeursdatum (optioneel)',
            'field_message_optional': 'Bericht (optioneel)',
            'req_send_button': 'Aanvraag versturen',
            'sending_ellipsis': 'Versturen...',
            'req_submit_button': 'Aanvraag indienen',
            'contact_1day': 'We nemen binnen 1 werkdag contact op.',
            'contact_1day_schedule': 'We nemen binnen 1 werkdag contact op om de sessie in te plannen.',
            'thanks_title': 'Bedankt!',
            'generic_error_retry_2': 'Er ging iets mis. Probeer het opnieuw.',
            'request_send_failed': 'Kon de aanvraag niet versturen. Probeer het opnieuw.',
            'back_to_calendar': '← Terug naar kalender',
            'no_session_this_date': 'Geen geplande sessie op deze datum.',
            'preferred_date_explainer': 'Vraag deze voorkeursdatum aan. We nemen binnen 1 werkdag contact op om de sessie in te plannen — op dezelfde dag of zo dicht mogelijk bij je keuze. Je krijgt een betaallink zodra de datum bevestigd is.',
            'expected_price': 'Verwachte prijs: %amount%',
            'busy_ellipsis': 'Bezig…',
            'request_failed_retry': 'Aanvraag mislukt, probeer opnieuw.',
            'request_received_title': 'Aanvraag ontvangen',
            'network_error_retry': 'Netwerkfout, probeer opnieuw.',
            'back_to_overview': '← Terug naar overzicht',
            'course_in_combi': 'Deze cursus zit in combi:',
            'save_amount_inline': '· bespaar %amount%',
            'combi_together_cheaper': '%n% cursussen samen, vaak goedkoper dan los boeken.',
            'view_combi_cta': 'Bekijk combi →',
            'no_sessions_title': 'Geen geplande sessies',
            'no_sessions_body': 'Er staan op dit moment geen sessies op de planning voor deze cursus.',
            'today_label': 'vandaag',
            'slots_one': '%n% plek',
            'slots_other': '%n% plekken',
            'add_to_cart_btn': 'Toevoegen',
            'add_to_booking_btn': 'Toevoegen aan boeking',
            'no_suitable_date_q': 'Geen geschikte datum gevonden?',
            'request_other_date_btn': '📅 Andere datum aanvragen',
            'alt_date_hint': 'Kies een datum die jou past — wij plannen een sessie zo dichtbij mogelijk.',
            'request_as_company_q': 'Als bedrijf aanvragen?',
            'request_for_company_btn': 'Aanvraag indienen voor je bedrijf',
            'incompany_hint': 'Vul de gegevens van het bedrijf en de cursisten in. Binnen 1 werkdag ontvang je een voorstel.',
            'request_as_company_suffix': '— als bedrijf aanvragen',
            'slide_back_generic': '← Terug',
            'business_request_intro': '<strong>Aanvraag voor je bedrijf.</strong> Vul de gegevens van het bedrijf en de cursisten in. Binnen 1 werkdag krijg je een voorstel met prijsopgave terug.',
            'section_company': 'Bedrijf',
            'field_company_full_name': 'Bedrijfsnaam',
            'field_kvk_number': 'KvK-nummer (optioneel)',
            'field_contact_name': 'Naam contactpersoon',
            'section_invoice_address': 'Factuuradres',
            'field_house_number_full': 'Huisnummer',
            'section_location': 'Locatie',
            'locations_loading': 'Locaties laden…',
            'section_students': 'Cursisten',
            'add_student_btn': '+ Cursist toevoegen',
            'field_preferred_date': 'Voorkeursdatum',
            'field_message_wishes': 'Bericht / specifieke wensen (optioneel)',
            'location_fallback': 'Locatie %n%',
            'onsite_incompany_option': 'Op locatie bij ons bedrijf (incompany)',
            'select_preferred_date': 'Selecteer een voorkeursdatum.',
            'session_already_in_booking': 'Deze sessie staat al in je boeking.',
            'savings_vs_separate': 'Je bespaart %amount% t.o.v. losse cursussen',
            'choose_session_placeholder': '— kies een sessie —',
            'choose_session_placeholder_short': '— kies sessie —',
            'no_sessions_90days': 'Geen geplande sessies in de komende 90 dagen.',
            'no_courses_have_sessions': 'Geen van de cursussen heeft de komende 90 dagen geplande sessies.',
            'option_unavailable_suffix': ' · niet beschikbaar',
            'sessions_overlap_hint': 'Eén van de gekozen sessies overlapt met een andere — kies een andere datum/tijd.',
            'combi_session_already_booked': 'Een van de sessies in deze combi staat al in je boeking.',
            'also_interesting': 'Ook interessant (optioneel)',
            'no_session_today': 'Geen beschikbare sessie op deze dag',
            'slots_suffix_static': 'plek(ken)',
            'no_sessions_this_date': 'Geen geplande sessies op deze datum.',
            'combi_unscheduled_explainer': 'Eén of meer onderdelen van <em>%name%</em> staan nog niet ingepland. Vul je gegevens in en we plannen de combi op de gewenste datum, of zo dicht mogelijk bij je keuze.',
            'request_received': 'Aanvraag ontvangen.',
            'combi_already_booked_date': 'Deze combi staat al in je boeking voor deze datum.',
            'legend_available': 'Beschikbaar',
            'legend_almost_full': 'Bijna vol',
            'legend_full': 'Vol',
            'legend_preferred': 'Voorkeursdatum',
            'checkout_title': 'Jouw gegevens',
            'elearning_suffix': '— e-learning',
            'excl_vat_note': 'excl. BTW',
            'excl_vat_combi_note': 'excl. BTW · combi',
            'booking_confirmed_title': 'Boeking bevestigd!',
            'booking_created_title': 'Boeking aangemaakt!',
            'booking_confirmed_text': 'Je boeking is bevestigd. Er is niets te betalen.',
            'complete_payment_text': 'Rond je betaling af om je boeking te bevestigen.',
            'invoice_email_text': 'Je ontvangt per e-mail een factuur met betaallink om je boeking te bevestigen.',
            'on_invoice_title': 'Inschrijving ontvangen!',
            'on_invoice_text': 'We bevestigen je inschrijving zo snel mogelijk. Daarna krijg je de factuur per e-mail.',
            'payment_pending_warning': '<strong>Let op:</strong> je boeking is pas bevestigd zodra je hebt betaald.',
            'view_invoice_btn': 'Factuur bekijken',
            'pay_now_btn': 'Nu betalen',
            'invoice_ref_prefix': 'Factuur: %number%',
        },
        tr: {
            'state_loading': 'Yükleniyor...',
            'state_submitting': 'Gönderiliyor...',
            'state_no_sessions': 'Planlanmış ders yok.',
            'state_config_missing': 'Trainiq widget: yapılandırma eksik.',
            'cta_book': 'Rezervasyon yap',
            'cta_book_and_pay': 'Rezerve et ve öde',
            'cta_close': 'Kapat',
            'cta_back': 'Geri',
            'cta_all_courses': '← Tüm kurslar',
            'field_first_name': 'Ad',
            'field_last_name': 'Soyad',
            'field_email': 'E-posta',
            'field_phone': 'Telefon',
            'field_company_name': 'Şirket (isteğe bağlı)',
            'field_date_of_birth': 'Doğum tarihi',
            'field_street': 'Sokak',
            'field_house_number': 'Numara',
            'field_house_number_suffix': 'Ek',
            'field_postal_code': 'Posta kodu',
            'field_city': 'Şehir',
            'field_note': 'Not (isteğe bağlı)',
            'field_note_placeholder': 'Örn. diyet veya erişilebilirlik istekleri ya da işvereniniz için bir referans.',
            'placeholder_first_name': 'Ahmet',
            'placeholder_last_name': 'Yılmaz',
            'placeholder_email': 'ahmet@ornek.com',
            'placeholder_phone': '0612345678',
            'placeholder_company_name': 'Örnek Şirket',
            'placeholder_dob_pick': 'Tarih seçin',
            'placeholder_street': 'Cadde',
            'placeholder_house_number': '12',
            'placeholder_house_number_suffix': 'A',
            'placeholder_postal_code': '1234AB',
            'placeholder_city': 'Rotterdam',
            'summary_total_excl_vat': 'Toplam (KDV hariç)',
            'error_generic': 'Bir hata oluştu. Lütfen tekrar deneyin.',
        },
        en: {
            'state_loading': 'Loading...',
            'state_submitting': 'Submitting...',
            'state_no_sessions': 'No scheduled sessions.',
            'state_config_missing': 'Trainiq widget: configuration missing.',
            'cta_book': 'Book',
            'cta_book_and_pay': 'Book & Pay',
            'cta_close': 'Close',
            'cta_back': 'Back',
            'cta_all_courses': '← All courses',
            'field_first_name': 'First name',
            'field_last_name': 'Last name',
            'field_email': 'Email',
            'field_phone': 'Phone',
            'field_company_name': 'Company (optional)',
            'field_date_of_birth': 'Date of birth',
            'field_street': 'Street',
            'field_house_number': 'No.',
            'field_house_number_suffix': 'Suffix',
            'field_postal_code': 'Postcode',
            'field_city': 'City',
            'field_note': 'Note (optional)',
            'field_note_placeholder': 'E.g. dietary or accessibility needs, or a reference for your employer.',
            'placeholder_first_name': 'John',
            'placeholder_last_name': 'Smith',
            'placeholder_email': 'john@example.com',
            'placeholder_phone': '0612345678',
            'placeholder_company_name': 'My Company',
            'placeholder_dob_pick': 'Pick a date',
            'placeholder_street': 'High Street',
            'placeholder_house_number': '12',
            'placeholder_house_number_suffix': 'A',
            'placeholder_postal_code': '1234AB',
            'placeholder_city': 'Amsterdam',
            'summary_total_excl_vat': 'Total excl. VAT',
            'discount_label': 'Discount code',
            'discount_placeholder': 'Discount code',
            'discount_apply': 'Apply',
            'discount_remove': 'Remove',
            'discount_applied_all': 'Discount code %code% applied: %pct%% off the course price.',
            'discount_applied_some': 'Discount code %code% applied to %applied%: %pct%% off. Not valid for: %others%.',
            'discount_line': 'Discount %code% (%pct%%)',
            'discount_check_failed': 'The discount code could not be checked. Please try again.',
            'error_generic': 'Something went wrong. Please try again.',
            'traj_load_error': 'Something went wrong while loading the programmes.',
            'traj_empty': 'There are currently no programmes open for enrolment.',
            'traj_leerweg_derde': 'Alternative pathway',
            'traj_level': 'Level %n%',
            'traj_duration_year': '%n% year',
            'traj_duration_years': '%n% years',
            'price_on_request_long': 'Price on request',
            'traj_apply_cta': 'Apply',
            'traj_starts': 'Starts on %dates%',
            'traj_starts_more': 'and %n% more',
            'traj_form_note': 'This is an application, not a final enrolment yet. We will contact you to confirm your place in a class and your placement company.',
            'traj_field_dob': 'Date of birth',
            'traj_field_start_choice': 'When would you like to start?',
            'traj_field_start_free': 'Preferred start date',
            'traj_field_prior': 'Have you completed a previous qualification?',
            'traj_prior_yes': 'Yes',
            'traj_prior_no': 'No',
            'traj_field_prior_which': 'Which qualification?',
            'traj_prior_which_placeholder': 'For example Verzorgende IG, level 3',
            'traj_prior_which_hint': 'Only fill this in if you chose yes.',
            'traj_field_note': 'Placement company / employer + remarks',
            'traj_note_placeholder': 'Which placement company will you (or would you like to) work at? Other questions are welcome here too.',
            'traj_field_payment': 'How would you like to pay?',
            'traj_pay_once': 'At once: %amount%',
            'traj_pay_instalments': 'In %n% instalments of %each% (total %total%)',
            'traj_price_line': 'Cost: %amount%',
            'traj_terms': 'I agree to the',
            'traj_terms_link': 'terms and conditions',
            'traj_submit': 'Send application',
            'traj_sending': 'Sending…',
            'traj_thanks_title': 'Thank you for applying, %name%!',
            'traj_thanks_body': 'We have received your application for %programme%. You will get a confirmation by e-mail. After that we will contact you.',
            'traj_date_hint': 'dd-mm-yyyy',
            'err_courses_load': 'Could not load courses.',
            'err_availability_load': 'Could not load availability.',
            'course_options_heading': 'Extra options',
            'course_options_excl_vat': 'excl. VAT',
            'after_add_title': 'Added to your booking',
            'after_add_sub': 'Add another course?',
            'after_add_checkout_btn': 'No, check out now',
            'after_add_more_btn': 'Yes, add another course',
            'cart_chip_aria': 'View booking',
            'cart_title': 'Your booking',
            'cart_item_one': '%n% item',
            'cart_item_other': '%n% items',
            'cart_elearning_online': 'E-learning · online',
            'days_count_plural': '%n% days',
            'day_row_prefix': 'Day %n%',
            'view_days': 'View %n% days',
            'dp_month_tooltip': 'Click for month/year',
            'combi_badge': 'Combo',
            'n_courses_one': '%n% course',
            'n_courses_other': '%n% courses',
            'addon_count_one': ' + %n% add-on',
            'addon_count_other': ' + %n% add-ons',
            'aria_remove': 'Remove',
            'search_placeholder': 'Search courses...',
            'search_aria': 'Search courses',
            'filter_chip_label': 'Filter:',
            'combi_section_heading': 'Course bundles',
            'discount_badge': 'discount',
            'combi_card_badge': 'Bundle',
            'combi_contents_label': 'Contents (%count%)',
            'more_suffix': '+ %n% more',
            'savings_prefix': 'Save %amount%',
            'cta_view': 'View',
            'no_courses_found': 'No courses found.',
            'cta_request': 'Request',
            'price_on_request_short': 'On request',
            'upcoming_dates_label': 'Upcoming dates',
            'slots_free_suffix': '%n% available',
            'more_dates_one': '+%n% more date',
            'more_dates_other': '+%n% more dates',
            'elearning_direct': 'E-learning — start right away',
            'no_dates_request': 'No dates scheduled yet — request a date',
            'custom_quote': 'Custom — request a quote',
            'coming_soon': 'Coming soon',
            'catalog_title': 'Choose a course',
            'invalid_course_slug': 'Course <code>%slug%</code> not found. Check the slug in your Trainiq admin.',
            'combi_discount_heading': 'Bundles with a discount',
            'advantage_suffix': '%amount% savings',
            'category_other': 'Other',
            'cat_safety': 'Safety',
            'cat_logistics': 'Logistics',
            'cat_healthcare': 'Healthcare',
            'cat_code95': 'Code 95',
            'cat_inspection': 'Inspection',
            'online_start_now': 'Online — start right away',
            'max_participants': 'max %n% participants',
            'badge_elearning': 'E-learning',
            'badge_hybrid': 'Blended',
            'practical_day_badge': 'practical day',
            'blended_explainer': '<strong>This course has an online part and a practical day.</strong> You take the theory part online, at your own pace. After that, you come in once for the practical day — pick the date below. You get access to the online part right after booking.',
            'elearning_explainer': '<strong>E-learning.</strong> You take this course online, at your own pace. After payment you\'ll receive your login details by email.',
            'in_cart_btn': 'In cart',
            'book_now_btn': 'Book now',
            'elearning_not_bookable': 'This e-learning course isn\'t available for booking yet.',
            'price_request_intro': '<strong>Price on request.</strong> Fill in your details and we\'ll get in touch as soon as possible.',
            'honeypot_label': 'Website (leave blank)',
            'field_number_of_people': 'Number of people',
            'field_preferred_date_optional': 'Preferred date (optional)',
            'field_message_optional': 'Message (optional)',
            'req_send_button': 'Send request',
            'sending_ellipsis': 'Sending...',
            'req_submit_button': 'Submit request',
            'contact_1day': 'We\'ll be in touch within 1 business day.',
            'contact_1day_schedule': 'We\'ll be in touch within 1 business day to schedule the session.',
            'thanks_title': 'Thank you!',
            'generic_error_retry_2': 'Something went wrong. Please try again.',
            'request_send_failed': 'Could not send the request. Please try again.',
            'back_to_calendar': '← Back to calendar',
            'no_session_this_date': 'No session scheduled on this date.',
            'preferred_date_explainer': 'Request this preferred date. We\'ll be in touch within 1 business day to schedule the session — on that day or as close to it as possible. You\'ll get a payment link once the date is confirmed.',
            'expected_price': 'Expected price: %amount%',
            'busy_ellipsis': 'Working…',
            'request_failed_retry': 'Request failed, please try again.',
            'request_received_title': 'Request received',
            'network_error_retry': 'Network error, please try again.',
            'back_to_overview': '← Back to overview',
            'course_in_combi': 'This course is part of a bundle:',
            'save_amount_inline': '· save %amount%',
            'combi_together_cheaper': '%n% courses together, often cheaper than booking separately.',
            'view_combi_cta': 'View bundle →',
            'no_sessions_title': 'No sessions scheduled',
            'no_sessions_body': 'There are currently no sessions scheduled for this course.',
            'today_label': 'today',
            'slots_one': '%n% spot',
            'slots_other': '%n% spots',
            'add_to_cart_btn': 'Add',
            'add_to_booking_btn': 'Add to booking',
            'no_suitable_date_q': 'Can\'t find a suitable date?',
            'request_other_date_btn': '📅 Request another date',
            'alt_date_hint': 'Pick a date that works for you — we\'ll schedule a session as close to it as possible.',
            'request_as_company_q': 'Request as a company?',
            'request_for_company_btn': 'Submit a request for your company',
            'incompany_hint': 'Fill in the company and student details. You\'ll receive a proposal within 1 business day.',
            'request_as_company_suffix': '— request as a company',
            'slide_back_generic': '← Back',
            'business_request_intro': '<strong>Request for your company.</strong> Fill in the company and student details. You\'ll get a proposal with pricing within 1 business day.',
            'section_company': 'Company',
            'field_company_full_name': 'Company name',
            'field_kvk_number': 'Company registration number (optional)',
            'field_contact_name': 'Contact name',
            'section_invoice_address': 'Billing address',
            'field_house_number_full': 'House number',
            'section_location': 'Location',
            'locations_loading': 'Loading locations…',
            'section_students': 'Students',
            'add_student_btn': '+ Add student',
            'field_preferred_date': 'Preferred date',
            'field_message_wishes': 'Message / specific requests (optional)',
            'location_fallback': 'Location %n%',
            'onsite_incompany_option': 'At our company location (incompany)',
            'select_preferred_date': 'Select a preferred date.',
            'session_already_in_booking': 'This session is already in your booking.',
            'savings_vs_separate': 'You save %amount% compared to booking separately',
            'choose_session_placeholder': '— choose a session —',
            'choose_session_placeholder_short': '— choose session —',
            'no_sessions_90days': 'No sessions scheduled in the next 90 days.',
            'no_courses_have_sessions': 'None of the courses have sessions scheduled in the next 90 days.',
            'option_unavailable_suffix': ' · unavailable',
            'sessions_overlap_hint': 'One of the selected sessions overlaps with another — choose a different date/time.',
            'combi_session_already_booked': 'One of the sessions in this bundle is already in your booking.',
            'also_interesting': 'Also interesting (optional)',
            'no_session_today': 'No session available on this day',
            'slots_suffix_static': 'spot(s)',
            'no_sessions_this_date': 'No sessions scheduled on this date.',
            'combi_unscheduled_explainer': 'One or more parts of <em>%name%</em> haven\'t been scheduled yet. Fill in your details and we\'ll schedule the bundle on your preferred date, or as close to it as possible.',
            'request_received': 'Request received.',
            'combi_already_booked_date': 'This bundle is already in your booking for this date.',
            'legend_available': 'Available',
            'legend_almost_full': 'Almost full',
            'legend_full': 'Full',
            'legend_preferred': 'Preferred date',
            'checkout_title': 'Your details',
            'elearning_suffix': '— e-learning',
            'excl_vat_note': 'excl. VAT',
            'excl_vat_combi_note': 'excl. VAT · bundle',
            'booking_confirmed_title': 'Booking confirmed!',
            'booking_created_title': 'Booking created!',
            'booking_confirmed_text': 'Your booking is confirmed. There is nothing to pay.',
            'complete_payment_text': 'Complete your payment to confirm your booking.',
            'invoice_email_text': 'You\'ll receive an invoice by email with a payment link to confirm your booking.',
            'on_invoice_title': 'Registration received!',
            'on_invoice_text': 'We will confirm your registration as soon as we can. You will then receive the invoice by email.',
            'payment_pending_warning': '<strong>Note:</strong> your booking is only confirmed once you\'ve paid.',
            'view_invoice_btn': 'View invoice',
            'pay_now_btn': 'Pay now',
            'invoice_ref_prefix': 'Invoice: %number%',
        },
        de: {
            'state_loading': 'Wird geladen...',
            'state_submitting': 'Wird gesendet...',
            'state_no_sessions': 'Keine geplanten Kurstermine.',
            'state_config_missing': 'Trainiq-Widget: Konfiguration fehlt.',
            'cta_book': 'Buchen',
            'cta_book_and_pay': 'Buchen & bezahlen',
            'cta_close': 'Schließen',
            'cta_back': 'Zurück',
            'cta_all_courses': '← Alle Kurse',
            'field_first_name': 'Vorname',
            'field_last_name': 'Nachname',
            'field_email': 'E-Mail',
            'field_phone': 'Telefon',
            'field_company_name': 'Firma (optional)',
            'field_date_of_birth': 'Geburtsdatum',
            'field_street': 'Straße',
            'field_house_number': 'Nr.',
            'field_house_number_suffix': 'Zusatz',
            'field_postal_code': 'PLZ',
            'field_city': 'Ort',
            'field_note': 'Anmerkung (optional)',
            'field_note_placeholder': 'Z. B. Ernährungswünsche, Hinweise zur Barrierefreiheit oder eine Referenz für Ihren Arbeitgeber.',
            'placeholder_first_name': 'Max',
            'placeholder_last_name': 'Mustermann',
            'placeholder_email': 'max@example.com',
            'placeholder_phone': '0612345678',
            'placeholder_company_name': 'Meine Firma',
            'placeholder_dob_pick': 'Datum wählen',
            'placeholder_street': 'Musterstraße',
            'placeholder_house_number': '12',
            'placeholder_house_number_suffix': 'A',
            'placeholder_postal_code': '12345',
            'placeholder_city': 'Musterstadt',
            'summary_total_excl_vat': 'Gesamt exkl. MwSt.',
            'discount_label': 'Rabattcode',
            'discount_placeholder': 'Rabattcode',
            'discount_apply': 'Einlösen',
            'discount_remove': 'Entfernen',
            'discount_applied_all': 'Rabattcode %code% eingelöst: %pct%% Rabatt auf den Kurspreis.',
            'discount_applied_some': 'Rabattcode %code% eingelöst für %applied%: %pct%% Rabatt. Gilt nicht für: %others%.',
            'discount_line': 'Rabatt %code% (%pct%%)',
            'discount_check_failed': 'Der Rabattcode konnte nicht geprüft werden. Bitte versuchen Sie es noch einmal.',
            'error_generic': 'Etwas ist schiefgelaufen. Bitte versuchen Sie es erneut.',
            'traj_load_error': 'Beim Laden der Lehrgänge ist ein Fehler aufgetreten.',
            'traj_empty': 'Derzeit sind keine Lehrgänge für die Einschreibung geöffnet.',
            'traj_leerweg_derde': 'Dritter Lernweg',
            'traj_level': 'Niveau %n%',
            'traj_duration_year': '%n% Jahr',
            'traj_duration_years': '%n% Jahre',
            'price_on_request_long': 'Preis auf Anfrage',
            'traj_apply_cta': 'Anmelden',
            'traj_starts': 'Beginn am %dates%',
            'traj_starts_more': 'und %n% weitere',
            'traj_form_note': 'Dies ist eine Anmeldung, noch keine verbindliche Einschreibung. Wir melden uns bei Ihnen, um Ihren Platz in einer Klasse und Ihren Lehrbetrieb zu bestätigen.',
            'traj_field_dob': 'Geburtsdatum',
            'traj_field_start_choice': 'Wann möchten Sie beginnen?',
            'traj_field_start_free': 'Gewünschtes Startdatum',
            'traj_field_prior': 'Haben Sie bereits eine Ausbildung abgeschlossen?',
            'traj_prior_yes': 'Ja',
            'traj_prior_no': 'Nein',
            'traj_field_prior_which': 'Welche Ausbildung?',
            'traj_prior_which_placeholder': 'Zum Beispiel Verzorgende IG, Niveau 3',
            'traj_prior_which_hint': 'Nur ausfüllen, wenn Sie „Ja“ gewählt haben.',
            'traj_field_note': 'Lehrbetrieb / Arbeitgeber + Anmerkungen',
            'traj_note_placeholder': 'In welchem Lehrbetrieb arbeiten Sie (oder möchten Sie arbeiten)? Weitere Fragen können Sie hier ebenfalls stellen.',
            'traj_field_payment': 'Wie möchten Sie bezahlen?',
            'traj_pay_once': 'Einmalig: %amount%',
            'traj_pay_instalments': 'In %n% Raten zu je %each% (gesamt %total%)',
            'traj_price_line': 'Kosten: %amount%',
            'traj_terms': 'Ich akzeptiere die',
            'traj_terms_link': 'Allgemeinen Geschäftsbedingungen',
            'traj_submit': 'Anmeldung senden',
            'traj_sending': 'Wird gesendet…',
            'traj_thanks_title': 'Vielen Dank für Ihre Anmeldung, %name%!',
            'traj_thanks_body': 'Wir haben Ihre Anmeldung für %programme% erhalten. Sie erhalten eine Bestätigung per E-Mail. Danach melden wir uns bei Ihnen.',
            'traj_date_hint': 'TT.MM.JJJJ',
            'err_courses_load': 'Kurse konnten nicht geladen werden.',
            'err_availability_load': 'Verfügbarkeit konnte nicht geladen werden.',
            'course_options_heading': 'Zusatzoptionen',
            'course_options_excl_vat': 'exkl. MwSt.',
            'after_add_title': 'Zu Ihrer Buchung hinzugefügt',
            'after_add_sub': 'Weiteren Kurs hinzufügen?',
            'after_add_checkout_btn': 'Nein, jetzt zur Kasse',
            'after_add_more_btn': 'Ja, weiteren Kurs hinzufügen',
            'cart_chip_aria': 'Buchung ansehen',
            'cart_title': 'Ihre Buchung',
            'cart_item_one': '%n% Position',
            'cart_item_other': '%n% Positionen',
            'cart_elearning_online': 'E-Learning · online',
            'days_count_plural': '%n% Tage',
            'day_row_prefix': 'Tag %n%',
            'view_days': '%n% Tage ansehen',
            'dp_month_tooltip': 'Klicken für Monat/Jahr',
            'combi_badge': 'Kombi',
            'n_courses_one': '%n% Kurs',
            'n_courses_other': '%n% Kurse',
            'addon_count_one': ' + %n% Zusatzoption',
            'addon_count_other': ' + %n% Zusatzoptionen',
            'aria_remove': 'Entfernen',
            'search_placeholder': 'Kurse suchen...',
            'search_aria': 'Kurse suchen',
            'filter_chip_label': 'Filter:',
            'combi_section_heading': 'Kombikurse',
            'discount_badge': 'Rabatt',
            'combi_card_badge': 'Kombikurs',
            'combi_contents_label': 'Inhalt (%count%)',
            'more_suffix': '+ %n% weitere',
            'savings_prefix': '%amount% sparen',
            'cta_view': 'Ansehen',
            'no_courses_found': 'Keine Kurse gefunden.',
            'cta_request': 'Anfragen',
            'price_on_request_short': 'Auf Anfrage',
            'upcoming_dates_label': 'Nächste Termine',
            'slots_free_suffix': '%n% frei',
            'more_dates_one': '+%n% weiterer Termin',
            'more_dates_other': '+%n% weitere Termine',
            'elearning_direct': 'E-Learning — sofort starten',
            'no_dates_request': 'Noch keine Termine geplant — Termin anfragen',
            'custom_quote': 'Individuell — Angebot anfragen',
            'coming_soon': 'Demnächst verfügbar',
            'catalog_title': 'Kurs wählen',
            'invalid_course_slug': 'Kurs <code>%slug%</code> nicht gefunden. Prüfen Sie den Slug in Ihrem Trainiq-Admin.',
            'combi_discount_heading': 'Kombikurse mit Rabatt',
            'advantage_suffix': '%amount% Ersparnis',
            'category_other': 'Sonstiges',
            'cat_safety': 'Sicherheit',
            'cat_logistics': 'Logistik',
            'cat_healthcare': 'Gesundheitswesen',
            'cat_code95': 'Code 95',
            'cat_inspection': 'Prüfung',
            'online_start_now': 'Online — sofort starten',
            'max_participants': 'max. %n% Teilnehmende',
            'badge_elearning': 'E-Learning',
            'badge_hybrid': 'Blended Learning',
            'practical_day_badge': 'Praxistag',
            'blended_explainer': '<strong>Dieser Kurs besteht aus einem Online-Teil und einem Praxistag.</strong> Den Theorieteil absolvieren Sie online, in Ihrem eigenen Tempo. Danach kommen Sie einmal zum Praxistag — wählen Sie unten das Datum. Zugang zum Online-Teil erhalten Sie direkt nach der Buchung.',
            'elearning_explainer': '<strong>E-Learning.</strong> Sie absolvieren diesen Kurs online, in Ihrem eigenen Tempo. Nach der Zahlung erhalten Sie Ihre Zugangsdaten per E-Mail.',
            'in_cart_btn': 'In der Buchung',
            'book_now_btn': 'Jetzt buchen',
            'elearning_not_bookable': 'Dieser E-Learning-Kurs ist noch nicht buchbar.',
            'price_request_intro': '<strong>Preis auf Anfrage.</strong> Geben Sie Ihre Daten ein, wir melden uns so bald wie möglich bei Ihnen.',
            'honeypot_label': 'Website (leer lassen)',
            'field_number_of_people': 'Anzahl Personen',
            'field_preferred_date_optional': 'Wunschtermin (optional)',
            'field_message_optional': 'Nachricht (optional)',
            'req_send_button': 'Anfrage senden',
            'sending_ellipsis': 'Wird gesendet...',
            'req_submit_button': 'Anfrage absenden',
            'contact_1day': 'Wir melden uns innerhalb von 1 Werktag bei Ihnen.',
            'contact_1day_schedule': 'Wir melden uns innerhalb von 1 Werktag bei Ihnen, um den Kurstermin zu planen.',
            'thanks_title': 'Vielen Dank!',
            'generic_error_retry_2': 'Etwas ist schiefgelaufen. Bitte versuchen Sie es erneut.',
            'request_send_failed': 'Die Anfrage konnte nicht gesendet werden. Bitte versuchen Sie es erneut.',
            'back_to_calendar': '← Zurück zum Kalender',
            'no_session_this_date': 'An diesem Datum ist kein Kurstermin geplant.',
            'preferred_date_explainer': 'Fragen Sie diesen Wunschtermin an. Wir melden uns innerhalb von 1 Werktag bei Ihnen, um den Kurstermin zu planen — an diesem Tag oder so nah wie möglich daran. Sobald der Termin bestätigt ist, erhalten Sie einen Zahlungslink.',
            'expected_price': 'Voraussichtlicher Preis: %amount%',
            'busy_ellipsis': 'Wird bearbeitet…',
            'request_failed_retry': 'Anfrage fehlgeschlagen, bitte versuchen Sie es erneut.',
            'request_received_title': 'Anfrage erhalten',
            'network_error_retry': 'Netzwerkfehler, bitte versuchen Sie es erneut.',
            'back_to_overview': '← Zurück zur Übersicht',
            'course_in_combi': 'Dieser Kurs ist Teil eines Kombikurses:',
            'save_amount_inline': '· %amount% sparen',
            'combi_together_cheaper': '%n% Kurse zusammen, oft günstiger als einzeln gebucht.',
            'view_combi_cta': 'Kombikurs ansehen →',
            'no_sessions_title': 'Keine Kurstermine geplant',
            'no_sessions_body': 'Für diesen Kurs sind derzeit keine Kurstermine geplant.',
            'today_label': 'heute',
            'slots_one': '%n% Platz',
            'slots_other': '%n% Plätze',
            'add_to_cart_btn': 'Hinzufügen',
            'add_to_booking_btn': 'Zur Buchung hinzufügen',
            'no_suitable_date_q': 'Kein passender Termin dabei?',
            'request_other_date_btn': '📅 Anderen Termin anfragen',
            'alt_date_hint': 'Wählen Sie ein Datum, das Ihnen passt — wir planen einen Kurstermin so nah wie möglich daran.',
            'request_as_company_q': 'Als Unternehmen anfragen?',
            'request_for_company_btn': 'Anfrage für Ihr Unternehmen stellen',
            'incompany_hint': 'Geben Sie die Daten des Unternehmens und der Teilnehmenden ein. Innerhalb von 1 Werktag erhalten Sie ein Angebot.',
            'request_as_company_suffix': '— als Unternehmen anfragen',
            'slide_back_generic': '← Zurück',
            'business_request_intro': '<strong>Anfrage für Ihr Unternehmen.</strong> Geben Sie die Daten des Unternehmens und der Teilnehmenden ein. Innerhalb von 1 Werktag erhalten Sie ein Angebot mit Preisen.',
            'section_company': 'Unternehmen',
            'field_company_full_name': 'Firmenname',
            'field_kvk_number': 'Handelsregisternummer (optional)',
            'field_contact_name': 'Ansprechperson',
            'section_invoice_address': 'Rechnungsadresse',
            'field_house_number_full': 'Hausnummer',
            'section_location': 'Standort',
            'locations_loading': 'Standorte werden geladen…',
            'section_students': 'Teilnehmende',
            'add_student_btn': '+ Teilnehmer/in hinzufügen',
            'field_preferred_date': 'Wunschtermin',
            'field_message_wishes': 'Nachricht / besondere Wünsche (optional)',
            'location_fallback': 'Standort %n%',
            'onsite_incompany_option': 'Bei uns im Unternehmen (inhouse)',
            'select_preferred_date': 'Wählen Sie einen Wunschtermin.',
            'session_already_in_booking': 'Dieser Kurstermin ist bereits in Ihrer Buchung.',
            'savings_vs_separate': 'Sie sparen %amount% gegenüber einer Einzelbuchung',
            'choose_session_placeholder': '— Kurstermin wählen —',
            'choose_session_placeholder_short': '— Termin wählen —',
            'no_sessions_90days': 'In den nächsten 90 Tagen sind keine Kurstermine geplant.',
            'no_courses_have_sessions': 'Für keinen der Kurse sind in den nächsten 90 Tagen Kurstermine geplant.',
            'option_unavailable_suffix': ' · nicht verfügbar',
            'sessions_overlap_hint': 'Einer der gewählten Kurstermine überschneidet sich mit einem anderen — wählen Sie ein anderes Datum oder eine andere Uhrzeit.',
            'combi_session_already_booked': 'Einer der Kurstermine dieses Kombikurses ist bereits in Ihrer Buchung.',
            'also_interesting': 'Auch interessant (optional)',
            'no_session_today': 'An diesem Tag ist kein Kurstermin verfügbar',
            'slots_suffix_static': 'Platz/Plätze',
            'no_sessions_this_date': 'An diesem Datum sind keine Kurstermine geplant.',
            'combi_unscheduled_explainer': 'Ein oder mehrere Teile von <em>%name%</em> sind noch nicht geplant. Geben Sie Ihre Daten ein, wir planen den Kombikurs an Ihrem Wunschtermin oder so nah wie möglich daran.',
            'request_received': 'Anfrage erhalten.',
            'combi_already_booked_date': 'Dieser Kombikurs ist für dieses Datum bereits in Ihrer Buchung.',
            'legend_available': 'Verfügbar',
            'legend_almost_full': 'Fast ausgebucht',
            'legend_full': 'Ausgebucht',
            'legend_preferred': 'Wunschtermin',
            'checkout_title': 'Ihre Daten',
            'elearning_suffix': '— E-Learning',
            'excl_vat_note': 'exkl. MwSt.',
            'excl_vat_combi_note': 'exkl. MwSt. · Kombikurs',
            'booking_confirmed_title': 'Buchung bestätigt!',
            'booking_created_title': 'Buchung erstellt!',
            'booking_confirmed_text': 'Ihre Buchung ist bestätigt. Es ist nichts zu bezahlen.',
            'complete_payment_text': 'Schließen Sie die Zahlung ab, um Ihre Buchung zu bestätigen.',
            'invoice_email_text': 'Sie erhalten per E-Mail eine Rechnung mit einem Zahlungslink, um Ihre Buchung zu bestätigen.',
            'on_invoice_title': 'Anmeldung erhalten!',
            'on_invoice_text': 'Wir bestätigen Ihre Anmeldung so bald wie möglich. Danach erhalten Sie die Rechnung per E-Mail.',
            'payment_pending_warning': '<strong>Hinweis:</strong> Ihre Buchung ist erst nach der Zahlung bestätigt.',
            'view_invoice_btn': 'Rechnung ansehen',
            'pay_now_btn': 'Jetzt bezahlen',
            'invoice_ref_prefix': 'Rechnung: %number%',
        },
    };

    /**
     * The language the chrome renders in, most specific source first:
     *
     *   1. data-tiq-locale on the embed  — an explicit decision by whoever
     *      placed the widget; a bilingual host site needs this to win.
     *   2. the TENANT's language from /api/widget-config — applied a moment
     *      later by applyTenantLocale(), because it costs a request.
     *   3. data-default-locale: the tenant's language as the WordPress plugin
     *      last heard it. Not a pin; it is what shows until (2) answers, and
     *      when (2) cannot, a "could not load" among it.
     *   4. <html lang> on the host page.
     *   5. nl.
     *
     * (4) used to be the best available, which is how a Dutch WordPress page
     * came to draw Dutch buttons around an English South-African catalogue.
     * Only the language portion ("nl" from "nl-NL") is kept — the i18n table
     * is keyed by ISO-639-1.
     */
    function detectLocale(container) {
        var raw = container.dataset.tiqLocale
            || container.dataset.locale
            || container.dataset.defaultLocale
            || (document.documentElement && document.documentElement.lang)
            || 'nl';
        var code = String(raw).toLowerCase().split(/[-_]/)[0];
        return I18N[code] ? code : 'nl';
    }

    /** True when the embed pinned a language and the tenant must not override it. */
    function localeIsPinned(container) {
        return !!(container.dataset.tiqLocale || container.dataset.locale);
    }

    /**
     * Translate a key for the current state's locale, falling through to
     * the NL bron on a miss. params is an optional object whose values
     * replace %name%-style placeholders in the resolved string.
     */
    function t(state, key, params) {
        var locale = (state && state.locale) || 'nl';
        var msg = (I18N[locale] && I18N[locale][key]) || I18N.nl[key] || key;
        if (params) {
            for (var k in params) {
                if (Object.prototype.hasOwnProperty.call(params, k)) {
                    msg = msg.split('%' + k + '%').join(params[k]);
                }
            }
        }
        return msg;
    }

    document.addEventListener('DOMContentLoaded', function () {
        document.querySelectorAll('.trainiq-booking-widget').forEach(initWidget);
    });

    // Exposed so page builders (Elementor) can re-init the widget after the
    // preview iframe re-renders the container — DOMContentLoaded only fires
    // once per page load, so we need an explicit re-init hook. Idempotent:
    // initWidget() replaces the container's innerHTML, so repeated calls
    // are safe.
    window.trainiqInitWidget = initWidget;
    window.trainiqInitAllWidgets = function (root) {
        (root || document).querySelectorAll('.trainiq-booking-widget').forEach(initWidget);
    };

    // ─── Custom datepicker (tiq-dp-*) ─────────────────────────────────
    // Ported from templates/_components/datepicker_assets.html.twig —
    // same markup pattern so it behaves identically to the admin one.
    // Portals the popover to <body> so it escapes the modal's overflow
    // clipping. Scoped to elements with [data-datepicker].
    (function () {
        const dpMonths = MONTHS_NL; // locale-aware (see module-level MONTHS_NL)
        const dpState = new WeakMap();

        function dpFormat(dateStr) {
            if (!dateStr) return '';
            const d = new Date(dateStr + 'T00:00:00');
            return d.getDate() + ' ' + dpMonths[d.getMonth()] + ' ' + d.getFullYear();
        }

        function dpPositionPop(wrap) {
            const pop = wrap._tiqDpPop;
            if (!pop) return;
            const r = wrap.getBoundingClientRect();
            const vh = window.innerHeight;
            pop.style.position = 'fixed';
            // Prefer opening below, flip above if it would overflow.
            const popH = pop.offsetHeight || 320;
            const openAbove = r.bottom + popH + 8 > vh && r.top > popH + 8;
            pop.style.top = (openAbove ? (r.top - popH - 4) : (r.bottom + 4)) + 'px';
            pop.style.left = r.left + 'px';
        }

        function dpClose(wrap) {
            if (!wrap) return;
            const pop = wrap._tiqDpPop;
            const home = wrap._tiqDpHome;
            if (pop) {
                pop.style.display = 'none';
                pop.style.position = '';
                pop.style.top = '';
                pop.style.left = '';
                pop._tiqDpWrap = null;
                if (home) home.appendChild(pop);
                wrap._tiqDpPop = null;
                wrap._tiqDpHome = null;
            }
        }

        function dpCloseAll() {
            document.querySelectorAll('[data-datepicker]').forEach(dpClose);
        }

        function dpToggle(wrap) {
            // Open-only: clicks on an already-open input must not close
            // the popover (the visitor may be repositioning the caret to
            // fix a typo). Close via outside-click, Esc or by picking.
            if (wrap._tiqDpPop) return;
            dpCloseAll();
            const pop = wrap.querySelector('.tiq-dp-popover');
            wrap._tiqDpHome = pop.parentNode;
            wrap._tiqDpPop = pop;
            pop._tiqDpWrap = wrap;
            document.body.appendChild(pop);
            dpRender(wrap);
            pop.style.display = 'block';
            dpPositionPop(wrap);
        }

        // Typed-input parser — same accepted formats as the shared admin
        // datepicker so the visitor can either pick or type a DOB. Accepts
        // DD-MM-YYYY, D/M/YYYY, ISO and 8-digit DDMMYYYY shorthand.
        function dpParseTyped(raw) {
            const s = (raw || '').trim();
            if (!s) return null;
            let m;
            if ((m = /^(\d{2})(\d{2})(\d{4})$/.exec(s))) return dpValidate(+m[3], +m[2], +m[1]);
            if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s)))   return dpValidate(+m[1], +m[2], +m[3]);
            if ((m = /^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})$/.exec(s))) return dpValidate(+m[3], +m[2], +m[1]);
            return null;
        }

        function dpValidate(y, m, d) {
            if (m < 1 || m > 12 || d < 1 || d > 31) return null;
            const probe = new Date(Date.UTC(y, m - 1, d));
            if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== m - 1 || probe.getUTCDate() !== d) return null;
            return { y, m, d, iso: y + '-' + String(m).padStart(2,'0') + '-' + String(d).padStart(2,'0') };
        }

        function dpAcceptTyped(input) {
            const wrap = input.closest('[data-datepicker]');
            if (!wrap) return;
            const hidden = wrap.querySelector('.tiq-dp-value');
            const parsed = dpParseTyped(input.value);
            if (!parsed) {
                if (input.value.trim() === '' && hidden) hidden.value = '';
                return;
            }
            if (hidden) {
                hidden.value = parsed.iso;
                hidden.dispatchEvent(new Event('change', { bubbles: true }));
            }
            const state = dpState.get(wrap) || { view: 'days' };
            state.year = parsed.y;
            state.month = parsed.m - 1;
            state.view = 'days';
            dpState.set(wrap, state);
            if (wrap._tiqDpPop) dpRender(wrap);
        }

        function dpRender(wrap) {
            const valueInput = wrap.querySelector('.tiq-dp-value');
            const pop = wrap._tiqDpPop || wrap.querySelector('.tiq-dp-popover');
            const today = new Date(); today.setHours(0,0,0,0);

            let state = dpState.get(wrap);
            if (!state) {
                const initial = valueInput.value ? new Date(valueInput.value + 'T00:00:00') : today;
                // Default to year view on first open for DOB pickers so
                // the visitor lands on the fast year-picker straight away.
                const startView = wrap.dataset.maxToday === '1' && !valueInput.value ? 'years' : 'days';
                state = { year: initial.getFullYear(), month: initial.getMonth(), view: startView };
                dpState.set(wrap, state);
            }

            if (state.view === 'years') {
                let html = '<div class="tiq-dp-header">';
                html += '<button type="button" data-nav="year-prev">←</button>';
                html += '<div class="tiq-dp-month-label" data-nav="years-to-days">' + (state.year - 5) + ' — ' + (state.year + 6) + '</div>';
                html += '<button type="button" data-nav="year-next">→</button>';
                html += '</div><div class="tiq-dp-years">';
                for (let y = state.year - 5; y <= state.year + 6; y++) {
                    const cls = ['tiq-dp-year'];
                    if (y === state.year) cls.push('selected');
                    html += '<div class="' + cls.join(' ') + '" data-year="' + y + '">' + y + '</div>';
                }
                html += '</div>';
                pop.innerHTML = html;
                dpPositionPop(wrap);
                return;
            }

            if (state.view === 'months') {
                let html = '<div class="tiq-dp-header">';
                html += '<button type="button" data-nav="year-prev-single">←</button>';
                html += '<div class="tiq-dp-month-label" data-nav="months-to-years">' + state.year + '</div>';
                html += '<button type="button" data-nav="year-next-single">→</button>';
                html += '</div><div class="tiq-dp-months">';
                for (let m = 0; m < 12; m++) {
                    const cls = ['tiq-dp-month'];
                    if (m === state.month) cls.push('selected');
                    html += '<div class="' + cls.join(' ') + '" data-month="' + m + '">' + dpMonths[m].slice(0, 3) + '</div>';
                }
                html += '</div>';
                pop.innerHTML = html;
                dpPositionPop(wrap);
                return;
            }

            const selected = valueInput.value;
            const todayStr = today.getFullYear() + '-' + String(today.getMonth()+1).padStart(2,'0') + '-' + String(today.getDate()).padStart(2,'0');
            const maxToday = wrap.dataset.maxToday === '1';

            let html = '<div class="tiq-dp-header">';
            html += '<button type="button" data-nav="month-prev">←</button>';
            html += '<div class="tiq-dp-month-label" data-nav="days-to-months" title="' + wt('dp_month_tooltip') + '">' + dpMonths[state.month] + ' ' + state.year + '</div>';
            html += '<button type="button" data-nav="month-next">→</button>';
            html += '</div>';
            html += '<div class="tiq-dp-weekdays">';
            DAYS_NL.forEach(d => html += '<div class="tiq-dp-weekday">' + d + '</div>');
            html += '</div><div class="tiq-dp-grid">';

            const firstDay = new Date(state.year, state.month, 1);
            let startDay = firstDay.getDay();
            startDay = startDay === 0 ? 6 : startDay - 1;
            const daysInMonth = new Date(state.year, state.month + 1, 0).getDate();

            for (let i = 0; i < startDay; i++) html += '<div class="tiq-dp-day empty"></div>';
            for (let d = 1; d <= daysInMonth; d++) {
                const dateStr = state.year + '-' + String(state.month + 1).padStart(2,'0') + '-' + String(d).padStart(2,'0');
                const cls = ['tiq-dp-day'];
                if (dateStr === selected) cls.push('selected');
                if (dateStr === todayStr) cls.push('today');
                if (maxToday && dateStr > todayStr) {
                    html += '<div class="tiq-dp-day empty" style="opacity:0.25;">' + d + '</div>';
                } else {
                    html += '<div class="' + cls.join(' ') + '" data-date="' + dateStr + '">' + d + '</div>';
                }
            }
            html += '</div>';
            pop.innerHTML = html;
            dpPositionPop(wrap);
        }

        function dpPick(wrap, dateStr) {
            const valueInput = wrap.querySelector('.tiq-dp-value');
            valueInput.value = dateStr;
            wrap.querySelector('.tiq-dp-display').value = dpFormat(dateStr);
            dpClose(wrap);
            valueInput.dispatchEvent(new Event('change', { bubbles: true }));
        }

        // Delegated input listener — every .tiq-dp-display is typeable
        // now; on each keystroke we parse + push to the hidden ISO value
        // and re-render the popover so the calendar reflects the typed
        // month. No per-call-site wiring needed.
        document.addEventListener('input', function (e) {
            const input = e.target && e.target.closest && e.target.closest('.tiq-dp-display');
            if (!input) return;
            dpAcceptTyped(input);
        });

        // On focus, strip the historical `readonly` so typing works even
        // if a render path still ships the old attribute, and reformat
        // on blur so the visitor sees "12 maart 1990" after picking or
        // typing.
        document.addEventListener('focusin', function (e) {
            const input = e.target && e.target.closest && e.target.closest('.tiq-dp-display');
            if (!input) return;
            if (input.readOnly) input.readOnly = false;
            // Select all on initial focus so a click on a pre-filled
            // input primes the visitor to type over it. Deferred past
            // mousedown's caret placement; clicks on an already-focused
            // input don't refire focusin, so caret repositioning still
            // works for mid-edit fixes.
            if (input.value) {
                setTimeout(function () { input.select(); }, 0);
            }
        });
        document.addEventListener('focusout', function (e) {
            const input = e.target && e.target.closest && e.target.closest('.tiq-dp-display');
            if (!input) return;
            const wrap = input.closest('[data-datepicker]');
            if (!wrap) return;
            const hidden = wrap.querySelector('.tiq-dp-value');
            if (hidden && hidden.value) input.value = dpFormat(hidden.value);
        });

        // Single delegated click handler — handles opening the picker
        // from the display input, AND all clicks inside the popover.
        document.addEventListener('click', function (e) {
            const target = e.target;

            // Display input click → open the picker (no toggle-close).
            const display = target.closest('.tiq-dp-display');
            if (display) {
                const wrap = display.closest('[data-datepicker]');
                if (wrap) dpToggle(wrap);
                return;
            }

            // Outside click → close everything.
            if (!target.closest('[data-datepicker]') && !target.closest('.tiq-dp-popover')) {
                dpCloseAll();
                return;
            }

            const pop = target.closest('.tiq-dp-popover');
            if (!pop) return;
            const wrap = pop._tiqDpWrap;
            if (!wrap) return;

            const dayCell = target.closest('[data-date]');
            if (dayCell) { dpPick(wrap, dayCell.dataset.date); return; }

            const yearCell = target.closest('[data-year]');
            if (yearCell) {
                const state = dpState.get(wrap);
                state.year = parseInt(yearCell.dataset.year, 10);
                state.view = 'months';
                dpRender(wrap);
                return;
            }

            const monthCell = target.closest('[data-month]');
            if (monthCell) {
                const state = dpState.get(wrap);
                state.month = parseInt(monthCell.dataset.month, 10);
                state.view = 'days';
                dpRender(wrap);
                return;
            }

            const nav = target.closest('[data-nav]');
            if (nav) {
                e.stopPropagation();
                const state = dpState.get(wrap);
                switch (nav.dataset.nav) {
                    case 'month-prev':
                        state.month--;
                        if (state.month < 0) { state.month = 11; state.year--; }
                        dpRender(wrap); break;
                    case 'month-next':
                        state.month++;
                        if (state.month > 11) { state.month = 0; state.year++; }
                        dpRender(wrap); break;
                    case 'year-prev': state.year -= 12; dpRender(wrap); break;
                    case 'year-next': state.year += 12; dpRender(wrap); break;
                    case 'year-prev-single': state.year--; dpRender(wrap); break;
                    case 'year-next-single': state.year++; dpRender(wrap); break;
                    case 'days-to-months': state.view = 'months'; dpRender(wrap); break;
                    case 'months-to-years': state.view = 'years'; dpRender(wrap); break;
                    case 'years-to-days': state.view = 'days'; dpRender(wrap); break;
                }
            }
        });

        // Reposition portaled popovers on scroll/resize.
        window.addEventListener('scroll', function () {
            document.querySelectorAll('[data-datepicker]').forEach(function (w) {
                if (w._tiqDpPop) dpPositionPop(w);
            });
        }, true);
        window.addEventListener('resize', function () {
            document.querySelectorAll('[data-datepicker]').forEach(function (w) {
                if (w._tiqDpPop) dpPositionPop(w);
            });
        });
    })();

    function initWidget(container) {
        // Boolean data-attributes accept either language. The widget shipped
        // with Dutch values (ja/nee) and every existing embed and the WP
        // shortcode still emit those, so they keep working — but the old test
        // was `value !== 'nee'`, which silently read data-show-combi="false"
        // as YES. Anything not recognised as a negative was a positive, so a
        // reasonable-looking English embed did the opposite of what it said.
        const flag = (value, fallback) => {
            const v = String(value ?? '').trim().toLowerCase();
            if (v === '') return fallback;
            return !['nee', 'no', 'false', '0', 'off', 'uit'].includes(v);
        };

        const instance = container.dataset.instance;
        const apiKey = container.dataset.apiKey;
        const showPrice = flag(container.dataset.showPrice, true);
        // Optional: when the editor picked a specific course in the block
        // settings, the Shortcode renders data-course="{slug}". Now accepts
        // a comma-separated list so a landing page can pin to several
        // related slugs at once (e.g. data-course="weerbaarheidstraining,
        // combi-bhv-weerbaarheid"). Grid mode shows one card per matched
        // slug; combi section filters to combis containing ANY of them.
        // Kalender-mode (data-mode != "grid") only short-circuits when
        // exactly one slug is passed — multiple → fall through to a list.
        const initialCourseSlugs = (container.dataset.course || '')
            .split(',')
            .map(function (s) { return s.trim(); })
            .filter(function (s) { return s.length > 0; });
        const initialCourseSlug = initialCourseSlugs[0] || ''; // back-compat alias
        const initialCombiSlug = (container.dataset.combi || '').trim();
        // Optional categorie filter (data-category="Veiligheidstrainingen").
        // When set without a specific course, the catalog shows only
        // courses in that category, hides the combis section, and adds a
        // "Filter actief" chip so visitors know what they're seeing. If
        // both data-course and data-category are present, course wins —
        // matches the mutually-exclusive UI in the block editor.
        const initialCategoryName = initialCourseSlugs.length ? '' : (container.dataset.category || '').trim();
        // Optional keyword pre-filter from the shortcode/block:
        //   [trainiq_kalender search="bhv,weerbaarheid,epilepsie"]
        // Comma-separated, case-insensitive — a course or combi shows
        // when its name/category contains ANY of the keywords. The
        // in-widget search box keeps working on top of this pre-filter.
        const initialSearchKeywords = initialCourseSlugs.length ? [] :
            (container.dataset.searchPrefilter || '')
                .toLowerCase()
                .split(',')
                .map(function (s) { return s.trim(); })
                .filter(function (s) { return s.length > 0; });

        const locale = detectLocale(container);

        if (!instance || !apiKey) {
            container.innerHTML = '<p style="color:red;">'
                + (I18N[locale] && I18N[locale]['state_config_missing'] || I18N.nl['state_config_missing'])
                + '</p>';
            return;
        }

        // Grid mode is opt-in via data-mode="grid" (set by the
        // [trainiq_cursussen] shortcode). When on, the widget renders a
        // homepage-style full-width course-card grid and opens the
        // existing course-detail flow inside a modal overlay.
        const useGridLayout = (container.dataset.mode || '').toLowerCase() === 'grid';
        const hideCatalogBack = container.dataset.tiqHideCatalogBack === '1';
        // Custom category display order (comma-separated names, e.g.
        // "Veiligheid,Zorg,Code 95"). Categories in this list render in
        // the given order; everything else falls below alphabetically.
        // Case-insensitive match against course.category.
        const initialCategoryOrder = (container.dataset.categoryOrder || '')
            .split(',')
            .map(function (s) { return s.trim(); })
            .filter(function (s) { return s.length > 0; });
        // Live-typeahead search bar above the grid. Defaults to shown
        // (any value other than "nee" / empty); hidden when the page
        // already provides its own search UI.
        const showGridSearch = flag(container.dataset.showSearch, true);
        // Combi-courses section at top of the grid. Default shown; hide it
        // on single-course landing pages where combis featuring OTHER
        // courses would be off-topic. data-show-combi="nee" → off.
        const showCombiSection = flag(container.dataset.showCombi, true);
        // Per-category section headers (e.g. "Veiligheid"). Default shown;
        // hide on pages where the header is redundant with the page H1.
        // data-show-cat-title="nee" → off.
        const showCategoryTitles = flag(container.dataset.showCatTitle, true);

        const state = {
            instance: instance,
            apiKey: apiKey,
            showPrice: showPrice,
            initialCourseSlug: initialCourseSlug,
            initialCourseSlugs: initialCourseSlugs,
            initialCombiSlug: initialCombiSlug,
            initialCategoryName: initialCategoryName,
            initialSearchKeywords: initialSearchKeywords,
            showCombiSection: showCombiSection,
            showCategoryTitles: showCategoryTitles,
            locale: locale,
            allCourses: [],
            allCombis: [],
            sessionsByCourseSlug: {},
            cart: [],
            year: new Date().getFullYear(),
            month: new Date().getMonth(),
            selectedCourse: null,
            selectedCombi: null,
            sessions: [],
            combiAvailability: [],
            addonAvailability: {},
            combiSelectedDate: null,
            step: 'catalog',
            checkoutReturnStep: null,
            bookingResult: null,
            useGridLayout: useGridLayout,
            modalOpen: false,
            hideCatalogBack: hideCatalogBack,
            initialCategoryOrder: initialCategoryOrder,
            showGridSearch: showGridSearch,
        };

        container.innerHTML = '<div class="tiq-w"><div class="tiq-w-loading">' + t(state, 'state_loading') + '</div></div>';

        // Subtle "via Trainiq" credit — a real (followed) link back to the
        // product site. Added once as a sibling of the host element so the
        // per-view container.innerHTML re-renders never wipe it. Kept
        // deliberately small and grey so it reads as fine print.
        if (container.parentNode
            && !(container.nextElementSibling && container.nextElementSibling.classList.contains('tiq-w-credit'))) {
            const credit = document.createElement('div');
            credit.className = 'tiq-w-credit';
            credit.style.cssText = 'margin-top:6px;font-size:10px;line-height:1.4;text-align:left;font-family:inherit;';
            credit.innerHTML = '<a href="https://trainiq.nl" target="_blank" rel="noopener" '
                + 'style="color:#c0c0c0;text-decoration:none;">via Trainiq</a>';
            container.parentNode.insertBefore(credit, container.nextSibling);
        }

        // Apply opleider's brand color to --tiq-primary so buttons + selected
        // dates pick up their primaryColor instead of the fallback blue.
        // Kept as a promise on the state: the loaders below wait for it before
        // they render, so the widget never paints one language and then swaps
        // to another. It runs in parallel with the catalog fetch, so waiting
        // for it costs nothing in practice — and if it fails, the loaders
        // carry on with the host-page language rather than hanging.
        state.configReady = api(state, '/api/widget-config').then(function (cfg) {
            if (cfg && typeof cfg.primary_color === 'string' && /^#[0-9a-fA-F]{6}$/.test(cfg.primary_color)) {
                container.style.setProperty('--tiq-primary', cfg.primary_color);
            }
            // Tenant currency. Guarded on a short non-empty string so a
            // malformed value can't inject markup into every rendered price.
            if (cfg && typeof cfg.currency_symbol === 'string'
                && cfg.currency_symbol.length > 0 && cfg.currency_symbol.length <= 4) {
                state.currencySymbol = cfg.currency_symbol;
            }
            // The school's algemene voorwaarden for its opleidingen: the
            // application pop-up asks for a tick when there is a link.
            if (cfg && typeof cfg.terms_url === 'string' && /^https?:\/\//.test(cfg.terms_url)) {
                state.termsUrl = cfg.terms_url;
            }
            // A discount code switched on at the tenant: the checkout shows its code field. An older tenant sends
            // no flag, and the field stays away.
            state.discountCodes = !!(cfg && cfg.discount_codes === true);
            // The tenant's language wins over <html lang>, but never over an
            // embed that pinned data-tiq-locale on purpose.
            if (cfg && typeof cfg.locale === 'string' && !localeIsPinned(container)) {
                var code = String(cfg.locale).toLowerCase().split(/[-_]/)[0];
                if (I18N[code]) {
                    state.locale = code;
                    setWidgetLocale(code);
                }
            }
        }).catch(function () {});

        // Trajecten-mode (data-trajecten="1"): een aparte, zelfstandige weergave
        // die diploma-trajecten toont met een "Aanmelden"-knop naar de publieke
        // aanmeldpagina. Deelt de cursus-boekingsflow bewust niet.
        if (flag(container.dataset.trajecten, false)) {
            loadTrajecten(state, container);
        } else {
            loadCatalog(state, container);
        }
    }

    // ─── Trajecten (diploma-opleidingen, self-service aanmelding) ───────

    function loadTrajecten(state, container) {
        Promise.all([api(state, '/api/programmes'), state.configReady]).then(function (results) {
            var list = results[0];
            renderTrajecten(state, container, Array.isArray(list) ? list : []);
        }).catch(function () {
            container.innerHTML = '<div class="tiq-w"><p style="color:#a00;">' + t(state, 'traj_load_error') + '</p></div>';
        });
    }

    function trajDateLocale(state) {
        var code = (state.lang || state.locale || 'nl').toString().toLowerCase().slice(0, 2);
        return code === 'en' ? 'en-GB' : (code === 'de' ? 'de-DE' : 'nl-NL');
    }

    function renderTrajecten(state, container, list) {
        if (!list.length) {
            container.innerHTML = '<div class="tiq-w"><p style="color:#6b6862;">' + t(state, 'traj_empty') + '</p></div>';
            return;
        }
        var leerwegLabel = { bbl: 'BBL', bol: 'BOL', derde: t(state, 'traj_leerweg_derde') };
        var cards = list.map(function (p) {
            var meta = [];
            if (p.crebo) meta.push('Crebo ' + p.crebo);
            if (p.level) meta.push(t(state, 'traj_level', { n: p.level }));
            if (p.leerweg) meta.push(leerwegLabel[p.leerweg] || p.leerweg);
            if (p.duration_years) meta.push(t(state, p.duration_years === 1 ? 'traj_duration_year' : 'traj_duration_years', { n: p.duration_years }));
            var price = p.price_on_request
                ? t(state, 'price_on_request_long')
                : formatPrice(state, p.price);
            // The school's own start dates; the first three, then a count.
            var starts = '';
            if (Array.isArray(p.starts) && p.starts.length) {
                var shown = p.starts.slice(0, 3).map(function (start) {
                    var iso = typeof start === 'string' ? start : start.date;
                    var d = new Date(iso + 'T00:00:00');
                    return isNaN(d) ? iso : d.toLocaleDateString(trajDateLocale(state), { day: 'numeric', month: 'short', year: 'numeric' });
                }).join(' · ');
                if (p.starts.length > 3) shown += ' ' + t(state, 'traj_starts_more', { n: p.starts.length - 3 });
                starts = t(state, 'traj_starts', { dates: shown });
            }
            return ''
                + '<div class="tiq-traject-card" style="border:1px solid #e5e2da;border-radius:14px;padding:18px;display:flex;flex-direction:column;gap:10px;background:#fff;">'
                +   '<div style="font-size:16px;font-weight:700;color:#1a1a1a;line-height:1.3;">' + escapeHtml(p.name) + '</div>'
                +   (meta.length ? '<div style="font-size:12px;color:#6b6862;">' + escapeHtml(meta.join(' · ')) + '</div>' : '')
                +   (p.public_description ? '<div style="font-size:13px;color:#4a4741;line-height:1.5;">' + escapeHtml(p.public_description) + '</div>' : '')
                +   (starts ? '<div class="tiq-traject-starts" style="font-size:13px;font-weight:600;color:#1a1a1a;">' + escapeHtml(starts) + '</div>' : '')
                +   '<div style="margin-top:auto;display:flex;align-items:center;justify-content:space-between;gap:12px;padding-top:6px;">'
                +     (state.showPrice ? '<span style="font-size:13px;font-weight:600;color:#1a1a1a;">' + escapeHtml(price) + '</span>' : '<span></span>')
                +     '<button type="button" data-tiq-apply="' + escapeHtml(p.slug) + '" '
                +       'style="display:inline-block;padding:9px 18px;font-size:13px;font-weight:600;color:#fff;background:var(--tiq-primary,#185FA5);border:none;border-radius:9px;cursor:pointer;white-space:nowrap;font-family:inherit;">'
                +       escapeHtml(t(state, 'traj_apply_cta')) + '</button>'
                +   '</div>'
                + '</div>';
        }).join('');
        container.innerHTML = '<div class="tiq-w tiq-w--trajecten"><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:16px;">' + cards + '</div></div>';
        container.querySelectorAll('[data-tiq-apply]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var programme = list.filter(function (p) { return p.slug === btn.getAttribute('data-tiq-apply'); })[0];
                if (programme) openApplicationModal(state, container, programme);
            });
        });
    }

    // The application form in a pop-up on the school's own page, the way a
    // course booking opens. Same fields as the application page on Trainiq;
    // the API checks them and answers with the errors per field.
    function openApplicationModal(state, container, programme) {
        var existing = document.getElementById('tiq-grid-modal-' + container.id);
        if (existing) existing.remove();

        var overlay = document.createElement('div');
        overlay.id = 'tiq-grid-modal-' + container.id;
        overlay.className = 'tiq-w-grid-modal';
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');
        var card = document.createElement('div');
        card.className = 'tiq-w-grid-modal-card';
        var closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'tiq-w-grid-modal-close';
        closeBtn.setAttribute('aria-label', t(state, 'cta_close'));
        closeBtn.textContent = '×';
        var host = document.createElement('div');
        host.className = 'trainiq-booking-widget tiq-w-grid-modal-host tiq-traject-apply';
        // The school's colour lives on the page's container; the pop-up is a
        // new element on the body and has to carry it along.
        var brand = getComputedStyle(container).getPropertyValue('--tiq-primary');
        if (brand) host.style.setProperty('--tiq-primary', brand.trim());
        card.appendChild(closeBtn);
        card.appendChild(host);
        overlay.appendChild(card);
        document.body.appendChild(overlay);
        var prevOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        function close() {
            document.body.style.overflow = prevOverflow;
            overlay.removeEventListener('click', onBackdrop);
            document.removeEventListener('keydown', onEsc);
            overlay.remove();
        }
        function onBackdrop(e) { if (e.target === overlay) close(); }
        function onEsc(e) { if (e.key === 'Escape') close(); }
        closeBtn.addEventListener('click', close);
        overlay.addEventListener('click', onBackdrop);
        document.addEventListener('keydown', onEsc);

        var leerwegLabel = { bbl: 'BBL', bol: 'BOL', derde: t(state, 'traj_leerweg_derde') };
        var meta = [];
        if (programme.crebo) meta.push('Crebo ' + programme.crebo);
        if (programme.level) meta.push(t(state, 'traj_level', { n: programme.level }));
        if (programme.leerweg) meta.push(leerwegLabel[programme.leerweg] || programme.leerweg);
        var starts = Array.isArray(programme.starts) ? programme.starts.filter(function (s) { return s && s.id; }) : [];

        var row = function (label, input, name) {
            return '<div class="tiq-w-form-row" data-tiq-field="' + name + '"><label>' + label + '</label>' + input + '<div class="tiq-w-form-error" style="display:none;color:#a32d2d;"></div></div>';
        };
        var choice = function (name, value, label, checked) {
            return '<label class="tiq-w-choice" style="display:flex;align-items:center;gap:12px;border:0.5px solid #e0ddd6;border-radius:9px;cursor:pointer;">'
                + '<input type="radio" name="' + name + '" value="' + escapeHtml(value) + '"' + (checked ? ' checked' : '') + ' style="width:auto;flex:none;margin:0;padding:0;accent-color:var(--tiq-primary,#185FA5);">'
                + '<span style="flex:1;">' + label + '</span></label>';
        };
        var startField;
        if (starts.length) {
            startField = row(t(state, 'traj_field_start_choice') + ' *', starts.map(function (s) {
                var d = new Date(s.date + 'T00:00:00');
                return choice('start_id', s.id, escapeHtml(isNaN(d) ? s.date : d.toLocaleDateString(trajDateLocale(state), { day: 'numeric', month: 'long', year: 'numeric' })), false);
            }).join(''), 'start');
        } else {
            startField = row(t(state, 'traj_field_start_free') + ' *', '<input type="text" name="start" placeholder="' + t(state, 'traj_date_hint') + '" autocomplete="off">', 'start');
        }

        // What it costs and how to pay: the opleiding's list, or the chosen
        // start's own price; termijnen when the school offers them. The
        // voorwaarden tick when the school uploaded them.
        var paymentField = '';
        function paymentLabels(total, instTotal) {
            var inst = programme.installments;
            if (!inst || !inst.count) return '';
            var each = (parseFloat(instTotal) / inst.count).toFixed(2);
            return choice('payment', 'ineens', escapeHtml(t(state, 'traj_pay_once', { amount: formatPrice(state, total) })), false)
                + choice('payment', 'termijnen', escapeHtml(t(state, 'traj_pay_instalments', { n: inst.count, each: formatPrice(state, each), total: formatPrice(state, instTotal) })), false);
        }
        if (!programme.price_on_request && programme.price) {
            paymentField = programme.installments && programme.installments.count
                ? row(t(state, 'traj_field_payment') + ' *', '<span data-tiq-payment>' + paymentLabels(programme.price, programme.installments.total) + '</span>', 'payment')
                : row('', '<div class="tiq-w-form-hint" data-tiq-price-line>' + escapeHtml(t(state, 'traj_price_line', { amount: formatPrice(state, programme.price) })) + '</div>', 'price');
        }
        var termsField = state.termsUrl
            ? row('', '<label style="display:flex;gap:8px;align-items:flex-start;font-size:14px;cursor:pointer;"><input type="checkbox" name="terms" value="1" style="margin-top:3px;"> <span>' + escapeHtml(t(state, 'traj_terms')) + ' <a href="' + escapeHtml(state.termsUrl) + '" target="_blank" rel="noopener">' + escapeHtml(t(state, 'traj_terms_link')) + '</a> *</span></label>', 'terms')
            : '';

        host.innerHTML = ''
            + '<div class="tiq-w" style="border:none;min-height:0;padding:28px 26px;">'
            +   '<div style="font-size:22px;font-weight:700;margin:0 0 4px;">' + escapeHtml(t(state, 'traj_apply_cta')) + '</div>'
            +   '<div style="font-size:16px;font-weight:600;color:var(--tiq-primary,#185FA5);">' + escapeHtml(programme.name) + '</div>'
            +   (meta.length ? '<div style="font-size:13px;color:#6b6862;margin-bottom:16px;">' + escapeHtml(meta.join(' · ')) + '</div>' : '')
            +   '<div class="tiq-traject-note" style="color:#4a4741;background:#f1efe9;border-radius:10px;padding:13px 15px;margin-bottom:22px;">' + escapeHtml(t(state, 'traj_form_note')) + '</div>'
            +   '<form novalidate>'
            +     '<div style="display:grid;grid-template-columns:1fr 1fr;gap:0 14px;">'
            +       row(t(state, 'field_first_name') + ' *', '<input type="text" name="first_name" autocomplete="given-name">', 'first_name')
            +       row(t(state, 'field_last_name') + ' *', '<input type="text" name="last_name" autocomplete="family-name">', 'last_name')
            +     '</div>'
            +     row(t(state, 'field_email') + ' *', '<input type="email" name="email" autocomplete="email">', 'email')
            +     '<div style="display:grid;grid-template-columns:1fr 1fr;gap:0 14px;">'
            +       row(t(state, 'field_phone'), '<input type="tel" name="phone" autocomplete="tel">', 'phone')
            +       row(t(state, 'traj_field_dob'), '<input type="text" name="dob" placeholder="' + t(state, 'traj_date_hint') + '" autocomplete="bday">', 'dob')
            +     '</div>'
            +     startField
            +     row(t(state, 'traj_field_prior') + ' *', choice('prior', 'ja', escapeHtml(t(state, 'traj_prior_yes')), false) + choice('prior', 'nee', escapeHtml(t(state, 'traj_prior_no')), false), 'prior')
            +     row(t(state, 'traj_field_prior_which'), '<input type="text" name="prior_which" placeholder="' + escapeHtml(t(state, 'traj_prior_which_placeholder')) + '"><div class="tiq-w-form-hint">' + escapeHtml(t(state, 'traj_prior_which_hint')) + '</div>', 'prior_which')
            +     row(t(state, 'traj_field_note'), '<textarea name="note" rows="3" placeholder="' + escapeHtml(t(state, 'traj_note_placeholder')) + '"></textarea>', 'note')
            +     paymentField
            +     termsField
            +     '<input type="text" name="website" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px;" aria-hidden="true">'
            +     '<div class="tiq-w-form-error" data-tiq-field="form" style="display:none;color:#a32d2d;font-size:14px;margin-top:6px;"></div>'
            +     '<button type="submit" style="margin-top:6px;width:100%;padding:14px;font-size:16px;font-weight:600;color:#fff;background:var(--tiq-primary,#185FA5);border:none;border-radius:10px;cursor:pointer;font-family:inherit;">' + escapeHtml(t(state, 'traj_submit')) + '</button>'
            +   '</form>'
            + '</div>';

        var form = host.querySelector('form');
        // A start with its own price changes the amounts on the payment choice.
        form.querySelectorAll('[name="start_id"]').forEach(function (radio) {
            radio.addEventListener('change', function () {
                var start = (programme.starts || []).filter(function (s) { return String(s.id) === radio.value; })[0];
                var total = start && start.price ? start.price : programme.price;
                var instTotal = start && start.installments_total ? start.installments_total : (programme.installments ? programme.installments.total : null);
                var box = form.querySelector('[data-tiq-payment]');
                if (box && total && instTotal) {
                    var picked = form.querySelector('[name="payment"]:checked');
                    box.innerHTML = paymentLabels(total, instTotal);
                    if (picked) { var again = form.querySelector('[name="payment"][value="' + picked.value + '"]'); if (again) again.checked = true; }
                }
                var line = form.querySelector('[data-tiq-price-line]');
                if (line && total) line.textContent = t(state, 'traj_price_line', { amount: formatPrice(state, total) });
            });
        });
        form.addEventListener('submit', function (e) {
            e.preventDefault();
            host.querySelectorAll('.tiq-w-form-error').forEach(function (el) { el.style.display = 'none'; el.textContent = ''; });
            var body = {};
            ['first_name', 'last_name', 'email', 'phone', 'dob', 'start_id', 'start', 'prior', 'prior_which', 'note', 'payment', 'terms', 'website'].forEach(function (name) {
                var el = form.querySelector('[name="' + name + '"]:checked') || form.querySelector('[name="' + name + '"]');
                body[name] = el && ((el.type !== 'radio' && el.type !== 'checkbox') || el.checked) ? el.value : '';
            });
            var submit = form.querySelector('button[type="submit"]');
            submit.disabled = true;
            submit.textContent = t(state, 'traj_sending');
            fetch(state.instance + '/api/programmes/' + encodeURIComponent(programme.slug) + '/apply', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-Api-Key': state.apiKey, 'X-Trainiq-Locale': state.locale || 'nl' },
                body: JSON.stringify(body),
            }).then(function (r) { return r.json().then(function (data) { return { status: r.status, data: data }; }); })
            .then(function (res) {
                if (res.data && res.data.success) {
                    host.innerHTML = '<div class="tiq-w" style="border:none;min-height:0;padding:40px 26px;text-align:center;">'
                        + '<div style="font-size:22px;font-weight:700;margin-bottom:10px;">' + escapeHtml(t(state, 'traj_thanks_title', { name: res.data.first_name || body.first_name })) + '</div>'
                        + '<div style="font-size:14px;color:#4a4741;line-height:1.55;max-width:420px;margin:0 auto 22px;">' + escapeHtml(t(state, 'traj_thanks_body', { programme: programme.name })) + '</div>'
                        + '<button type="button" data-tiq-close style="padding:11px 22px;font-size:14px;font-weight:600;color:#fff;background:var(--tiq-primary,#185FA5);border:none;border-radius:10px;cursor:pointer;font-family:inherit;">' + escapeHtml(t(state, 'cta_close')) + '</button>'
                        + '</div>';
                    host.querySelector('[data-tiq-close]').addEventListener('click', close);
                    return;
                }
                var errors = (res.data && res.data.errors) || {};
                var shown = false;
                Object.keys(errors).forEach(function (field) {
                    var el = host.querySelector('[data-tiq-field="' + field + '"] .tiq-w-form-error');
                    if (el) { el.textContent = errors[field]; el.style.display = 'block'; shown = true; }
                });
                if (!shown) {
                    var generic = host.querySelector('[data-tiq-field="form"]');
                    generic.textContent = (res.data && res.data.error) || t(state, 'error_generic');
                    generic.style.display = 'block';
                }
                submit.disabled = false;
                submit.textContent = t(state, 'traj_submit');
            }).catch(function () {
                var generic = host.querySelector('[data-tiq-field="form"]');
                generic.textContent = t(state, 'error_generic');
                generic.style.display = 'block';
                submit.disabled = false;
                submit.textContent = t(state, 'traj_submit');
            });
        });
        form.querySelector('[name="first_name"]').focus();
    }

    // ─── API helpers ──────────────────────────────────────────────────

    function api(state, endpoint) {
        return fetch(state.instance + endpoint, {
            headers: {
                'X-Api-Key': state.apiKey,
                // Locale tells the backend which language to render any
                // server-generated strings in (validation errors, etc).
                // Resolved on the backend through LocaleResolver and
                // clamped against the tenant's enabledLanguages.
                'X-Trainiq-Locale': state.locale || 'nl',
            },
        }).then(function (r) { return r.json(); });
    }

    function apiPost(state, endpoint, body) {
        return fetch(state.instance + endpoint, {
            method: 'POST',
            headers: {
                'X-Api-Key': state.apiKey,
                'Content-Type': 'application/json',
                'X-Trainiq-Locale': state.locale || 'nl',
            },
            body: JSON.stringify(body),
        }).then(function (r) { return r.json(); });
    }

    function loadCatalog(state, container) {
        // Grid mode also pulls the cross-course sessions-overview so cards
        // can render "eerstvolgende data" previews without N+1 per-course
        // availability calls. Regular catalog skips this — its rows don't
        // display session previews.
        // Pin the pinned slug(s) onto the catalog fetch so a course hidden
        // from the public catalogue (hide_from_catalog) is still returned
        // when a page explicitly asks for it — the widget can then resolve
        // and book it while it stays out of every general listing.
        const catalogUrl = '/api/cursussen'
            + (state.initialCourseSlugs.length
                ? '?cursus=' + encodeURIComponent(state.initialCourseSlugs.join(','))
                : '');
        const calls = [
            api(state, catalogUrl),
            api(state, '/api/combicursussen'),
        ];
        if (state.useGridLayout) {
            calls.push(api(state, '/api/sessies-overzicht'));
        }
        // configReady is APPENDED so every existing results[] index still
        // points at the call it always did. It only needs to have settled.
        Promise.all(calls.concat([state.configReady])).then(function (results) {
            state.allCourses = results[0] || [];
            state.allCombis = results[1] || [];
            state.sessionsByCourseSlug = state.useGridLayout ? (results[2] || {}) : {};

            // Block editor picked a specific course. Two behaviours:
            //   - Kalender mode ([trainiq_kalender cursus=…]): skip catalog,
            //     open the booking form for that course directly.
            //   - Grid mode ([trainiq_cursussen cursus=…]): keep the catalog
            //     UI, filter it down to just that one card. The card click
            //     opens the same modal flow as any other course — visitor
            //     still goes through the calendar → cart → checkout.
            // Falls through if the slug doesn't match anything so the widget
            // never renders blank.
            if (state.initialCourseSlugs.length === 1 && !state.useGridLayout) {
                const match = state.allCourses.find(function (c) {
                    return c.slug === state.initialCourseSlug;
                });
                if (match) {
                    state.selectedCourse = match;
                    state.step = 'courseDetail';
                    state.courseView = 'list';
                    state.upcomingSessions = null;
                    state.sessions = null;
                    loadCourseUpcoming(state, container);
                    return;
                }
                state.invalidCourseSlug = state.initialCourseSlug;
            }

            // data-combi="{slug}" — same single-target pattern as course,
            // routes straight into combiDetail. Used by the grid modal
            // when the visitor clicks a combi card.
            if (state.initialCombiSlug) {
                const matchCombi = state.allCombis.find(function (c) {
                    return c.slug === state.initialCombiSlug;
                });
                if (matchCombi) {
                    state.selectedCombi = matchCombi;
                    state.combiSelectedDate = null;
                    state.step = 'combiDetail';
                    loadCombiUpcoming(state, container);
                    return;
                }
            }

            state.step = 'catalog';
            render(state, container);
        }).catch(function () {
            container.innerHTML = '<div class="tiq-w"><p class="tiq-w-error">' + t(state, 'err_courses_load') + '</p></div>';
        });
    }

    // ─── Cart helpers ─────────────────────────────────────────────────

    // Format a price for display in the widget's language. state.currencySymbol
    // comes from the widget-config API; the € fallback only applies when that
    // call has not landed yet, or against an older server.
    function formatPrice(state, n) {
        var loc = (state && state.locale) || 'nl';
        var sym = (state && state.currencySymbol) || '€';
        return sym + new Intl.NumberFormat(loc, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(parseFloat(n));
    }

    // Dedupe helper — back-end rejects a duplicate booking of the same
    // session by the same cursist; this keeps the UX in sync by refusing
    // to stack the item in the cart in the first place.
    function cartAlreadyHasSession(state, sessionId) {
        return state.cart.some(function (item) {
            if (item.type === 'course') return item.session.id === sessionId;
            if (item.type === 'combi') {
                const sids = (item.sessions || []).map(function (s) { return s.id; });
                const aids = (item.addons || []).map(function (a) { return a.session.id; });
                return sids.indexOf(sessionId) !== -1 || aids.indexOf(sessionId) !== -1;
            }
            return false;
        });
    }

    function cartAlreadyHasCombi(state, combiSlug, date) {
        return state.cart.some(function (item) {
            return item.type === 'combi' && item.combi.slug === combiSlug && item.date === date;
        });
    }

    // ─── Cursusopties (CBR-registratie e.d.) ─────────────────────────
    // Checkbox-blok op de cursusdetail; de keuze reist mee op het cart-item
    // als option-objecten. Prijzen zijn indicatief voor de UI — de server
    // prijst en valideert altijd zelf op option_ids.
    function courseOptionsHtml(state, course, showPrice) {
        const opts = course.options || [];
        if (!opts.length) return '';
        let html = '<div class="tiq-w-course-options" style="padding: 16px; border-bottom: 0.5px solid #eee;">';
        html += '<div style="font-size: 15px; font-weight: 700; color: #1a1a1a; margin-bottom: 10px;">' + t(state, 'course_options_heading') + '</div>';
        opts.forEach(function (o) {
            html += '<label style="display: flex; align-items: center; gap: 12px; font-size: 15px; padding: 14px 16px; margin-bottom: 8px; cursor: pointer; border: 1px solid #e0ddd6; border-radius: 10px;">';
            html += '<input type="checkbox" class="tiq-w-option-cb" value="' + o.id + '" style="width: 20px; height: 20px; flex-shrink: 0; accent-color: var(--tiq-primary, #185FA5); cursor: pointer;">';
            html += '<span style="flex: 1; font-weight: 600; color: #1a1a1a;">' + escapeHtml(o.name) + '</span>';
            if (showPrice) html += '<span style="font-size: 15px; font-weight: 700; color: #1a1a1a; white-space: nowrap;">+ ' + formatPrice(state,parseFloat(o.price_excl_vat)) + (parseInt(o.vat_rate) === 0 ? '' : ' <span style="font-weight: 400; color: #888; font-size: 12px;">' + t(state, 'course_options_excl_vat') + '</span>') + '</span>';
            html += '</label>';
        });
        html += '</div>';
        return html;
    }

    function selectedCourseOptions(container, course) {
        const opts = course.options || [];
        const out = [];
        container.querySelectorAll('.tiq-w-option-cb:checked').forEach(function (cb) {
            const opt = opts.find(function (o) { return String(o.id) === cb.value; });
            if (opt) out.push({ id: opt.id, name: opt.name, price_excl_vat: opt.price_excl_vat });
        });
        return out;
    }

    function cartItemTotal(item) {
        if (item.type === 'course') {
            let total = parseFloat(item.session.course.price_excl_vat);
            (item.options || []).forEach(function (o) { total += parseFloat(o.price_excl_vat); });
            return total;
        }
        let total = parseFloat(item.combi.discounted_price_excl_vat);
        item.addons.forEach(function (a) {
            total += parseFloat(a.course.price_excl_vat);
        });
        return total;
    }

    function cartTotal(state) {
        return state.cart.reduce(function (acc, i) { return acc + cartItemTotal(i); }, 0);
    }

    // ─── Step dispatcher ──────────────────────────────────────────────

    function render(state, container) {
        switch (state.step) {
            case 'catalog':
                if (state.useGridLayout) { renderCatalogGrid(state, container); }
                else { renderCatalog(state, container); }
                break;
            case 'courseDetail': renderCourseDetail(state, container); break;
            case 'combiDetail': renderCombiDetail(state, container); break;
            case 'afterAdd': renderAfterAdd(state, container); break;
            case 'checkout': renderCheckout(state, container); break;
            case 'done': renderDone(state, container); break;
        }
    }

    // ─── After-add prompt: "Nog een cursus toevoegen?" ────────────────
    // Fires once the cart just gained an item. Two choices:
    //   - Ja, nog een cursus → go back to the full catalog
    //   - Nee, direct afrekenen → jump straight to checkout
    // Keeps visitors on the widget instead of re-showing the whole
    // catalog list every time they add a session.
    function renderAfterAdd(state, container) {
        let html = '<div class="tiq-w">';
        html += '<div class="tiq-w-after-add">';
        html += '<div class="tiq-w-after-add-icon">✓</div>';
        html += '<div class="tiq-w-after-add-title">' + t(state, 'after_add_title') + '</div>';
        html += '<div class="tiq-w-after-add-sub">' + t(state, 'after_add_sub') + '</div>';
        html += '<div class="tiq-w-after-add-btns">';
        html += '<button type="button" class="tiq-w-checkout-btn" id="tiq-after-checkout">' + t(state, 'after_add_checkout_btn') + '</button>';
        html += '<button type="button" class="tiq-w-back" id="tiq-after-more">' + t(state, 'after_add_more_btn') + '</button>';
        html += '</div>';
        html += '</div>';
        html += cartPanelHtml(state);
        html += '</div>';
        container.innerHTML = html;

        container.querySelector('#tiq-after-checkout').addEventListener('click', function () {
            state.checkoutReturnStep = 'afterAdd';
            state.step = 'checkout';
            render(state, container);
        });
        container.querySelector('#tiq-after-more').addEventListener('click', function () {
            state.step = 'catalog';
            render(state, container);
        });
        bindCartPanel(state, container);
        bindCartChip(state, container);
    }

    // ─── Cart chip (small persistent badge in the header) ─────────────
    // Visible on every browse screen when the cart has ≥1 item; click
    // takes the cursist back to the after-add review/pay screen. Keeps
    // the cart reachable without having to scroll down to the sticky
    // cart panel on every pane.

    /**
     * Top row holding the "← Alle cursussen" back link + the cart chip.
     * When hideCatalogBack is on (grid-modal flow) AND the cart is empty,
     * emit nothing — otherwise the row would render as an empty padded
     * strip with a horizontal rule. When cart has items, render the row
     * without the bottom border (cart chip floats right, no orphan hr).
     */
    /**
     * Sort category names according to state.initialCategoryOrder.
     * Categories explicitly listed come first in the given order; the
     * rest fall through alphabetically. Match is case-insensitive +
     * whitespace-trimmed for the order list, so the admin's shortcode
     * tolerates "veiligheid, zorg" or "Veiligheid,Zorg" equally.
     */
    function sortCategoriesWithOrder(cats, customOrder) {
        if (!customOrder || customOrder.length === 0) return cats.slice().sort();
        const indexMap = {};
        customOrder.forEach(function (name, i) { indexMap[name.toLowerCase()] = i; });
        return cats.slice().sort(function (a, b) {
            const ia = indexMap[a.toLowerCase()];
            const ib = indexMap[b.toLowerCase()];
            if (ia !== undefined && ib !== undefined) return ia - ib;
            if (ia !== undefined) return -1;
            if (ib !== undefined) return 1;
            return a.localeCompare(b);
        });
    }

    function catalogBackRowHtml(state) {
        const chip = cartChipHtml(state);
        if (state.hideCatalogBack && !chip) return '';
        const border = state.hideCatalogBack ? '' : 'border-bottom: 0.5px solid #e0ddd6;';
        const left = state.hideCatalogBack ? '<span></span>' : '<span class="tiq-w-back-link">' + t(state, 'cta_all_courses') + '</span>';
        return '<div class="tiq-w-back-row" style="padding: 10px 16px; ' + border + '">' + left + chip + '</div>';
    }

    function cartChipHtml(state) {
        if (state.cart.length === 0) return '';
        return '<button type="button" class="tiq-w-cart-chip" id="tiq-cart-chip" aria-label="' + escapeAttr(t(state, 'cart_chip_aria')) + '">'
             + '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'
             + '<circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/>'
             + '<path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/>'
             + '</svg>'
             + '<span class="tiq-w-cart-chip-count">' + state.cart.length + '</span>'
             + '</button>';
    }

    function bindCartChip(state, container) {
        const chip = container.querySelector('#tiq-cart-chip');
        if (!chip) return;
        chip.addEventListener('click', function () {
            state.step = 'afterAdd';
            render(state, container);
        });
    }

    // ─── Cart panel (appears on catalog when cart has items) ──────────

    function cartPanelHtml(state) {
        if (state.cart.length === 0) return '';
        let html = '<div class="tiq-w-cart-panel">';
        html += '<div class="tiq-w-cart-title">' + t(state, 'cart_title') + ' · ' + t(state, state.cart.length > 1 ? 'cart_item_other' : 'cart_item_one', { n: state.cart.length }) + '</div>';
        state.cart.forEach(function (item, idx) {
            html += '<div class="tiq-w-cart-row">';
            html += '<div class="tiq-w-cart-info">';
            if (item.type === 'course') {
                html += '<div class="tiq-w-cart-name">' + escapeHtml(item.session.course.name) + '</div>';
                if (item.session.elearning) {
                    html += '<div class="tiq-w-cart-meta">' + t(state, 'cart_elearning_online') + '</div>';
                } else if (item.session.is_multi_day) {
                    html += '<div class="tiq-w-cart-meta">' + tiqPeriodLabel(item.session) + ' · ' + t(state, 'days_count_plural', { n: item.session.day_count }) + ' · ' + escapeHtml(item.session.city) + '</div>';
                } else {
                    const d = new Date(item.session.date + 'T00:00:00');
                    html += '<div class="tiq-w-cart-meta">' + d.getDate() + ' ' + MONTHS_NL[d.getMonth()] + ' · ' + item.session.start_time + ' · ' + escapeHtml(item.session.city) + '</div>';
                }
                (item.options || []).forEach(function (o) {
                    html += '<div class="tiq-w-cart-meta">+ ' + escapeHtml(o.name) + (state.showPrice ? ' · ' + formatPrice(state,parseFloat(o.price_excl_vat)) : '') + '</div>';
                });
            } else {
                html += '<div class="tiq-w-cart-name">' + escapeHtml(item.combi.name) + ' <span class="tiq-w-combi-badge">' + t(state, 'combi_badge') + '</span></div>';
                const d = new Date(item.date + 'T00:00:00');
                html += '<div class="tiq-w-cart-meta">' + d.getDate() + ' ' + MONTHS_NL[d.getMonth()] + ' · ' + t(state, item.sessions.length > 1 ? 'n_courses_other' : 'n_courses_one', { n: item.sessions.length });
                if (item.addons.length > 0) html += t(state, item.addons.length > 1 ? 'addon_count_other' : 'addon_count_one', { n: item.addons.length });
                html += '</div>';
            }
            html += '</div>';
            if (state.showPrice) {
                html += '<div class="tiq-w-cart-price">' + formatPrice(state,cartItemTotal(item)) + '</div>';
            }
            html += '<button class="tiq-w-cart-rm" data-idx="' + idx + '" aria-label="' + escapeAttr(t(state, 'aria_remove')) + '">×</button>';
            html += '</div>';
        });
        if (state.showPrice) {
            html += '<div class="tiq-w-cart-total-row"><span>' + t(state, 'summary_total_excl_vat') + '</span><span>' + formatPrice(state,cartTotal(state)) + '</span></div>';
        }
        html += '</div>';
        return html;
    }

    function bindCartPanel(state, container) {
        const panel = container.querySelector('.tiq-w-cart-panel');
        if (!panel) return;
        panel.querySelectorAll('.tiq-w-cart-rm').forEach(function (btn) {
            btn.addEventListener('click', function (e) {
                e.stopPropagation();
                const idx = parseInt(btn.dataset.idx);
                state.cart.splice(idx, 1);
                render(state, container);
            });
        });
    }

    // ─── Catalog: grid layout (homepage-style, full-page) ────────────
    // Activated by data-mode="grid" on the container (set by the
    // [trainiq_cursussen] shortcode). Renders course cards grouped by
    // category with up to 3 "eerstvolgende data" chips per card; click
    // opens a modal hosting the existing courseDetail flow (calendar +
    // preferred date + incompany) in a fresh widget instance, so the
    // cart / checkout / payment paths are reused without divergence.

    function renderCatalogGrid(state, container) {
        const catFilter = state.initialCategoryName || '';
        const keywords = state.initialSearchKeywords || [];
        // [trainiq_cursussen cursus="slug-a,slug-b"] — pin the grid to a
        // specific set of cards. Comma-separated; ANY-match. Overrides
        // categorie / search filters when set since it's the most specific
        // filter (exact slug match is unambiguous).
        const courseSlugs = state.initialCourseSlugs || [];
        const courseSlug = courseSlugs[0] || ''; // legacy single-slug shorthand

        function matchesKeywords(c) {
            if (!keywords.length) return true;
            const hay = (c.name + ' ' + (c.category || '') + ' ' + (CATEGORY_LABELS[c.category] || '') + ' ' + (c.slug || '')).toLowerCase();
            return keywords.some(function (kw) { return hay.indexOf(kw) !== -1; });
        }

        const filtered = courseSlugs.length
            ? state.allCourses.filter(function (c) { return courseSlugs.indexOf(c.slug) !== -1; })
            : state.allCourses
                .filter(function (c) { return !catFilter || c.category === catFilter; })
                .filter(matchesKeywords);

        // Group by category, preserving the order seen in the data.
        const grouped = {};
        let catOrder = [];
        filtered.forEach(function (c) {
            const cat = categoryLabel(state, c.category);
            if (!grouped[cat]) { grouped[cat] = []; catOrder.push(cat); }
            grouped[cat].push(c);
        });
        catOrder = sortCategoriesWithOrder(catOrder, state.initialCategoryOrder);

        let html = '<div class="tiq-w-grid-wrap">';
        // Toolbar — only emit when there's something to show (search input
        // OR active category filter chip). Avoids an empty padded row.
        if (state.showGridSearch || catFilter) {
            html += '<div class="tiq-w-grid-toolbar">';
            if (state.showGridSearch) {
                html += '<input type="text" class="tiq-w-grid-search" placeholder="' + escapeAttr(t(state, 'search_placeholder')) + '" aria-label="' + escapeAttr(t(state, 'search_aria')) + '">';
            }
            if (catFilter) {
                html += '<div class="tiq-w-grid-filter-chip">' + escapeHtml(t(state, 'filter_chip_label')) + ' <strong>' + escapeHtml(catFilter) + '</strong></div>';
            }
            html += '</div>';
        }

        // Combi-courses section — at the top, visually distinct.
        // Filter precedence (most specific wins):
        //   1. cursus=… → only combis whose underlying courses include ANY
        //      of the pinned slugs (use case: a single-course landing page
        //      that wants to show related combis without unrelated ones)
        //   2. categorie= → only combis with at least one course in that category
        //   3. search= → only combis where name/course-names contain any keyword
        //   4. otherwise → show all combis
        // Skipped entirely when no combis exist OR when the shortcode set
        // toon_combi_cursussen="nee".
        const visibleCombis = state.showCombiSection === false ? [] : (state.allCombis || []).filter(function (combi) {
            if (courseSlugs.length) {
                return combi.courses && combi.courses.some(function (cc) { return courseSlugs.indexOf(cc.slug) !== -1; });
            }
            if (catFilter) {
                return combi.courses && combi.courses.some(function (cc) {
                    const full = state.allCourses.find(function (ac) { return ac.id === cc.id; });
                    return full && full.category === catFilter;
                });
            }
            if (keywords.length) {
                const hay = (combi.name + ' ' + combi.courses.map(function (cc) { return cc.name || ''; }).join(' ')).toLowerCase();
                return keywords.some(function (kw) { return hay.indexOf(kw) !== -1; });
            }
            return true;
        });

        if (visibleCombis.length > 0) {
            html += '<section class="tiq-w-grid-cat tiq-w-grid-cat--combi" data-cat="combi">';
            html += '<h2 class="tiq-w-grid-cat-title">' + escapeHtml(t(state, 'combi_section_heading')) + ' <span class="tiq-w-grid-cat-badge">' + escapeHtml(t(state, 'discount_badge')) + '</span></h2>';
            html += '<div class="tiq-w-grid-cards">';
            visibleCombis.forEach(function (combi) {
                const savings = parseFloat(combi.savings_excl_vat);
                const courseCount = (combi.courses || []).length;
                const hayCombi = (combi.name + ' ' + (combi.courses || []).map(function (cc) { return cc.name || ''; }).join(' ')).toLowerCase();
                html += '<button type="button" class="tiq-w-grid-card tiq-w-grid-card--combi" data-combi-slug="' + escapeAttr(combi.slug) + '" data-search="' + escapeAttr(hayCombi) + '">';
                html += '<div class="tiq-w-grid-card-combi-badge">' + escapeHtml(t(state, 'combi_card_badge')) + '</div>';
                html += '<div class="tiq-w-grid-card-top">';
                html += '<div class="tiq-w-grid-card-name">' + escapeHtml(combi.name) + '</div>';
                if (state.showPrice) {
                    html += '<div class="tiq-w-grid-card-price">' + formatPrice(state,combi.discounted_price_excl_vat) + '</div>';
                }
                html += '</div>';
                html += '<div class="tiq-w-grid-card-sessions-label">' + escapeHtml(t(state, 'combi_contents_label', { count: t(state, courseCount === 1 ? 'n_courses_one' : 'n_courses_other', { n: courseCount }) })) + '</div>';
                html += '<div class="tiq-w-grid-card-sessions">';
                (combi.courses || []).slice(0, 4).forEach(function (cc) {
                    html += '<div class="tiq-w-grid-session"><span class="tiq-w-grid-session-date">•</span><span class="tiq-w-grid-session-city">' + escapeHtml(cc.name || '') + '</span></div>';
                });
                if (courseCount > 4) {
                    html += '<div class="tiq-w-grid-card-none">' + escapeHtml(t(state, 'more_suffix', { n: courseCount - 4 })) + '</div>';
                }
                html += '</div>';
                if (savings > 0 && state.showPrice) {
                    html += '<div class="tiq-w-grid-card-savings">' + escapeHtml(t(state, 'savings_prefix', { amount: formatPrice(state,savings) })) + '</div>';
                }
                html += '<div class="tiq-w-grid-card-cta">' + escapeHtml(t(state, 'cta_view')) + '</div>';
                html += '</button>';
            });
            html += '</div></section>';
        }

        if (catOrder.length === 0 && visibleCombis.length === 0) {
            html += '<div class="tiq-w-grid-empty">' + escapeHtml(t(state, 'no_courses_found')) + '</div>';
            html += '</div>';
            container.innerHTML = html;
            return;
        }

        catOrder.forEach(function (cat) {
            html += '<section class="tiq-w-grid-cat" data-cat="' + escapeAttr(cat.toLowerCase()) + '">';
            if (state.showCategoryTitles !== false) {
                html += '<h2 class="tiq-w-grid-cat-title">' + escapeHtml(cat) + '</h2>';
            }
            html += '<div class="tiq-w-grid-cards">';
            grouped[cat].forEach(function (c) {
                const sessions = state.sessionsByCourseSlug[c.slug] || [];
                const PREVIEW_LIMIT = 7;
                const previews = sessions.slice(0, PREVIEW_LIMIT);
                const moreCount = Math.max(0, sessions.length - PREVIEW_LIMIT);
                const haySearch = (c.name + ' ' + cat).toLowerCase();
                const ctaLabel = previews.length > 0 ? t(state, 'cta_view') : t(state, 'cta_request');
                html += '<button type="button" class="tiq-w-grid-card" data-slug="' + escapeAttr(c.slug) + '" data-search="' + escapeAttr(haySearch) + '">';
                html += '<div class="tiq-w-grid-card-top">';
                html += '<div class="tiq-w-grid-card-name">' + escapeHtml(c.name) + tiqDeliveryBadge(state, c) + '</div>';
                if (c.price_on_request) {
                    html += '<div class="tiq-w-grid-card-price tiq-w-grid-card-price--request">' + escapeHtml(t(state, 'price_on_request_short')) + '</div>';
                } else if (state.showPrice) {
                    html += '<div class="tiq-w-grid-card-price">' + formatPrice(state,c.price_excl_vat) + '</div>';
                }
                html += '</div>';
                html += '<div class="tiq-w-grid-card-sessions-label">' + escapeHtml(t(state, 'upcoming_dates_label')) + '</div>';
                if (previews.length > 0) {
                    html += '<div class="tiq-w-grid-card-sessions">';
                    previews.forEach(function (s) {
                        const d = new Date(s.date + 'T00:00:00');
                        const dateStr = d.getDate() + ' ' + MONTHS_NL[d.getMonth()].slice(0, 3);
                        const cityStr = s.is_incompany ? 'Incompany' : (s.city || '');
                        const pctFull = s.max_participants > 0 ? ((s.max_participants - s.available_slots) / s.max_participants) : 0;
                        const availCls = pctFull >= 0.75 ? 'tiq-w-grid-avail tiq-w-grid-avail--few' : 'tiq-w-grid-avail tiq-w-grid-avail--ok';
                        html += '<div class="tiq-w-grid-session"><span class="tiq-w-grid-session-date">' + escapeHtml(dateStr) + '</span>';
                        if (cityStr) html += '<span class="tiq-w-grid-session-city"> · ' + escapeHtml(cityStr) + '</span>';
                        html += '<span class="' + availCls + '">' + escapeHtml(t(state, 'slots_free_suffix', { n: s.available_slots })) + '</span></div>';
                    });
                    if (moreCount > 0) {
                        html += '<div class="tiq-w-grid-card-more">' + escapeHtml(t(state, moreCount === 1 ? 'more_dates_one' : 'more_dates_other', { n: moreCount })) + '</div>';
                    }
                    html += '</div>';
                } else if (c.is_elearning) {
                    html += '<div class="tiq-w-grid-card-none">' + escapeHtml(t(state, 'elearning_direct')) + '</div>';
                } else if (c.allow_preferred_date_request) {
                    html += '<div class="tiq-w-grid-card-none">' + escapeHtml(t(state, 'no_dates_request')) + '</div>';
                } else if (c.price_on_request) {
                    html += '<div class="tiq-w-grid-card-none">' + escapeHtml(t(state, 'custom_quote')) + '</div>';
                } else {
                    html += '<div class="tiq-w-grid-card-none">' + escapeHtml(t(state, 'coming_soon')) + '</div>';
                }
                html += '<div class="tiq-w-grid-card-cta">' + escapeHtml(ctaLabel) + '</div>';
                html += '</button>';
            });
            html += '</div></section>';
        });

        html += '</div>';
        container.innerHTML = html;

        container.querySelectorAll('.tiq-w-grid-card').forEach(function (card) {
            card.addEventListener('click', function () {
                if (card.dataset.combiSlug) {
                    openDetailModal(state, container, { combi: card.dataset.combiSlug });
                } else if (card.dataset.slug) {
                    openDetailModal(state, container, { course: card.dataset.slug });
                }
            });
        });

        const search = container.querySelector('.tiq-w-grid-search');
        if (search) {
            search.addEventListener('input', function () {
                const q = this.value.toLowerCase().trim();
                container.querySelectorAll('.tiq-w-grid-card').forEach(function (card) {
                    const hay = card.dataset.search || '';
                    card.style.display = (!q || hay.indexOf(q) !== -1) ? '' : 'none';
                });
                container.querySelectorAll('.tiq-w-grid-cat').forEach(function (sec) {
                    const anyVisible = Array.from(sec.querySelectorAll('.tiq-w-grid-card')).some(function (c) {
                        return c.style.display !== 'none';
                    });
                    sec.style.display = anyVisible ? '' : 'none';
                });
            });
        }
    }

    // Opens a fresh widget instance inside a body-level modal overlay.
    // Reuses the existing courseDetail / combiDetail → cart → checkout
    // flow without duplication: the inner widget gets data-course={slug}
    // or data-combi={slug} so initWidget() routes straight past the
    // catalog into the right detail step. Opts: { course } or { combi }.
    function openDetailModal(parentState, parentContainer, opts) {
        // Tear down any previous modal (defensive against double-clicks).
        const existing = document.getElementById('tiq-grid-modal-' + parentContainer.id);
        if (existing) existing.remove();

        const overlay = document.createElement('div');
        overlay.id = 'tiq-grid-modal-' + parentContainer.id;
        overlay.className = 'tiq-w-grid-modal';
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');

        const card = document.createElement('div');
        card.className = 'tiq-w-grid-modal-card';

        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'tiq-w-grid-modal-close';
        closeBtn.setAttribute('aria-label', t(parentState, 'cta_close'));
        closeBtn.textContent = '×';

        const innerHost = document.createElement('div');
        innerHost.className = 'trainiq-booking-widget tiq-w-grid-modal-host';
        innerHost.dataset.instance = parentState.instance;
        innerHost.dataset.apiKey = parentState.apiKey;
        if (opts.course) innerHost.dataset.course = opts.course;
        if (opts.combi) innerHost.dataset.combi = opts.combi;
        innerHost.dataset.showPrice = parentState.showPrice ? 'ja' : 'nee';
        innerHost.dataset.tiqLocale = parentState.locale || 'nl';
        // Suppress the "← Alle cursussen" links inside the modal — the
        // modal is course-focused; "back" would land on a catalog the
        // visitor never navigated through. Closing the modal returns
        // them to the parent grid, which is the natural "back".
        innerHost.dataset.tiqHideCatalogBack = '1';

        card.appendChild(closeBtn);
        card.appendChild(innerHost);
        overlay.appendChild(card);
        document.body.appendChild(overlay);

        // Lock page scroll while modal is open.
        const prevOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';

        function close() {
            document.body.style.overflow = prevOverflow;
            overlay.removeEventListener('click', onBackdrop);
            document.removeEventListener('keydown', onEsc);
            overlay.remove();
        }
        function onBackdrop(e) { if (e.target === overlay) close(); }
        function onEsc(e) { if (e.key === 'Escape') close(); }
        closeBtn.addEventListener('click', close);
        overlay.addEventListener('click', onBackdrop);
        document.addEventListener('keydown', onEsc);

        // Boot the inner widget (regular catalog/course-detail flow).
        initWidget(innerHost);
    }

    // ─── Catalog ──────────────────────────────────────────────────────

    function renderCatalog(state, container) {
        // When a categorie filter is active (block editor selected one),
        // narrow de catalog tot cursussen in die category. Combi's blijven
        // zichtbaar zodra MINSTENS ÉÉN onderliggende cursus in de
        // gefilterde category zit — zo verliest de bezoeker geen relevante
        // bundel-aanbieding (zelfs als de combi ook andere category-cursussen
        // bevat).
        const catFilter = state.initialCategoryName || '';
        const keywordFilter = state.initialSearchKeywords || [];
        const hasKeywordFilter = keywordFilter.length > 0;

        // Keyword match: course's name OR category-label OR slug contains
        // ANY of the keywords. Falls back to true when no keywords set.
        const matchesKeywords = function (c) {
            if (!hasKeywordFilter) return true;
            const hay = (c.name + ' ' + (c.category || '') + ' ' + (CATEGORY_LABELS[c.category] || '') + ' ' + (c.slug || '')).toLowerCase();
            return keywordFilter.some(function (kw) { return hay.indexOf(kw) !== -1; });
        };
        // Combi matches when its name OR any underlying course matches.
        const matchesKeywordsCombi = function (combi) {
            if (!hasKeywordFilter) return true;
            const combiHay = combi.name.toLowerCase();
            if (keywordFilter.some(function (kw) { return combiHay.indexOf(kw) !== -1; })) return true;
            return combi.courses.some(function (cc) {
                const full = state.allCourses.find(function (ac) { return ac.id === cc.id; });
                return full && matchesKeywords(full);
            });
        };

        const filteredCourses = state.allCourses
            .filter(function (c) { return !catFilter || c.category === catFilter; })
            .filter(matchesKeywords);
        const filteredCombis = state.allCombis
            .filter(function (combi) {
                if (!catFilter) return true;
                return combi.courses.some(function (cc) {
                    const full = state.allCourses.find(function (ac) { return ac.id === cc.id; });
                    return full && full.category === catFilter;
                });
            })
            .filter(matchesKeywordsCombi);
        const showCombis = filteredCombis.length > 0;

        let html = '<div class="tiq-w">';
        html += '<div class="tiq-w-header"><div class="tiq-w-title">' + t(state, 'catalog_title') + '</div>' + cartChipHtml(state) + '</div>';

        if (state.invalidCourseSlug) {
            html += '<div style="padding: 10px 16px; background: #FCEBEB; color: #A32D2D; font-size: 12px; border-bottom: 0.5px solid #f0c5c5;">'
                  + t(state, 'invalid_course_slug', { slug: escapeHtml(state.invalidCourseSlug) })
                  + '</div>';
        }

        if (catFilter) {
            // Brand-tinted banner — color-mix on --tiq-primary keeps the
            // strip in sync with the opleider's brand colour even when
            // it's set to something non-blue.
            html += '<div style="padding: 10px 18px; background: var(--tiq-primary-tint, #E6F1FB); color: var(--tiq-primary, #185FA5); font-size: 13px; border-bottom: 0.5px solid var(--tiq-primary-tint-border, #d6e4f3);">'
                  + escapeHtml(t(state, 'filter_chip_label')) + ' <strong>' + escapeHtml(catFilter) + '</strong> · '
                  + t(state, filteredCourses.length === 1 ? 'n_courses_one' : 'n_courses_other', { n: filteredCourses.length })
                  + '</div>';
        }
        // No chip for the keyword pre-filter — it's applied silently
        // upstream (shortcode/block attribute) and the visitor sees the
        // narrowed list directly. The in-widget search box gives its
        // own visual feedback when the visitor types.

        html += '<div style="padding: 14px 18px; border-bottom: 0.5px solid #e0ddd6;">';
        html += '<input type="text" id="tiq-course-search" placeholder="' + escapeAttr(t(state, 'search_placeholder')) + '" style="width: 100%; padding: 11px 14px; font-size: 15px; border: 0.5px solid #e0ddd6; border-radius: 9px; font-family: inherit; box-sizing: border-box;">';
        html += '</div>';

        html += '<div id="tiq-course-list" style="max-height: 440px; overflow-y: auto;">';

        // Combis first (highlighted section) — gefilterd op category zodra
        // er een filter actief is (zie filteredCombis hierboven).
        if (showCombis) {
            html += '<div class="tiq-cat-group" data-cat="combi">';
            html += '<div style="padding: 10px 18px; font-size: 12px; font-weight: 600; color: var(--tiq-primary, #185FA5); text-transform: uppercase; letter-spacing: 0.5px; background: var(--tiq-primary-tint, #eaf2fa); border-bottom: 0.5px solid var(--tiq-primary-tint-border, #d6e4f3);">' + escapeHtml(t(state, 'combi_discount_heading')) + '</div>';
            filteredCombis.forEach(function (combi) {
                // Searchable haystack — combi name + every underlying course
                // name so typing "bhv" surfaces the combi when a member
                // course is BHV-something.
                const combiSearch = (combi.name + ' ' + combi.courses.map(function (cc) { return cc.name || ''; }).join(' ')).toLowerCase();
                html += '<div class="tiq-combi-item" data-slug="' + escapeAttr(combi.slug) + '" data-name="' + escapeAttr(combi.name.toLowerCase()) + '" data-search="' + escapeAttr(combiSearch) + '" style="display: flex; align-items: center; justify-content: space-between; padding: 14px 18px; border-bottom: 0.5px solid #e0ddd6; cursor: pointer; gap: 12px;">';
                html += '<div>';
                html += '<div style="font-size: 16px; font-weight: 600;">' + escapeHtml(combi.name) + '</div>';
                html += '<div style="font-size: 13px; color: #888; margin-top: 3px;">' + escapeHtml(t(state, combi.courses.length === 1 ? 'n_courses_one' : 'n_courses_other', { n: combi.courses.length }));
                const savings = parseFloat(combi.savings_excl_vat);
                if (savings > 0) html += ' · <span style="color:#2e7d32; font-weight:500;">' + escapeHtml(t(state, 'advantage_suffix', { amount: formatPrice(state,savings) })) + '</span>';
                html += '</div></div>';
                if (state.showPrice) {
                    html += '<div style="font-size: 16px; font-weight: 600; color: #185FA5; white-space: nowrap;">' + formatPrice(state,combi.discounted_price_excl_vat) + '</div>';
                }
                html += '</div>';
            });
            html += '</div>';
        }

        // Individual courses grouped by category. All courses appear —
        // if a course has no public sessions, the detail view's "Als
        // bedrijf aanvragen?" path remains as the entry-point for visitors
        // wanting to request it for their company.
        const grouped = {};
        filteredCourses.forEach(function (c) {
            const cat = categoryLabel(state, c.category);
            if (!grouped[cat]) grouped[cat] = [];
            grouped[cat].push(c);
        });

        sortCategoriesWithOrder(Object.keys(grouped), state.initialCategoryOrder).forEach(function (cat) {
            html += '<div class="tiq-cat-group" data-cat="' + escapeAttr(cat.toLowerCase()) + '">';
            html += '<div style="padding: 10px 18px; font-size: 12px; font-weight: 600; color: #888; text-transform: uppercase; letter-spacing: 0.5px; background: #f9f8f5; border-bottom: 0.5px solid #e0ddd6;">' + escapeHtml(cat) + '</div>';
            // data-search holds the searchable haystack — course name +
            // category label so typing "bhv" matches BHV-anything AND
            // typing "veiligheid" matches every course in the
            // Veiligheidstrainingen bucket without re-typing per item.
            const catLower = cat.toLowerCase();
            grouped[cat].forEach(function (c) {
                const nameLower = c.name.toLowerCase();
                html += '<div class="tiq-course-item" data-slug="' + escapeAttr(c.slug) + '" data-name="' + escapeAttr(nameLower) + '" data-search="' + escapeAttr(nameLower + ' ' + catLower) + '" style="display: flex; align-items: center; justify-content: space-between; padding: 14px 18px; border-bottom: 0.5px solid #e0ddd6; cursor: pointer; gap: 12px;">';
                html += '<div>';
                html += '<div style="font-size: 16px; font-weight: 600;">' + escapeHtml(c.name) + tiqDeliveryBadge(state, c) + '</div>';
                html += '<div style="font-size: 13px; color: #888; margin-top: 3px;">'
                      + (c.delivery_mode === 'elearning' || c.is_elearning
                          ? escapeHtml(t(state, 'online_start_now'))
                          : escapeHtml(t(state, 'max_participants', { n: c.max_participants })))
                      + '</div>';
                html += '</div>';
                if (c.price_on_request) {
                    html += '<div style="font-size: 13px; font-weight: 500; color: #3B6D11; white-space: nowrap;">' + escapeHtml(t(state, 'price_on_request_short')) + '</div>';
                } else if (state.showPrice) {
                    html += '<div style="font-size: 16px; font-weight: 600; color: #185FA5; white-space: nowrap;">' + formatPrice(state,c.price_excl_vat) + '</div>';
                }
                html += '</div>';
            });
            html += '</div>';
        });

        html += '</div></div>';
        container.innerHTML = html;

        container.querySelectorAll('.tiq-course-item').forEach(function (item) {
            item.addEventListener('click', function () {
                state.selectedCourse = state.allCourses.find(function (c) { return c.slug === item.dataset.slug; });
                state.selectedCombi = null;
                state.year = new Date().getFullYear();
                state.month = new Date().getMonth();
                state.step = 'courseDetail';
                state.courseView = 'list';
                state.upcomingSessions = null;
                state.sessions = null;
                loadCourseUpcoming(state, container);
            });
        });

        container.querySelectorAll('.tiq-combi-item').forEach(function (item) {
            item.addEventListener('click', function () {
                state.selectedCombi = state.allCombis.find(function (c) { return c.slug === item.dataset.slug; });
                state.selectedCourse = null;
                state.combiSelectedDate = null;
                state.step = 'combiDetail';
                loadCombiUpcoming(state, container);
            });
        });

        const searchInput = container.querySelector('#tiq-course-search');
        if (searchInput) {
            searchInput.addEventListener('input', function () {
                const q = this.value.toLowerCase().trim();
                container.querySelectorAll('.tiq-course-item, .tiq-combi-item').forEach(function (item) {
                    // data-search includes course name + category (and for
                    // combis: name + every member course) so keyword
                    // queries like "bhv" or "veiligheid" match broadly.
                    // Falls back to data-name for any items pre-broadening.
                    const hay = item.dataset.search || item.dataset.name || '';
                    item.style.display = (!q || hay.includes(q)) ? 'flex' : 'none';
                });
                container.querySelectorAll('.tiq-cat-group').forEach(function (group) {
                    const hasVisible = Array.from(group.querySelectorAll('.tiq-course-item, .tiq-combi-item')).some(function (i) {
                        return i.style.display !== 'none';
                    });
                    group.style.display = hasVisible ? '' : 'none';
                });
            });
        }

        bindCartChip(state, container);
    }

    // ─── Course detail ────────────────────────────────────────────────

    function loadCourseMonth(state, container, partial) {
        // E-learning has no calendar — fall back to the direct-boeken panel.
        if (state.selectedCourse && state.selectedCourse.is_elearning) {
            renderElearningDetail(state, container);
            return;
        }
        // "Op aanvraag" courses skip the calendar entirely — render the
        // request form straight away. The catalog item already carried the
        // price_on_request flag; trust it here without a network round-trip.
        if (state.selectedCourse && state.selectedCourse.price_on_request) {
            renderPriceRequestForm(state, container);
            return;
        }

        if (!partial) {
            container.innerHTML = '<div class="tiq-w"><div class="tiq-w-loading">' + t(state, 'state_loading') + '</div></div>';
        }
        const monthStr = state.year + '-' + String(state.month + 1).padStart(2, '0');
        api(state, '/api/cursussen/' + state.selectedCourse.slug + '/beschikbaarheid?maand=' + monthStr)
            .then(function (data) {
                state.sessions = data.sessions || [];
                if (partial) {
                    refreshCourseCalendar(state, container);
                } else {
                    renderCourseCalendar(state, container);
                }
            })
            .catch(function () {
                if (partial) {
                    // Keep the old calendar visible but surface the failure.
                    const calEl = container.querySelector('#tiq-calendar');
                    if (calEl) calEl.style.opacity = '';
                    container.querySelectorAll('.tiq-w-nav-btn').forEach(function (b) { b.disabled = false; });
                    alert(t(state, 'err_availability_load'));
                } else {
                    container.innerHTML = '<div class="tiq-w"><p class="tiq-w-error">' + t(state, 'err_availability_load') + '</p></div>';
                }
            });
    }

    /**
     * Loads the next 90 days of sessions for the selected course in one
     * shot and renders the list-first course-detail view. This is the new
     * default entry point for picking a course — calendar is now secondary,
     * accessed via the "Andere datum?" button on the list (only when the
     * course allows preferred-date requests).
     */
    function loadCourseUpcoming(state, container) {
        // E-learning is self-paced — no calendar, no availability call. Show
        // a "Direct boeken" panel that books the hidden evergreen session.
        if (state.selectedCourse && state.selectedCourse.is_elearning) {
            renderElearningDetail(state, container);
            return;
        }
        if (state.selectedCourse && state.selectedCourse.price_on_request) {
            renderPriceRequestForm(state, container);
            return;
        }

        container.innerHTML = '<div class="tiq-w"><div class="tiq-w-loading">' + t(state, 'state_loading') + '</div></div>';
        const todayStr = new Date().toISOString().slice(0, 10);
        api(state, '/api/cursussen/' + state.selectedCourse.slug + '/beschikbaarheid?vanaf=' + todayStr)
            .then(function (data) {
                state.upcomingSessions = (data.sessions || []).filter(function (s) {
                    return s.availability !== 'full';
                });
                renderCourseList(state, container);
            })
            .catch(function () {
                container.innerHTML = '<div class="tiq-w"><p class="tiq-w-error">' + t(state, 'err_availability_load') + '</p></div>';
            });
    }

    // ─── E-learning direct-boeken panel ───────────────────────────────
    // Self-paced course: no date to pick. One "Direct boeken" button drops
    // the course's evergreen session into the cart and moves to checkout.
    function renderElearningDetail(state, container) {
        const course = state.selectedCourse;

        let html = '<div class="tiq-w">';
        html += catalogBackRowHtml(state);
        html += '<div class="tiq-w-header">';
        html += '<div class="tiq-w-title">' + escapeHtml(course.name) + '</div>';
        if (state.showPrice) {
            html += '<div class="tiq-w-price">' + formatPrice(state,course.price_excl_vat) + ' <span>' + t(state, 'excl_vat_note') + '</span></div>';
        }
        html += '</div>';

        html += '<div style="padding: 14px 16px; background: #EDE7F6; color: #5E35B1; font-size: 13px; border-bottom: 0.5px solid #d6c9ef;">'
              + t(state, 'elearning_explainer')
              + '</div>';

        if (course.description) {
            html += '<div style="padding: 14px 16px; font-size: 13px; color: #555;">' + escapeHtml(course.description) + '</div>';
        }
        html += courseOptionsHtml(state, course, state.showPrice);

        const inCart = course.elearning_session_id && cartAlreadyHasSession(state, course.elearning_session_id);
        html += '<div style="padding: 16px;">';
        if (inCart) {
            html += '<button type="button" class="tiq-w-list-row-btn tiq-w-list-row-btn-disabled" disabled style="width:100%;">' + t(state, 'in_cart_btn') + '</button>';
        } else {
            html += '<button type="button" id="tiq-el-book" class="tiq-w-list-row-btn" style="width:100%;">' + t(state, 'book_now_btn') + '</button>';
        }
        html += '</div>';
        html += '</div>';
        container.innerHTML = html;

        const back = container.querySelector('.tiq-w-back-link');
        if (back) back.addEventListener('click', function () {
            state.upcomingSessions = null;
            state.step = 'catalog';
            render(state, container);
        });

        const bookBtn = container.querySelector('#tiq-el-book');
        if (bookBtn) bookBtn.addEventListener('click', function () {
            if (!course.elearning_session_id) {
                alert(t(state, 'elearning_not_bookable'));
                return;
            }
            state.cart.push({
                type: 'course',
                options: selectedCourseOptions(container, course),
                session: {
                    id: course.elearning_session_id,
                    elearning: true,
                    course: course,
                },
            });
            state.step = 'afterAdd';
            render(state, container);
        });
    }

    // ─── Price-on-request inline form ─────────────────────────────────
    function renderPriceRequestForm(state, container) {
        const course = state.selectedCourse;
        // Form uses the .tiq-w-form-row pattern (label above input)
        // matching the standard checkout + preferred-date forms.
        // Address fields are required so the admin can issue the
        // Informer invoice immediately without chasing the cursist.
        let html = '<div class="tiq-w">';
        html += '<div class="tiq-w-header"><div class="tiq-w-title">' + escapeHtml(course.name) + '</div></div>';
        if (!state.hideCatalogBack) {
            html += '<div class="tiq-w-slide-head"><button type="button" class="tiq-w-slide-back" id="tiq-pr-back">' + t(state, 'cta_all_courses') + '</button></div>';
        }
        html += '<div style="padding: 14px 16px; background: #EAF3DE; color: #3B6D11; font-size: 13px; border-bottom: 0.5px solid #c4dca0;">'
              + t(state, 'price_request_intro')
              + '</div>';
        html += '<div id="tiq-pr-msg" style="display:none;"></div>';

        html += '<form id="tiq-pr-form" class="tiq-w-form">';

        // Anti-spam (matches the existing PriceRequestService check).
        html += '<div aria-hidden="true" style="position: absolute; left: -10000px; width: 1px; height: 1px; overflow: hidden;">';
        html +=     '<label>' + t(state, 'honeypot_label') + '</label>';
        html +=     '<input type="text" name="website" tabindex="-1" autocomplete="off">';
        html += '</div>';
        html += '<input type="hidden" name="form_loaded_at" value="' + Math.floor(Date.now() / 1000) + '">';

        html += '<div class="tiq-w-form-row-split">';
        html += '<div><label>' + t(state, 'field_first_name') + ' *</label><input type="text" name="first_name" required placeholder="' + t(state, 'placeholder_first_name') + '"></div>';
        html += '<div><label>' + t(state, 'field_last_name') + ' *</label><input type="text" name="last_name" required placeholder="' + t(state, 'placeholder_last_name') + '"></div>';
        html += '</div>';
        html += '<div class="tiq-w-form-row"><label>' + t(state, 'field_email') + ' *</label><input type="email" name="email" required placeholder="' + t(state, 'placeholder_email') + '"></div>';
        html += '<div class="tiq-w-form-row"><label>' + t(state, 'field_phone') + ' *</label><input type="tel" name="phone" required placeholder="' + t(state, 'placeholder_phone') + '"></div>';
        html += '<div class="tiq-w-form-row"><label>' + t(state, 'field_company_name') + '</label><input type="text" name="company_name" placeholder="' + t(state, 'placeholder_company_name') + '"></div>';

        // Address — required so an Informer invoice can be issued
        // immediately when admin processes the request.
        html += '<div class="tiq-w-form-row-split" style="grid-template-columns: 2fr 1fr;">';
        html += '<div><label>' + t(state, 'field_street') + ' *</label><input type="text" name="street" required placeholder="' + t(state, 'placeholder_street') + '"></div>';
        html += '<div><label>' + t(state, 'field_house_number') + ' *</label><input type="text" name="house_number" required placeholder="' + t(state, 'placeholder_house_number') + '"></div>';
        html += '</div>';
        html += '<div class="tiq-w-form-row-split" style="grid-template-columns: 1fr 2fr;">';
        html += '<div><label>' + t(state, 'field_postal_code') + ' *</label><input type="text" name="postal_code" required placeholder="' + t(state, 'placeholder_postal_code') + '"></div>';
        html += '<div><label>' + t(state, 'field_city') + ' *</label><input type="text" name="city" required placeholder="' + t(state, 'placeholder_city') + '"></div>';
        html += '</div>';

        html += '<div class="tiq-w-form-row"><label>' + t(state, 'field_number_of_people') + ' *</label><input type="number" name="number_of_people" min="1" value="1" required></div>';

        html += '<div class="tiq-w-form-row"><label>' + t(state, 'field_preferred_date_optional') + '</label>';
        html += '<div class="tiq-datepicker" data-datepicker style="position: relative;">';
        html += '<input type="text" class="tiq-dp-display" placeholder="' + t(state, 'placeholder_dob_pick') + '" style="cursor: pointer;">';
        html += '<input type="hidden" name="preferred_date" class="tiq-dp-value">';
        html += '<div class="tiq-dp-popover" style="display:none;"></div>';
        html += '</div>';
        html += '</div>';

        html += '<div class="tiq-w-form-row"><label>' + t(state, 'field_message_optional') + '</label><textarea name="message" rows="3"></textarea></div>';
        html += '<button type="submit" class="tiq-w-submit">' + t(state, 'req_send_button') + '</button>';
        html += '</form>';
        html += '</div>';
        container.innerHTML = html;

        const _backPr = container.querySelector('#tiq-pr-back');
        if (_backPr) _backPr.addEventListener('click', function () {
            state.selectedCourse = null;
            state.step = 'catalog';
            renderCatalog(state, container);
        });

        container.querySelector('#tiq-pr-form').addEventListener('submit', function (e) {
            e.preventDefault();
            const fd = new FormData(this);
            const payload = {};
            fd.forEach(function (v, k) { payload[k] = v; });
            const msg = container.querySelector('#tiq-pr-msg');
            const btn = this.querySelector('button[type="submit"]');
            btn.disabled = true; btn.textContent = t(state, 'sending_ellipsis');

            apiPost(state, '/api/cursussen/' + course.slug + '/prijs-aanvraag', payload)
                .then(function (data) {
                    if (data && data.success) {
                        tiqTrack('trainiq_aanvraag', { aanvraag_type: 'prijs', course: course.slug, email: payload.email });
                        container.innerHTML = '<div class="tiq-w">'
                            + '<div class="tiq-w-after-add" style="padding: 32px 20px; text-align: center;">'
                            + '<div class="tiq-w-after-add-icon">✓</div>'
                            + '<div class="tiq-w-after-add-title" style="margin-top: 12px;">' + t(state, 'thanks_title') + '</div>'
                            + '<div class="tiq-w-after-add-sub">' + escapeHtml(data.message || t(state, 'contact_1day')) + '</div>'
                            + '</div></div>';
                    } else {
                        msg.style.display = 'block';
                        msg.style.padding = '10px 12px';
                        msg.style.background = '#FCEBEB';
                        msg.style.color = '#A32D2D';
                        msg.style.fontSize = '12px';
                        msg.style.borderBottom = '0.5px solid #f0c5c5';
                        msg.textContent = (data && data.error) || t(state, 'generic_error_retry_2');
                        btn.disabled = false; btn.textContent = t(state, 'req_send_button');
                    }
                })
                .catch(function () {
                    msg.style.display = 'block';
                    msg.style.padding = '10px 12px';
                    msg.style.background = '#FCEBEB';
                    msg.style.color = '#A32D2D';
                    msg.style.fontSize = '12px';
                    msg.textContent = t(state, 'request_send_failed');
                    btn.disabled = false; btn.textContent = t(state, 'req_send_button');
                });
        });
    }

    function refreshCourseCalendar(state, container) {
        const calEl = container.querySelector('#tiq-calendar');
        if (!calEl) { renderCourseDetail(state, container); return; }

        const dayInfo = courseDayInfo(state.sessions);
        calEl.outerHTML = calendarHtml(state, dayInfo, { allowPreferred: !!(state.selectedCourse && state.selectedCourse.allow_preferred_date_request) });

        // Selected date from the previous month is no longer meaningful.
        const sessEl = container.querySelector('#tiq-sessions');
        if (sessEl) sessEl.innerHTML = '';

        bindCalendarNav(state, container, loadCourseMonth);
        bindCourseDayClicks(state, container);
    }

    function courseDayInfo(sessions) {
        const dayInfo = {};
        sessions.forEach(function (s) {
            if (!dayInfo[s.date]) dayInfo[s.date] = { clickable: false, allFull: true, someFew: false };
            const info = dayInfo[s.date];
            if (s.availability !== 'full') info.clickable = true;
            if (s.availability !== 'full') info.allFull = false;
            if (s.availability === 'few') info.someFew = true;
        });
        return dayInfo;
    }

    function bindCourseDayClicks(state, container) {
        container.querySelectorAll('.tiq-w-day[data-date]').forEach(function (day) {
            day.addEventListener('click', function () {
                const dateStr = day.dataset.date;
                const daySessions = state.sessions.filter(function (s) { return s.date === dateStr && s.availability !== 'full'; });
                container.querySelectorAll('.tiq-w-day').forEach(function (d) { d.classList.remove('tiq-w-day-selected'); });
                day.classList.add('tiq-w-day-selected');
                if (daySessions.length > 0) {
                    showCourseSessions(daySessions, dateStr, state, container);
                } else {
                    // No session on that day — course allows preferred
                    // date requests (otherwise the day wouldn't be
                    // clickable). Slide to the request-form pane.
                    showPreferredDateRequest(dateStr, state, container);
                }
            });
        });
    }

    /**
     * Renders the "we take it from here" form inside the sessions pane
     * and slides it in. The cursist pays upfront; opleider schedules
     * the session later and sends a confirmation.
     */
    function showPreferredDateRequest(dateStr, state, container) {
        const el = container.querySelector('#tiq-sessions');
        const slider = container.querySelector('.tiq-w-slider');
        const d = new Date(dateStr + 'T00:00:00');
        const label = d.getDate() + ' ' + MONTHS_NL[d.getMonth()] + ' ' + d.getFullYear();
        const course = state.selectedCourse;

        let html = '<div class="tiq-w-slide-head">';
        html += '<button type="button" class="tiq-w-slide-back">' + t(state, 'back_to_calendar') + '</button>';
        html += '<span class="tiq-w-slide-date">' + label + '</span>';
        html += '</div>';
        html += '<div class="tiq-w-pref-intro">';
        html += '<strong>' + t(state, 'no_session_this_date') + '</strong><br>';
        html += t(state, 'preferred_date_explainer');
        if (state.showPrice) {
            html += '<div style="margin-top:6px;font-size:13px;color:#1a1a1a;font-weight:600;">' + t(state, 'expected_price', { amount: formatPrice(state,course.price_excl_vat) }) + '</div>';
        }
        html += '</div>';
        html += '<form class="tiq-w-pref-form">';
        html += '<div class="tiq-w-pref-row"><label>' + t(state, 'field_first_name') + ' *</label><input type="text" name="first_name" required placeholder="' + t(state, 'placeholder_first_name') + '"></div>';
        html += '<div class="tiq-w-pref-row"><label>' + t(state, 'field_last_name') + ' *</label><input type="text" name="last_name" required placeholder="' + t(state, 'placeholder_last_name') + '"></div>';
        html += '<div class="tiq-w-pref-row"><label>' + t(state, 'field_email') + ' *</label><input type="email" name="email" required placeholder="' + t(state, 'placeholder_email') + '"></div>';
        html += '<div class="tiq-w-pref-row"><label>' + t(state, 'field_phone') + ' *</label><input type="tel" name="phone" required placeholder="' + t(state, 'placeholder_phone') + '"></div>';
        // Address — required by Informer when the admin later issues the
        // invoice for this preferred-date request. Without these the
        // bookkeeping push 422s and the cursist never gets a pay link.
        html += '<div style="display: grid; grid-template-columns: 1fr 110px; gap: 10px;">';
        html += '<div class="tiq-w-pref-row"><label>' + t(state, 'field_street') + ' *</label><input type="text" name="street" required placeholder="' + t(state, 'placeholder_street') + '"></div>';
        html += '<div class="tiq-w-pref-row"><label>' + t(state, 'field_house_number') + ' *</label><input type="text" name="house_number" required placeholder="' + t(state, 'placeholder_house_number') + '"></div>';
        html += '</div>';
        html += '<div style="display: grid; grid-template-columns: 130px 1fr; gap: 10px;">';
        html += '<div class="tiq-w-pref-row"><label>' + t(state, 'field_postal_code') + ' *</label><input type="text" name="postal_code" required placeholder="' + t(state, 'placeholder_postal_code') + '"></div>';
        html += '<div class="tiq-w-pref-row"><label>' + t(state, 'field_city') + ' *</label><input type="text" name="city" required placeholder="' + t(state, 'placeholder_city') + '"></div>';
        html += '</div>';
        html += '<div class="tiq-w-pref-row"><label>' + t(state, 'field_company_name') + '</label><input type="text" name="company_name"></div>';
        html += '<div class="tiq-w-pref-row"><label>' + t(state, 'field_note') + '</label><textarea name="notes" rows="2"></textarea></div>';
        html += '<input type="hidden" name="preferred_date" value="' + dateStr + '">';
        html += '<button type="submit" class="tiq-w-pref-submit">' + t(state, 'req_submit_button') + '</button>';
        html += '<div class="tiq-w-pref-err" style="display:none"></div>';
        html += '</form>';
        el.innerHTML = html;

        if (slider) slider.dataset.view = 'sessions';

        el.querySelector('.tiq-w-slide-back').addEventListener('click', function () {
            if (slider) slider.dataset.view = 'calendar';
            container.querySelectorAll('.tiq-w-day').forEach(function (d) { d.classList.remove('tiq-w-day-selected'); });
        });

        el.querySelector('.tiq-w-pref-form').addEventListener('submit', function (e) {
            e.preventDefault();
            const form = e.currentTarget;
            const btn = form.querySelector('.tiq-w-pref-submit');
            const err = form.querySelector('.tiq-w-pref-err');
            err.style.display = 'none';
            btn.disabled = true;
            btn.textContent = t(state, 'busy_ellipsis');

            const body = {};
            new FormData(form).forEach(function (v, k) { body[k] = v; });

            fetch(state.instance + '/api/cursussen/' + encodeURIComponent(course.slug) + '/student-request', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-Api-Key': state.apiKey,
                },
                body: JSON.stringify(body),
            })
            .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
            .then(function (res) {
                if (!res.ok || !res.d.success) {
                    err.textContent = res.d.error || t(state, 'request_failed_retry');
                    err.style.display = 'block';
                    btn.disabled = false;
                    btn.textContent = t(state, 'req_submit_button');
                    return;
                }
                tiqTrack('trainiq_aanvraag', { aanvraag_type: 'student', course: course.slug, email: body.email });
                el.innerHTML =
                    '<div class="tiq-w-pref-success">'
                  + '<div class="tiq-w-pref-success-icon">✓</div>'
                  + '<div class="tiq-w-pref-success-title">' + t(state, 'request_received_title') + '</div>'
                  + '<div class="tiq-w-pref-success-msg">' + escapeHtml(res.d.message || t(state, 'contact_1day_schedule')) + '</div>'
                  + '</div>';
            })
            .catch(function () {
                err.textContent = t(state, 'network_error_retry');
                err.style.display = 'block';
                btn.disabled = false;
                btn.textContent = t(state, 'req_submit_button');
            });
        });
    }

    /**
     * Calendar view for a course — original two-pane (calendar + per-day
     * sessions) layout. Now reached only by clicking "Andere datum?" from
     * the list view, when the course allows preferred-date requests.
     */
    function renderCourseCalendar(state, container) {
        const course = state.selectedCourse;
        let html = '<div class="tiq-w">';
        html += '<div class="tiq-w-back-row" style="padding: 10px 16px; border-bottom: 0.5px solid #e0ddd6;">';
        html += '<span class="tiq-w-back-link" data-back="list">' + t(state, 'back_to_overview') + '</span>';
        html += cartChipHtml(state);
        html += '</div>';
        html += '<div class="tiq-w-header">';
        html += '<div class="tiq-w-title">' + escapeHtml(course.name) + '</div>';
        if (state.showPrice) {
            html += '<div class="tiq-w-price">' + formatPrice(state,course.price_excl_vat) + ' <span>' + t(state, 'excl_vat_note') + '</span></div>';
        }
        html += '</div>';

        // Two-pane slider: calendar (left) and sessions (right). The
        // outer div clips overflow; we shift the inner wrapper with a
        // CSS transform to swap between the two.
        html += '<div class="tiq-w-slider" data-view="calendar">';
        html += '<div class="tiq-w-slider-track">';
        html += '<div class="tiq-w-pane" data-pane="calendar">' + calendarHtml(state, courseDayInfo(state.sessions), { allowPreferred: !!(state.selectedCourse && state.selectedCourse.allow_preferred_date_request) }) + '</div>';
        html += '<div class="tiq-w-pane" data-pane="sessions" id="tiq-sessions"></div>';
        html += '</div>';
        html += '</div>';
        html += '</div>';
        container.innerHTML = html;

        container.querySelector('.tiq-w-back-link').addEventListener('click', function () {
            state.courseView = 'list';
            renderCourseList(state, container);
        });

        bindCalendarNav(state, container, loadCourseMonth);
        bindCourseDayClicks(state, container);
        bindCartChip(state, container);
    }

    /**
     * Step dispatcher — picks calendar vs list based on state.courseView.
     * Default is 'list' (set when entering courseDetail from catalog).
     */
    function renderCourseDetail(state, container) {
        if (state.courseView === 'calendar') {
            // Calendar is loaded lazily — courseView is set to 'calendar'
            // by the "Andere datum?" handler which then calls loadCourseMonth.
            // If we land here with no sessions in state, kick off the load.
            if (!state.sessions) {
                loadCourseMonth(state, container);
                return;
            }
            renderCourseCalendar(state, container);
            return;
        }
        // Default: list view. If upcomingSessions isn't populated yet, fetch.
        if (!state.upcomingSessions) {
            loadCourseUpcoming(state, container);
            return;
        }
        renderCourseList(state, container);
    }

    /**
     * List view — the new default course-detail layout. Shows every
     * upcoming session in the next 90 days, grouped by date with a
     * single "Toevoegen" button per session row. When the course has
     * allow_preferred_date_request, an "Andere datum aanvragen" CTA
     * appears at the bottom which opens the calendar.
     */
    function renderCourseList(state, container) {
        const course = state.selectedCourse;
        const sessions = state.upcomingSessions || [];

        // Group by date (YYYY-MM-DD) so the template can render a sticky
        // date-header per group instead of repeating the date on every row.
        const groups = {};
        sessions.forEach(function (s) {
            (groups[s.date] = groups[s.date] || []).push(s);
        });
        const dates = Object.keys(groups).sort();

        let html = '<div class="tiq-w">';
        html += catalogBackRowHtml(state);
        html += '<div class="tiq-w-header">';
        html += '<div class="tiq-w-title">' + escapeHtml(course.name) + tiqDeliveryBadge(state, course) + '</div>';
        if (state.showPrice) {
            html += '<div class="tiq-w-price">' + formatPrice(state,course.price_excl_vat) + ' <span>' + t(state, 'excl_vat_note') + '</span></div>';
        }
        html += '</div>';
        html += tiqBlendedNoteHtml(state, course);
        html += courseOptionsHtml(state, course, state.showPrice);

        // Combi-bundle banner — when this course is part of a combi that
        // saves money, surface the bundle BEFORE the session list so the
        // cursist can opt into the cheaper combi instead of booking the
        // single course at full price. Renders as a soft amber strip with
        // a CTA that switches the flow over (state.selectedCombi + jumps
        // to combiDetail). Combi already filters out un-bookable members
        // server-side, so safe to surface without an extra availability
        // check here.
        const combisWithThisCourse = (state.allCombis || []).filter(function (combi) {
            return combi.courses.some(function (cc) { return cc.id === course.id; });
        });
        combisWithThisCourse.forEach(function (combi) {
            const savings = parseFloat(combi.savings_excl_vat || 0);
            html += '<div class="tiq-w-combi-banner" data-combi-slug="' + escapeAttr(combi.slug) + '" '
                  + 'style="margin: 14px 18px 0; padding: 12px 14px; background: #FAEEDA; border: 0.5px solid #F4D6A3; border-radius: 10px; '
                  + 'display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;">';
            html += '<div style="font-size: 13px; color: #854F0B; flex: 1; min-width: 0;">';
            html += '<strong>' + t(state, 'course_in_combi') + '</strong> ' + escapeHtml(combi.name);
            if (savings > 0 && state.showPrice) {
                html += ' <span style="color:#2e7d32; font-weight: 600;">' + escapeHtml(t(state, 'save_amount_inline', { amount: formatPrice(state,savings) })) + '</span>';
            }
            html += '<div style="font-size: 12px; color: #5f5e5a; margin-top: 2px;">'
                  + escapeHtml(t(state, 'combi_together_cheaper', { n: combi.courses.length }))
                  + '</div>';
            html += '</div>';
            html += '<button type="button" class="tiq-w-combi-banner-btn" '
                  + 'style="padding: 9px 16px; font-size: 13px; font-weight: 600; background: #B97812; color: #fff; '
                  + 'border: none; border-radius: 8px; cursor: pointer; font-family: inherit; white-space: nowrap;">'
                  + escapeHtml(t(state, 'view_combi_cta'))
                  + '</button>';
            html += '</div>';
        });

        if (dates.length === 0) {
            html += '<div class="tiq-w-empty">';
            html += '<div class="tiq-w-empty-title">' + t(state, 'no_sessions_title') + '</div>';
            html += '<div class="tiq-w-empty-sub">' + t(state, 'no_sessions_body') + '</div>';
            html += '</div>';
        } else {
            html += '<div class="tiq-w-list">';
            dates.forEach(function (dateStr) {
                const d = new Date(dateStr + 'T00:00:00');
                const today = new Date(); today.setHours(0,0,0,0);
                const isToday = d.getTime() === today.getTime();
                const dayLabel = DAY_NAMES_NL[d.getDay()] + ' ' + d.getDate() + ' ' + MONTHS_NL[d.getMonth()];
                html += '<div class="tiq-w-list-day">';
                html += '<div class="tiq-w-list-day-head">' + dayLabel + (isToday ? ' · <strong>' + t(state, 'today_label') + '</strong>' : '') + '</div>';
                groups[dateStr].forEach(function (s) {
                    const slots = s.available_slots;
                    const inCart = cartAlreadyHasSession(state, s.id);
                    html += '<div class="tiq-w-list-row" data-id="' + s.id + '">';
                    html += '<div class="tiq-w-list-row-main">';
                    html += '<div class="tiq-w-list-row-time">' + tiqWhenHtml(s)
                          + (course.delivery_mode === 'hybrid'
                              ? ' <span class="tiq-w-delivery tiq-w-delivery--hybrid">' + t(state, 'practical_day_badge') + '</span>'
                              : '')
                          + '</div>';
                    html += '<div class="tiq-w-list-row-meta">' + escapeHtml(s.location.city) + ' · ' + t(state, slots !== 1 ? 'slots_other' : 'slots_one', { n: slots }) + '</div>';
                    html += tiqDaysDetails(s);
                    html += '</div>';
                    if (inCart) {
                        html += '<button class="tiq-w-list-row-btn tiq-w-list-row-btn-disabled" disabled>' + t(state, 'in_cart_btn') + '</button>';
                    } else {
                        html += '<button class="tiq-w-list-row-btn">' + t(state, 'add_to_cart_btn') + '</button>';
                    }
                    html += '</div>';
                });
                html += '</div>';
            });
            html += '</div>';
        }

        // "Andere datum?"-CTA — alleen wanneer de cursus voorkeurs-datum-
        // aanvragen toestaat. Plek bewust onderaan: gebruiker scant eerst
        // de geplande lijst, ziet daarna pas dit als er niets bij past.
        if (course.allow_preferred_date_request) {
            html += '<div class="tiq-w-list-altdate">';
            html += '<div class="tiq-w-list-altdate-q">' + t(state, 'no_suitable_date_q') + '</div>';
            html += '<button type="button" class="tiq-w-list-altdate-btn">' + t(state, 'request_other_date_btn') + '</button>';
            html += '<div class="tiq-w-list-altdate-hint">' + t(state, 'alt_date_hint') + '</div>';
            html += '</div>';
        }

        // "Als bedrijf aanvragen?" — voor bedrijven die deze cursus willen
        // boeken voor een groep medewerkers, los van de geplande sessies.
        // Onafhankelijk van price_on_request: ook standaardprijs-cursussen
        // kunnen op deze manier incompany worden afgenomen.
        html += '<div class="tiq-w-list-incompany">';
        html += '<div class="tiq-w-list-incompany-q">' + t(state, 'request_as_company_q') + '</div>';
        html += '<button type="button" class="tiq-w-list-incompany-btn">' + t(state, 'request_for_company_btn') + '</button>';
        html += '<div class="tiq-w-list-incompany-hint">' + t(state, 'incompany_hint') + '</div>';
        html += '</div>';

        html += '</div>';
        container.innerHTML = html;

        const _backCourseList = container.querySelector('.tiq-w-back-link');
        if (_backCourseList) _backCourseList.addEventListener('click', function () {
            state.upcomingSessions = null;
            state.step = 'catalog';
            render(state, container);
        });

        container.querySelectorAll('.tiq-w-list-row-btn:not(.tiq-w-list-row-btn-disabled)').forEach(function (btn) {
            btn.addEventListener('click', function () {
                const sessionId = parseInt(btn.closest('.tiq-w-list-row').dataset.id);
                const session = sessions.find(function (s) { return s.id === sessionId; });
                if (!session) return;
                state.cart.push({
                    type: 'course',
                    options: selectedCourseOptions(container, state.selectedCourse),
                    session: {
                        id: session.id,
                        date: session.date,
                        start_time: session.start_time,
                        end_time: session.end_time,
                        city: session.location.city,
                        course: state.selectedCourse,
                        is_multi_day: session.is_multi_day,
                        end_date: session.end_date,
                        day_count: session.day_count,
                        days: session.days,
                    },
                });
                state.step = 'afterAdd';
                render(state, container);
            });
        });

        const altBtn = container.querySelector('.tiq-w-list-altdate-btn');
        if (altBtn) {
            altBtn.addEventListener('click', function () {
                state.courseView = 'calendar';
                state.year = new Date().getFullYear();
                state.month = new Date().getMonth();
                loadCourseMonth(state, container);
            });
        }

        const incBtn = container.querySelector('.tiq-w-list-incompany-btn');
        if (incBtn) {
            incBtn.addEventListener('click', function () {
                renderBusinessRequestForm(state, container);
            });
        }

        // Combi-bundle banner — clicking the "Bekijk combi →" button
        // switches the flow over to combiDetail with the same slug.
        // The banner can appear multiple times if a course belongs to
        // multiple combis (rare but possible), so iterate the NodeList.
        container.querySelectorAll('.tiq-w-combi-banner-btn').forEach(function (btn) {
            btn.addEventListener('click', function () {
                const banner = btn.closest('.tiq-w-combi-banner');
                const slug = banner && banner.dataset.combiSlug;
                if (!slug) return;
                const combi = (state.allCombis || []).find(function (c) { return c.slug === slug; });
                if (!combi) return;
                state.selectedCombi = combi;
                state.selectedCourse = null;
                state.combiSelectedDate = null;
                state.upcomingSessions = null;
                state.step = 'combiDetail';
                loadCombiUpcoming(state, container);
            });
        });

        bindCartChip(state, container);
    }

    // ─── Als bedrijf aanvragen — dedicated form ──────────────────────
    // Replaces the old "incompany aanvragen" flow. Differences:
    //   - dynamic cursistenlijst (1 row min, "+ Cursist toevoegen") instead
    //     of a single number-of-deelnemers integer
    //   - locatie dropdown loaded from /api/locations + a final "Op locatie
    //     bij ons bedrijf" option that maps to location_id=null + isIncompany=true
    //   - free-text address fields removed (location field replaces them)
    // Backend endpoint stays /api/cursussen/{slug}/incompany-aanvraag — the
    // request payload just carries employees[] + location_id alongside the
    // existing company-contact fields. Honeypot + form_loaded_at remain as
    // anti-spam (server-side checks).
    function renderBusinessRequestForm(state, container) {
        const course = state.selectedCourse;
        const loadedAt = Math.floor(Date.now() / 1000);

        // Local list of cursistenrijen kept in closure-state so the +/-
        // buttons can mutate it without re-querying the DOM. Starts with
        // one empty row (the 1-row minimum the backend enforces too).
        const employees = [{firstName: '', lastName: '', email: ''}];

        function employeeRowHtml(idx, row) {
            return ''
                + '<div class="tiq-w-emp-row" data-idx="' + idx + '" style="display: grid; grid-template-columns: 1fr 1fr 1.4fr auto; gap: 6px; align-items: center;">'
                +   '<input class="tiq-w-emp-first" placeholder="' + escapeAttr(t(state, 'field_first_name')) + '" value="' + escapeAttr(row.firstName) + '" style="padding: 8px 10px; font-size: 13px; border: 0.5px solid #e0ddd6; border-radius: 8px; font-family: inherit;">'
                +   '<input class="tiq-w-emp-last"  placeholder="' + escapeAttr(t(state, 'field_last_name')) + '" value="' + escapeAttr(row.lastName)  + '" style="padding: 8px 10px; font-size: 13px; border: 0.5px solid #e0ddd6; border-radius: 8px; font-family: inherit;">'
                +   '<input class="tiq-w-emp-email" type="email" placeholder="' + escapeAttr(t(state, 'field_email')) + '" value="' + escapeAttr(row.email) + '" style="padding: 8px 10px; font-size: 13px; border: 0.5px solid #e0ddd6; border-radius: 8px; font-family: inherit;">'
                +   '<button type="button" class="tiq-w-emp-remove" aria-label="' + escapeAttr(t(state, 'aria_remove')) + '" style="background: transparent; border: 0.5px solid #e0ddd6; border-radius: 8px; padding: 6px 9px; cursor: pointer; color: #A32D2D; font-size: 14px; line-height: 1;">×</button>'
                + '</div>';
        }

        function renderEmployees() {
            const list = container.querySelector('#tiq-br-employees');
            if (!list) return;
            list.innerHTML = employees.map((row, i) => employeeRowHtml(i, row)).join('');
            // Re-bind row-level handlers (input + remove button).
            list.querySelectorAll('.tiq-w-emp-row').forEach(function (rowEl) {
                const idx = parseInt(rowEl.dataset.idx, 10);
                rowEl.querySelector('.tiq-w-emp-first').addEventListener('input', function (e) { employees[idx].firstName = e.target.value; });
                rowEl.querySelector('.tiq-w-emp-last').addEventListener('input',  function (e) { employees[idx].lastName  = e.target.value; });
                rowEl.querySelector('.tiq-w-emp-email').addEventListener('input', function (e) { employees[idx].email     = e.target.value; });
                const rmBtn = rowEl.querySelector('.tiq-w-emp-remove');
                // Disable remove on the last remaining row — backend enforces 1-row minimum.
                if (employees.length === 1) {
                    rmBtn.disabled = true;
                    rmBtn.style.opacity = '0.4';
                    rmBtn.style.cursor = 'not-allowed';
                } else {
                    rmBtn.addEventListener('click', function () {
                        employees.splice(idx, 1);
                        renderEmployees();
                    });
                }
            });
        }

        let html = '<div class="tiq-w">';
        html += '<div class="tiq-w-header"><div class="tiq-w-title">' + escapeHtml(course.name) + ' ' + t(state, 'request_as_company_suffix') + '</div></div>';
        html += '<div class="tiq-w-slide-head"><button type="button" class="tiq-w-slide-back" id="tiq-br-back">' + t(state, 'slide_back_generic') + '</button></div>';
        html += '<div style="padding: 14px 16px; background: var(--tiq-primary-tint, #E6F1FB); color: var(--tiq-primary, #185FA5); font-size: 12px; border-bottom: 0.5px solid var(--tiq-primary-tint-border, #b0d2f0);">'
              + t(state, 'business_request_intro')
              + '</div>';
        html += '<div id="tiq-br-msg" style="display:none;"></div>';

        // .tiq-w-form pattern — every input lives inside .tiq-w-form-row
        // so the shared label-above-input rules apply (matches checkout +
        // preferred-date forms).
        html += '<form id="tiq-br-form" class="tiq-w-form">';

        // Anti-spam: honeypot + form-loaded-at (both checked server-side).
        html += '<div aria-hidden="true" style="position: absolute; left: -10000px; width: 1px; height: 1px; overflow: hidden;">';
        html +=     '<label>' + t(state, 'honeypot_label') + '</label>';
        html +=     '<input type="text" name="website" tabindex="-1" autocomplete="off">';
        html += '</div>';
        html += '<input type="hidden" name="form_loaded_at" value="' + loadedAt + '">';

        // ─── Company section ──────────────────────────────────────────
        html += '<div class="tiq-w-section-label">' + t(state, 'section_company') + '</div>';
        html += '<div class="tiq-w-form-row"><label>' + t(state, 'field_company_full_name') + ' *</label><input type="text" name="company_name" required></div>';
        html += '<div class="tiq-w-form-row"><label>' + t(state, 'field_kvk_number') + '</label><input type="text" name="kvk_number"></div>';
        html += '<div class="tiq-w-form-row"><label>' + t(state, 'field_contact_name') + ' *</label><input type="text" name="contact_name" required></div>';
        html += '<div class="tiq-w-form-row-split">';
        html += '<div><label>' + t(state, 'field_email') + ' *</label><input type="email" name="email" required placeholder="' + t(state, 'placeholder_email') + '"></div>';
        html += '<div><label>' + t(state, 'field_phone') + ' *</label><input type="tel" name="phone" required placeholder="' + t(state, 'placeholder_phone') + '"></div>';
        html += '</div>';

        // Factuuradres — required so the invoice can be issued to the
        // bookkeeping system (Informer needs street/house number/postcode/city
        // on the relation; without it the invoice can't be pushed).
        html += '<div class="tiq-w-section-label">' + t(state, 'section_invoice_address') + '</div>';
        html += '<div class="tiq-w-form-row-split">';
        html += '<div><label>' + t(state, 'field_street') + ' *</label><input type="text" name="street" required></div>';
        html += '<div><label>' + t(state, 'field_house_number_full') + ' *</label><input type="text" name="house_number" required></div>';
        html += '</div>';
        html += '<div class="tiq-w-form-row-split">';
        html += '<div><label>' + t(state, 'field_postal_code') + ' *</label><input type="text" name="postal_code" required></div>';
        html += '<div><label>' + t(state, 'field_city') + ' *</label><input type="text" name="city" required></div>';
        html += '</div>';

        // ─── Locatie ──────────────────────────────────────────────────
        html += '<div class="tiq-w-section-label">' + t(state, 'section_location') + '</div>';
        html += '<div class="tiq-w-form-row">';
        html += '<label>' + t(state, 'section_location') + ' *</label>';
        html += '<select name="location_id" id="tiq-br-location"><option value="">' + escapeHtml(t(state, 'locations_loading')) + '</option></select>';
        html += '</div>';

        // ─── Cursisten ────────────────────────────────────────────────
        html += '<div class="tiq-w-section-label">' + t(state, 'section_students') + '</div>';
        html += '<div id="tiq-br-employees" style="display: flex; flex-direction: column; gap: 6px;"></div>';
        html += '<button type="button" id="tiq-br-emp-add" style="align-self: flex-start; padding: 8px 12px; font-size: 13px; background: transparent; color: var(--tiq-primary, #185FA5); border: 0.5px dashed var(--tiq-primary, #185FA5); border-radius: 8px; cursor: pointer; font-family: inherit;">' + t(state, 'add_student_btn') + '</button>';

        // ─── Voorkeur + bericht ───────────────────────────────────────
        html += '<div class="tiq-w-form-row"><label>' + t(state, 'field_preferred_date') + ' *</label>';
        html += '<div class="tiq-datepicker" data-datepicker style="position: relative;">';
        html += '<input type="text" class="tiq-dp-display" placeholder="' + t(state, 'placeholder_dob_pick') + '" style="cursor: pointer;">';
        html += '<input type="hidden" name="preferred_date" class="tiq-dp-value">';
        html += '<div class="tiq-dp-popover" style="display:none;"></div>';
        html += '</div>';
        html += '</div>';
        html += '<div class="tiq-w-form-row"><label>' + t(state, 'field_message_wishes') + '</label><textarea name="message" rows="3"></textarea></div>';

        html += '<button type="submit" class="tiq-w-submit">' + t(state, 'req_send_button') + '</button>';
        html += '</form>';
        html += '</div>';
        container.innerHTML = html;

        // Render employees list + bind add button.
        renderEmployees();
        container.querySelector('#tiq-br-emp-add').addEventListener('click', function () {
            employees.push({firstName: '', lastName: '', email: ''});
            renderEmployees();
        });

        // Lazy-load locations into the dropdown.
        const locSelect = container.querySelector('#tiq-br-location');
        api(state, '/api/locations').then(function (locations) {
            const rows = Array.isArray(locations) ? locations : [];
            let opts = '';
            rows.forEach(function (loc) {
                const label = (loc.city ? loc.city : '') + (loc.name ? (loc.city ? ' — ' : '') + loc.name : '');
                opts += '<option value="' + loc.id + '">' + escapeHtml(label || t(state, 'location_fallback', { n: loc.id })) + '</option>';
            });
            // Final option — null location_id, server treats as isIncompany=true.
            opts += '<option value="">' + escapeHtml(t(state, 'onsite_incompany_option')) + '</option>';
            locSelect.innerHTML = opts;
        }).catch(function () {
            locSelect.innerHTML = '<option value="">' + escapeHtml(t(state, 'onsite_incompany_option')) + '</option>';
        });

        container.querySelector('#tiq-br-back').addEventListener('click', function () {
            renderCourseList(state, container);
        });

        container.querySelector('#tiq-br-form').addEventListener('submit', function (e) {
            e.preventDefault();
            const form = e.target;
            const fd = new FormData(form);
            const payload = {};
            fd.forEach(function (v, k) { payload[k] = v; });
            // location_id "" → null (the "incompany" sentinel option).
            payload.location_id = payload.location_id === '' ? null : parseInt(payload.location_id, 10);
            // Cursistenlijst from closure state — strip empty rows but
            // keep at least one for the validation message to be helpful.
            payload.employees = employees
                .map(function (r) {
                    return {
                        first_name: (r.firstName || '').trim(),
                        last_name:  (r.lastName  || '').trim(),
                        email:      (r.email     || '').trim(),
                    };
                })
                .filter(function (r) { return r.first_name || r.last_name || r.email; });

            const msg = container.querySelector('#tiq-br-msg');

            // Voorkeursdatum is required — the hidden input can't use
            // HTML5 required, so validate by hand before submit. Highlight
            // the datepicker display field in red and open the popover so
            // the user can correct without scrolling around to find it.
            if (!payload.preferred_date) {
                const dpDisplay = form.querySelector('.tiq-dp-display');
                if (dpDisplay) {
                    dpDisplay.style.borderColor = '#A32D2D';
                    dpDisplay.focus();
                    dpDisplay.click();
                }
                msg.style.display = 'block';
                msg.style.padding = '10px 12px';
                msg.style.background = '#FCEBEB';
                msg.style.color = '#A32D2D';
                msg.style.fontSize = '12px';
                msg.textContent = t(state, 'select_preferred_date');
                return;
            }

            const btn = form.querySelector('button[type="submit"]');
            btn.disabled = true; btn.textContent = t(state, 'sending_ellipsis');

            apiPost(state, '/api/cursussen/' + course.slug + '/incompany-aanvraag', payload)
                .then(function (data) {
                    if (data && data.success) {
                        tiqTrack('trainiq_aanvraag', { aanvraag_type: 'incompany', course: course.slug, email: payload.email });
                        container.innerHTML = '<div class="tiq-w">'
                            + '<div class="tiq-w-after-add" style="padding: 32px 20px; text-align: center;">'
                            + '<div class="tiq-w-after-add-icon">✓</div>'
                            + '<div class="tiq-w-after-add-title" style="margin-top: 12px;">' + t(state, 'thanks_title') + '</div>'
                            + '<div class="tiq-w-after-add-sub">' + escapeHtml(data.message || t(state, 'contact_1day')) + '</div>'
                            + '</div></div>';
                    } else {
                        msg.style.display = 'block';
                        msg.style.padding = '10px 12px';
                        msg.style.background = '#FCEBEB';
                        msg.style.color = '#A32D2D';
                        msg.style.fontSize = '12px';
                        msg.style.borderBottom = '0.5px solid #f0c5c5';
                        msg.textContent = (data && data.error) || t(state, 'generic_error_retry_2');
                        btn.disabled = false; btn.textContent = t(state, 'req_send_button');
                    }
                })
                .catch(function () {
                    msg.style.display = 'block';
                    msg.style.padding = '10px 12px';
                    msg.style.background = '#FCEBEB';
                    msg.style.color = '#A32D2D';
                    msg.style.fontSize = '12px';
                    msg.textContent = t(state, 'request_send_failed');
                    btn.disabled = false; btn.textContent = t(state, 'req_send_button');
                });
        });
    }

    function showCourseSessions(sessions, dateStr, state, container) {
        const el = container.querySelector('#tiq-sessions');
        const slider = container.querySelector('.tiq-w-slider');
        const d = new Date(dateStr + 'T00:00:00');
        const label = d.getDate() + ' ' + MONTHS_NL[d.getMonth()] + ' ' + d.getFullYear();

        let html = '<div class="tiq-w-slide-head">';
        html += '<button type="button" class="tiq-w-slide-back">' + t(state, 'back_to_calendar') + '</button>';
        html += '<span class="tiq-w-slide-date">' + label + '</span>';
        html += '</div>';
        html += courseOptionsHtml(state, state.selectedCourse, state.showPrice);
        html += '<div class="tiq-w-sessions">';
        sessions.forEach(function (s) {
            const slots = s.available_slots;
            html += '<div class="tiq-w-session" data-id="' + s.id + '">';
            html += '<div class="tiq-w-session-time">' + tiqWhenHtml(s) + '</div>';
            html += '<div class="tiq-w-session-loc">' + escapeHtml(s.location.city) + '</div>';
            html += tiqDaysDetails(s);
            html += '<div class="tiq-w-session-slots">' + t(state, slots > 1 ? 'slots_other' : 'slots_one', { n: slots }) + '</div>';
            html += '<button class="tiq-w-book-btn">' + t(state, 'add_to_cart_btn') + '</button>';
            html += '</div>';
        });
        html += '</div>';
        el.innerHTML = html;

        // Slide over. Back button in the head reverts.
        if (slider) slider.dataset.view = 'sessions';
        const backBtn = el.querySelector('.tiq-w-slide-back');
        if (backBtn) backBtn.addEventListener('click', function () {
            if (slider) slider.dataset.view = 'calendar';
            container.querySelectorAll('.tiq-w-day').forEach(function (d) { d.classList.remove('tiq-w-day-selected'); });
        });

        el.querySelectorAll('.tiq-w-book-btn').forEach(function (btn) {
            btn.addEventListener('click', function () {
                const sessionId = parseInt(btn.closest('.tiq-w-session').dataset.id);
                if (cartAlreadyHasSession(state, sessionId)) {
                    alert(t(state, 'session_already_in_booking'));
                    return;
                }
                const session = sessions.find(function (s) { return s.id === sessionId; });
                state.cart.push({
                    type: 'course',
                    options: selectedCourseOptions(container, state.selectedCourse),
                    session: {
                        id: session.id,
                        date: session.date,
                        start_time: session.start_time,
                        end_time: session.end_time,
                        city: session.location.city,
                        course: state.selectedCourse,
                        is_multi_day: session.is_multi_day,
                        end_date: session.end_date,
                        day_count: session.day_count,
                        days: session.days,
                    },
                });
                state.step = 'afterAdd';
                render(state, container);
            });
        });
    }

    // ─── Combi detail ─────────────────────────────────────────────────

    /**
     * Voor elke onderliggende cursus de eigen 90-daagse beschikbaarheid
     * ophalen. Geen kruisproduct: de bezoeker mag per cursus elk session-
     * tijdstip kiezen, mits het niet overlapt met een ander gekozen
     * session in dezelfde combi (zie ciCombiUpdateOptionStates).
     */
    function loadCombiUpcoming(state, container) {
        container.innerHTML = '<div class="tiq-w"><div class="tiq-w-loading">' + t(state, 'state_loading') + '</div></div>';
        const combi = state.selectedCombi;
        const todayStr = todayDateString();

        const fetches = combi.courses.map(function (course) {
            return api(state, '/api/cursussen/' + course.slug + '/beschikbaarheid?vanaf=' + todayStr)
                .then(function (data) { return { courseId: course.id, sessions: data.sessions || [] }; })
                .catch(function () { return { courseId: course.id, sessions: [] }; });
        });

        Promise.all(fetches).then(function (results) {
            state.combiCourseSessions = {};
            results.forEach(function (r) {
                state.combiCourseSessions[r.courseId] = (r.sessions || []).filter(function (s) {
                    return s.availability !== 'full';
                });
            });
            renderCombiPicker(state, container);
        }).catch(function () {
            container.innerHTML = '<div class="tiq-w"><p class="tiq-w-error">' + t(state, 'err_availability_load') + '</p></div>';
        });
    }

    function todayDateString() {
        const t = new Date();
        return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
    }

    /**
     * Combi-flow: één <select> per cursus met ALLE komende sessies van
     * die cursus (over meerdere dagen). Cross-select overlap-detection
     * disabled options die qua datum + tijdsblok botsen met een al
     * gekozen sessie in een andere select.
     */
    function renderCombiPicker(state, container) {
        const combi = state.selectedCombi;
        const courseSessions = state.combiCourseSessions || {};

        let html = '<div class="tiq-w">';
        html += catalogBackRowHtml(state);

        html += '<div class="tiq-w-header">';
        html += '<div class="tiq-w-title">' + escapeHtml(combi.name) + '</div>';
        if (state.showPrice) {
            html += '<div class="tiq-w-price">' + formatPrice(state,combi.discounted_price_excl_vat) + ' <span>' + t(state, 'excl_vat_combi_note') + '</span></div>';
        }
        html += '</div>';

        if (state.showPrice) {
            const savings = parseFloat(combi.savings_excl_vat);
            if (savings > 0) {
                html += '<div style="padding: 10px 20px; font-size: 13px; color:#2e7d32; background: #f1f8ea; border-bottom: 0.5px solid #e0ddd6;">' + escapeHtml(t(state, 'savings_vs_separate', { amount: formatPrice(state,savings) })) + '</div>';
            }
        }
        if (combi.description) {
            html += '<div style="padding: 12px 20px; font-size: 13px; color: #555; border-bottom: 0.5px solid #e0ddd6;">' + escapeHtml(combi.description) + '</div>';
        }

        // Per-course tiq-w-sel dropdown blok. Geen kalender, geen
        // herhaling per dag — bezoeker kiest één session per cursus
        // uit de volle agenda van die cursus (komende 90 dagen).
        html += '<div class="tiq-w-combi-pickbox" style="padding: 16px 20px; display: flex; flex-direction: column; gap: 14px;">';
        let hasAnyOptions = false;
        combi.courses.forEach(function (course) {
            const sessions = courseSessions[course.id] || [];
            if (sessions.length > 0) hasAnyOptions = true;
            html += '<div class="tiq-w-combi-picker" data-course-id="' + course.id + '">';
            html += '<label style="display: block; font-size: 12px; color: #5f5e5a; margin-bottom: 4px; font-weight: 500;">' + escapeHtml(course.name) + '</label>';
            const opts = sessions.map(function (s) {
                return {
                    value: s.id,
                    label: formatDutchDate(s.date) + ' · ' + s.start_time + '–' + s.end_time
                         + ' · ' + s.location.city
                         + ' · ' + t(state, s.available_slots !== 1 ? 'slots_other' : 'slots_one', { n: s.available_slots }),
                    data: [
                        { key: 'date',  value: s.date },
                        { key: 'start', value: s.start_time },
                        { key: 'end',   value: s.end_time },
                    ],
                };
            });
            html += wselHtml('combi-sess-' + course.id, opts, { placeholder: t(state, 'choose_session_placeholder') });
            if (sessions.length === 0) {
                html += '<div style="font-size: 11px; color: #A32D2D; margin-top: 4px;">' + t(state, 'no_sessions_90days') + '</div>';
            }
            html += '</div>';
        });

        // Submit
        html += '<button type="button" class="tiq-w-add-combi-btn" disabled>' + t(state, 'add_to_booking_btn') + '</button>';
        html += '<div class="tiq-w-combi-overlap-hint" style="display:none; font-size: 12px; color: #A32D2D; padding: 8px 10px; background: #FCEBEB; border-radius: 6px;"></div>';
        html += '</div>';

        html += '</div>';
        container.innerHTML = html;

        const _backCombi1 = container.querySelector('.tiq-w-back-link');
        if (_backCombi1) _backCombi1.addEventListener('click', function () {
            state.step = 'catalog';
            render(state, container);
        });

        const pickerEls = Array.from(container.querySelectorAll('.tiq-w-combi-picker'));
        const selects = pickerEls.map(function (p) { return p.querySelector('.tiq-w-sel'); }).filter(Boolean);
        const btn = container.querySelector('.tiq-w-add-combi-btn');

        const refresh = function () { ciCombiUpdateOptionStates(state, combi, selects, container, btn); };
        wselInit(container, refresh);
        refresh();

        btn.addEventListener('click', function () {
            addCombiToCartFromSelects(state, container, selects);
        });

        if (!hasAnyOptions) {
            const hint = container.querySelector('.tiq-w-combi-overlap-hint');
            hint.style.display = 'block';
            hint.textContent = t(state, 'no_courses_have_sessions');
            btn.disabled = true;
        }

        bindCartChip(state, container);
    }

    /**
     * Disable opties in andere selects waarvan de datum + tijdblok botst
     * met een reeds gekozen sessie. Twee sessies overlappen iff dezelfde
     * dag én [start, end) intervals snijden.
     */
    function ciCombiUpdateOptionStates(state, combi, selects, container, btn) {
        // Collect picked sessions per select.
        const picked = selects.map(function (root) {
            const opt = wselGetSelectedOption(root);
            if (!opt) return null;
            return { date: opt.dataset.date, start: opt.dataset.start, end: opt.dataset.end };
        });

        selects.forEach(function (root, idx) {
            root.querySelectorAll('.tiq-w-sel-opt').forEach(function (opt) {
                let conflict = false;
                for (let i = 0; i < picked.length; i++) {
                    if (i === idx) continue;
                    const p = picked[i];
                    if (!p) continue;
                    if (p.date !== opt.dataset.date) continue;
                    if (opt.dataset.start < p.end && opt.dataset.end > p.start) {
                        conflict = true; break;
                    }
                }
                wselSetOptionDisabled(opt, conflict, t(state, 'option_unavailable_suffix'));
            });
        });

        // Submit-state: alle selects moeten een non-disabled value hebben.
        const allPicked = selects.every(function (root) {
            const opt = wselGetSelectedOption(root);
            return opt && !opt.disabled;
        });
        btn.disabled = !allPicked;

        // Toon hint wanneer de huidige selectie zelf in een conflict zit.
        const hint = container.querySelector('.tiq-w-combi-overlap-hint');
        const stuck = selects.some(function (root) {
            const opt = wselGetSelectedOption(root);
            return opt && opt.disabled;
        });
        if (stuck) {
            hint.style.display = 'block';
            hint.textContent = t(state, 'sessions_overlap_hint');
        } else {
            hint.style.display = 'none';
        }
    }

    function addCombiToCartFromSelects(state, container, selects) {
        const combi = state.selectedCombi;
        const courseSessions = state.combiCourseSessions || {};

        const pickedSessions = combi.courses.map(function (course) {
            const root = selects.find(function (r) {
                return r.closest('.tiq-w-combi-picker').dataset.courseId === String(course.id);
            });
            const sid = root ? parseInt(wselGetValue(root)) : NaN;
            const sess = (courseSessions[course.id] || []).find(function (s) { return s.id === sid; });
            // Map naar de oude shape die addCombiToCart's downstream consumers
            // verwachten: {session_id, course_id, ...} ipv {id, ...}.
            return { course: course, session: sess ? {
                session_id: sess.id,
                course_id: course.id,
                course_name: course.name,
                date: sess.date,
                start_time: sess.start_time,
                end_time: sess.end_time,
                city: sess.location ? sess.location.city : '',
                available_slots: sess.available_slots,
            } : null };
        });

        if (pickedSessions.some(function (p) { return !p.session; })) return;

        const collidingSid = pickedSessions
            .map(function (p) { return p.session.session_id; })
            .find(function (sid) { return cartAlreadyHasSession(state, sid); });
        if (collidingSid !== undefined) {
            alert(t(state, 'combi_session_already_booked'));
            return;
        }

        // Cart-display gebruikt cart.date — neem de vroegste sessie zodat de
        // cart-row een herkenbare "wanneer"-stempel toont.
        const earliest = pickedSessions
            .map(function (p) { return p.session.date; })
            .sort()[0];

        state.cart.push({
            type: 'combi',
            combi: combi,
            date: earliest,
            sessions: pickedSessions,
            addons: [],
        });

        state.step = 'afterAdd';
        render(state, container);
    }

    function formatDutchDate(yyyymmdd) {
        const d = new Date(yyyymmdd + 'T00:00:00');
        return DAY_NAMES_NL[d.getDay()] + ' ' + d.getDate() + ' ' + MONTHS_NL[d.getMonth()];
    }

    function loadCombiMonth(state, container, partial) {
        if (!partial) {
            container.innerHTML = '<div class="tiq-w"><div class="tiq-w-loading">' + t(state, 'state_loading') + '</div></div>';
        }
        const monthStr = state.year + '-' + String(state.month + 1).padStart(2, '0');
        const combi = state.selectedCombi;

        const mainP = api(state, '/api/combicursussen/' + combi.slug + '/beschikbaarheid?maand=' + monthStr);
        const addonPs = combi.recommended_courses.map(function (r) {
            return api(state, '/api/cursussen/' + r.slug + '/beschikbaarheid?maand=' + monthStr)
                .then(function (data) { return { courseId: r.id, sessions: data.sessions || [] }; })
                .catch(function () { return { courseId: r.id, sessions: [] }; });
        });

        Promise.all([mainP].concat(addonPs)).then(function (results) {
            state.combiAvailability = (results[0] && results[0].available_dates) || [];
            state.addonAvailability = {};
            for (let i = 1; i < results.length; i++) {
                state.addonAvailability[results[i].courseId] = results[i].sessions;
            }
            if (partial) {
                refreshCombiCalendar(state, container);
            } else {
                renderCombiDetail(state, container);
            }
        }).catch(function () {
            if (partial) {
                const calEl = container.querySelector('#tiq-calendar');
                if (calEl) calEl.style.opacity = '';
                container.querySelectorAll('.tiq-w-nav-btn').forEach(function (b) { b.disabled = false; });
                alert(t(state, 'err_availability_load'));
            } else {
                container.innerHTML = '<div class="tiq-w"><p class="tiq-w-error">' + t(state, 'err_availability_load') + '</p></div>';
            }
        });
    }

    function refreshCombiCalendar(state, container) {
        const calEl = container.querySelector('#tiq-calendar');
        if (!calEl) { renderCombiDetail(state, container); return; }

        calEl.outerHTML = calendarHtml(state, combiDayInfo(state.combiAvailability));

        // Clear any pickers from the previous month's selected date and
        // make sure we're back on the calendar pane (user may have
        // navigated into sessions, then clicked the month chevron).
        state.combiSelectedDate = null;
        const pickersEl = container.querySelector('#tiq-combi-pickers');
        if (pickersEl) pickersEl.innerHTML = '';
        const slider = container.querySelector('.tiq-w-slider');
        if (slider) slider.dataset.view = 'calendar';

        bindCalendarNav(state, container, loadCombiMonth);
        bindCombiDayClicks(state, container);
    }

    function combiDayInfo(availableDates) {
        const dayInfo = {};
        availableDates.forEach(function (d) {
            dayInfo[d.date] = { clickable: true, allFull: false, someFew: false };
        });
        return dayInfo;
    }

    function bindCombiDayClicks(state, container) {
        container.querySelectorAll('.tiq-w-day[data-date]').forEach(function (day) {
            day.addEventListener('click', function () {
                state.combiSelectedDate = day.dataset.date;
                container.querySelectorAll('.tiq-w-day').forEach(function (d) { d.classList.remove('tiq-w-day-selected'); });
                day.classList.add('tiq-w-day-selected');
                renderCombiPickers(state, container);
                // Slide over to the pickers pane.
                const slider = container.querySelector('.tiq-w-slider');
                if (slider) slider.dataset.view = 'sessions';
            });
        });
    }

    function renderCombiDetail(state, container) {
        const combi = state.selectedCombi;
        let html = '<div class="tiq-w">';
        html += catalogBackRowHtml(state);

        html += '<div class="tiq-w-header">';
        html += '<div class="tiq-w-title">' + escapeHtml(combi.name) + '</div>';
        if (state.showPrice) {
            html += '<div class="tiq-w-price">' + formatPrice(state,combi.discounted_price_excl_vat) + ' <span>' + t(state, 'excl_vat_combi_note') + '</span></div>';
        }
        html += '</div>';

        if (state.showPrice) {
            const savings = parseFloat(combi.savings_excl_vat);
            if (savings > 0) {
                html += '<div style="padding: 10px 20px; font-size: 13px; color:#2e7d32; background: #f1f8ea; border-bottom: 0.5px solid #e0ddd6;">' + escapeHtml(t(state, 'savings_vs_separate', { amount: formatPrice(state,savings) })) + '</div>';
            }
        }

        if (combi.description) {
            html += '<div style="padding: 12px 20px; font-size: 13px; color: #555; border-bottom: 0.5px solid #e0ddd6;">' + escapeHtml(combi.description) + '</div>';
        }

        // Slider wraps calendar + pickers so date selection slides to the
        // per-course picker pane instead of inflating widget height.
        html += '<div class="tiq-w-slider" data-view="calendar">';
        html += '<div class="tiq-w-slider-track">';
        html += '<div class="tiq-w-pane" data-pane="calendar">' + calendarHtml(state, combiDayInfo(state.combiAvailability)) + '</div>';
        html += '<div class="tiq-w-pane" data-pane="sessions" id="tiq-combi-pickers"></div>';
        html += '</div>';
        html += '</div>';
        html += '</div>';
        container.innerHTML = html;

        const _backCombi2 = container.querySelector('.tiq-w-back-link');
        if (_backCombi2) _backCombi2.addEventListener('click', function () {
            state.step = 'catalog';
            render(state, container);
        });

        bindCalendarNav(state, container, loadCombiMonth);
        bindCombiDayClicks(state, container);
        bindCartChip(state, container);
    }

    function renderCombiPickers(state, container) {
        const el = container.querySelector('#tiq-combi-pickers');
        if (!el || !state.combiSelectedDate) return;

        const combi = state.selectedCombi;
        const d = new Date(state.combiSelectedDate + 'T00:00:00');
        const label = d.getDate() + ' ' + MONTHS_NL[d.getMonth()] + ' ' + d.getFullYear();

        const dateEntry = state.combiAvailability.find(function (e) { return e.date === state.combiSelectedDate; });
        if (!dateEntry) { el.innerHTML = ''; return; }

        // Detect "combi has missing sessions" — if ANY course in the combi
        // has no session on this date, the standard picker grid can never
        // be satisfied (every course needs to be picked together). When
        // that happens AND at least one of the missing-session courses
        // allows preferred-date requests, we offer a fallback form that
        // files N student-requests (one per combi course) instead of N
        // unsatisfiable dropdowns.
        const coursesMissing = combi.courses.filter(function (c) {
            const sessions = dateEntry.sessions_by_course[c.id] || [];
            return sessions.length === 0;
        });
        const anyMissingAllowsPref = coursesMissing.some(function (c) { return !!c.allow_preferred_date_request; });
        const useCombiPrefForm = coursesMissing.length > 0 && anyMissingAllowsPref;

        if (useCombiPrefForm) {
            renderCombiPreferredDateForm(state, el, label);
            return;
        }

        let html = '<div class="tiq-w-slide-head">';
        html += '<button type="button" class="tiq-w-slide-back">' + t(state, 'back_to_calendar') + '</button>';
        html += '<span class="tiq-w-slide-date">' + label + '</span>';
        html += '</div>';
        html += '<div style="padding: 0 16px 16px;">';

        combi.courses.forEach(function (course) {
            const sessions = dateEntry.sessions_by_course[course.id] || [];
            html += '<div class="tiq-w-combi-picker">';
            html += '<label>' + escapeHtml(course.name) + '</label>';
            html += '<select data-course-id="' + course.id + '" class="tiq-w-combi-sel">';
            html += '<option value="">' + escapeHtml(t(state, 'choose_session_placeholder')) + '</option>';
            sessions.forEach(function (s) {
                html += '<option value="' + s.session_id + '">' + s.start_time + '–' + s.end_time + ' · ' + escapeHtml(s.city) + ' · ' + s.available_slots + ' ' + escapeHtml(t(state, 'slots_suffix_static')) + '</option>';
            });
            html += '</select>';
            html += '</div>';
        });

        if (combi.recommended_courses.length > 0) {
            html += '<div class="tiq-w-addon-title">' + t(state, 'also_interesting') + '</div>';
            combi.recommended_courses.forEach(function (r) {
                const sessions = (state.addonAvailability[r.id] || []).filter(function (s) {
                    return s.date === state.combiSelectedDate && s.availability !== 'full';
                });
                html += '<div class="tiq-w-combi-picker">';
                html += '<label><input type="checkbox" class="tiq-w-addon-chk" data-course-id="' + r.id + '"> ' + escapeHtml(r.name) + (state.showPrice ? ' (+' + formatPrice(state,r.price_excl_vat) + ')' : '') + '</label>';
                if (sessions.length > 0) {
                    html += '<select data-course-id="' + r.id + '" class="tiq-w-addon-sel" disabled>';
                    html += '<option value="">' + escapeHtml(t(state, 'choose_session_placeholder_short')) + '</option>';
                    sessions.forEach(function (s) {
                        html += '<option value="' + s.id + '">' + s.start_time + '–' + s.end_time + ' · ' + escapeHtml(s.location.city) + '</option>';
                    });
                    html += '</select>';
                } else {
                    html += '<div style="font-size: 12px; color: #888; margin-top: 2px;">' + t(state, 'no_session_today') + '</div>';
                }
                html += '</div>';
            });
        }

        html += '<button class="tiq-w-add-combi-btn" disabled>' + t(state, 'add_to_booking_btn') + '</button>';
        html += '</div>';
        el.innerHTML = html;

        el.querySelectorAll('.tiq-w-addon-chk').forEach(function (chk) {
            chk.addEventListener('change', function () {
                const sel = el.querySelector('.tiq-w-addon-sel[data-course-id="' + chk.dataset.courseId + '"]');
                if (sel) sel.disabled = !chk.checked;
                updateAddCombiBtnState(state, el);
            });
        });
        el.querySelectorAll('.tiq-w-combi-sel, .tiq-w-addon-sel').forEach(function (sel) {
            sel.addEventListener('change', function () { updateAddCombiBtnState(state, el); });
        });
        el.querySelector('.tiq-w-add-combi-btn').addEventListener('click', function () {
            addCombiToCart(state, container);
        });

        const backBtn = el.querySelector('.tiq-w-slide-back');
        if (backBtn) backBtn.addEventListener('click', function () {
            const slider = container.querySelector('.tiq-w-slider');
            if (slider) slider.dataset.view = 'calendar';
            container.querySelectorAll('.tiq-w-day').forEach(function (d) { d.classList.remove('tiq-w-day-selected'); });
        });
    }

    /**
     * Combi preferred-date fallback form — rendered inside the
     * pickers panel when the cursist picks a date on which one or
     * more combi member courses have no session AND at least one
     * of those allows preferred-date requests. Submits to the
     * dedicated /api/combis/{slug}/student-request endpoint which
     * creates one StudentRequest per combi course.
     */
    function renderCombiPreferredDateForm(state, el, dateLabel) {
        const combi = state.selectedCombi;
        let html = '<div class="tiq-w-slide-head">';
        html += '<button type="button" class="tiq-w-slide-back">' + t(state, 'cta_back') + '</button>';
        html += '<span class="tiq-w-slide-date">' + dateLabel + '</span>';
        html += '</div>';
        html += '<div class="tiq-w-pref-intro">';
        html += '<strong>' + t(state, 'no_sessions_this_date') + '</strong><br>';
        html += t(state, 'combi_unscheduled_explainer', { name: escapeHtml(combi.name) });
        html += '</div>';
        html += '<form class="tiq-w-pref-form tiq-w-combi-pref-form">';
        html += '<div class="tiq-w-pref-row"><label>' + t(state, 'field_first_name') + ' *</label><input type="text" name="first_name" required placeholder="' + t(state, 'placeholder_first_name') + '"></div>';
        html += '<div class="tiq-w-pref-row"><label>' + t(state, 'field_last_name') + ' *</label><input type="text" name="last_name" required placeholder="' + t(state, 'placeholder_last_name') + '"></div>';
        html += '<div class="tiq-w-pref-row"><label>' + t(state, 'field_email') + ' *</label><input type="email" name="email" required placeholder="' + t(state, 'placeholder_email') + '"></div>';
        html += '<div class="tiq-w-pref-row"><label>' + t(state, 'field_phone') + ' *</label><input type="tel" name="phone" required placeholder="' + t(state, 'placeholder_phone') + '"></div>';
        html += '<div style="display: grid; grid-template-columns: 1fr 110px; gap: 10px;">';
        html += '<div class="tiq-w-pref-row"><label>' + t(state, 'field_street') + ' *</label><input type="text" name="street" required placeholder="' + t(state, 'placeholder_street') + '"></div>';
        html += '<div class="tiq-w-pref-row"><label>' + t(state, 'field_house_number') + ' *</label><input type="text" name="house_number" required placeholder="' + t(state, 'placeholder_house_number') + '"></div>';
        html += '</div>';
        html += '<div style="display: grid; grid-template-columns: 130px 1fr; gap: 10px;">';
        html += '<div class="tiq-w-pref-row"><label>' + t(state, 'field_postal_code') + ' *</label><input type="text" name="postal_code" required placeholder="' + t(state, 'placeholder_postal_code') + '"></div>';
        html += '<div class="tiq-w-pref-row"><label>' + t(state, 'field_city') + ' *</label><input type="text" name="city" required placeholder="' + t(state, 'placeholder_city') + '"></div>';
        html += '</div>';
        html += '<div class="tiq-w-pref-row"><label>' + t(state, 'field_company_name') + '</label><input type="text" name="company_name"></div>';
        html += '<div class="tiq-w-pref-row"><label>' + t(state, 'field_note') + '</label><textarea name="notes" rows="2"></textarea></div>';
        html += '<input type="hidden" name="preferred_date" value="' + state.combiSelectedDate + '">';
        html += '<button type="submit" class="tiq-w-pref-submit">' + t(state, 'req_send_button') + '</button>';
        html += '<div class="tiq-w-pref-err" style="display:none"></div>';
        html += '</form>';
        el.innerHTML = html;

        // Back button hooks back into the combi calendar view, same as the
        // standard pickers path.
        const backBtn = el.querySelector('.tiq-w-slide-back');
        if (backBtn) backBtn.addEventListener('click', function () {
            const slider = el.closest('.tiq-w-slider') || document.querySelector('.tiq-w-slider');
            if (slider) slider.dataset.view = 'calendar';
            document.querySelectorAll('.tiq-w-day').forEach(function (d) { d.classList.remove('tiq-w-day-selected'); });
        });

        el.querySelector('.tiq-w-combi-pref-form').addEventListener('submit', function (e) {
            e.preventDefault();
            const form = e.currentTarget;
            const btn = form.querySelector('.tiq-w-pref-submit');
            const err = form.querySelector('.tiq-w-pref-err');
            err.style.display = 'none';
            btn.disabled = true;
            btn.textContent = t(state, 'busy_ellipsis');

            const body = {};
            new FormData(form).forEach(function (v, k) { body[k] = v; });

            fetch(state.instance + '/api/combis/' + encodeURIComponent(combi.slug) + '/student-request', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-Api-Key': state.apiKey },
                body: JSON.stringify(body),
            })
            .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
            .then(function (res) {
                if (!res.ok || !res.d.success) {
                    err.textContent = (res.d && res.d.error) || t(state, 'request_failed_retry');
                    err.style.display = 'block';
                    btn.disabled = false;
                    btn.textContent = t(state, 'req_send_button');
                    return;
                }
                // Success — render a simple confirmation. No payment
                // checkout on this path; admin schedules + invoices.
                tiqTrack('trainiq_aanvraag', { aanvraag_type: 'combi', course: combi.slug, email: body.email });
                el.innerHTML =
                    '<div class="tiq-w-done">'
                  + '<div class="tiq-w-done-icon">✓</div>'
                  + '<div class="tiq-w-done-title">' + t(state, 'thanks_title') + '</div>'
                  + '<div class="tiq-w-done-text">' + escapeHtml(res.d.message || t(state, 'request_received')) + '</div>'
                  + '</div>';
            })
            .catch(function () {
                err.textContent = t(state, 'network_error_retry');
                err.style.display = 'block';
                btn.disabled = false;
                btn.textContent = t(state, 'req_send_button');
            });
        });
    }

    function updateAddCombiBtnState(state, el) {
        const combi = state.selectedCombi;
        const missing = combi.courses.some(function (c) {
            const sel = el.querySelector('.tiq-w-combi-sel[data-course-id="' + c.id + '"]');
            return !sel || !sel.value;
        });
        let addonValid = true;
        el.querySelectorAll('.tiq-w-addon-chk').forEach(function (chk) {
            if (chk.checked) {
                const sel = el.querySelector('.tiq-w-addon-sel[data-course-id="' + chk.dataset.courseId + '"]');
                if (!sel || !sel.value) addonValid = false;
            }
        });
        const btn = el.querySelector('.tiq-w-add-combi-btn');
        if (btn) btn.disabled = missing || !addonValid;
    }

    function addCombiToCart(state, container) {
        const combi = state.selectedCombi;
        const el = container.querySelector('#tiq-combi-pickers');
        const dateEntry = state.combiAvailability.find(function (e) { return e.date === state.combiSelectedDate; });

        const pickedSessions = combi.courses.map(function (c) {
            const sel = el.querySelector('.tiq-w-combi-sel[data-course-id="' + c.id + '"]');
            const sid = parseInt(sel.value);
            const sess = (dateEntry.sessions_by_course[c.id] || []).find(function (s) { return s.session_id === sid; });
            return { course: c, session: sess };
        });

        const pickedAddons = [];
        el.querySelectorAll('.tiq-w-addon-chk').forEach(function (chk) {
            if (chk.checked) {
                const courseId = parseInt(chk.dataset.courseId);
                const sel = el.querySelector('.tiq-w-addon-sel[data-course-id="' + courseId + '"]');
                const sid = parseInt(sel.value);
                const course = combi.recommended_courses.find(function (r) { return r.id === courseId; });
                const sess = (state.addonAvailability[courseId] || []).find(function (s) { return s.id === sid; });
                if (sess) pickedAddons.push({ course: course, session: sess });
            }
        });

        // Dedupe: reject if the same combi+date is already in the cart,
        // or if any of the picked sessions (main or add-on) collides with
        // an item already in the cart.
        if (cartAlreadyHasCombi(state, combi.slug, state.combiSelectedDate)) {
            alert(t(state, 'combi_already_booked_date'));
            return;
        }
        const collidingSid = pickedSessions.map(function (p) { return p.session.session_id; })
            .concat(pickedAddons.map(function (a) { return a.session.id; }))
            .find(function (sid) { return cartAlreadyHasSession(state, sid); });
        if (collidingSid !== undefined) {
            alert(t(state, 'combi_session_already_booked'));
            return;
        }

        state.cart.push({
            type: 'combi',
            combi: combi,
            date: state.combiSelectedDate,
            sessions: pickedSessions,
            addons: pickedAddons,
        });

        state.step = 'afterAdd';
        render(state, container);
    }

    // ─── Shared calendar ──────────────────────────────────────────────

    function calendarHtml(state, dayInfo, opts) {
        opts = opts || {};
        // When the course/combi accepts preferred-date requests, days
        // without any session become clickable too — the widget will
        // slide into a "we take it from here" form + checkout.
        const allowPreferred = !!opts.allowPreferred;
        // Wrapped in #tiq-calendar so month nav can swap just the calendar
        // in place without collapsing the rest of the widget (no height jump).
        let html = '<div id="tiq-calendar">';
        html += '<div class="tiq-w-month-nav">';
        html += '<button class="tiq-w-nav-btn" data-dir="-1">←</button>';
        html += '<span class="tiq-w-month-label">' + MONTHS_NL[state.month] + ' ' + state.year + '</span>';
        html += '<button class="tiq-w-nav-btn" data-dir="1">→</button>';
        html += '</div>';

        html += '<div class="tiq-w-daygrid">';
        DAYS_NL.forEach(function (d) { html += '<div class="tiq-w-dayname">' + d + '</div>'; });

        const firstDay = new Date(state.year, state.month, 1);
        let startDay = firstDay.getDay();
        startDay = startDay === 0 ? 6 : startDay - 1;
        const daysInMonth = new Date(state.year, state.month + 1, 0).getDate();
        const today = new Date(); today.setHours(0, 0, 0, 0);

        for (let i = 0; i < startDay; i++) html += '<div class="tiq-w-day tiq-w-day-empty"></div>';

        let rendered = startDay;
        for (let d = 1; d <= daysInMonth; d++) {
            const date = new Date(state.year, state.month, d);
            const dateStr = state.year + '-' + String(state.month + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0');
            const isPast = date < today;
            const info = dayInfo[dateStr];

            // Determine the whole-cell state — background tint is applied
            // via CSS rules matching data-state, so swapping the colour
            // scheme later is a stylesheet-only change.
            let state2 = 'none';
            if (isPast) state2 = 'past';
            else if (info) {
                if (info.allFull)       state2 = 'full';
                else if (info.someFew)  state2 = 'partial';
                else                    state2 = 'free';
            } else if (allowPreferred) {
                // No session but opleider accepts preferred-date requests.
                state2 = 'preferred';
            }

            const clickable = !isPast && ((info && info.clickable) || (!info && allowPreferred));
            html += '<div class="tiq-w-day" data-state="' + state2 + '"' + (clickable ? ' data-date="' + dateStr + '"' : '') + '>';
            html += '<span>' + d + '</span></div>';
            rendered++;
        }
        // Pad to a fixed 6 rows (42 cells) so the widget height doesn't
        // jump between months that span 5 vs 6 weeks. Trailing empties
        // are invisible — just reserve the space.
        const TOTAL_CELLS = 42;
        for (let i = rendered; i < TOTAL_CELLS; i++) {
            html += '<div class="tiq-w-day tiq-w-day-empty"></div>';
        }
        html += '</div>';

        html += '<div class="tiq-w-legend">';
        html += '<span><span class="tiq-w-swatch tiq-w-sw-green"></span> ' + t(state, 'legend_available') + '</span>';
        html += '<span><span class="tiq-w-swatch tiq-w-sw-orange"></span> ' + t(state, 'legend_almost_full') + '</span>';
        html += '<span><span class="tiq-w-swatch tiq-w-sw-red"></span> ' + t(state, 'legend_full') + '</span>';
        if (allowPreferred) {
            html += '<span><span class="tiq-w-swatch tiq-w-sw-blue"></span> ' + t(state, 'legend_preferred') + '</span>';
        }
        html += '</div>';
        html += '</div>';
        return html;
    }

    function bindCalendarNav(state, container, monthLoader) {
        container.querySelectorAll('.tiq-w-nav-btn').forEach(function (btn) {
            btn.addEventListener('click', function () {
                if (btn.disabled) return;
                state.month += parseInt(btn.dataset.dir);
                if (state.month > 11) { state.month = 0; state.year++; }
                if (state.month < 0) { state.month = 11; state.year--; }
                // Visual cue while the new month loads — the calendar stays
                // on screen so nothing below it reflows.
                const calEl = container.querySelector('#tiq-calendar');
                if (calEl) calEl.style.opacity = '0.5';
                container.querySelectorAll('.tiq-w-nav-btn').forEach(function (b) { b.disabled = true; });
                monthLoader(state, container, true);
            });
        });
    }

    // ─── Checkout ─────────────────────────────────────────────────────

    // ─── Discount code (checkout) ─────────────────────────────────────

    /** The discount on cart position i, excl. VAT, as the server answered it; 0 without one. */
    function cartItemDiscount(state, i) {
        return state.discount && state.discount.perItem[i] ? state.discount.perItem[i] : 0;
    }

    function cartItemName(item) {
        return item.type === 'course' ? item.session.course.name : item.combi.name;
    }

    /** The checkout's summary: a line per position, a discount line under each discounted one, the total. */
    function checkoutSummaryHtml(state) {
        let html = '';
        let discountTotal = 0;
        state.cart.forEach(function (item, i) {
            html += '<div class="tiq-w-sum-row">';
            if (item.type === 'course') {
                let optSuffix = '';
                (item.options || []).forEach(function (o) { optSuffix += ' + ' + escapeHtml(o.name); });
                if (item.session.elearning) {
                    html += '<div>' + escapeHtml(item.session.course.name) + optSuffix + ' <span style="color:#888;">' + t(state, 'elearning_suffix') + '</span></div>';
                } else {
                    const d = new Date(item.session.date + 'T00:00:00');
                    html += '<div>' + escapeHtml(item.session.course.name) + optSuffix + ' <span style="color:#888;">— ' + d.getDate() + ' ' + MONTHS_NL[d.getMonth()] + '</span></div>';
                }
            } else {
                const d = new Date(item.date + 'T00:00:00');
                html += '<div>' + escapeHtml(item.combi.name) + ' <span style="color:#888;">— ' + d.getDate() + ' ' + MONTHS_NL[d.getMonth()] + '</span></div>';
            }
            if (state.showPrice) html += '<div>' + formatPrice(state, cartItemTotal(item)) + '</div>';
            html += '</div>';
            const discount = cartItemDiscount(state, i);
            if (discount > 0) {
                discountTotal += discount;
                html += '<div class="tiq-w-sum-row tiq-w-sum-discount" data-tiq-discount-line>';
                html += '<div>' + escapeHtml(t(state, 'discount_line', { code: state.discount.code, pct: state.discount.percentage })) + '</div>';
                if (state.showPrice) html += '<div>−' + formatPrice(state, discount) + '</div>';
                html += '</div>';
            }
        });
        if (state.showPrice) {
            const total = Math.round((cartTotal(state) - discountTotal) * 100) / 100;
            html += '<div class="tiq-w-sum-total"><strong>' + t(state, 'summary_total_excl_vat') + '</strong><strong data-tiq-summary-total>' + formatPrice(state, total) + '</strong></div>';
        }
        return html;
    }

    /**
     * "Toepassen": asks the tenant what the typed code does for every position of the cart (a combi position as a
     * combi, so the tenant's own order of refusals holds). Courses it fits get their discount in the summary; when
     * it fits none, the tenant's refusal is shown. The booking sends the code along and the tenant checks it again.
     */
    /** The code as the tenant keeps it, to compare what is typed with what was checked. */
    function normalCode(text) {
        return String(text || '').trim().toUpperCase();
    }

    /**
     * Typed but not yet checked: the booking does not go until the customer has seen what the code does
     * (change evaluator on #723: never at full price without a word, never with a code not shown applied).
     */
    function discountUnchecked(state, modal) {
        const input = modal.querySelector('#tiq-discount-code');
        if (!input) return false;
        const typed = normalCode(input.value);
        return typed !== '' && state.discountChecked !== typed;
    }

    function applyDiscount(state, modal) {
        const input = modal.querySelector('#tiq-discount-code');
        const msg = modal.querySelector('#tiq-discount-msg');
        const typed = (input.value || '').trim();
        if (state.checkoutSending) return; // the booking went with the code as it was
        state.discountTyped = typed;
        state.discountChecked = null;
        const redraw = function () { modal.querySelector('#tiq-checkout-summary').innerHTML = checkoutSummaryHtml(state); };
        const say = function (text, ok) {
            msg.textContent = text;
            msg.className = 'tiq-w-discount-msg ' + (ok ? 'tiq-w-discount-msg--ok' : 'tiq-w-discount-msg--error');
        };
        // Each check has its number and the cart it was asked for: an answer counts only while it is the latest
        // check, the checkout is still open and the cart is the same (Astra A3 on #723). While it runs, nothing is booked.
        const gen = state.discountGen = (state.discountGen || 0) + 1;
        const cartAsked = JSON.stringify(state.cart);
        const current = function () { return state.discountGen === gen && modal.isConnected && JSON.stringify(state.cart) === cartAsked; };
        const busy = function (on) {
            state.discountBusy = on;
            modal.querySelector('#tiq-discount-apply').disabled = on;
            const submit = modal.querySelector('.tiq-w-submit');
            if (submit) submit.disabled = on;
        };
        // The old discount is gone the moment a new check starts, on screen too (Astra A2 on #723).
        state.discount = null;
        msg.textContent = '';
        redraw();
        if (typed === '') { busy(false); return; }
        busy(true);
        const checks = state.cart.map(function (item) {
            const courseId = item.type === 'course'
                ? item.session.course.id
                : (item.combi.courses && item.combi.courses[0] ? item.combi.courses[0].id : null);
            if (!courseId) return Promise.resolve({ applies: false });
            return api(state, '/api/discount-codes/check?code=' + encodeURIComponent(typed) + '&course=' + encodeURIComponent(courseId) + (item.type === 'combi' ? '&combi=1' : ''));
        });
        Promise.all(checks).then(function (answers) {
            if (!current()) return;
            busy(false);
            // Only a real answer for every position counts as checked: a refused request (429, 500) or an unreadable
            // one is a failed check, and the next press checks again (Astra A4 on #723).
            if (!answers.every(function (a) { return a && typeof a.applies === 'boolean'; })) {
                state.discount = null;
                say(t(state, 'discount_check_failed'), false);
                redraw();
                return;
            }
            // Shown to the customer, applied or refused: the booking may go now, with or without it.
            state.discountChecked = normalCode(typed);
            const perItem = {};
            const applied = [];
            const others = [];
            let refusal = null;
            let fit = null;
            answers.forEach(function (a, i) {
                if (a && a.applies === true) {
                    perItem[i] = parseFloat(a.discount_excl_vat);
                    applied.push(cartItemName(state.cart[i]));
                    fit = a;
                } else {
                    others.push(cartItemName(state.cart[i]));
                    if (refusal === null && a && (a.message || a.error)) refusal = a.message || a.error;
                }
            });
            if (fit === null) {
                say(refusal || t(state, 'error_generic'), false);
                redraw();
                return;
            }
            state.discount = { code: fit.code, percentage: fit.percentage, perItem: perItem };
            say(others.length
                ? t(state, 'discount_applied_some', { code: fit.code, applied: applied.join(', '), pct: fit.percentage, others: others.join(', ') })
                : t(state, 'discount_applied_all', { code: fit.code, pct: fit.percentage }), true);
            const remove = document.createElement('button');
            remove.type = 'button';
            remove.className = 'tiq-w-discount-remove';
            remove.textContent = t(state, 'discount_remove');
            remove.addEventListener('click', function () {
                if (state.checkoutSending) return;
                state.discountGen++;
                state.discount = null;
                state.discountTyped = '';
                state.discountChecked = null;
                input.value = '';
                msg.textContent = '';
                redraw();
            });
            msg.appendChild(document.createTextNode(' '));
            msg.appendChild(remove);
            redraw();
        }).catch(function () {
            if (!current()) return;
            busy(false);
            state.discount = null;
            say(t(state, 'discount_check_failed'), false);
            redraw();
        });
    }

    function renderCheckout(state, container) {
        if (state.cart.length === 0) { state.step = 'catalog'; render(state, container); return; }

        // Render the underlying view first (the state they came from —
        // catalog, afterAdd, combiDetail, courseDetail). The checkout form
        // then layers on top as a modal so the widget context is still
        // visible underneath. Closing the modal simply drops them back
        // into that state.
        const base = state.checkoutReturnStep || 'catalog';
        switch (base) {
            case 'courseDetail': renderCourseDetail(state, container); break;
            case 'combiDetail': renderCombiDetail(state, container); break;
            case 'afterAdd': renderAfterAdd(state, container); break;
            case 'catalog':
            default: renderCatalog(state, container); break;
        }

        let html = '<div class="tiq-w-modal" id="tiq-checkout-modal">';
        html += '<div class="tiq-w-modal-card">';
        html += '<div class="tiq-w-modal-head">';
        html += '<div class="tiq-w-modal-title">' + t(state, 'checkout_title') + '</div>';
        html += '<button type="button" class="tiq-w-modal-close" aria-label="' + escapeAttr(t(state, 'cta_close')) + '">×</button>';
        html += '</div>';

        // A code applies to the cart as it is when the checkout opens: it starts empty each time, and a check still
        // running from an earlier opening no longer counts.
        state.discount = null;
        state.discountBusy = false;
        state.checkoutSending = false;
        state.discountChecked = null;
        state.discountGen = (state.discountGen || 0) + 1;
        html += '<div class="tiq-w-modal-body">';
        html += '<div class="tiq-w-summary" id="tiq-checkout-summary">' + checkoutSummaryHtml(state) + '</div>';
        if (state.discountCodes) {
            html += '<div class="tiq-w-discount" data-tiq-discount>';
            html += '<label for="tiq-discount-code">' + t(state, 'discount_label') + '</label>';
            html += '<div class="tiq-w-discount-row">';
            html += '<input type="text" id="tiq-discount-code" autocomplete="off" maxlength="32" placeholder="' + escapeAttr(t(state, 'discount_placeholder')) + '" value="' + escapeAttr(state.discountTyped || '') + '">';
            html += '<button type="button" class="tiq-w-discount-apply" id="tiq-discount-apply">' + t(state, 'discount_apply') + '</button>';
            html += '</div>';
            html += '<div class="tiq-w-discount-msg" id="tiq-discount-msg" role="status" aria-live="polite"></div>';
            html += '</div>';
        }

        html += '<form class="tiq-w-form" id="tiq-form">';
        html += '<div class="tiq-w-form-row"><label>' + t(state, 'field_first_name') + ' *</label><input type="text" name="first_name" required placeholder="' + t(state, 'placeholder_first_name') + '"></div>';
        html += '<div class="tiq-w-form-row"><label>' + t(state, 'field_last_name') + ' *</label><input type="text" name="last_name" required placeholder="' + t(state, 'placeholder_last_name') + '"></div>';
        html += '<div class="tiq-w-form-row"><label>' + t(state, 'field_email') + ' *</label><input type="email" name="email" required placeholder="' + t(state, 'placeholder_email') + '"></div>';
        html += '<div class="tiq-w-form-row"><label>' + t(state, 'field_phone') + ' *</label><input type="tel" name="phone" required placeholder="' + t(state, 'placeholder_phone') + '"></div>';
        html += '<div class="tiq-w-form-row"><label>' + t(state, 'field_company_name') + '</label><input type="text" name="company_name" placeholder="' + t(state, 'placeholder_company_name') + '"></div>';
        html += '<div class="tiq-w-form-row"><label>' + t(state, 'field_date_of_birth') + ' *</label>';
        html += '<div class="tiq-datepicker" data-datepicker data-max-today="1">';
        html += '<input type="text" class="tiq-dp-display" placeholder="' + t(state, 'placeholder_dob_pick') + '">';
        html += '<input type="hidden" name="date_of_birth" class="tiq-dp-value">';
        html += '<div class="tiq-dp-popover" style="display:none;"></div>';
        html += '</div></div>';
        html += '<div class="tiq-w-form-row"><label>' + t(state, 'field_street') + ' *</label><input type="text" name="street" required placeholder="' + t(state, 'placeholder_street') + '"></div>';
        html += '<div class="tiq-w-form-row-split">';
        html += '<div><label>' + t(state, 'field_house_number') + ' *</label><input type="text" name="house_number" required placeholder="' + t(state, 'placeholder_house_number') + '"></div>';
        html += '<div><label>' + t(state, 'field_house_number_suffix') + '</label><input type="text" name="house_number_suffix" placeholder="' + t(state, 'placeholder_house_number_suffix') + '"></div>';
        html += '</div>';
        html += '<div class="tiq-w-form-row"><label>' + t(state, 'field_postal_code') + ' *</label><input type="text" name="postal_code" required placeholder="' + t(state, 'placeholder_postal_code') + '"></div>';
        html += '<div class="tiq-w-form-row"><label>' + t(state, 'field_city') + ' *</label><input type="text" name="city" required placeholder="' + t(state, 'placeholder_city') + '"></div>';
        html += '<div class="tiq-w-form-row"><label>' + t(state, 'field_note') + '</label><textarea name="note" rows="3" placeholder="' + t(state, 'field_note_placeholder') + '" style="font-family: inherit; resize: vertical;"></textarea></div>';
        html += '<button type="submit" class="tiq-w-submit">' + t(state, 'cta_book_and_pay') + '</button>';
        html += '</form>';
        html += '</div></div></div>';

        // Append the modal WITHOUT wiping the underlying widget HTML.
        container.insertAdjacentHTML('beforeend', html);

        const modal = container.querySelector('#tiq-checkout-modal');
        function closeModal() {
            const returnStep = state.checkoutReturnStep || 'catalog';
            state.checkoutReturnStep = null;
            state.step = returnStep;
            render(state, container);
        }
        modal.querySelector('.tiq-w-modal-close').addEventListener('click', closeModal);
        const discountApply = modal.querySelector('#tiq-discount-apply');
        if (discountApply) {
            discountApply.addEventListener('click', function () { applyDiscount(state, modal); });
            const codeInput = modal.querySelector('#tiq-discount-code');
            codeInput.addEventListener('keydown', function (e) {
                if (e.key === 'Enter') { e.preventDefault(); applyDiscount(state, modal); }
            });
            // What is typed stays when the checkout is closed and opened again.
            codeInput.addEventListener('input', function () { state.discountTyped = codeInput.value; });
            // A code from an earlier opening is checked again, against the cart as it is now.
            if ((state.discountTyped || '').trim() !== '') applyDiscount(state, modal);
        }
        modal.addEventListener('click', function (e) {
            if (e.target === modal) closeModal();
        });

        modal.querySelector('#tiq-form').addEventListener('submit', function (e) {
            // While a discount code is being checked nothing is booked: the booking would go without it.
            if (state.discountBusy) { e.preventDefault(); return; }
            // A code typed but not checked: check it and show what it does; the customer books with the next press.
            if (discountUnchecked(state, modal)) {
                e.preventDefault();
                applyDiscount(state, modal);
                // Its result shows at the code, at the top of the pop-up: brought into view from the button.
                modal.querySelector('[data-tiq-discount]').scrollIntoView({ block: 'center', behavior: 'smooth' });
                return;
            }
            // Hidden inputs can't surface the default "please fill this in"
            // bubble, so validate the custom datepicker value by hand.
            const dobEl = modal.querySelector('input[name="date_of_birth"]');
            if (!dobEl.value) {
                e.preventDefault();
                const display = modal.querySelector('.tiq-dp-display');
                display.style.borderColor = '#A32D2D';
                display.focus();
                display.click();  // open the picker
                return;
            }
            e.preventDefault();
            const form = e.target;
            const submitBtn = form.querySelector('.tiq-w-submit');
            submitBtn.disabled = true;
            submitBtn.textContent = t(state, 'state_submitting');
            // While the booking is on its way the code stays as it was sent.
            state.checkoutSending = true;
            const sent = function () {
                state.checkoutSending = false;
                submitBtn.disabled = false;
                submitBtn.textContent = t(state, 'cta_book_and_pay');
            };

            const items = state.cart.map(function (item) {
                if (item.type === 'course') {
                    return {
                        type: 'course',
                        session_id: item.session.id,
                        // The course picked: a session can be given for several courses, each at its own price.
                        course_slug: item.session.course.slug,
                        option_ids: (item.options || []).map(function (o) { return o.id; }),
                    };
                }
                return {
                    type: 'combi',
                    combi_slug: item.combi.slug,
                    session_ids: item.sessions.map(function (p) { return p.session.session_id; }),
                    addon_session_ids: item.addons.map(function (a) { return a.session.id; }),
                };
            });

            const body = {
                first_name: form.first_name.value,
                last_name: form.last_name.value,
                email: form.email.value,
                phone: form.phone.value || null,
                company_name: form.company_name.value || null,
                date_of_birth: form.date_of_birth.value || null,
                street: form.street.value || null,
                house_number: form.house_number.value || null,
                house_number_suffix: form.house_number_suffix.value || null,
                postal_code: form.postal_code.value || null,
                city: form.city.value || null,
                note: (form.note && form.note.value) ? form.note.value : null,
                items: items,
                // The code as "Toepassen" applied it; the tenant checks it again when booking.
                discount_code: state.discount ? state.discount.code : null,
            };

            apiPost(state, '/api/boekingen', body)
                .then(function (result) {
                    // Paid gateway (Mollie/Stripe/Informer-direct): redirect
                    // straight to the checkout URL.
                    // A course paid on invoice ('invoice'): booked, no checkout, confirmed here.
                    if (result.payment_url && result.provider && result.provider !== 'manual' && result.provider !== 'invoice') {
                        window.location.href = result.payment_url;
                        return;
                    }
                    // Free (€0) or manual/no-gateway booking: confirm inline
                    // ("Boeking aangemaakt") and fire the purchase conversion
                    // on the page. A free booking has no invoice and nothing
                    // to pay. Paid gateway bookings fire theirs on the return
                    // page instead.
                    if (result.free || result.payment_url || result.provider === 'manual') {
                        tiqTrack('trainiq_booking', {
                            transaction_id: result.booking_id || result.id,
                            value: result.total_amount || result.total || result.amount,
                            currency: 'EUR',
                            email: body.email,
                        });
                        state.bookingResult = result;
                        state.step = 'done';
                        render(state, container);
                        return;
                    }
                    // Genuine failure — no booking created.
                    alert(result.error || t(state, 'error_generic'));
                    sent();
                })
                .catch(function () {
                    alert(t(state, 'error_generic'));
                    sent();
                });
        });
    }

    // ─── Done ─────────────────────────────────────────────────────────

    function renderDone(state, container) {
        const result = state.bookingResult;
        const provider = result.provider;
        // informer_direct = we pulled the Mollie link out of the PDF, the
        // cursist can pay in one click. informer = push succeeded but no
        // link found → fall back to email + pending page.
        const isInformerDirect = provider === 'informer_direct';
        const isInformerFallback = provider === 'informer';
        const isFree = !!result.free; // gratis boeking: geen factuur, niets te betalen
        const isOnInvoice = provider === 'invoice'; // a request the opleider confirms; the invoice is mailed after that

        let html = '<div class="tiq-w">';
        html += '<div class="tiq-w-done">';
        html += '<div class="tiq-w-done-icon">✓</div>';
        html += '<div class="tiq-w-done-title">' + (isOnInvoice ? t(state, 'on_invoice_title') : isFree ? t(state, 'booking_confirmed_title') : t(state, 'booking_created_title')) + '</div>';

        if (isFree) {
            html += '<div class="tiq-w-done-text">' + t(state, 'booking_confirmed_text') + '</div>';
        } else if (isOnInvoice) {
            html += '<div class="tiq-w-done-text">' + t(state, 'on_invoice_text') + '</div>';
        } else if (isInformerDirect) {
            html += '<div class="tiq-w-done-text">' + t(state, 'complete_payment_text') + '</div>';
        } else if (isInformerFallback) {
            html += '<div class="tiq-w-done-text">' + t(state, 'invoice_email_text') + '</div>';
            html += '<div class="tiq-w-alert-warn">' + t(state, 'payment_pending_warning') + '</div>';
        } else {
            html += '<div class="tiq-w-done-text">' + t(state, 'complete_payment_text') + '</div>';
        }

        // Gratis boekingen hebben geen betaalstap → geen betaalknop.
        // The label names no payment method. iDEAL settles in euro only, so
        // promising it to a non-euro tenant's cursist promised something they
        // could not use — and which method they get is the gateway's call,
        // not ours. Same reasoning as templates/payment/invoice_pending.
        // A course on invoice: the opleider confirms first, the invoice follows by mail, so nothing to open yet.
        if (!isFree && !isOnInvoice) {
            const btnLabel = isInformerFallback ? t(state, 'view_invoice_btn') : t(state, 'pay_now_btn');
            html += '<a href="' + escapeAttr(result.payment_url) + '" class="tiq-w-pay-btn">' + escapeHtml(btnLabel) + '</a>';
        }
        if (result.invoice_number) {
            html += '<div class="tiq-w-done-ref">' + escapeHtml(t(state, 'invoice_ref_prefix', { number: result.invoice_number })) + '</div>';
        }
        html += '</div></div>';
        container.innerHTML = html;

        // The widget shrinks a lot after the form collapses to the pay
        // screen — bring its top into view so the cursist doesn't have
        // to hunt for the (now much lower) button.
        try { container.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) {}
    }

    // ─── Custom dropdown component (tiq-w-sel-*) ──────────────────────
    // Self-contained, geen externe dependency op de admin-tiq-sel JS.
    // Werkt in iedere host-site waar de widget embed: position absolute
    // binnen de eigen card (de combi-picker heeft geen overflow:hidden,
    // dus geen clipping). Disabled-state wordt expliciet ondersteund
    // omdat de combi-overlap-detection 'm gebruikt.
    function wselHtml(name, options, opts) {
        opts = opts || {};
        const placeholder = opts.placeholder || '— kies —';
        let html = '<div class="tiq-w-sel" data-wsel-name="' + escapeAttr(name) + '" data-value="">';
        html += '<button type="button" class="tiq-w-sel-btn">';
        html += '<span class="tiq-w-sel-label">' + escapeHtml(placeholder) + '</span>';
        html += '<span class="tiq-w-sel-caret">▾</span>';
        html += '</button>';
        html += '<div class="tiq-w-sel-pop" hidden>';
        options.forEach(function (o) {
            const baseAttrs = 'data-value="' + escapeAttr(String(o.value)) + '"'
                + ' data-orig-label="' + escapeAttr(o.label) + '"';
            const dataAttrs = (o.data || []).map(function (d) {
                return 'data-' + d.key + '="' + escapeAttr(String(d.value)) + '"';
            }).join(' ');
            html += '<button type="button" class="tiq-w-sel-opt" ' + baseAttrs + ' ' + dataAttrs;
            if (o.disabled) html += ' disabled aria-disabled="true"';
            html += '>' + escapeHtml(o.label) + '</button>';
        });
        html += '</div>';
        html += '</div>';
        return html;
    }

    // Outside-click handler: één keer wereldwijd registreren zodat
    // dropdowns elkaar én andere widget-clicks netjes sluiten.
    function wselEnsureOutsideHandler() {
        if (wselEnsureOutsideHandler._wired) return;
        document.addEventListener('click', function (e) {
            if (e.target.closest('.tiq-w-sel')) return;
            document.querySelectorAll('.tiq-w-sel[data-open="true"]').forEach(wselClose);
        }, true);
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape') {
                document.querySelectorAll('.tiq-w-sel[data-open="true"]').forEach(wselClose);
            }
        });
        wselEnsureOutsideHandler._wired = true;
    }

    function wselInit(container, onChange) {
        wselEnsureOutsideHandler();
        container.querySelectorAll('.tiq-w-sel').forEach(function (root) {
            if (root.dataset.wselInit === '1') return; // idempotent
            root.dataset.wselInit = '1';
            const btn = root.querySelector('.tiq-w-sel-btn');
            // Stash de pop-locatie + delegate click op de pop zelf zodat
            // option-clicks blijven werken nadat we de pop naar <body>
            // hebben verplaatst (event listeners blijven bij het element,
            // maar de root.querySelectorAll('.tiq-w-sel-opt') in deze
            // closure wijst niet meer in de root nadat de pop weg is).
            const pop = root.querySelector('.tiq-w-sel-pop');
            root._wselPop = pop;
            root._wselPopHome = pop.parentNode;

            btn.addEventListener('click', function (e) {
                e.preventDefault();
                e.stopPropagation();
                const wasOpen = root.dataset.open === 'true';
                document.querySelectorAll('.tiq-w-sel[data-open="true"]').forEach(wselClose);
                if (!wasOpen) wselOpen(root);
            });

            // Klik-delegatie op de pop — werkt ook nadat 'ie geportaald is.
            pop.addEventListener('click', function (e) {
                const opt = e.target.closest('.tiq-w-sel-opt');
                if (!opt || !pop.contains(opt)) return;
                e.stopPropagation();
                if (opt.disabled) return;
                wselSetValue(root, opt.dataset.value, opt.dataset.origLabel || opt.textContent);
                wselClose(root);
                if (onChange) onChange(root, opt);
            });
        });
    }
    function wselOpen(root) {
        const pop = root._wselPop;
        if (!pop) return;
        // Portal naar <body> + position: fixed zodat de pop niet door
        // de overflow:hidden van .tiq-w wordt geknipt.
        document.body.appendChild(pop);
        pop.classList.add('tiq-w-sel-pop--portaled');
        wselPositionPop(root);
        root.dataset.open = 'true';
        pop.hidden = false;
        window.addEventListener('scroll', wselReposition, true);
        window.addEventListener('resize', wselReposition);
    }
    function wselClose(root) {
        delete root.dataset.open;
        const pop = root._wselPop;
        if (!pop) return;
        pop.hidden = true;
        pop.classList.remove('tiq-w-sel-pop--portaled');
        pop.style.top = '';
        pop.style.left = '';
        pop.style.width = '';
        pop.style.maxHeight = '';
        // Terug naar de oorspronkelijke parent zodat we 'm volgende keer
        // kunnen openen + zodat re-render z'n geheugen niet kwijtraakt.
        if (root._wselPopHome && pop.parentNode !== root._wselPopHome) {
            root._wselPopHome.appendChild(pop);
        }
        window.removeEventListener('scroll', wselReposition, true);
        window.removeEventListener('resize', wselReposition);
    }
    function wselPositionPop(root) {
        const pop = root._wselPop;
        const btn = root.querySelector('.tiq-w-sel-btn');
        if (!pop || !btn) return;
        const rect = btn.getBoundingClientRect();
        const margin = 4;
        const maxBelow = window.innerHeight - rect.bottom - margin;
        const maxAbove = rect.top - margin;
        // Open boven de knop wanneer er onderin minder dan 200px ruimte
        // is en bovenin meer past — anders is het altijd onderaan.
        const openAbove = maxBelow < 200 && maxAbove > maxBelow;
        const maxH = Math.max(120, Math.min(280, openAbove ? maxAbove : maxBelow));
        pop.style.maxHeight = maxH + 'px';
        pop.style.left = rect.left + 'px';
        pop.style.width = rect.width + 'px';
        if (openAbove) {
            pop.style.top = (rect.top - maxH - margin) + 'px';
        } else {
            pop.style.top = (rect.bottom + margin) + 'px';
        }
    }
    function wselReposition() {
        document.querySelectorAll('.tiq-w-sel[data-open="true"]').forEach(wselPositionPop);
    }
    function wselSetValue(root, value, label) {
        root.dataset.value = value;
        root.querySelector('.tiq-w-sel-label').textContent = label;
        root.querySelectorAll('.tiq-w-sel-opt').forEach(function (o) {
            o.classList.toggle('tiq-w-sel-opt--selected', o.dataset.value === value);
        });
    }
    function wselGetValue(root) { return root.dataset.value || ''; }
    function wselGetSelectedOption(root) {
        const v = wselGetValue(root);
        if (!v) return null;
        return root.querySelector('.tiq-w-sel-opt[data-value="' + (window.CSS && window.CSS.escape ? window.CSS.escape(v) : v.replace(/"/g, '\\"')) + '"]');
    }
    function wselSetOptionDisabled(opt, disabled, suffix) {
        if (!opt) return;
        opt.disabled = disabled;
        opt.toggleAttribute('aria-disabled', disabled);
        const orig = opt.dataset.origLabel || opt.textContent;
        opt.textContent = (disabled && suffix) ? orig + suffix : orig;
    }

    // ─── Escaping helpers ─────────────────────────────────────────────

    function escapeHtml(s) {
        if (s == null) return '';
        return String(s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    function escapeAttr(s) { return escapeHtml(s); }

    // Push a conversion event onto the GTM/Google Ads dataLayer. No-op when no
    // dataLayer exists, so it's harmless without a tag manager. The host page's
    // GTM is what actually transmits to Google — and the `email` (for enhanced
    // conversions) must only be forwarded under user consent, configured on the
    // GTM side, not here.
    //   'trainiq_booking'  → a booking was created (transaction_id/value/currency/email/course)
    //   'trainiq_aanvraag' → a request/lead was submitted (aanvraag_type/course/email)
    function tiqTrack(event, data) {
        try {
            window.dataLayer = window.dataLayer || [];
            var payload = { event: event };
            for (var k in (data || {})) { if (data[k] != null && data[k] !== '') payload[k] = data[k]; }
            window.dataLayer.push(payload);
        } catch (e) { /* never let tracking break the flow */ }
    }
})();
