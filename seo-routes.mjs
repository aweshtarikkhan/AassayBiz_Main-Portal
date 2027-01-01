// Run with Node 22.18+ after adding routes, then review both generated files.
import {readFileSync,writeFileSync} from "node:fs";
const read=f=>readFileSync(f,"utf8");
const paths=[...read("src/lib/public-search.ts").matchAll(/^\s*\["(\/[^"]*)",\s*\[/gm)].map(m=>m[1]);
const {resources}=await import("./src/lib/resources.ts");
const resourcePaths=resources.map(([url])=>url);
if(resourcePaths.some(p=>!/^\/[a-z0-9-]+(?:\/[a-z0-9-]+)?$/.test(p))) throw Error("Invalid resource URL");
paths.push(...resourcePaths);
const app=[...read("src/App.tsx").matchAll(/\bpath="(\/[^"]*)"/g)].map(m=>m[1]);
if(resourcePaths.some(p=>app.includes(p))) throw Error("Existing route conflict");
app.push(...resourcePaths);
if(!paths.includes("/")||new Set(paths).size!==paths.length||paths.some(url=>!app.includes(url))||app.length<100) throw Error("Check route list before generating");
const xml='<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+paths.map(p=>'  <url><loc>https://aassaybiz.com'+p+'</loc></url>').join("\n")+"\n</urlset>\n";
const file="aassay-public-seo.conf";
const rules=read(file).replaceAll("\r\n","\n").split("# Generated routes")[0].trimEnd();
const lines=[rules,"# Generated routes"];
for(const p of paths.slice(1))lines.push("rewrite ^"+p+"/$ https://aassaybiz.com"+p+" permanent;");
lines.push("if ($host = www.aassaybiz.com) {","    rewrite ^(/(?:"+paths.slice(1).map(p=>p.slice(1)).join("|")+")?)$ https://aassaybiz.com$1 permanent;","}");
for(const p of paths){
 const html="search-"+(p.slice(1).replaceAll("/","-")||"home")+".html";
 lines.push("rewrite ^"+p+"$ /"+html+" last;","location = /"+html+" {","    internal;","    root /var/www/aassaybiz/dist;","    expires -1;","    include /etc/nginx/conf.d/security_headers.conf;",'    add_header Link "<https://api.aassaybiz.com>; rel=preconnect; crossorigin";',"}");
}
const other=[...new Set(app.filter(p=>!paths.includes(p)).map(decodeURIComponent))];
if(other.some(p=>!/^\/[a-zA-Z0-9_ :/-]+$/.test(p)))throw Error("Review new route patterns");
lines.push("location = /app-noindex.html { internal; root /var/www/aassaybiz/dist; expires -1; }");
const fallback=["# Include INSIDE the existing frontend location / in place of its SPA try_files.",
"# Keep more specific API, assets, proxy and authentication locations intact."];
// Already canonical URLs are handled by the public server-level rewrites.
for (const p of paths.slice(1)) fallback.push("rewrite (?i)^"+p+"/?$ https://aassaybiz.com"+p+" permanent;");
for(const p of other){
 const route=p.replaceAll(" ","[\\x20]").replace(/:\w+/g,"[^/]+");
 const publicFeature=["/hr","/hrms","/crm","/marketing","/promotion","/brochure","/pamphlet","/launch-posts"].includes(p);
 fallback.push("rewrite (?i)^"+route+"/?$ /"+(publicFeature?"index":"app-noindex")+".html last;");
}
fallback.push("try_files $uri =404;");
for(const [name,value] of [[file,lines.join("\n")+"\n"],["aassay-spa-fallback.conf",fallback.join("\n")+"\n"],["public/sitemap.xml",xml]]){
 if(process.argv.includes("--check")){
 if(read(name).replaceAll("\r\n","\n")!==value)throw Error("Regenerate "+name);
 }else writeFileSync(name,value);
}
console.log(paths.length,"public pages and",other.length,"existing route patterns");
