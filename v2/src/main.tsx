import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/fraunces/wght.css";
import "@fontsource-variable/fraunces/wght-italic.css";
import "@fontsource-variable/outfit/wght.css";
import "@fontsource/jetbrains-mono/latin-400.css";
import "@fontsource/jetbrains-mono/latin-500.css";
import "lenis/dist/lenis.css";
import "./styles.css";
import { App } from "./App";

try {
  const chosen = localStorage.getItem("portfolio-theme");
  document.documentElement.dataset.theme = chosen === "light" ? "light" : "dark";
} catch {
  document.documentElement.dataset.theme = "dark";
}

const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
const applyMotion = () => document.documentElement.classList.toggle("reduce", reduced.matches);
applyMotion();
reduced.addEventListener("change", applyMotion);

const root = document.getElementById("root");
if (!root) throw new Error("Missing root");
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
