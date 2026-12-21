// Copia o PDF.js (pacote pdfjs-dist, versão fixa no package.json) para web/vendor/pdfjs/.
// Assim o app funciona sem internet e sem CDN. Rode depois de atualizar o pdfjs-dist:  npm run pdfjs
// Usa a versão "legacy", que funciona também nos WebViews de Androids mais antigos.
import { cpSync, rmSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const origem = join(raiz, "node_modules", "pdfjs-dist");
const destino = join(raiz, "web", "vendor", "pdfjs");
const versao = JSON.parse(readFileSync(join(origem, "package.json"), "utf8")).version;

rmSync(destino, { recursive: true, force: true });
mkdirSync(destino, { recursive: true });
cpSync(join(origem, "legacy", "build", "pdf.min.mjs"), join(destino, "pdf.min.mjs"));
cpSync(join(origem, "legacy", "build", "pdf.worker.min.mjs"), join(destino, "pdf.worker.min.mjs"));
for (const pasta of ["cmaps", "standard_fonts", "wasm", "iccs"]) cpSync(join(origem, pasta), join(destino, pasta), { recursive: true });
cpSync(join(origem, "LICENSE"), join(destino, "LICENSE"));
writeFileSync(join(destino, "VERSAO.txt"), `pdfjs-dist ${versao} (legacy). Copiado por scripts/copiar-pdfjs.mjs. Não edite estes arquivos.\n`);
console.log(`PDF.js ${versao} copiado para web/vendor/pdfjs/`);
