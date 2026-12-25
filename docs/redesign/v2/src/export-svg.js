// Writes standalone SVGs of every icon and vehicle. Run: node docs/redesign/v2/src/export-svg.js
const fs=require('fs'),p=require('path');const {V,P,LOGO}=require('./veh');const {I}=require('./icons');const d=p.join(__dirname,'..');
for(const [n,b] of Object.entries(I))fs.writeFileSync(`${d}/icons/${n}.svg`,`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linejoin="miter">${b}</svg>\n`);
for(const k in V)for(const [v,s] of [['a','color'],['c','on-sky'],['g','glyph']])fs.writeFileSync(`${d}/vehicles/${k}-${s}.svg`,`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 88.4" fill="none">${V[k](P[v])}</svg>\n`);
fs.writeFileSync(`${d}/vehicles/logo.svg`,`<svg xmlns="http://www.w3.org/2000/svg" viewBox="97 113 318 284"><path fill="#66BDEA" d="${LOGO}"/></svg>\n`);
