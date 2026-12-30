// Makes mapdata.js. First: npm install --no-save us-atlas@3.0.1 all-the-cities@3.1.0 @geo-maps/earth-lakes-1km@0.6.0 topojson-client topojson-simplify
const fs=require('fs'),T=require('topojson-client'),S=require('topojson-simplify');
const g=JSON.parse(fs.readFileSync('node_modules/@geo-maps/earth-lakes-1km/map.geo.json'));
// Drops points that lie within about 900 m of a straight line, which removes the grid's stair steps.
const thin=(r)=>{const far=(a,b)=>{let m=0,k=0;const [x,y]=r[a],[u,v]=r[b],L=Math.hypot(u-x,v-y);for(let i=a+1;i<b;i++){const d=L?Math.abs((u-x)*(y-r[i][1])-(x-r[i][0])*(v-y))/L:Math.hypot(r[i][0]-x,r[i][1]-y);if(d>m){m=d;k=i}}return m>.009?[...far(a,k),...far(k,b).slice(1)]:[r[a],r[b]]};return far(0,r.length-1)};
const lakes=[];for(const p of (g.geometries||[g])[0].coordinates||g.coordinates){const r=p[0],xs=r.map(c=>c[0]),ys=r.map(c=>c[1]);const a=[Math.min(...xs),Math.max(...xs),Math.min(...ys),Math.max(...ys)];
 if(a[1]>-85&&a[0]<-75&&a[3]>41&&a[2]<46&&(a[1]-a[0])*(a[3]-a[2])>.02)lakes.push(thin(r).map(c=>c.map(v=>+v.toFixed(3))).flat())}
let u=JSON.parse(fs.readFileSync('node_modules/us-atlas/states-10m.json'));u=S.presimplify(u);u=S.simplify(u,.012);u=S.filter(u,S.filterWeight(u,.05));
const skip=new Set(['02','15','60','66','69','72','78']);
const geo=T.feature(u,{type:'GeometryCollection',geometries:u.objects.states.geometries.filter(x=>!skip.has(x.id))});
const states=[];for(const f of geo.features)for(const p of f.geometry.type==='Polygon'?[f.geometry.coordinates]:f.geometry.coordinates)if(p[0].length>4)states.push(p[0].map(c=>c.map(v=>+v.toFixed(2))).flat());
const C=require('all-the-cities');const places={};
for(const c of C.sort((a,b)=>b.population-a.population)){const ca=c.country==='CA'&&c.adminCode==='08'&&c.population>1500,us=c.country==='US'&&!['AK','HI'].includes(c.adminCode)&&(c.population>60000||['Merrillville','Hampton','Chickasaw','Port Charlotte'].includes(c.name));
 if(!ca&&!us)continue;const k=(c.name.replace(/^Saint /,'St. ')+(us?', '+c.adminCode:'')).toLowerCase();places[k]??=c.loc.coordinates.map(v=>+v.toFixed(3))}
fs.writeFileSync('mapdata.js',`/* Lakes: OpenStreetMap contributors, through @geo-maps. States: US Census, through us-atlas. City positions: GeoNames. Numbers are longitude, latitude pairs. */
globalThis.MAPDATA = {
lakes: ${JSON.stringify(lakes)},
states: ${JSON.stringify(states)},
places: ${JSON.stringify(places)}
};
`);console.log(lakes.length,states.length,Object.keys(places).length,fs.statSync('mapdata.js').size,places['st. catharines'],places['hampton, ga'])
