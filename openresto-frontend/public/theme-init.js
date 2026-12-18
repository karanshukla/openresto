(function () {
  try {
    const s = localStorage.getItem("openresto-theme");
    const d =
      s === "light" || s === "dark"
        ? s
        : window.matchMedia && window.matchMedia("(prefers-color-scheme:dark)").matches
          ? "dark"
          : "light";
    // The last brand's tone, written by ThemeContext (theme/neutralTone.ts). Page colours are
    // getThemeColors().page for each scheme and tone.
    const cool = localStorage.getItem("openresto-neutral-tone") === "cool";
    document.documentElement.classList.add(d);
    if (cool) document.documentElement.classList.add("neutral-cool");
    document.documentElement.style.backgroundColor =
      d === "dark" ? (cool ? "#111214" : "#16130f") : cool ? "#f2f3f5" : "#f4f1ec";
  } catch {}
})();
