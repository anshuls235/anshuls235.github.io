import "./proto.css";
import type { Content } from "../lib/types";
import * as THREE from "three";
import data from "../content/fallback.json";
import { mountFilm } from "./film";
import { renderFilmHtml } from "./film-html";
import { mountWork } from "./work";
import { mountPassport } from "./passport";
import { buildPages, spreads } from "./passport-pages";

const base = import.meta.env.BASE_URL;
const content = (data as unknown as { content: Content }).content;
const cities = [
  { id: "bengaluru", name: "Bengaluru", code: "BLR", lon: 77.59, lat: 12.97 },
  { id: "delhi", name: "Delhi NCR", code: "DEL", lon: 77.03, lat: 28.46 },
  { id: "dubai", name: "Dubai", code: "DXB", lon: 55.27, lat: 25.2 },
];
const film = document.getElementById("film")!;
renderFilmHtml(film, content, cities, base);

function webgl() { try { const c = document.createElement("canvas"); return !!c.getContext("webgl2"); } catch { return false; } }
if (webgl()) {
  const f = mountFilm(film, cities, base);
  THREE.DefaultLoadingManager.onLoad = () => f.render();
  THREE.DefaultLoadingManager.onProgress = () => f.render();
} else document.documentElement.classList.add("no-gl");

mountWork(document.getElementById("work")!, content);
mountPassport(document.getElementById("passport")!, spreads(content), () => buildPages(content, base));
