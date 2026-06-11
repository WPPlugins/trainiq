/**
 * Elementor glue for the Trainiq widgets.
 *
 * Elementor swaps the preview iframe's DOM after DOMContentLoaded has already
 * fired, so widget.js's auto-init never sees the freshly-rendered container.
 * Instead of emitting an inline <script> per widget (disallowed by the WP.org
 * plugin guidelines), we hook Elementor's `element_ready` action — it fires
 * for every Trainiq widget instance, in both the editor preview and on the
 * front-end — and re-run the public init entry point exposed by widget.js.
 *
 * trainiqInitAllWidgets() is idempotent (it replaces the container's
 * innerHTML), so re-running it alongside widget.js's own DOMContentLoaded
 * init is harmless.
 *
 * Enqueued (with widget.js as a dependency) from Trainiq\Elementor.
 */
(function () {
    function initScope(scope) {
        if (window.trainiqInitAllWidgets) {
            window.trainiqInitAllWidgets(scope || document);
        }
    }

    function register() {
        if (!window.elementorFrontend || !window.elementorFrontend.hooks) {
            return;
        }
        ['trainiq_cursussen', 'trainiq_kalender'].forEach(function (name) {
            window.elementorFrontend.hooks.addAction(
                'frontend/element_ready/' + name + '.default',
                function ($scope) {
                    initScope($scope && $scope[0] ? $scope[0] : document);
                }
            );
        });
    }

    if (window.elementorFrontend) {
        register();
    } else {
        window.addEventListener('elementor/frontend/init', register);
    }
})();
