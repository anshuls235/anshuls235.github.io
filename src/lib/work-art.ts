// Original project illustrations, not screenshots or client data. Three
// independently composited planes give each illustration depth during scroll.
type Art = readonly [back: string, object: string, front: string];
const line = (d: string, width = 1.3, color = '#76ead8') =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
const shape = (d: string, fill = '#25484f', stroke = '#76ead8') =>
  `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="1.1" stroke-linejoin="round"/>`;
const dot = (x: number,y: number,r = 3,fill = '#a4f4e6') =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
const ellipse = (x: number,y: number,rx: number,ry: number) =>
  `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="none" stroke="#76ead8" stroke-width="1"/>`;
const orbit = (x: number,y: number,r: number) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="#76ead8" stroke-width="1"/>`;
const panel = (x: number,y: number,w: number,h: number) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="7" fill="#183137" stroke="#76ead8" stroke-width="1.1"/>`;
const cube = (x: number,y: number,s: number) => `<g transform="translate(${x} ${y}) scale(${s})">${shape('M0 16 32 0 64 16 32 33Z','#508782')}${shape('M0 16 32 33V67L0 49Z','#26494e')}${shape('M32 33 64 16V49L32 67Z','#122a30')}</g>`;
const repeat = (n: number, f: (i: number) => string) => Array.from({length:n}, (_,i) => f(i)).join('');
const sparkle = (x: number,y: number,r: number) => line(`M${x-r} ${y}h${2*r}M${x} ${y-r}v${2*r}`,1.7);
const node = (x: number,y: number) => orbit(x,y,8)+dot(x,y,3);
const field = (w: number) => repeat(w,i => dot(49+i%7*46,39+Math.floor(i/7)*36,1.2));
const mapTile = 'M78 134 199 70 326 129 204 198Z';
const vehicle = shape('M87 134 114 125 139 102 215 97 261 119 294 120 310 137 310 152 293 159 107 169 87 158Z','#426c71')
  +shape('M87 134 113 145 283 131 294 120 310 137 306 151 113 171 87 158Z','#19343b')
  +shape('M122 125 145 107 208 103 251 120Z','#111f26')
  +line('M170 106 159 123M222 108 229 121M90 139l16 8M282 133l20-3',2.2)
  +dot(130,161,15,'#101c22')+dot(130,161,8,'#527b7a')+dot(275,149,15,'#101c22')+dot(275,149,8,'#527b7a');
const magnifier = (x: number,y: number,r: number) => orbit(x,y,r)+line(`M${x+r*.71} ${y+r*.71}l${r*.62} ${r*.62}`,5);
const arcs = (x: number,y: number) => repeat(5,i => ellipse(x,y,34+i*16,12+i*7));
const art: Record<string,Art> = {
  'automall-ai-search': [
    arcs(204,147) + line('M52 140H349 M203 91v105'),
    vehicle,
    magnifier(265,100,31) + sparkle(83,100,10) + line('M56 155v21h38m238-63v-20h-29')
  ],
  'enterprise-knowledge': [
    line('M66 146 202 65 334 137 200 218Z M66 160l134 72 134-82'),
    repeat(3,i => `<g transform="translate(0 ${-20*i})">${shape('M99 149 209 88 296 135 186 194Z',i===2?'#3d6468':'#19343b')}${line('M137 151l74-41m-57 51 75-42m-58 51 73-41m-57 49 43-24')}</g>`),
    line('M82 112h26l24-14M287 164l28 14h18')+node(82,112)+node(333,178)
  ],
  'ml-pipeline-optimization': [
    field(35)+line('M50 158 117 119l73 39 72-39 87 43m-299 8 67-39 73 39 72-39 87 43'),
    cube(76,109,.77)+cube(160,85,1.1)+cube(258,110,.77),
    line('M97 178l23 12 78-43 88 33 35-19',2.8)+dot(120,190)+dot(198,147)+dot(286,180)
  ],
  'automall-conversational-ai': [
    orbit(201,133,77)+orbit(201,133,94)+line('M100 151 297 105'),
    shape('M143 76h137q11 0 11 11v37q0 11-11 11h-23l-20 19v-19h-94q-11 0-11-11V87q0-11 11-11Z','#335d63')+
      shape('M91 120h128q11 0 11 11v49q0 11-11 11h-86l-23 19v-19H91q-11 0-11-11v-49q0-11 11-11Z','#23484d'),
    line('M160 98h96m-96 12h62',2)+repeat(3,i=>dot(132+i*24,155,4))+sparkle(311,151,10)
  ],
  'expected-credit-loss': [
    repeat(7,i=>line(`M77 ${193-i*14} 194 ${120-i*10} 321 ${166-i*10}`))+line('M77 191v-76m0 76 124 35 119-62'),
    repeat(6,i=> { const x=103+i*33,y=137-(i*13)+(i%2)*22,h=41+i*6; return shape(`M${x} ${y}l13-6 13 6-13 6Z`,'#6fa79f')+shape(`M${x} ${y}l13 6v${h}l-13-6Z`,'#31595e')+shape(`M${x+13} ${y+6}l13-6v${h}l-13 6Z`,'#19343b'); }),
    line('M90 137 136 124 171 140 208 101 246 115 304 68',2)+dot(304,68,4)+line('M292 71l12-3-3 12',2)
  ],
  'recruitment-studio': [
    panel(158,70,125,129)+panel(142,80,125,129),
    panel(120,95,125,116)+dot(153,129,18,'#345d64')+dot(153,124,5)+line('M141 140q12-18 24 0M181 120h41m-41 13h27m-75 30h87m-87 12h70m-70 12h48',2),
    orbit(250,162,25)+dot(250,162,19,'#173038')+line('M240 162l8 7 12-15',3)+sparkle(288,107,9)
  ],
  'covid19-dashboard': [
    arcs(200,162)+orbit(199,131,93),
    dot(195,133,66,'#1d3b41')+orbit(195,133,66)+ellipse(195,133,34,66)+ellipse(195,133,58,27)+line('M128 133h135M195 67v132')+
      shape('M137 112l12-17 29-3 11-10 11 10-9 16 16 16-13 11-31-9-10 10-12-12Z','#3d6f70')+
      shape('M211 128l20-10 20 13-7 14-13 5-11 24-8-18 6-12Z','#3d6f70'),
    node(169,113)+node(228,143)+node(183,151)+line('M169 113l-36-25h-29m124 55 37-20h32m-114 28-39 34h-34',1.5)+dot(297,123)+dot(104,88)
  ],
  'freshness-detector': [
    line('M74 108V83h30m190 0h30v25m0 50v26h-30m-190 0H74v-26')+ellipse(200,194,79,21),
    shape('M202 112C168 90 136 109 141 146c4 31 19 52 39 50 11-1 16-8 22-8 6 0 11 7 22 8 20 2 35-19 39-50 5-37-27-56-61-34Z','#315c60')+
      line('M203 117q-7-26 5-42M158 132q8-17 26-13',3)+shape('M205 101q5-31 44-25-8 25-44 25Z','#6ea99d'),
    line('M75 145h245',2)+repeat(5,i=>dot(101+i*46,145,2))+sparkle(288,107,8)
  ],
  'real-time-lead-scoring': [
    orbit(202,139,93)+orbit(202,139,79)+line('M67 139h268m-133-96v184'),
    shape('M123 163a83 83 0 0 1 159 0l-20 7a62 62 0 0 0-119 0Z','#3d666a')+
      repeat(11,i=> `<g transform="rotate(${i*14-70} 202 157)">${line('M202 78v11',2)}</g>`)+dot(202,157,31,'#223f45'),
    shape('M190 163l58-46-42 56Z','#76ead8')+dot(202,163,9,'#a4f4e6')+line('M146 187h116',1.5)+dot(228,187)
  ],
  'command-center-ask-ai': [
    field(35)+line('M69 196 202 218 335 195m-247 10 114 20 113-18'),
    shape('M87 96l112 16v87L87 175Z','#25484f')+shape('M199 112l115-27v84l-115 30Z','#19343b')+
      line('M100 157l20-12 18 6 17-21 27-2m23 37 92-23',2)+repeat(5,i=>line(`M${220+i*17} ${161-i*4}v${-12-(i*5)%23}`,4)),
    panel(164,60,118,32)+line('M177 72l5 5-5 5m17-5h68',2)+sparkle(126,74,9)
  ],
  'qualification-bot': [
    line('M90 142H313m-113-78v148')+orbit(200,136,87),
    shape('M201 71l45 27-45 28-45-28Z','#4a7878')+
      shape('M201 71l17 17-17 10-17-10Z','#173239')+
      line('M201 126v15l-72 28m72-28 74 28',2)+panel(96,164,66,35)+panel(242,164,66,35),
    line('M118 182l7 7 13-16m126 2 14 13m0-13-14 13',2.5)+sparkle(269,82,9)+dot(201,141,4)+node(115,110)
  ],
  'test-drive-mcp': [
    shape(mapTile,'#1c353c')+shape('M78 134v9l126 64 122-69v-9l-122 69Z','#1b3238')+line('M104 122l123 62m-98-77 123 63m-97-76 122 62m-71-85L92 144m143-57L117 158m147-57L143 171m150-58L170 186'),
    line('M119 135l36-20 31 17 41-24 56 27-58 35',6)+`<g transform="translate(62 -1) scale(.65)">${vehicle}</g>`,
    shape('M275 136c-7-9-16-16-16-27a16 16 0 0 1 32 0c0 11-9 18-16 27Z','#3e716f')+dot(275,108,5)+dot(119,135,4)+dot(225,170,4)
  ],
  'genie-builder': [
    ellipse(201,137,124,53)+`<g transform="rotate(38 201 137)">${ellipse(201,137,115,46)}</g><g transform="rotate(-36 201 137)">${ellipse(201,137,115,46)}</g>`,
    shape('M200 66 248 132 200 198 152 132Z','#437277')+shape('M200 66v66h48Z','#568d88')+shape('M152 132h48v66Z','#335a61')+shape('M200 132h48l-48 66Z','#183139'),
    node(104,102)+node(284,94)+node(284,181)+sparkle(125,179,10)+sparkle(322,127,7)+dot(201,132,4)
  ]
};
const fallback: Art = [arcs(200,142),cube(147,69,1.65),sparkle(272,99,11)+node(108,171)];
const layer = (name: string, content: string) =>
  `<svg class="work-cinema__${name}" viewBox="0 0 400 260" fill="none" focusable="false">${content}</svg>`;
export function workArt(slug: string) {
  const [back,object,front] = Object.hasOwn(art, slug) ? art[slug] : fallback;
  return `<span class="work-cinema" aria-hidden="true">${layer('back',back)}${layer('object',object)}${layer('front',front)}</span>`;
}
