(function () {
  try {
    const s = localStorage.getItem("openresto-theme");
    const d =
      s === "light" || s === "dark"
        ? s
        : window.matchMedia && window.matchMedia("(prefers-color-scheme:dark)").matches
          ? "dark"
          : "light";
    document.documentElement.classList.add(d);
    document.documentElement.style.backgroundColor = d === "dark" ? "#16130f" : "#f4f1ec";
  } catch {}
})();
