(() => {
    const key = 'ekonferent.theme';
    const root = document.documentElement;
    let theme = 'dark';

    try {
        const saved = localStorage.getItem(key);
        if (saved === 'light' || saved === 'dark') {
            theme = saved;
        }
    } catch (error) {
        // Storage can be unavailable in private browsing.
    }

    root.dataset.theme = theme;

    document.addEventListener('DOMContentLoaded', () => {
        const button = document.getElementById('theme-toggle');
        if (!button) return;

        function update() {
            const dark = theme === 'dark';
            root.dataset.theme = theme;
            button.textContent = dark ? '☀ Jasny motyw' : '☾ Ciemny motyw';
            button.setAttribute('aria-pressed', String(dark));
            button.setAttribute('aria-label', dark ? 'Włącz jasny motyw' : 'Włącz ciemny motyw');
        }

        button.addEventListener('click', () => {
            theme = theme === 'dark' ? 'light' : 'dark';
            try {
                localStorage.setItem(key, theme);
            } catch (error) {
                // The current selection still works without storage.
            }
            update();
        });

        update();
    });
})();
