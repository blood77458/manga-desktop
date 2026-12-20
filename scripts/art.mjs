import { Resvg } from '@resvg/resvg-js'
import { writeFileSync } from 'node:fs'
const repeat = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('')
const svg = (w, h, body) =>
  '<svg xmlns="http://www.w3.org/2000/svg" width="' +
  w +
  '" height="' +
  h +
  '" viewBox="0 0 ' +
  w +
  ' ' +
  h +
  '">' +
  body +
  '</svg>'
const render = (name, str) => writeFileSync('public/' + name + '.png', new Resvg(str).render().asPng())
render(
  'icon',
  svg(
    256,
    256,
    '<rect width="256" height="256" fill="#136857" rx="60"/><path fill="#fff" d="M45 50H211L174 110H45Z M45 126H106V206H45Z M126 126H211V206H126Z"/><circle fill="#f7cb76" cx="201" cy="101" r="14"/>',
  ),
)
const defs = `<defs>
<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#14294b"/><stop offset=".44" stop-color="#408da8"/><stop offset=".72" stop-color="#f2af83"/><stop offset="1" stop-color="#ffdf9e"/></linearGradient>
<linearGradient id="ground" x2=".23" y2="1"><stop stop-color="#10243e"/><stop offset=".55" stop-color="#377393"/><stop offset="1" stop-color="#10283d"/></linearGradient>
<linearGradient id="coat" x2="1" y2=".32"><stop stop-color="#ffe093"/><stop offset=".36" stop-color="#f7a43d"/><stop offset="1" stop-color="#b64e2e"/></linearGradient>
<linearGradient id="paper" x2="1" y2="1"><stop stop-color="#effff9"/><stop offset="1" stop-color="#8ebed4"/></linearGradient>
</defs>`
const city = repeat(36, (i) => {
  let h = 30 + ((i * 71) % 144)
  return `<g transform="translate(${i * 31} ${455 - h})"><rect width="34" height="${h + 12}" fill="#29425a"/>${repeat(12, (j) => '<rect x="' + ((j % 3) * 9 + 3) + '" y="' + (Math.floor(j / 3) * 13 + 6) + '" width="5" height="6" fill="' + ((i + j) % 4 ? '#557e96' : '#ffd48a') + '"/>')}</g>`
})
const girl = `<g stroke="#101e33" stroke-width="3" stroke-linejoin="round">
<path fill="#15283c" d="M-23 195L-35 344L-48 359L-1 359L17 230L40 337L27 354L72 354L54 190Z"/>
<path fill="url(#coat)" d="M-16 15Q-55 29-54 80L-47 105L-78 246L-1 258L20 208L24 258L86 244L58 89L55 35L16 10Z"/>
<path fill="#d77732" d="M-34 126L-61 237L-21 245L1 148L25 247L55 233L43 93Z"/>
<path fill="#ffbd52" d="M-47 40L-64 132L-47 176L-28 159L-28 63M43 42L28 124L48 176L67 169L65 79Z"/>
<path fill="#213345" d="M-38 20L-53 40L31 165L42 147Z"/>
<path fill="#1f504f" d="M-4 132L67 122L78 185L4 196Z"/><path fill="#387171" d="M-4 132L65 121L68 146L3 158Z"/>
<path fill="#faca9c" d="M-35 -44L-45 -18L-54 -7L-45 -3L-39 14L-20 14L-22 27L7 27L28 -32Z"/>
<path fill="#142237" d="M-47 -18Q-55 -82 10 -72Q58 -64 55 -4L69 27L21 15L36 28L-19 17L-28 -27L-32 -3L-37 -24Z"/>
<path stroke="#44546c" stroke-width="4" fill="none" d="M-41 -34Q-14 -79 27 -54M-28 -48Q16 -72 35 -24M32 -14L47 11"/>
<path fill="#bc4e34" d="M-38 16L36 22L24 41L-36 34L-86 47L-128 37L-90 35Z"/>
<path stroke="#ffe8a7" stroke-width="4" fill="none" d="M-48 -19Q-53 -63 1 -73M-52 44L-64 129M-57 167L-77 241"/>
</g>`
const scene = `<rect width="1024" height="1536" fill="url(#sky)"/><rect width="1024" height="520" fill="url(#sky)"/><circle cx="342" cy="345" r="78" fill="#ffeab7"/>${city}
<path fill="url(#ground)" d="M0 435H1024V1536H0Z"/>
<path d="M0 480L1024 445M0 523L1024 454M0 556L1024 466" stroke="#dbecdd" stroke-width="4"/>
<path d="M0 620L1024 465" stroke="#ffba57" stroke-width="18"/>
${repeat(100, (i) => '<path stroke="' + (i % 4 ? '#88b8c6' : '#ffd391') + '" opacity=".55" stroke-width="' + (1 + (i % 6)) + '" d="M' + ((i * 237) % 1024) + ' ' + (530 + ((i * 37) % 350)) + 'h' + (10 + ((i * 7) % 87)) + '"/>')}
<g transform="translate(-95 319) skewY(-3)"><rect width="560" height="148" rx="22" fill="#112d45"/><rect width="548" height="114" rx="16" fill="#52829a"/><path stroke="#fcbb73" stroke-width="10" d="M0 103H545"/>${repeat(7, (i) => '<rect x="' + (10 + i * 72) + '" y="18" width="57" height="62" rx="5" fill="#feb66c" stroke="#1c364e" stroke-width="7"/><path d="M' + (38 + i * 72) + ' 20v60" stroke="#523e43" stroke-width="4"/>')}<rect x="514" y="24" width="29" height="64" fill="#152338"/><circle cx="529" cy="116" r="9" fill="#ff5f42"/></g>
<path fill="#0f2239" d="M0 0H1024V105L0 213Z M850 0H908V690H850Z M823 642H930V712H823Z M0 234L1024 126V144L0 248Z M625 164L876 310L1050 144V110L880 266L665 150Z"/>
<path stroke="#f6d99e" stroke-width="9" d="M72 198L449 160M571 148L824 122M850 288V640"/>
<path stroke="#13253c" stroke-width="5" fill="none" d="M0 273Q456 309 1024 188M0 220Q456 255 1024 159"/>
<g transform="translate(690 382) scale(1.14)">${girl}</g>`
const envelope = `<g transform="translate(225 1200) rotate(-19)" stroke="#132740" stroke-width="7"><rect x="-145" y="-92" width="290" height="184" fill="url(#paper)"/><path fill="#aacdd9" d="M-145 92L0 -22L145 92Z"/><path fill="#e8f7ec" d="M-145 -92L0 29L145 -92Z"/><circle cy="18" r="23" fill="#c14637"/><path fill="#ffbe72" stroke="none" d="M0 0L5 12L16 16L4 22L0 34L-4 22L-16 16L-5 12Z"/></g>`
const close = `<g transform="translate(762 1140) rotate(9)" stroke="#132035" stroke-width="6">
<path fill="url(#coat)" d="M-263 422L-210 222L-55 118L236 153L356 440Z"/>
<path fill="#f7c59a" d="M-126 -199L-175 -11L-211 45L-179 59L-161 115Q-144 173 -71 152L-66 225L78 186L79 -168Z"/>
<path fill="#db8b69" stroke="none" d="M-174 -8L-115 -43L-95 79L-101 -2L-9 10L-112 161L-68 151L-64 208L85 172L31 -153Z"/>
<path fill="#162438" d="M-195 -36Q-230 -288 -53 -305Q204 -387 226 -107L253 122L285 172L170 142L197 178L55 136L82 175L-37 136L-86 27L-61 106L-107 -92L-116 -54L-141 -119Z"/>
<path fill="none" stroke="#364862" stroke-width="12" d="M-186 -91Q-155 -225 -5 -221M-71 -187Q110 -228 155 -56M-56 -141Q29 -155 85 -44M147 -7L189 113"/>
<path fill="white" d="M-165 -9Q-145 -35 -107 -26Q-122 26 -153 19Z"/><ellipse cx="-148" cy="-4" rx="12" ry="20" fill="#43565a"/><circle cx="-145" cy="-12" r="6" stroke="none" fill="white"/>
<path fill="none" stroke-width="9" d="M-167 -11Q-143 -38 -97 -29M-165 -56L-126 -70"/>
<path fill="#843842" d="M-165 92Q-151 84 -137 96L-156 101Z"/>
<path fill="#c34837" d="M-129 183L108 139L158 207L-59 302Z"/>
<path fill="#fcbe58" d="M23 239L171 141L155 251L57 327Z"/></g>`
render(
  'platform',
  svg(
    1024,
    1536,
    defs +
      scene +
      '<rect y="820" width="460" height="720" fill="#25445a"/>' +
      repeat(
        7,
        (i) => '<path stroke="#142339" stroke-width="12" d="M-40 ' + (1010 + 110 * i) + 'l500 -176"/>',
      ) +
      envelope +
      '<rect x="442" y="820" width="620" height="720" fill="url(#sky)"/>' +
      close +
      repeat(
        220,
        (i) =>
          '<path stroke="#f6efcc" opacity=".28" stroke-width="2" d="M' +
          ((i * 157) % 1024) +
          ' ' +
          ((i * 63) % 1536) +
          'l-6 24"/>',
      ),
  ),
)
render(
  'letter',
  svg(
    1024,
    1536,
    defs +
      '<rect width="1024" height="1536" fill="url(#ground)"/><g transform="translate(-10 -2270) scale(2.3)">' +
      envelope +
      '</g><g transform="translate(-60 810) scale(1.15)">' +
      scene +
      '</g>',
  ),
)
