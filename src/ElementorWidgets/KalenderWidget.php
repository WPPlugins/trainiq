<?php

namespace Trainiq\ElementorWidgets;

use Elementor\Controls_Manager;
use Elementor\Widget_Base;
use Trainiq\Api;
use Trainiq\Shortcode;

defined('ABSPATH') || exit;

/**
 * Elementor wrapper around the [trainiq_kalender] shortcode — single-course
 * calendar widget. Cursus + categorie are mutually exclusive (matches the
 * Gutenberg block's UX): picking a specific course wins; otherwise the
 * categorie / search filters drive a multi-course catalogue with calendar.
 *
 * Renders by delegating to Shortcode::render() so the editor preview and
 * front-end output stay identical.
 */
class KalenderWidget extends Widget_Base
{
    public function get_name(): string
    {
        return 'trainiq_kalender';
    }

    public function get_title(): string
    {
        return __('Trainiq — Boekingskalender', 'trainiq');
    }

    public function get_icon(): string
    {
        return 'eicon-calendar';
    }

    /** @return string[] */
    public function get_categories(): array
    {
        return ['general'];
    }

    /** @return string[] */
    public function get_keywords(): array
    {
        return ['trainiq', 'kalender', 'cursus', 'boeking', 'opleiding'];
    }

    protected function register_controls(): void
    {
        $this->start_controls_section('section_content', [
            'label' => __('Kalender', 'trainiq'),
            'tab'   => Controls_Manager::TAB_CONTENT,
        ]);

        $this->add_control('cursus', [
            'label'       => __('Cursus', 'trainiq'),
            'type'        => Controls_Manager::SELECT,
            'default'     => '',
            'options'     => self::buildCourseOptions(),
            'description' => __('Laat leeg om alle cursussen te tonen — de bezoeker kiest dan zelf.', 'trainiq'),
        ]);

        $this->add_control('categorie', [
            'label'       => __('Filter op categorie', 'trainiq'),
            'type'        => Controls_Manager::TEXT,
            'default'     => '',
            'placeholder' => __('bijv. Veiligheid', 'trainiq'),
            'description' => __('Genegeerd wanneer een specifieke cursus gekozen is.', 'trainiq'),
            'condition'   => ['cursus' => ''],
        ]);

        $this->add_control('locatie', [
            'label'       => __('Filter op locatie', 'trainiq'),
            'type'        => Controls_Manager::TEXT,
            'default'     => '',
            'placeholder' => __('bijv. Rijswijk', 'trainiq'),
        ]);

        $this->add_control('toon_prijs', [
            'label'        => __('Prijzen tonen', 'trainiq'),
            'type'         => Controls_Manager::SWITCHER,
            'return_value' => 'ja',
            'default'      => 'ja',
            'label_on'     => __('Ja', 'trainiq'),
            'label_off'    => __('Nee', 'trainiq'),
        ]);

        $this->add_control('search', [
            'label'       => __('Voor-filter zoektermen', 'trainiq'),
            'type'        => Controls_Manager::TEXT,
            'default'     => '',
            'placeholder' => __('bhv,weerbaarheid,epilepsie', 'trainiq'),
            'description' => __('Komma-gescheiden. Cursussen waarvan naam of categorie ÉÉN van deze termen bevat blijven zichtbaar.', 'trainiq'),
            'condition'   => ['cursus' => ''],
        ]);

        $this->add_control('categorie_order', [
            'label'       => __('Categorie-volgorde', 'trainiq'),
            'type'        => Controls_Manager::TEXT,
            'default'     => '',
            'placeholder' => __('Veiligheid,Zorg,Code 95', 'trainiq'),
            'description' => __('Komma-gescheiden. Categorieën in deze lijst komen eerst, in deze volgorde.', 'trainiq'),
            'condition'   => ['cursus' => ''],
        ]);

        $this->end_controls_section();
    }

    protected function render(): void
    {
        $settings = $this->get_settings_for_display();

        $switcher = static fn (?string $v): string => $v === 'ja' ? 'ja' : 'nee';

        $html = Shortcode::render([
            'cursus'           => (string) ($settings['cursus'] ?? ''),
            'categorie'        => (string) ($settings['categorie'] ?? ''),
            'locatie'          => (string) ($settings['locatie'] ?? ''),
            'toon_prijs'       => $switcher($settings['toon_prijs'] ?? null),
            'search'           => (string) ($settings['search'] ?? ''),
            'categorie_order'  => (string) ($settings['categorie_order'] ?? ''),
        ]);

        // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped — Shortcode::render() returns already-escaped widget markup.
        echo $html;

        // Re-init after an Elementor re-render is handled by the enqueued
        // assets/js/elementor.js (Elementor element_ready hook), not inline JS.
    }

    /**
     * Build the Elementor SELECT options for the cursus picker. Pulls
     * courses from the connected Trainiq instance and groups them by
     * category — same data + grouping the Gutenberg block uses, so the
     * two editors feel consistent.
     *
     * @return array<string, string> flat options array (Elementor expects value=>label)
     */
    private static function buildCourseOptions(): array
    {
        $options = ['' => __('Alle cursussen (bezoeker kiest zelf)', 'trainiq')];

        // Settings missing → skip the API hit. The widget still renders;
        // the picker just shows only the "all courses" option until the
        // opleider connects the plugin.
        if (\Trainiq\Connection::apiKey() === '' || \Trainiq\Connection::instanceUrl() === '') {
            return $options;
        }

        $courses = Api::call('/api/cursussen');
        if (!is_array($courses)) {
            return $options;
        }

        // Group by category for label readability — Elementor's flat SELECT
        // doesn't support optgroups, so we append "(Categorie)" to each label.
        $grouped = [];
        foreach ($courses as $c) {
            $cat = isset($c['category']) && $c['category'] !== '' ? (string) $c['category'] : 'Overig';
            $grouped[$cat][] = $c;
        }
        ksort($grouped);

        foreach ($grouped as $cat => $items) {
            foreach ($items as $c) {
                if (empty($c['slug']) || empty($c['name'])) continue;
                $options[(string) $c['slug']] = sprintf('%s (%s)', (string) $c['name'], $cat);
            }
        }

        return $options;
    }
}
