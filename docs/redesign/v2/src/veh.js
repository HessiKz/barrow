// Vehicle family built from the logo: slab (60deg, oblique cut), open ring, notch, load.
const LOGO='M119 115 229.6 313.2A71 70.5 0 1 0 242 228.5L211 190.5A120.6 119.5 0 1 1 321.4 394.4 29.2 29.2 0 1 0 263.6 395 121 121 0 0 1 188 340.5L98 180Z';
const P={a:{s:'#5DB6E8',d:'#0E6BA8',w:'#0B3A5E',l:'#F6D0AC',t:'#E8883A'},c:{s:'#fff',d:'#BFE3F7',w:'#0B3A5E',l:'#F9D9BB',t:'#E8883A'},g:{s:'currentColor',d:'currentColor',w:'currentColor',l:'currentColor',t:'none',g:1}};
const f=n=>+n.toFixed(2);
function ring(cx,cy,r,w,c,gap=26,at=225){const a=(at+gap/2)*Math.PI/180,b=(at-gap/2)*Math.PI/180;
 const p=(t)=>`${f(cx+r*Math.cos(t))} ${f(cy+r*Math.sin(t))}`;return `<path class="veh-wheel" d="M${p(a)}A${r} ${r} 0 1 1 ${p(b)}" fill="none" stroke="${c}" stroke-width="${w}"/>`}
const box=(x,y,w,h,p,up)=>`<g class="veh-load"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="${p.l}"${p.g?' opacity=".5"':''}/>${p.g?'':up?`<path d="M${f(x+w*.38)} ${y}h${f(w*.24)}v${f(h*.5)}h${f(-w*.24)}z" fill="${p.t}"/>`:`<path d="M${f(x+w*.46)} ${y}h${f(w*.24)}l${f(-h*.29)} ${f(h*.5)}h${f(-w*.24)}z" fill="${p.t}"/>`}</g>`;
const walkLeg=(cls,hx,hy,hipA,footA,p)=>`<g transform="translate(${hx} ${hy})"><g class="${cls}" transform="rotate(${hipA})"><path d="M-5.2 0A5.2 5.2 0 0 1 5.2 0L4.8 19A4.8 4.8 0 0 1-4.8 19Z" fill="${p.s}"/><g transform="translate(0 19)"><g class="${cls.replace('leg','shin')}"><path d="M-4.8 0A4.8 4.8 0 0 1 4.8 0L4.2 15.5A4.2 4.2 0 0 1-4.2 15.5Z" fill="${p.s}"/><g transform="translate(0 15.5)"><g class="${cls.replace('leg','foot')}" transform="rotate(${footA})"><path d="M-4.2 0A4.2 4.2 0 0 1 4.2 0V4.2H-8.6V1.6L-4.2-.6Z" fill="${p.s}"/></g></g></g></g></g></g>`;
const V={
 hand_cart:p=>`<g transform="translate(17.500 -1.7) scale(1.03)"><g transform="rotate(-30 58 71)">
  ${box(53.5,11,37,35.5,p,1)}<path d="M50 49.5H94.5L90 57.5H50z" fill="${p.d}"/>
  <path d="M50.2 -6V71H41.6V6z" fill="${p.s}"/></g>
  ${ring(58,71,12.1,8.6,p.w,26,300)}</g>`,
 gari:p=>`${box(47,12,31,30.5,p)}${box(81,23,23,19.5,p)}
  <path d="M8.5 18.5 13 5 32 38.6Q35 44 41 44H114L109.8 58.5H107.4A19 19 0 0 0 72.6 58.5H65.4A19 19 0 0 0 30.6 58.5L29.2 58.5Q26.5 50.5 22 42.6Z" fill="${p.s}"/>
  ${ring(48,71.6,11.7,9,p.w)}${ring(90,71.6,11.7,9,p.w)}`,
 dolly:p=>`${box(87.5,10,28.5,27,p)}
  ${ring(25,67,17.2,7.6,p.w)}${ring(97,67,17.2,7.6,p.w,26,315)}
  <path d="M25 67 47.4 28.2H34.5M43 35.8H79M43 35.8 61 67 79 35.8 97 67H61" fill="none" stroke="${p.s}" stroke-width="7.6" stroke-linejoin="round"/>
  <path d="M66 24.5H87L83.6 32H69.4z" fill="${p.d}"/>`,
 walk:p=>`<g transform="translate(-3 0)"><g class="veh-walk-body"><g transform="translate(72 46)"><g class="veh-walk-parcel"><g transform="translate(-72 -46)"><path class="veh-arm-b" d="M60 35 67.5 49.5 75 50 74.5 54.6 66 54.4 57.5 41Z" fill="${p.d}"${p.g?' opacity="0"':''}/><g transform="rotate(-6 80 40)">${box(69.5,23,26,32,p)}</g></g></g></g>
  ${walkLeg('veh-leg-b',65.65,53.9,-30,30,p)}${walkLeg('veh-leg-a',62.15,53.9,30,-30,p)}
  <circle cx="54.5" cy="14.6" r="10" fill="${p.w}"/>
  <path d="M50.5 28.5H65.5L71.5 54 69.2 58H58.3L56.3 54.4Z" fill="${p.s}"/>
  <g transform="translate(57 33.5)"><g class="veh-arm-a" transform="rotate(30)"><path d="M-4.9 0A4.9 4.9 0 0 1 4.9 0L4.4 23.2L-4.4 28.3Z" fill="${p.d}"${p.g?' opacity="0"':''}/></g></g></g></g>`,
};
const NAMES={walk:'پیاده',dolly:'دوچرخه',hand_cart:'چرخ‌دستی',gari:'گاری'};
const svg=(k,p,s,st='')=>`<svg viewBox="0 0 120 96" width="${s*1.25}" height="${s}" style="${st}">${V[k](P[p])}</svg>`;
module.exports={LOGO,V,P,svg,ring,NAMES};
