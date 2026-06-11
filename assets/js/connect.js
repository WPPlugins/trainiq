document.addEventListener('DOMContentLoaded', function () {
    const btn = document.getElementById('trainiq-connect-btn');
    if (!btn) return;

    btn.addEventListener('click', function () {
        const instanceUrl = btn.dataset.instanceUrl;
        btn.disabled = true;
        btn.textContent = 'Verbinden...';

        // Generate nonce via AJAX
        fetch(trainiq_admin.ajax_url + '?action=trainiq_generate_nonce&_ajax_nonce=' + trainiq_admin.nonce, {
            method: 'POST',
        })
            .then(r => r.json())
            .then(result => {
                if (!result.success) {
                    alert('Kon geen nonce genereren. Probeer opnieuw.');
                    btn.disabled = false;
                    btn.textContent = 'Verbinden';
                    return;
                }

                const nonce = result.data.nonce;
                const siteUrl = window.location.origin;
                const connectUrl = instanceUrl + '/integration/connect?site_url=' + encodeURIComponent(siteUrl) + '&nonce=' + encodeURIComponent(nonce) + '&type=wordpress';

                // Open popup
                const popup = window.open(connectUrl, 'trainiq_connect', 'width=500,height=700,scrollbars=yes');

                // Listen for success message
                window.addEventListener('message', function handler(event) {
                    if (event.data && event.data.type === 'trainiq_connected' && event.data.status === 'success') {
                        window.removeEventListener('message', handler);
                        location.reload();
                    }
                });

                // Poll for popup close
                const pollTimer = setInterval(function () {
                    if (popup.closed) {
                        clearInterval(pollTimer);
                        // Reload to check if connected
                        setTimeout(() => location.reload(), 500);
                    }
                }, 1000);
            })
            .catch(() => {
                alert('Verbindingsfout. Probeer opnieuw.');
                btn.disabled = false;
                btn.textContent = 'Verbinden';
            });
    });
});
