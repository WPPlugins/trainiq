<?php

namespace Trainiq\ElementorWidgets;

use Elementor\Controls_Manager;
use Elementor\Widget_Base;
use Trainiq\Shortcode;

defined('ABSPATH') || exit;

/**
 * Elementor wrapper around the [trainiq_cursussen] shortcode — full-page
 * course overview with homepage-style cards.
 *
 * Renders by delegating to Shortcode::renderOverview() so the editor preview
 * and front-end output stay identical. Re-initialisation after Elementor
 * re-renders the panel is handled by assets/js/elementor.js (enqueued in
 * Trainiq\Elementor) via Elementor's element_ready hook — no inline JS.
 */
class CursussenWidget extends Widget_Base
{
    public function get_name(): string
    {
        return 'trainiq_cursussen';
    }

    public function get_title(): string
    {
        return __('Trainiq — Cursusoverzicht', 'trainiq');
    }

    public function get_icon(): string
    {
        return 'eicon-posts-grid';
    }

    /** @return string[] */
    public function get_categories(): array
    {
        return ['general'];
    }

    /** @return string[] */
    public function get_keywords(): array
    {
        return ['trainiq', 'cursussen', 'opleidingen', 'kalender', 'training'];
    }

    protected function register_controls(): void
    {
        $this->start_controls_section('section_content', [
            'label' => __('Cursusoverzicht', 'trainiq'),
            'tab'   => Controls_Manager::TAB_CONTENT,
        ]);

        $this->add_control('categorie', [
            'label'       => __('Filter op categorie', 'trainiq'),
            'type'        => Controls_Manager::TEXT,
            'default'     => '',
            'placeholder' => __('bijv. Veiligheid', 'trainiq'),
            'description' => __('Laat leeg om alle categorieën te tonen.', 'trainiq'),
        ]);

        $this->add_control('toon_prijs', [
            'label'        => __('Prijzen tonen', 'trainiq'),
            'type'         => Controls_Manager::SWITCHER,
            'return_value' => 'ja',
            'default'      => 'ja',
            'label_on'     => __('Ja', 'trainiq'),
            'label_off'    => __('Nee', 'trainiq'),
        ]);

        $this->add_control('toon_zoekbalk', [
            'label'        => __('Zoekbalk tonen', 'trainiq'),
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
        ]);

        $this->add_control('categorie_order', [
            'label'       => __('Categorie-volgorde', 'trainiq'),
            'type'        => Controls_Manager::TEXT,
            'default'     => '',
            'placeholder' => __('Veiligheid,Zorg,Code 95', 'trainiq'),
            'description' => __('Komma-gescheiden. Categorieën in deze lijst komen eerst, in deze volgorde. De rest volgt alfabetisch.', 'trainiq'),
        ]);

        $this->end_controls_section();
    }

    protected function render(): void
    {
        $settings = $this->get_settings_for_display();

        // Elementor SWITCHER controls return the `return_value` when ON and
        // an EMPTY STRING when OFF. widget.js's data-* readers expect the
        // literal "nee" to mean "off" (anything else → on). Normalise here
        // so toggling the switch in the editor actually toggles the feature.
        $switcher = static fn (?string $v): string => $v === 'ja' ? 'ja' : 'nee';

        $html = Shortcode::renderOverview([
            'categorie'        => (string) ($settings['categorie'] ?? ''),
            'toon_prijs'       => $switcher($settings['toon_prijs'] ?? null),
            'search'           => (string) ($settings['search'] ?? ''),
            'categorie_order'  => (string) ($settings['categorie_order'] ?? ''),
            'toon_zoekbalk'    => $switcher($settings['toon_zoekbalk'] ?? null),
        ]);

        // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped — Shortcode::renderOverview() returns already-escaped widget markup.
        echo $html;

        // Re-init after an Elementor re-render is handled by the enqueued
        // assets/js/elementor.js (Elementor element_ready hook), not inline JS.
    }
}
