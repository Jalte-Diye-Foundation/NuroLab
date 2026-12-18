(function () {
    const root = document.documentElement;
    const themeKey = "rre-theme";
    const zoomKey = "rre-zoom";
    const minZoom = 80;
    const maxZoom = 160;
    const step = 10;

    function readPreference(key) {
        try {
            return window.localStorage.getItem(key);
        } catch (error) {
            console.warn("Unable to read appearance preferences.", error);
            return null;
        }
    }

    function savePreference(key, value) {
        try {
            window.localStorage.setItem(key, value);
        } catch (error) {
            console.warn("Unable to save appearance preferences.", error);
        }
    }

    const storedTheme = readPreference(themeKey);
    let theme = storedTheme === "dark" ? "dark" : "light";
    const storedZoom = Number(readPreference(zoomKey));
    let zoom = Number.isInteger(storedZoom) && storedZoom >= minZoom && storedZoom <= maxZoom
        ? storedZoom
        : 100;

    function apply() {
        root.dataset.theme = theme;
        root.style.zoom = zoom === 100 ? "" : String(zoom / 100);
        const controls = document.querySelector(".theme-controls");
        if (!controls) return;
        controls.querySelectorAll("[data-theme-choice]").forEach((button) => {
            button.setAttribute("aria-pressed", String(button.dataset.themeChoice === theme));
        });
        controls.querySelector('[data-zoom="out"]').disabled = zoom <= minZoom;
        controls.querySelector('[data-zoom="reset"]').disabled = zoom === 100;
        controls.querySelector('[data-zoom="in"]').disabled = zoom >= maxZoom;
    }

    apply();
    document.addEventListener("DOMContentLoaded", function () {
        const controls = document.querySelector(".theme-controls");
        if (!controls) {
            console.error("Unable to place theme controls.");
            return;
        }
        controls.hidden = false;
        controls.querySelectorAll("[data-theme-choice]").forEach((button) => {
            button.addEventListener("click", function () {
                theme = button.dataset.themeChoice;
                savePreference(themeKey, theme);
                apply();
            });
        });
        controls.querySelectorAll("[data-zoom]").forEach((button) => {
            button.addEventListener("click", function () {
                if (button.dataset.zoom === "reset") zoom = 100;
                if (button.dataset.zoom === "out") zoom = Math.max(minZoom, zoom - step);
                if (button.dataset.zoom === "in") zoom = Math.min(maxZoom, zoom + step);
                savePreference(zoomKey, String(zoom));
                apply();
            });
        });
        apply();
    });
})();
