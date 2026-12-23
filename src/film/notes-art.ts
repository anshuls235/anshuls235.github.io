// The picture side of each postcard under "Notes from the road", drawn for what
// the note is about: a dashboard taking off, a calendar of windows with one free
// slot lit, a tower calling its tools. Flat shapes in the site's own palette.
const plane = (x: number, y: number, r: number, s: number) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})"><path fill="#fbf8ef" d="M0 0-30-9l7 9-7 9z"/><path fill="#b9b5aa" d="M0 0-23 0l-7 9z"/></g>`;
const sky = (id: string, a: string, b: string, c: string) => `<defs><linearGradient id="${id}" x2="0" y2="1"><stop stop-color="${a}"/><stop offset=".62" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient></defs><rect width="360" height="190" fill="url(#${id})"/>`;

function dashboard() {
  const y = [150, 138, 143, 120, 126, 98, 104, 74], x = (i: number) => 18 + i * 38;
  const line = y.map((v, i) => `${i ? "L" : "M"}${x(i)} ${v}`).join("");
  const back = "M0 190V118L40 96 78 122 120 84 168 128 214 92 262 118 306 70 360 104V190Z";
  return `${sky("pa1", "#f3c98f", "#eda274", "#b8695a")}<circle cx="284" cy="66" r="30" fill="#fff0cf"/><path fill="#8f5a5c" opacity=".55" d="${back}"/>
  <path fill="#263d44" d="${line}L${x(7)} 190H${x(0)}Z"/><path fill="#1a2b31" d="M0 190V170L${x(0)} 150V190ZM${x(7)} 190V74L360 128V190Z"/>
  <g stroke="#e9e4d8" stroke-opacity=".16">${[90, 115, 140, 165].map((v) => `<path d="M0 ${v}H360"/>`).join("")}</g>
  <path d="${line}" fill="none" stroke="#70ffdf" stroke-width="3" stroke-linejoin="round"/><g fill="#0e161b" stroke="#70ffdf" stroke-width="2.4">${y.map((v, i) => `<circle cx="${x(i)}" cy="${v}" r="3.6"/>`).join("")}</g>
  <path d="M${x(7)} 74Q306 52 330 30" fill="none" stroke="#fbf8ef" stroke-width="1.8" stroke-dasharray="4 5"/>${plane(343, 21, -38, 0.95)}`;
}

function calendar() {
  const cells: string[] = [], X = 104, Y = 52;
  for (let r = 0; r < 5; r++) for (let c = 0; c < 7; c++) {
    if (r === 0 && c < 2) continue;
    const hit = r === 2 && c === 4;
    cells.push(`<rect x="${X + c * 22}" y="${Y + r * 25}" width="15" height="17" rx="2" fill="${hit ? "#ffcf8a" : "#1d3138"}"/>${hit ? "" : `<path d="m${X + c * 22 + 4.5} ${Y + r * 25 + 5.5} 6 6m0-6-6 6" stroke="#4a666c" stroke-width="1.3"/>`}`);
  }
  const cx = X + 4 * 22 + 7.5, cy = Y + 58.5;
  return `${sky("pa2", "#0b141a", "#1c343c", "#3c5f62")}<circle cx="48" cy="42" r="15" fill="#e9e4d8"/><circle cx="55" cy="37" r="13" fill="#0f1c22"/>
  <g fill="#e9e4d8" opacity=".7"><circle cx="82" cy="24" r="1"/><circle cx="24" cy="88" r="1"/><circle cx="300" cy="30" r="1.2"/><circle cx="334" cy="62" r="1"/><circle cx="286" cy="78" r=".9"/></g>
  <path fill="#14232a" d="M0 190v-46h30v-18h34v64ZM272 190v-72h38v24h50v48Z"/><g fill="#ffcf8a" opacity=".6"><path d="M12 156h4v5h-4zM42 138h4v5h-4zM286 132h4v5h-4zM330 156h4v5h-4zM296 150h4v5h-4z"/></g>
  <rect x="94" y="34" width="169" height="156" rx="4" fill="#0c161b"/><g fill="#70ffdf" font-family="monospace" font-size="8" text-anchor="middle">${[..."MTWTFSS"].map((d, i) => `<text x="${X + 7.5 + i * 22}" y="46">${d}</text>`).join("")}</g>${cells.join("")}
  <g fill="none" stroke="#ffcf8a" stroke-width="2.2" stroke-linecap="round">${[17, 27, 37].map((r, i) => `<path opacity="${0.95 - i * 0.28}" d="M${cx + r * 0.5} ${cy - r * 0.87}A${r} ${r} 0 0 1 ${cx + r} ${cy}"/>`).join("")}</g>`;
}

function tower() {
  const post = (x: number, y: number, art: string) => `<g transform="translate(${x} ${y})"><circle r="17" fill="#0e161b" stroke="#70ffdf" stroke-width="1.8"/><g fill="none" stroke="#e9e4d8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${art}</g></g>`;
  const call = (x: number, y: number, k: number) => `<path d="M118 74Q${(118 + x) / 2} ${Math.min(74, y) - k} ${x} ${y}" fill="none" stroke="#70ffdf" stroke-width="1.8" stroke-dasharray="3 5"/>`;
  return `${sky("pa3", "#22424a", "#5d8480", "#e7b27a")}<path fill="#1b3138" d="M0 190v-34l60-12 80 14 90-20 130 16v36Z"/>
  <path fill="#0e161b" d="M108 190 112 96h12l4 94Z"/><path fill="#142228" d="M88 96h60l-8-9H96Z"/><path fill="#ffcf8a" d="M92 66h52l-5 21H97Z"/><path stroke="#0e161b" stroke-width="2.4" d="M106 66l2 21M118 66v21M130 66l-2 21"/><path fill="#0e161b" d="M86 66h64l-10-9H96ZM116.500 38h3v20h-3z"/><circle cx="118" cy="36" r="3" fill="#ff6b57"/>
  ${call(204, 56, 26)}${call(270, 104, 60)}${call(322, 48, 50)}
  ${post(214, 56, '<circle cx="-1.500" cy="-1.500" r="5.500"/><path d="m3 3 5 5"/>')}${post(276, 112, '<ellipse cy="-5" rx="7" ry="2.800"/><path d="M-7-5V5c0 3.600 14 3.600 14 0V-5M-7 0c0 3.600 14 3.600 14 0"/>')}${post(330, 48, '<path d="M-7 0H7M0-7V7"/>')}`;
}

/** The art for a note, picked from what its title talks about. */
export function noteArt(title: string) {
  const art = /slot|notif|alert|calendar/i.test(title) ? calendar() : /tool|agent|lang|llm|model/i.test(title) ? tower() : dashboard();
  return `<svg class="note-art" viewBox="0 0 360 190" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${art}</svg>`;
}
