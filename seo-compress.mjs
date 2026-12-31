import { readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, join } from "node:path";
import { brotliCompressSync, brotliDecompressSync, constants } from "node:zlib";

const source = resolve(process.argv[2] || "dist", "assets");
const dest = resolve(process.argv[3] || "node_modules/.cache/aassay-br", "assets");
if (source.toLowerCase() === dest.toLowerCase()) throw Error("Use a separate cache directory");
mkdirSync(dest, { recursive: true });
let count = 0;
for (const name of readdirSync(source)) {
  if (!/-[A-Za-z0-9_-]{8}\.(js|css)$/.test(name)) continue;
  const input = readFileSync(join(source, name));
  if (input.length < 1024) continue;
  const compressed = brotliCompressSync(input, { params: {
    [constants.BROTLI_PARAM_QUALITY]: 10,
    [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_TEXT
  }});
  if (!brotliDecompressSync(compressed).equals(input)) throw Error(name);
  if (compressed.length < input.length) {
    writeFileSync(join(dest, name), compressed);
    count++;
  }
}
console.log(count, "verified compressed files");
