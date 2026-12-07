<?php

namespace Trainiq\ElementorWidgets;

use Elementor\Controls_Manager;
use Elementor\Widget_Base;
use Trainiq\Api;
use Trainiq\CourseText;

defined('ABSPATH') || exit;

/**
 * [trainiq_course] in Elementor: the course's text from Trainiq with its
 * dates below. Renders through CourseText::render(), so the editor preview
 * and the page are the same; the text comes from the server in both.
 */
class CourseWidget extends Widget_Base
{
    public function get_name(): string
    {
        return 'trainiq_course';
    }

    public function get_title(): string
    {
        return __('Trainiq course', 'trainiq');
    }

    public function get_icon(): string
    {
        return 'eicon-text';
    }

    /** @return string[] */
    public function get_categories(): array
    {
        return ['general'];
    }

    /** @return string[] */
    public function get_keywords(): array
    {
        return ['trainiq', 'course', 'cursus', 'text', 'beschrijving'];
    }

    protected function register_controls(): void
    {
        $this->start_controls_section('section_content', [
            'label' => __('Course', 'trainiq'),
            'tab'   => Controls_Manager::TAB_CONTENT,
        ]);

        $this->add_control('course', [
            'label'       => __('Course', 'trainiq'),
            'type'        => Controls_Manager::SELECT,
            'default'     => '',
            'options'     => self::courseOptions(),
            'description' => __('The course text comes from Trainiq. You change it there, on the course.', 'trainiq'),
        ]);

        $this->end_controls_section();
    }

    protected function render(): void
    {
        $settings = $this->get_settings_for_display();

        // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped — CourseText::render() escapes the dates markup and passes the text through wp_kses.
        echo CourseText::render(['course' => (string) ($settings['course'] ?? '')]);
    }

    /** @return array<string, string> slug => name, for the course picker */
    private static function courseOptions(): array
    {
        $options = ['' => __('Choose a course', 'trainiq')];
        if (\Trainiq\Connection::apiKey() === '' || \Trainiq\Connection::instanceUrl() === '') {
            return $options;
        }
        $courses = Api::call('/api/cursussen');
        if (!is_array($courses) || isset($courses['error'])) {
            return $options;
        }
        foreach ($courses as $c) {
            if (is_array($c) && !empty($c['slug']) && !empty($c['name'])) {
                $options[(string) $c['slug']] = (string) $c['name'];
            }
        }
        asort($options);

        return $options;
    }
}
