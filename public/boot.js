// Runs before first paint so the layout never jumps: picks the static film for
// reduced motion or a browser without WebGL 2. It only asks whether the API
// exists (creating a context here would block the first paint); a GPU that
// refuses a context is caught later, where the film starts.
(function () {
  var r = document.documentElement, c = " js";
  try {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) c += " still";
    if (!("WebGL2RenderingContext" in window) || /[?&]nogl\b/.test(location.search)) c += " no-gl";
  } catch {
    c += " no-gl";
  }
  r.className += c;
})();
