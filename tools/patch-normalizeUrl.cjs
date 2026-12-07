const fs = require("fs");
const path = require("path");

const file = path.join(process.cwd(), "src", "App.tsx");
if (!fs.existsSync(file)) {
  console.error("❌ Nenájdený súbor:", file);
  process.exit(1);
}

let src = fs.readFileSync(file, "utf8");

// Nájde "const normalizeUrl = ..." alebo "function normalizeUrl(...)"
const reConst = /const\s+normalizeUrl\s*=\s*\([\s\S]*?\)\s*=>\s*\{[\s\S]*?\n\s*\};/m;
const reFunc  = /function\s+normalizeUrl\s*\([\s\S]*?\)\s*\{[\s\S]*?\n\s*\}/m;

const replacement =
`const normalizeUrl = (input: string): string => {
  const raw = (input || "").trim();

  // interné URL
  if (!raw) return HOME_URL;
  if (/^nova:\\/\\//i.test(raw)) return raw;

  // Ak už je to úplná URL (http/https), nechaj tak
  if (/^https?:\\/\\//i.test(raw)) return raw;

  // Ak používateľ zadá niečo ako "example.com/path" bez schémy
  // berieme to ako doménu, ak tam NIE sú medzery a je tam bodka
  const hasSpaces = /\\s/.test(raw);
  const looksLikeDomain = !hasSpaces && /\\.[a-z]{2,}(\\/|$)/i.test(raw);

  // Ak to nie je doména/URL → považuj to za query a sprav search
  if (!looksLikeDomain) {
    const q = encodeURIComponent(raw);
    // default vyhľadávač (stabilný v embed/webview): DuckDuckGo
    return \`https://duckduckgo.com/?q=\${q}\`;
  }

  // je to doména / host bez schémy → doplň https
  return \`https://\${raw}\`;
};`;

let did = false;

if (reConst.test(src)) {
  src = src.replace(reConst, replacement);
  did = true;
} else if (reFunc.test(src)) {
  src = src.replace(reFunc, replacement);
  did = true;
}

if (!did) {
  console.error("❌ Nenašiel som normalizeUrl() v App.tsx (ani const ani function).");
  console.error("➡️ Skús: Select-String -Path .\\src\\App.tsx -Pattern \"normalizeUrl\" -Context 2,8");
  process.exit(2);
}

fs.writeFileSync(file, src, "utf8");
console.log("✅ Hotovo: normalizeUrl() prepísané na browser-grade režim (URL vs SEARCH).");
