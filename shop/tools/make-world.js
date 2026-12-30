// Makes data/world.json. Run in a folder with: npm i --no-save world-atlas@2.0.2 topojson-client topojson-simplify all-the-cities@3.1.0
// Usage: node make-world.js <old mapdata.js> <output>
const fs=require('fs'),T=require('topojson-client'),S=require('topojson-simplify'),C=require('all-the-cities');
require(require('path').resolve(process.argv[2]));const M=globalThis.MAPDATA;
let w=JSON.parse(fs.readFileSync('node_modules/world-atlas/countries-50m.json'));w=S.presimplify(w);w=S.simplify(w,.003);
const r2=(c)=>c.map(p=>p.map(v=>+v.toFixed(2))).flat();
const geo=T.feature(w,w.objects.countries),land=[];
for(const f of geo.features){const g=f.geometry;if(!g)continue;for(const p of g.type==='Polygon'?[g.coordinates]:g.coordinates)for(const r of p)if(r.length>4)land.push(r2(r));}
const P={'01':'AB','02':'BC','03':'MB','04':'NB','05':'NL','07':'NS','08':'ON','09':'PE','10':'QC','11':'SK','12':'YT','13':'NT','14':'NU'};
const extra=new Set(['Merrillville','Hampton','Chickasaw','Port Charlotte']);
const cities=C.filter(c=>c.population>=100000||c.country==='CA'&&c.population>=(c.adminCode==='08'?1500:15000)||c.country==='US'&&(c.population>=25000||extra.has(c.name)&&c.population>3000)).sort((a,b)=>b.population-a.population)
 .map(c=>[c.name.replace(/^Saint /,'St. '),c.country==='CA'?P[c.adminCode]||'':c.country==='US'?c.adminCode:'',c.country,+c.loc.coordinates[0].toFixed(3),+c.loc.coordinates[1].toFixed(3),Math.round(c.population/1000)]);
cities.push(['Stoney Creek','ON','CA',-79.765,43.217,70],['Ancaster','ON','CA',-79.987,43.218,40],['Dundas','ON','CA',-79.953,43.266,24]);
const out=`{"credit":"World: Natural Earth. Lakes: OpenStreetMap contributors. States: US Census. Cities: GeoNames.",\n"land":${JSON.stringify(land)},\n"lakes":${JSON.stringify(M.lakes)},\n"states":${JSON.stringify(M.states)},\n"cities":[\n${cities.map(c=>JSON.stringify(c)).join(',\n')}\n]}`;
fs.writeFileSync(process.argv[3],out);console.log(land.length,land.reduce((s,r)=>s+r.length/2,0),cities.length,out.length);
