// Een import kan ook na een puntkomma op dezelfde regel beginnen.
// Pakketten (zonder ./ of ../) vallen erbuiten: de app laadt alleen eigen modules.
const STATIC_FROM = /(?:^|;)\s*(?:import|export)\b[^;]*?\bfrom\s*(['"])(\.\.?\/[^'"]+)\1/gm;
const BARE = /(?:^|;)\s*import\s*(['"])(\.\.?\/[^'"]+)\1/gm;
const DYNAMIC = /\bimport\s*\(\s*(['"])(\.\.?\/[^'"]+)\1\s*\)/g;

export function relativeImports(text) {
  return [STATIC_FROM, BARE, DYNAMIC].flatMap((re) => [...text.matchAll(re)].map((m) => m[2]));
}
