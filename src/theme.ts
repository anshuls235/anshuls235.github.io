// One look: a Dubai dusk. The old light/night switch is retired, so any
// choice a visitor saved earlier is cleared and the page always runs on the
// dusk palette (which the stylesheet and the city game call "dark").
try {
  localStorage.removeItem("portfolio-theme");
} catch {
  /* Private browsing can disable storage. */
}
document.documentElement.dataset.theme = "dark";
