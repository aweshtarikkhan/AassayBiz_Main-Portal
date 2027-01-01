// Usage: node verify-public-build.mjs dist
import assert from "node:assert/strict";
import {readFileSync, existsSync} from "node:fs";
import {join} from "node:path";
const folder = process.argv[2] || "dist";
const read = name => readFileSync(join(folder,name),"utf8");
const urls = [...read("sitemap.xml").matchAll(/<loc>([^<]+)<\/loc>/g)].map(match=>match[1]);
const {resources}=await import("./src/lib/resources.ts");
assert.equal(new Set(urls).size,8+resources.length);
assert.equal(urls.length,new Set(urls).size);
for(const [path] of resources)assert(urls.includes("https://aassaybiz.com"+path));
const targets=new Set(urls.map(url=>new URL(url).pathname));
const graph=new Map();
const titles=new Set();
for (const url of urls) {
  const path = new URL(url).pathname;
  const html = read("search-"+(path.slice(1).replaceAll("/","-")||"home")+".html");
  const title=html.match(/<title>([^<]+)<\/title>/)?.[1];
  assert(title&&!titles.has(title),path);
  titles.add(title);
  assert.equal(html.match(/<h1[ >]/g)?.length,1,path);
  graph.set(path,[...html.matchAll(/href="(\/[^"#?]*)/g)].map(m=>m[1]).filter(p=>targets.has(p)));
  assert.equal(html.match(/rel="canonical"/g)?.length,1);
  assert(html.includes('rel="canonical" href="'+url+'"'));
  const schema = JSON.parse(html.match(/type="application\/ld\+json">([^<]+)<\/script>/)[1]);
  assert.equal(schema["@graph"][2].url,url);
  assert(!html.includes('content="noindex'));
  assert(!html.includes("/src/assets/"));
  for (const [,asset] of html.matchAll(/(?:href|src)="\/(assets\/[^"?]+)"/g)) {
    assert(existsSync(join(folder,asset)),asset);
  }
  if (["/contact","/partner","/book-demo"].includes(path)) {
    assert(html.includes("data-prerendered") && html.includes("<h1"));
    assert(html.includes('<form inert="" data-marketing=""'));
  } else {
    assert(html.includes("data-prerendered") && html.includes("<h1"));
    assert(!html.includes("<form"));
  }
  if (path==="/") {
    assert(html.includes('href="/resources"'),"Missing footer link to Resources & Free Tools");
    const title=html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)[1].replace(/<[^>]*>/g,"").replace(/\s+/g,"");
    assert.equal(title,"Everythingyouneed.Onesmartplatform.");
    const logos=[...html.matchAll(/<img src="([^"]+)"[^>]*alt="Aassay Biz"/g)].map(m=>m[1]);
    assert.equal(logos.length,3);
    assert.equal(new Set(logos).size,1);
    assert.match(logos[0],/^\/assets\/public-brand-.*\.webp$/);
    assert(!/assets\/(pdf-vendor|jspdf|excel-vendor|AIChatWidget|PlatformAdminPage)/i.test(html));
  }
}
const reachable=new Set(["/"]);
for(const route of reachable) for(const target of graph.get(route))reachable.add(target);
for(const target of targets)assert(reachable.has(target),"Unlinked public page "+target);
assert(read("app-noindex.html").includes('content="noindex,nofollow"'));
console.log(urls.length+" SEO pages verified, original hero copy and shared logo preserved.");
