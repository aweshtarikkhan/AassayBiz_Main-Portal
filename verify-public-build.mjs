// Usage: node verify-public-build.mjs dist
import assert from "node:assert/strict";
import {readFileSync, existsSync} from "node:fs";
import {join} from "node:path";
const folder = process.argv[2] || "dist";
const read = name => readFileSync(join(folder,name),"utf8");
const urls = [...read("sitemap.xml").matchAll(/<loc>([^<]+)<\/loc>/g)].map(match=>match[1]);
assert.equal(new Set(urls).size,8);
for (const url of urls) {
  const path = new URL(url).pathname;
  const html = read("search-"+(path.slice(1)||"home")+".html");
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
    const title=html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)[1].replace(/<[^>]*>/g,"").replace(/\s+/g,"");
    assert.equal(title,"Everythingyouneed.Onesmartplatform.");
    const logos=[...html.matchAll(/<img src="([^"]+)"[^>]*alt="Aassay Biz"/g)].map(m=>m[1]);
    assert.equal(logos.length,3);
    assert.equal(new Set(logos).size,1);
    assert.match(logos[0],/^\/assets\/public-brand-.*\.webp$/);
    assert(!/assets\/(pdf-vendor|jspdf|excel-vendor|AIChatWidget|PlatformAdminPage)/i.test(html));
  }
}
assert(read("app-noindex.html").includes('content="noindex,nofollow"'));
console.log("8 SEO pages verified, original hero copy and shared logo preserved.");
