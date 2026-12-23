// Photos of your flight: at each landmark the game takes a real picture of the
// plane with the place behind it. The last few show on the results card, and a
// tap saves one as a postcard. They never leave the browser.
export interface Shot { name: string; canvas: HTMLCanvasElement }
const W = 720, H = 480, KEEP = 6;

export function createPhotos() {
  let shots: Shot[] = [];
  return {
    get shots() { return shots; },
    clear() { shots = []; },
    /** Copy the frame just drawn, cropped to 3:2. Call in the same task as the draw. */
    take(name: string, source: HTMLCanvasElement) {
      const canvas = document.createElement("canvas"), g = canvas.getContext("2d");
      if (!g || !source.width) return;
      canvas.width = W; canvas.height = H;
      const k = Math.min(source.width / W, source.height / H), w = W * k, h = H * k;
      g.imageSmoothingQuality = "high";
      g.drawImage(source, (source.width - w) / 2, (source.height - h) / 2, w, h, 0, 0, W, H);
      shots = [...shots.filter((s) => s.name !== name), { name, canvas }].slice(-KEEP);
    },
  };
}

/** The photo as a postcard: a paper border, the place, the city and the date. */
export function postcard(shot: Shot, city: string, site: string, when = new Date()) {
  const c = document.createElement("canvas"), g = c.getContext("2d")!, B = 48, FOOT = 168;
  c.width = W * 2 + B * 2; c.height = H * 2 + B + FOOT;
  g.fillStyle = "#e9e4d8"; g.fillRect(0, 0, c.width, c.height);
  g.imageSmoothingQuality = "high"; g.drawImage(shot.canvas, B, B, W * 2, H * 2);
  g.fillStyle = "#0e161b"; g.textBaseline = "middle"; g.font = 'italic 76px "Instrument Serif", Georgia, serif';
  const y = H * 2 + B + FOOT / 2;
  g.fillText(shot.name, B + 4, y, W * 1.3);
  g.font = '500 24px "JetBrains Mono", ui-monospace, monospace'; g.textAlign = "right"; g.fillStyle = "#3b4648";
  g.fillText(`${city} · ${when.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`.toUpperCase(), c.width - B - 4, y - 18);
  g.fillText(site, c.width - B - 4, y + 20);
  return c;
}

export function savePostcard(shot: Shot, city: string, site: string) {
  postcard(shot, city, site).toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = `${shot.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-postcard.jpg`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }, "image/jpeg", 0.9);
}
