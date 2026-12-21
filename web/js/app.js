// Leitor de PDF da ZinidTech: abre PDFs do aparelho e mostra com o PDF.js (que vai junto com o app, sem internet).
import * as pdfjs from "../vendor/pdfjs/pdf.min.mjs";
import {
  buscarNaPagina, interpretarPagina, formatarTamanho, nomeExibicao, limitarZoom,
  escalaParaLargura, limitarRecentes, linkSeguro, parecePdf,
} from "./util.mjs";

const ZT = window.ZT;
const $ = (id) => document.getElementById(id);
const BASE_PDFJS = new URL("../vendor/pdfjs/", import.meta.url).href;
pdfjs.GlobalWorkerOptions.workerSrc = BASE_PDFJS + "pdf.worker.min.mjs";

const CHAVE_RECENTES = "leitorpdf.recentes";
const CHAVE_OPCOES = "leitorpdf.opcoes";
const MAX_GUARDAR = 100 * 1024 * 1024; // PDFs maiores que isso não ficam guardados (só na lista)
const MAX_PIXELS = 12_000_000;          // limite de pixels de cada página desenhada (memória do celular)
const PAGINAS_DESENHADAS = 8;           // quantas páginas ficam desenhadas ao mesmo tempo

// ---------- Ícones (traço 2 px, mesmo estilo do padrão) ----------
const DESENHOS = {
  arquivo: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M12 12v6M9 15h6"/>',
  pdf: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>',
  grade: '<rect x="4" y="4" width="6" height="7" rx="1.5"/><rect x="14" y="4" width="6" height="7" rx="1.5"/><rect x="4" y="14" width="6" height="7" rx="1.5"/><rect x="14" y="14" width="6" height="7" rx="1.5"/>',
  sumario: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>',
  pular: '<path d="M4 12h12M12 7l5 5-5 5M20 5v14"/>',
  largura: '<path d="M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4"/>',
  lua: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
  zoomMais: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5M8 11h6M11 8v6"/>',
  zoomMenos: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5M8 11h6"/>',
  cima: '<path d="M6 15l6-6 6 6"/>',
  baixo: '<path d="M6 9l6 6 6-6"/>',
};
function icone(nome) {
  return DESENHOS[nome] ? `<svg viewBox="0 0 24 24" aria-hidden="true">${DESENHOS[nome]}</svg>` : ZT.icone(nome);
}
const ICONES_FIXOS = {
  "abrir-opcoes": "opcoes", abrir: "mais", voltar: "voltar", "abrir-busca": "busca", "abrir-menu": "opcoes",
  "icone-busca": "busca", "busca-anterior": "cima", "busca-proxima": "baixo", "fechar-busca": "fechar",
  "zoom-menos": "zoomMenos", "zoom-mais": "zoomMais", "dialogo-fechar": "fechar",
};
for (const [id, nome] of Object.entries(ICONES_FIXOS)) $(id).innerHTML = icone(nome);
$("abrir").innerHTML = icone("arquivo");
document.querySelectorAll("[data-fechar]").forEach((b) => (b.innerHTML = icone("fechar")));
document.querySelectorAll("[data-icone]").forEach((s) => (s.innerHTML = icone(s.dataset.icone)));

// ---------- Opções ----------
const opcoes = Object.assign({ guardar: true, noturno: false }, ZT.carregar(CHAVE_OPCOES, {}));
function salvarOpcoes() { ZT.salvar(CHAVE_OPCOES, opcoes); }

// ---------- Pilha de telas (o botão voltar do Android e do navegador fecha a de cima) ----------
const pilha = [];
function empilhar(nome, fechar) {
  pilha.push({ nome, fechar });
  history.pushState({ leitorPdf: pilha.length }, "");
}
function voltar() {
  if (pilha.length) history.back();
}
window.addEventListener("popstate", () => {
  const topo = pilha.pop();
  if (topo) topo.fechar();
});
function abrirFolha(id, { substituir = false } = {}) {
  const fechar = () => { $(id).hidden = true; aoFecharFolha(id); };
  const topo = pilha[pilha.length - 1];
  if (substituir && topo && topo.nome.startsWith("folha-")) {
    // Troca a folha de cima por outra usando o mesmo passo do histórico (o voltar continua certo).
    topo.fechar();
    pilha[pilha.length - 1] = { nome: id, fechar };
    $(id).hidden = false;
    return;
  }
  $(id).hidden = false;
  empilhar(id, fechar);
}
document.querySelectorAll("[data-fechar]").forEach((b) => b.addEventListener("click", voltar));
function aoFecharFolha(id) {
  if (id === "folha-miniaturas") pararMiniaturas();
}

// ---------- Guardar cópias (IndexedDB) ----------
let banco = null;
function abrirBanco() {
  if (banco) return banco;
  banco = new Promise((resolve, reject) => {
    const pedido = indexedDB.open("leitor-pdf", 1);
    pedido.onupgradeneeded = () => pedido.result.createObjectStore("arquivos");
    pedido.onsuccess = () => resolve(pedido.result);
    pedido.onerror = () => reject(pedido.error);
  });
  return banco;
}
async function operar(modo, fazer) {
  const db = await abrirBanco();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("arquivos", modo);
    const pedido = fazer(tx.objectStore("arquivos"));
    tx.oncomplete = () => resolve(pedido && pedido.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}
const guardarArquivo = (id, bytes) => operar("readwrite", (s) => s.put(bytes, id));
const lerArquivo = (id) => operar("readonly", (s) => s.get(id));
const apagarArquivo = (id) => operar("readwrite", (s) => s.delete(id));
const apagarTodos = () => operar("readwrite", (s) => s.clear());

async function idDoArquivo(bytes) {
  try {
    const hash = await crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(hash).slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
  } catch (e) {
    // Sem WebCrypto (página aberta fora de https): usa tamanho + começo e fim do arquivo.
    let h = bytes.length;
    for (let i = 0; i < Math.min(4096, bytes.length); i++) h = (h * 31 + bytes[i] + bytes[bytes.length - 1 - i]) >>> 0;
    return "s" + bytes.length.toString(36) + h.toString(36);
  }
}

// ---------- Recentes ----------
let recentes = ZT.carregar(CHAVE_RECENTES, []);
if (!Array.isArray(recentes)) recentes = [];

function salvarRecentes() {
  const { manter, apagar } = limitarRecentes(recentes);
  recentes = manter;
  apagar.forEach((id) => apagarArquivo(id).catch(() => {}));
  ZT.salvar(CHAVE_RECENTES, recentes);
}

function mostrarRecentes() {
  const lista = $("recentes");
  lista.textContent = "";
  $("vazio").hidden = recentes.length > 0;
  $("rotulo-recentes").hidden = recentes.length === 0;
  $("abrir").hidden = recentes.length === 0;
  for (const r of recentes) {
    const li = document.createElement("li");
    li.className = "recente";
    const pct = r.paginas > 1 ? Math.round(((Math.min(r.ultimaPagina || 1, r.paginas) - 1) / (r.paginas - 1)) * 100) : 0;
    const detalhe = [r.paginas ? `pág. ${r.ultimaPagina || 1} de ${r.paginas}` : "", formatarTamanho(r.tamanho), ZT.dataCurta(r.abertoEm)]
      .filter(Boolean).join(" · ");
    li.innerHTML = `
      <button class="recente-abrir" type="button">
        <span class="recente-capa">${r.capa && /^data:image\/(jpeg|png);base64,/.test(r.capa) ? `<img alt="" src="${r.capa}">` : icone("pdf")}</span>
        <span class="recente-textos">
          <span class="recente-nome">${ZT.escapar(nomeExibicao(r.nome))}</span>
          <span class="recente-detalhe">${ZT.escapar(detalhe)}</span>
          <span class="recente-progresso"><span></span></span>
        </span>
      </button>
      <button class="zt-icone-botao recente-tirar" type="button" aria-label="Tirar ${ZT.escapar(nomeExibicao(r.nome))} da lista">${icone("fechar")}</button>`;
    li.querySelector(".recente-progresso span").style.width = pct + "%";
    li.querySelector(".recente-abrir").addEventListener("click", () => abrirRecente(r.id));
    li.querySelector(".recente-tirar").addEventListener("click", () => tirarRecente(r.id));
    lista.appendChild(li);
  }
}

function tirarRecente(id) {
  const i = recentes.findIndex((r) => r.id === id);
  if (i < 0) return;
  const [tirado] = recentes.splice(i, 1);
  ZT.salvar(CHAVE_RECENTES, recentes);
  mostrarRecentes();
  let desfeito = false;
  ZT.aviso("Tirado da lista.", "Desfazer", () => {
    desfeito = true;
    recentes.splice(i, 0, tirado);
    salvarRecentes();
    mostrarRecentes();
  });
  // A cópia guardada só é apagada quando o aviso some sem Desfazer.
  setTimeout(() => { if (!desfeito && tirado.guardado) apagarArquivo(id).catch(() => {}); }, 5200);
}

async function abrirRecente(id) {
  const r = recentes.find((x) => x.id === id);
  if (!r) return;
  if (!r.guardado) {
    ZT.aviso("A cópia desse PDF não ficou guardada. Abra o arquivo de novo.", "Abrir", escolherArquivo);
    return;
  }
  let bytes = null;
  try { bytes = await lerArquivo(id); } catch (e) { bytes = null; }
  if (!bytes) {
    r.guardado = false;
    salvarRecentes();
    mostrarRecentes();
    ZT.aviso("Não achei a cópia guardada. Abra o arquivo de novo.", "Abrir", escolherArquivo);
    return;
  }
  abrirBytes(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), r.nome, { id, jaGuardado: true });
}

// ---------- Abrir arquivos ----------
function escolherArquivo() {
  const entrada = $("entrada-arquivo");
  entrada.value = "";
  entrada.click();
}
$("entrada-arquivo").addEventListener("change", (e) => {
  const arquivo = e.target.files && e.target.files[0];
  if (arquivo) abrirArquivo(arquivo);
});
$("abrir").addEventListener("click", escolherArquivo);
$("abrir-vazio").addEventListener("click", escolherArquivo);

async function abrirArquivo(arquivo) {
  try {
    const bytes = new Uint8Array(await arquivo.arrayBuffer());
    await abrirBytes(bytes, arquivo.name);
  } catch (e) {
    ZT.aviso("Não consegui ler esse arquivo.");
  }
}

// Arrastar e soltar (computador)
let arrastando = 0;
document.addEventListener("dragenter", (e) => {
  if (!e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes("Files")) return;
  e.preventDefault();
  arrastando++;
  $("soltar").hidden = false;
});
document.addEventListener("dragover", (e) => { e.preventDefault(); });
document.addEventListener("dragleave", () => {
  arrastando = Math.max(0, arrastando - 1);
  if (!arrastando) $("soltar").hidden = true;
});
document.addEventListener("drop", (e) => {
  e.preventDefault();
  arrastando = 0;
  $("soltar").hidden = true;
  const arquivo = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
  if (arquivo) abrirArquivo(arquivo);
});

// ---------- Documento aberto ----------
let doc = null;          // PDFDocumentProxy
let docAtual = null;     // { id, nome, tamanho }
let tarefaAbrir = null;  // PDFDocumentLoadingTask
let paginas = [];        // [{ div, largura, altura, desenhada, escalaDesenhada, tarefa, canvas, texto, camadaTexto }]
let zoom = 1;
let escalaBase = 1;
let paginaAtual = 1;
let geracao = 0;         // muda a cada documento aberto, para descartar trabalho antigo

function carregando(texto) {
  $("carregando").hidden = !texto;
  if (texto) $("carregando-texto").textContent = texto;
}

async function abrirBytes(bytes, nome, { id = null, jaGuardado = false } = {}) {
  if (!parecePdf(bytes)) {
    ZT.aviso("Esse arquivo não é um PDF.");
    return;
  }
  if (!$("leitor").hidden) await fecharDocumento(true);
  const minhaGeracao = ++geracao;
  mostrarLeitor(nomeExibicao(nome));
  carregando("Abrindo…");
  const tamanho = bytes.length;
  id = id || (await idDoArquivo(bytes));

  let guardado = jaGuardado;
  if (!jaGuardado && opcoes.guardar && tamanho <= MAX_GUARDAR) {
    try { await guardarArquivo(id, bytes); guardado = true; } catch (e) { guardado = false; }
  }

  // O PDF.js leva os bytes para o worker; manda uma cópia.
  tarefaAbrir = pdfjs.getDocument({
    data: bytes.slice(),
    cMapUrl: BASE_PDFJS + "cmaps/",
    cMapPacked: true,
    standardFontDataUrl: BASE_PDFJS + "standard_fonts/",
    wasmUrl: BASE_PDFJS + "wasm/",
    iccUrl: BASE_PDFJS + "iccs/",
    isEvalSupported: false,
    enableXfa: false,
    enableHWA: false,
  });
  bytes = null;
  tarefaAbrir.onPassword = (responder, motivo) => {
    carregando(null);
    const errada = motivo === pdfjs.PasswordResponses.INCORRECT_PASSWORD;
    pedir({
      titulo: "PDF com senha",
      texto: "Esse documento é protegido. Digite a senha para abrir. Ela não fica guardada.",
      tipo: "password",
      rotulo: "Senha do PDF",
      erro: errada ? "Senha errada. Tente de novo." : "",
      ok: "Abrir",
    }).then((senha) => {
      if (senha === null) {
        fecharLeitor();
        return;
      }
      carregando("Abrindo…");
      responder(senha);
    });
  };

  try {
    const aberto = await tarefaAbrir.promise;
    if (minhaGeracao !== geracao) { aberto.destroy(); return; }
    doc = aberto;
  } catch (e) {
    if (minhaGeracao !== geracao) return;
    carregando(null);
    if (e && e.name === "PasswordException") return;
    fecharLeitor();
    const corrompido = e && (e.name === "InvalidPDFException" || /Invalid PDF/i.test(e.message || ""));
    ZT.aviso(corrompido ? "Esse PDF não abriu: o arquivo parece estar corrompido." : "Não consegui abrir esse PDF.");
    return;
  }

  docAtual = { id, nome, tamanho };
  const anterior = recentes.find((r) => r.id === id);
  const registro = Object.assign({}, anterior || {}, {
    id, nome: nome || (anterior && anterior.nome) || "documento.pdf", tamanho, paginas: doc.numPages,
    abertoEm: Date.now(), guardado: guardado || !!(anterior && anterior.guardado && jaGuardado),
  });
  recentes = [registro, ...recentes.filter((r) => r.id !== id)];
  salvarRecentes();

  $("total-paginas").textContent = doc.numPages;
  await montarPaginas(minhaGeracao);
  if (minhaGeracao !== geracao) return;
  carregando(null);
  const inicio = Math.min(Math.max(1, (anterior && anterior.ultimaPagina) || 1), doc.numPages);
  irParaPagina(inicio);
  if (inicio > 1) ZT.aviso(`Continuando da pág. ${inicio}.`, "Do início", () => irParaPagina(1));
  prepararSumario(minhaGeracao);
  if (!registro.capa) gerarCapa(id, minhaGeracao);
}

function mostrarLeitor(titulo) {
  $("titulo-doc").textContent = titulo;
  document.title = titulo + " · Leitor de PDF";
  $("leitor").hidden = false;
  $("leitor").classList.remove("imersivo");
  $("leitor").classList.toggle("noturno", opcoes.noturno);
  $("menu-noturno").checked = opcoes.noturno;
  $("trilho").textContent = "";
  $("pagina-atual").textContent = "1";
  $("total-paginas").textContent = "…";
  empilhar("leitor", () => fecharDocumento(false));
}

function fecharLeitor() {
  // Fecha pela pilha, para o botão voltar ficar certo.
  const i = pilha.findIndex((p) => p.nome === "leitor");
  if (i >= 0) history.go(-(pilha.length - i));
  else fecharDocumento(false);
}
$("voltar").addEventListener("click", fecharLeitor);

async function fecharDocumento(paraAbrirOutro) {
  geracao++;
  fecharBusca(true);
  observador && observador.disconnect();
  for (const p of paginas) if (p.tarefa) p.tarefa.cancel();
  paginas = [];
  const antigo = doc;
  doc = null;
  docAtual = null;
  if (tarefaAbrir) { const t = tarefaAbrir; tarefaAbrir = null; t.destroy().catch(() => {}); }
  else if (antigo) antigo.destroy().catch(() => {});
  $("trilho").textContent = "";
  carregando(null);
  if (!paraAbrirOutro) {
    $("leitor").hidden = true;
    document.title = "Leitor de PDF ZinidTech";
    mostrarRecentes();
  }
  if (paraAbrirOutro) {
    // Tira o leitor antigo da pilha sem fechar a tela.
    const i = pilha.findIndex((p) => p.nome === "leitor");
    if (i >= 0) pilha.splice(i);
  }
}

// ---------- Páginas ----------
let observador = null;
const visiveis = new Set();

async function montarPaginas(minhaGeracao) {
  const trilho = $("trilho");
  trilho.textContent = "";
  paginas = [];
  const primeira = await doc.getPage(1);
  const vp1 = primeira.getViewport({ scale: 1 });
  escalaBase = escalaParaLargura(vp1.width, $("paginas").clientWidth);
  zoom = 1;
  for (let i = 0; i < doc.numPages; i++) {
    const div = document.createElement("div");
    div.className = "pagina";
    div.dataset.pagina = i + 1;
    div.innerHTML = `<span class="numero-fundo">${i + 1}</span>`;
    trilho.appendChild(div);
    paginas.push({ div, largura: vp1.width, altura: vp1.height, medida: i === 0, desenhada: false, escalaDesenhada: 0 });
  }
  aplicarTamanhos();
  observador = new IntersectionObserver((entradas) => {
    for (const e of entradas) {
      const n = Number(e.target.dataset.pagina);
      if (e.isIntersecting) visiveis.add(n); else visiveis.delete(n);
    }
    agendarDesenho();
  }, { root: $("paginas"), rootMargin: "120% 0px" });
  visiveis.clear();
  paginas.forEach((p) => observador.observe(p.div));
  medirPaginas(minhaGeracao); // tamanho real de cada página, aos poucos
}

async function medirPaginas(minhaGeracao) {
  for (let i = 1; i < paginas.length; i++) {
    if (minhaGeracao !== geracao) return;
    const p = paginas[i];
    if (p.medida) continue;
    try {
      const pg = await doc.getPage(i + 1);
      const vp = pg.getViewport({ scale: 1 });
      if (minhaGeracao !== geracao) return;
      p.medida = true;
      if (Math.abs(vp.width - p.largura) > 0.5 || Math.abs(vp.height - p.altura) > 0.5) {
        const ancora = paginaAtual;
        const antes = paginas[ancora - 1] ? paginas[ancora - 1].div.offsetTop : 0;
        const desvio = $("paginas").scrollTop - antes;
        p.largura = vp.width;
        p.altura = vp.height;
        aplicarTamanho(p);
        if (paginas[ancora - 1]) $("paginas").scrollTop = paginas[ancora - 1].div.offsetTop + desvio;
      }
    } catch (e) { /* página com erro: fica com o tamanho da primeira */ }
    if (i % 20 === 0) await new Promise((r) => setTimeout(r, 0));
  }
}

const escala = () => escalaBase * zoom;

function aplicarTamanho(p) {
  const s = escala();
  p.div.style.width = Math.floor(p.largura * s) + "px";
  p.div.style.height = Math.floor(p.altura * s) + "px";
  p.div.style.setProperty("--total-scale-factor", String(s));
}
function aplicarTamanhos() { paginas.forEach(aplicarTamanho); }

let desenhoAgendado = false;
function agendarDesenho() {
  if (desenhoAgendado) return;
  desenhoAgendado = true;
  requestAnimationFrame(() => { desenhoAgendado = false; desenharVisiveis(); });
}

let desenhando = 0;
function desenharVisiveis() {
  if (!doc) return;
  const s = escala();
  const ordem = [...visiveis].sort((a, b) => Math.abs(a - paginaAtual) - Math.abs(b - paginaAtual));
  for (const n of ordem) {
    const p = paginas[n - 1];
    if (!p || p.tarefa) continue;
    if (p.desenhada && Math.abs(p.escalaDesenhada - s) < 0.001) continue;
    if (desenhando >= 2) break;
    desenharPagina(n);
  }
  // Libera a memória das páginas longe da tela.
  const desenhadas = paginas.map((p, i) => ({ p, n: i + 1 })).filter((x) => x.p.desenhada && !visiveis.has(x.n));
  if (desenhadas.length > PAGINAS_DESENHADAS) {
    desenhadas.sort((a, b) => Math.abs(b.n - paginaAtual) - Math.abs(a.n - paginaAtual));
    desenhadas.slice(0, desenhadas.length - PAGINAS_DESENHADAS).forEach((x) => apagarDesenho(x.p));
  }
}

function apagarDesenho(p) {
  if (p.tarefa) { p.tarefa.cancel(); p.tarefa = null; }
  if (p.canvas) { p.canvas.width = 0; p.canvas.height = 0; p.canvas.remove(); p.canvas = null; }
  p.desenhada = false;
  p.escalaDesenhada = 0;
}

async function desenharPagina(n) {
  const p = paginas[n - 1];
  const minhaGeracao = geracao;
  const s = escala();
  desenhando++;
  try {
    const pg = await doc.getPage(n);
    if (minhaGeracao !== geracao) return;
    const vp = pg.getViewport({ scale: s });
    if (!p.medida) {
      const vp1 = pg.getViewport({ scale: 1 });
      p.largura = vp1.width; p.altura = vp1.height; p.medida = true;
      aplicarTamanho(p);
    }
    let razao = Math.min(window.devicePixelRatio || 1, 3);
    if (vp.width * vp.height * razao * razao > MAX_PIXELS) razao = Math.sqrt(MAX_PIXELS / (vp.width * vp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.floor(vp.width * razao));
    canvas.height = Math.max(1, Math.floor(vp.height * razao));
    canvas.setAttribute("aria-hidden", "true");
    const ctx = canvas.getContext("2d", { alpha: false });
    p.tarefa = pg.render({ canvasContext: ctx, canvas, viewport: vp, transform: razao !== 1 ? [razao, 0, 0, razao, 0, 0] : null });
    await p.tarefa.promise;
    if (minhaGeracao !== geracao) return;
    p.tarefa = null;
    if (p.canvas) { p.canvas.width = 0; p.canvas.height = 0; p.canvas.remove(); }
    p.canvas = canvas;
    p.div.insertBefore(canvas, p.div.firstChild);
    p.desenhada = true;
    p.escalaDesenhada = s;
    if (!p.camadaTexto) await montarTexto(n, pg, minhaGeracao);
    if (!p.links) montarLinks(n, pg, minhaGeracao);
  } catch (e) {
    if (p) p.tarefa = null;
    if (!(e && e.name === "RenderingCancelledException")) console.warn("Página", n, e);
  } finally {
    desenhando--;
    if (minhaGeracao === geracao) agendarDesenho();
  }
}

// Camada de texto: deixa selecionar e copiar, e marca o que a busca achou.
async function montarTexto(n, pg, minhaGeracao) {
  const p = paginas[n - 1];
  try {
    const conteudo = await textoDaPagina(n, pg);
    if (minhaGeracao !== geracao || p.camadaTexto) return;
    const div = document.createElement("div");
    div.className = "textLayer";
    const camada = new pdfjs.TextLayer({ textContentSource: conteudo.bruto, container: div, viewport: pg.getViewport({ scale: 1 }) });
    await camada.render();
    if (minhaGeracao !== geracao) return;
    p.camadaTexto = camada;
    p.divTexto = div;
    p.div.appendChild(div);
    div.addEventListener("mousedown", () => div.classList.add("selecting"));
    document.addEventListener("mouseup", () => div.classList.remove("selecting"));
    marcarAchadosDaPagina(n);
  } catch (e) { /* página sem texto */ }
}

const textos = new Map(); // n -> { bruto, itens }
async function textoDaPagina(n, pg) {
  if (textos.has(n)) return textos.get(n);
  pg = pg || (await doc.getPage(n));
  const bruto = await pg.getTextContent();
  const itens = bruto.items.filter((it) => it.str !== undefined).map((it) => ({ str: it.str, hasEOL: !!it.hasEOL }));
  const r = { bruto, itens };
  textos.set(n, r);
  return r;
}

// Links do PDF: os de internet abrem no navegador (depois de perguntar); os internos pulam de página.
async function montarLinks(n, pg, minhaGeracao) {
  const p = paginas[n - 1];
  p.links = true;
  try {
    const anotacoes = await pg.getAnnotations({ intent: "display" });
    if (minhaGeracao !== geracao) return;
    const vp = pg.getViewport({ scale: 1 });
    const camada = document.createElement("div");
    camada.className = "links";
    for (const a of anotacoes) {
      if (a.subtype !== "Link" || !a.rect) continue;
      const url = a.url ? linkSeguro(a.url) : null;
      const destino = a.dest || null;
      if (!url && !destino) continue;
      const [x1, y1] = vp.convertToViewportPoint(a.rect[0], a.rect[1]);
      const [x2, y2] = vp.convertToViewportPoint(a.rect[2], a.rect[3]);
      const el = document.createElement("a");
      el.style.left = (Math.min(x1, x2) / vp.width) * 100 + "%";
      el.style.top = (Math.min(y1, y2) / vp.height) * 100 + "%";
      el.style.width = (Math.abs(x2 - x1) / vp.width) * 100 + "%";
      el.style.height = (Math.abs(y2 - y1) / vp.height) * 100 + "%";
      el.setAttribute("role", "link");
      el.tabIndex = 0;
      el.title = url || "Ir para outra parte do documento";
      el.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (url) abrirLinkExterno(url); else irParaDestino(destino);
      });
      camada.appendChild(el);
    }
    if (camada.childElementCount) p.div.appendChild(camada);
  } catch (e) { /* sem links */ }
}

async function abrirLinkExterno(url) {
  const ok = await pedir({
    titulo: "Abrir link?",
    texto: `O PDF quer abrir este endereço no navegador:\n${url}`,
    ok: "Abrir no navegador",
  });
  if (ok === null) return;
  if (ZT.nativo) location.href = url; // o Android abre no navegador do sistema
  else window.open(url, "_blank", "noopener,noreferrer");
}

async function paginaDoDestino(destino) {
  try {
    const explicito = typeof destino === "string" ? await doc.getDestination(destino) : destino;
    if (!Array.isArray(explicito) || !explicito.length) return null;
    const ref = explicito[0];
    const indice = typeof ref === "number" ? ref : await doc.getPageIndex(ref);
    return Number.isInteger(indice) ? indice + 1 : null;
  } catch (e) {
    return null;
  }
}
async function irParaDestino(destino) {
  const n = await paginaDoDestino(destino);
  if (n) irParaPagina(n);
}

// ---------- Navegação ----------
// Pula direto para a página (sem animação: assim o zoom e a busca sempre partem do lugar certo).
function irParaPagina(n) {
  if (!paginas.length) return;
  n = Math.min(Math.max(1, n), paginas.length);
  const div = paginas[n - 1].div;
  $("paginas").scrollTo({ top: div.offsetTop - 8, behavior: "instant" });
  definirPaginaAtual(n);
}

let salvarPaginaTimer = 0;
function definirPaginaAtual(n) {
  if (n === paginaAtual && $("pagina-atual").textContent === String(n)) return;
  paginaAtual = n;
  $("pagina-atual").textContent = n;
  clearTimeout(salvarPaginaTimer);
  salvarPaginaTimer = setTimeout(() => {
    if (!docAtual) return;
    const r = recentes.find((x) => x.id === docAtual.id);
    if (r) { r.ultimaPagina = paginaAtual; ZT.salvar(CHAVE_RECENTES, recentes); }
  }, 400);
}

function paginaNaTela() {
  const area = $("paginas");
  const alvo = area.scrollTop + area.clientHeight / 3;
  let lo = 0, hi = paginas.length - 1;
  while (lo < hi) {
    const meio = (lo + hi + 1) >> 1;
    if (paginas[meio].div.offsetTop <= alvo) lo = meio; else hi = meio - 1;
  }
  return lo + 1;
}
$("paginas").addEventListener("scroll", () => {
  if (!paginas.length) return;
  definirPaginaAtual(paginaNaTela());
  agendarDesenho();
}, { passive: true });

$("indicador").addEventListener("click", perguntarPagina);
$("menu-ir").addEventListener("click", () => perguntarPagina(true));
async function perguntarPagina(substituir = false) {
  if (!doc) return;
  const total = doc.numPages;
  const resposta = await pedir({
    titulo: "Ir para a página",
    texto: `O documento tem ${total} ${total === 1 ? "página" : "páginas"}.`,
    tipo: "number",
    rotulo: "Número da página",
    valor: "",
    ok: "Ir",
    validar: (v) => (interpretarPagina(v, total) ? null : `Digite um número de 1 a ${total}.`),
    substituir: substituir === true,
  });
  if (resposta === null) return;
  irParaPagina(interpretarPagina(resposta, total));
}

// ---------- Zoom ----------
function mudarZoom(novo, ancoraX, ancoraY) {
  if (!paginas.length) return;
  novo = limitarZoom(novo);
  if (Math.abs(novo - zoom) < 0.001) return;
  const area = $("paginas");
  const ax = ancoraX ?? area.clientWidth / 2;
  const ay = ancoraY ?? area.clientHeight / 3;
  // Guarda o ponto da página que está sob o dedo (ou no meio da tela) para ele continuar no mesmo lugar.
  const y = area.scrollTop + ay;
  let n = 0;
  while (n < paginas.length - 1 && paginas[n + 1].div.offsetTop <= y) n++;
  const div = paginas[n].div;
  const fy = (y - div.offsetTop) / Math.max(1, div.offsetHeight);
  const fx = (area.scrollLeft + ax - div.offsetLeft) / Math.max(1, div.offsetWidth);
  zoom = novo;
  aplicarTamanhos();
  area.scrollTop = div.offsetTop + fy * div.offsetHeight - ay;
  area.scrollLeft = div.offsetLeft + fx * div.offsetWidth - ax;
  clearTimeout(mudarZoom.timer);
  mudarZoom.timer = setTimeout(agendarDesenho, 120);
}
$("zoom-mais").addEventListener("click", () => mudarZoom(zoom * 1.25));
$("zoom-menos").addEventListener("click", () => mudarZoom(zoom / 1.25));
$("menu-largura").addEventListener("click", () => { voltar(); ajustarLargura(); });
function ajustarLargura() {
  if (!paginas.length) return;
  const n = paginaAtual;
  escalaBase = escalaParaLargura(paginas[n - 1].largura, $("paginas").clientWidth);
  zoom = 1;
  aplicarTamanhos();
  $("paginas").scrollLeft = 0;
  irParaPagina(n);
  agendarDesenho();
}

// Ctrl + roda do mouse
$("paginas").addEventListener("wheel", (e) => {
  if (!e.ctrlKey) return;
  e.preventDefault();
  const r = $("paginas").getBoundingClientRect();
  mudarZoom(zoom * Math.exp(-e.deltaY / 300), e.clientX - r.left, e.clientY - r.top);
}, { passive: false });

// Pinça com dois dedos
let pinca = null;
const distancia = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
$("paginas").addEventListener("touchstart", (e) => {
  if (e.touches.length !== 2 || !paginas.length) return;
  const r = $("paginas").getBoundingClientRect();
  const area = $("paginas");
  const mx = (e.touches[0].clientX + e.touches[1].clientX) / 2 - r.left;
  const my = (e.touches[0].clientY + e.touches[1].clientY) / 2 - r.top;
  pinca = { d0: distancia(e.touches), mx, my, px: area.scrollLeft + mx, py: area.scrollTop + my, s: 1 };
}, { passive: true });
$("paginas").addEventListener("touchmove", (e) => {
  if (!pinca || e.touches.length !== 2) return;
  e.preventDefault();
  const s = limitarZoom(zoom * (distancia(e.touches) / pinca.d0)) / zoom;
  pinca.s = s;
  $("trilho").style.transform = `translate(${pinca.px * (1 - s)}px, ${pinca.py * (1 - s)}px) scale(${s})`;
}, { passive: false });
function fimDaPinca() {
  if (!pinca) return;
  const { s, mx, my } = pinca;
  pinca = null;
  $("trilho").style.transform = "";
  mudarZoom(zoom * s, mx, my);
}
$("paginas").addEventListener("touchend", (e) => { if (e.touches.length < 2) fimDaPinca(); });
$("paginas").addEventListener("touchcancel", fimDaPinca);

// Toque simples: esconde ou mostra as barras. Toque duplo: aproxima ou volta.
let ultimoToque = 0;
let toqueTimer = 0;
$("paginas").addEventListener("click", (e) => {
  if (e.target.closest(".links a")) return;
  const selecao = window.getSelection && window.getSelection();
  if (selecao && String(selecao).length) return;
  const agora = Date.now();
  if (agora - ultimoToque < 300) {
    clearTimeout(toqueTimer);
    ultimoToque = 0;
    const r = $("paginas").getBoundingClientRect();
    mudarZoom(zoom > 1.05 ? 1 : 2, e.clientX - r.left, e.clientY - r.top);
    return;
  }
  ultimoToque = agora;
  toqueTimer = setTimeout(() => $("leitor").classList.toggle("imersivo"), 300);
});

// ---------- Busca ----------
let busca = { termo: "", achados: [], atual: -1, geracao: 0 };
$("abrir-busca").addEventListener("click", abrirBusca);
function abrirBusca() {
  if (!doc) return;
  $("leitor").classList.remove("imersivo");
  $("barra-busca").hidden = false;
  $("busca").focus();
  $("busca").select();
}
$("fechar-busca").addEventListener("click", () => fecharBusca());
function fecharBusca(silencioso) {
  busca.geracao++;
  const tinha = busca.achados.length;
  busca = { termo: "", achados: [], atual: -1, geracao: busca.geracao };
  $("barra-busca").hidden = true;
  $("busca-contagem").textContent = "";
  if (!silencioso && $("busca").value) $("busca").value = "";
  if (tinha) paginas.forEach((p, i) => marcarAchadosDaPagina(i + 1));
}
$("barra-busca").addEventListener("submit", (e) => {
  e.preventDefault();
  const termo = $("busca").value.trim();
  if (termo && termo === busca.termo && busca.achados.length) proximoAchado(1);
  else buscar(termo);
});
$("busca-proxima").addEventListener("click", () => proximoAchado(1));
$("busca-anterior").addEventListener("click", () => proximoAchado(-1));
$("busca").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && e.shiftKey) { e.preventDefault(); proximoAchado(-1); }
  if (e.key === "Escape") { e.preventDefault(); fecharBusca(); }
});

async function buscar(termo) {
  const minha = ++busca.geracao;
  const antigos = busca.achados.length;
  busca = { termo, achados: [], atual: -1, geracao: minha };
  if (antigos) paginas.forEach((p, i) => marcarAchadosDaPagina(i + 1));
  if (!termo || !doc) { $("busca-contagem").textContent = ""; return; }
  $("busca-contagem").textContent = "Buscando…";
  const inicio = paginaAtual;
  for (let n = 1; n <= doc.numPages; n++) {
    let itens = [];
    try { itens = (await textoDaPagina(n)).itens; } catch (e) { itens = []; }
    if (minha !== busca.geracao) return;
    const naPagina = buscarNaPagina(itens, termo);
    naPagina.forEach((partes, k) => busca.achados.push({ pagina: n, k, partes }));
    if (naPagina.length) marcarAchadosDaPagina(n);
    // Assim que achar o primeiro a partir da página atual, já mostra.
    if (busca.atual < 0 && n >= inicio && naPagina.length) {
      busca.atual = busca.achados.length - naPagina.length;
      mostrarAchado();
    }
    if (n % 10 === 0) {
      $("busca-contagem").textContent = `${busca.achados.length} até a pág. ${n}`;
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  if (!busca.achados.length) {
    $("busca-contagem").textContent = "Nada achado";
    return;
  }
  if (busca.atual < 0) { busca.atual = 0; mostrarAchado(); }
  atualizarContagem();
}

function atualizarContagem() {
  $("busca-contagem").textContent = busca.achados.length ? `${busca.atual + 1} de ${busca.achados.length}` : "";
}
function proximoAchado(direcao) {
  if (!busca.achados.length) { if ($("busca").value.trim()) buscar($("busca").value.trim()); return; }
  const antiga = busca.achados[busca.atual];
  busca.atual = (busca.atual + direcao + busca.achados.length) % busca.achados.length;
  if (antiga) marcarAchadosDaPagina(antiga.pagina);
  mostrarAchado();
  atualizarContagem();
}
function mostrarAchado() {
  const a = busca.achados[busca.atual];
  if (!a) return;
  marcarAchadosDaPagina(a.pagina);
  const p = paginas[a.pagina - 1];
  const marca = p.divTexto && p.divTexto.querySelector(".achado.atual");
  const area = $("paginas");
  if (marca) {
    const rArea = area.getBoundingClientRect();
    const rMarca = marca.getBoundingClientRect();
    area.scrollTop += rMarca.top - rArea.top - area.clientHeight / 3;
    if (rMarca.left < rArea.left || rMarca.right > rArea.right) area.scrollLeft += rMarca.left - rArea.left - area.clientWidth / 3;
    definirPaginaAtual(a.pagina);
  } else {
    // A página ainda não tem camada de texto: vai até ela e marca quando ficar pronta.
    irParaPagina(a.pagina);
    busca.pendente = true;
  }
  atualizarContagem();
}

function marcarAchadosDaPagina(n) {
  const p = paginas[n - 1];
  if (!p || !p.camadaTexto) return;
  const divs = p.camadaTexto.textDivs;
  const strs = p.camadaTexto.textContentItemsStr;
  // Desfaz marcas antigas.
  (p.marcados || []).forEach((i) => { if (divs[i]) divs[i].textContent = strs[i]; });
  p.marcados = [];
  const atual = busca.achados[busca.atual];
  const daPagina = busca.achados.filter((a) => a.pagina === n);
  if (!daPagina.length) return;
  const porItem = new Map();
  for (const a of daPagina) {
    for (const parte of a.partes) {
      if (!porItem.has(parte.item)) porItem.set(parte.item, []);
      porItem.get(parte.item).push({ de: parte.de, ate: parte.ate, atual: a === atual });
    }
  }
  for (const [i, trechos] of porItem) {
    const div = divs[i];
    const str = strs[i];
    if (!div || str === undefined) continue;
    trechos.sort((x, y) => x.de - y.de);
    div.textContent = "";
    let pos = 0;
    for (const t of trechos) {
      if (t.de > pos) div.appendChild(document.createTextNode(str.slice(pos, t.de)));
      const span = document.createElement("span");
      span.className = "achado" + (t.atual ? " atual" : "");
      span.textContent = str.slice(Math.max(t.de, pos), t.ate);
      div.appendChild(span);
      pos = Math.max(pos, t.ate);
    }
    if (pos < str.length) div.appendChild(document.createTextNode(str.slice(pos)));
    p.marcados.push(i);
  }
  if (busca.pendente && atual && atual.pagina === n) {
    busca.pendente = false;
    requestAnimationFrame(mostrarAchado);
  }
}

// ---------- Menu, modo noturno, informações ----------
$("abrir-menu").addEventListener("click", () => { if (doc) abrirFolha("folha-menu"); });
$("menu-noturno").addEventListener("change", (e) => definirNoturno(e.target.checked));
$("opcao-noturno").addEventListener("change", (e) => definirNoturno(e.target.checked));
function definirNoturno(ligado) {
  opcoes.noturno = ligado;
  salvarOpcoes();
  $("leitor").classList.toggle("noturno", ligado);
  $("menu-noturno").checked = ligado;
  $("opcao-noturno").checked = ligado;
}

$("menu-info").addEventListener("click", async () => {
  if (!doc) return;
  const dl = $("info");
  dl.textContent = "";
  let info = {};
  try { info = (await doc.getMetadata()).info || {}; } catch (e) { info = {}; }
  const data = (v) => {
    const d = v && pdfjs.PDFDateString.toDateObject(v);
    return d ? d.toLocaleString("pt-BR", { dateStyle: "long", timeStyle: "short" }) : "";
  };
  const linhas = [
    ["Arquivo", docAtual && docAtual.nome],
    ["Título", info.Title],
    ["Autor", info.Author],
    ["Assunto", info.Subject],
    ["Páginas", String(doc.numPages)],
    ["Tamanho", docAtual && formatarTamanho(docAtual.tamanho)],
    ["Criado em", data(info.CreationDate)],
    ["Alterado em", data(info.ModDate)],
    ["Feito com", [info.Creator, info.Producer].filter(Boolean).join(" · ")],
    ["Versão do PDF", info.PDFFormatVersion],
  ];
  for (const [rotulo, valor] of linhas) {
    if (!valor || typeof valor !== "string") continue;
    const dt = document.createElement("dt");
    dt.textContent = rotulo;
    const dd = document.createElement("dd");
    dd.textContent = valor;
    dl.append(dt, dd);
  }
  abrirFolha("folha-info", { substituir: true });
});

// ---------- Sumário ----------
let sumario = null;
async function prepararSumario(minhaGeracao) {
  sumario = null;
  $("menu-sumario").hidden = true;
  try {
    const itens = await doc.getOutline();
    if (minhaGeracao !== geracao || !itens || !itens.length) return;
    sumario = itens;
    $("menu-sumario").hidden = false;
  } catch (e) { /* sem sumário */ }
}
$("menu-sumario").addEventListener("click", () => {
  if (!sumario) return;
  const raiz = $("sumario");
  raiz.textContent = "";
  const montar = (itens, ul, nivel) => {
    for (const item of itens) {
      const li = document.createElement("li");
      const b = document.createElement("button");
      b.type = "button";
      const titulo = document.createElement("span");
      titulo.textContent = item.title || "Sem título";
      const pag = document.createElement("small");
      b.append(titulo, pag);
      paginaDoDestino(item.dest).then((n) => { if (n) pag.textContent = n; });
      b.addEventListener("click", async () => {
        const n = await paginaDoDestino(item.dest);
        if (item.url && !n) { voltar(); setTimeout(() => abrirLinkExterno(linkSeguro(item.url)), 0); return; }
        voltar();
        if (n) setTimeout(() => irParaPagina(n), 0);
      });
      li.appendChild(b);
      if (item.items && item.items.length && nivel < 6) {
        const sub = document.createElement("ul");
        montar(item.items, sub, nivel + 1);
        li.appendChild(sub);
      }
      ul.appendChild(li);
    }
  };
  montar(sumario, raiz, 0);
  abrirFolha("folha-sumario", { substituir: true });
});

// ---------- Miniaturas ----------
let observadorMini = null;
let filaMini = [];
let miniGeracao = 0;
$("menu-miniaturas").addEventListener("click", abrirMiniaturas);
function abrirMiniaturas() {
  if (!doc) return;
  const lista = $("miniaturas");
  lista.textContent = "";
  lista.classList.toggle("noturno-mini", opcoes.noturno);
  const minha = ++miniGeracao;
  abrirFolha("folha-miniaturas", { substituir: true });
  observadorMini = new IntersectionObserver((entradas) => {
    for (const e of entradas) {
      if (!e.isIntersecting) continue;
      observadorMini.unobserve(e.target);
      filaMini.push(Number(e.target.dataset.pagina));
    }
    processarMinis(minha);
  }, { root: $("corpo-miniaturas"), rootMargin: "50% 0px" });
  paginas.forEach((p, i) => {
    const li = document.createElement("li");
    const b = document.createElement("button");
    b.type = "button";
    b.className = "miniatura" + (i + 1 === paginaAtual ? " atual" : "");
    b.dataset.pagina = i + 1;
    b.setAttribute("aria-label", `Página ${i + 1}`);
    const folha = document.createElement("span");
    folha.className = "miniatura-folha";
    folha.style.aspectRatio = `${p.largura} / ${p.altura}`;
    const num = document.createElement("span");
    num.textContent = i + 1;
    b.append(folha, num);
    b.addEventListener("click", () => { voltar(); setTimeout(() => irParaPagina(i + 1), 0); });
    li.appendChild(b);
    lista.appendChild(li);
    observadorMini.observe(b);
  });
  const atual = lista.querySelector(".miniatura.atual");
  if (atual) atual.scrollIntoView({ block: "center" });
}
let processandoMini = 0;
async function processarMinis(minha) {
  while (filaMini.length && processandoMini < 2 && minha === miniGeracao && doc) {
    const n = filaMini.shift();
    processandoMini++;
    (async () => {
      try {
        const pg = await doc.getPage(n);
        if (minha !== miniGeracao) return;
        const vp1 = pg.getViewport({ scale: 1 });
        const largura = 160 * Math.min(window.devicePixelRatio || 1, 2);
        const vp = pg.getViewport({ scale: largura / vp1.width });
        const canvas = document.createElement("canvas");
        canvas.width = Math.floor(vp.width);
        canvas.height = Math.floor(vp.height);
        await pg.render({ canvasContext: canvas.getContext("2d", { alpha: false }), canvas, viewport: vp }).promise;
        if (minha !== miniGeracao) return;
        const alvo = $("miniaturas").querySelector(`.miniatura[data-pagina="${n}"] .miniatura-folha`);
        if (alvo) alvo.appendChild(canvas);
      } catch (e) { /* fica em branco */ }
      finally {
        processandoMini--;
        processarMinis(minha);
      }
    })();
  }
}
function pararMiniaturas() {
  miniGeracao++;
  filaMini = [];
  if (observadorMini) observadorMini.disconnect();
  $("miniaturas").textContent = "";
}

// Capa pequena para a lista de recentes.
async function gerarCapa(id, minhaGeracao) {
  try {
    const pg = await doc.getPage(1);
    const vp1 = pg.getViewport({ scale: 1 });
    const vp = pg.getViewport({ scale: 96 / vp1.width });
    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(vp.width);
    canvas.height = Math.floor(vp.height);
    await pg.render({ canvasContext: canvas.getContext("2d", { alpha: false }), canvas, viewport: vp }).promise;
    if (minhaGeracao !== geracao) return;
    const capa = canvas.toDataURL("image/jpeg", 0.7);
    const r = recentes.find((x) => x.id === id);
    if (r && capa.length < 40000) { r.capa = capa; ZT.salvar(CHAVE_RECENTES, recentes); }
  } catch (e) { /* sem capa */ }
}

// ---------- Opções do app ----------
$("abrir-opcoes").addEventListener("click", () => {
  $("opcao-guardar").checked = opcoes.guardar;
  $("opcao-noturno").checked = opcoes.noturno;
  abrirFolha("folha-opcoes");
});
$("opcao-guardar").addEventListener("change", async (e) => {
  opcoes.guardar = e.target.checked;
  salvarOpcoes();
  if (!opcoes.guardar) {
    // Desligar apaga as cópias que já estavam guardadas.
    recentes.forEach((r) => { r.guardado = false; });
    ZT.salvar(CHAVE_RECENTES, recentes);
    try { await apagarTodos(); } catch (err) { /* nada guardado */ }
    ZT.aviso("Cópias apagadas. A lista mostra só os nomes.");
  }
});
$("opcao-limpar").addEventListener("click", async () => {
  if (!recentes.length) { ZT.aviso("A lista já está vazia."); return; }
  const ok = await pedir({ titulo: "Limpar recentes?", texto: "A lista e as cópias guardadas saem do app. Os arquivos originais continuam no aparelho.", ok: "Limpar", perigo: true });
  if (ok === null) return;
  recentes = [];
  ZT.salvar(CHAVE_RECENTES, recentes);
  try { await apagarTodos(); } catch (e) { /* nada guardado */ }
  mostrarRecentes();
  ZT.aviso("Recentes limpos.");
});

// ---------- Diálogo ----------
let respostaDialogo = null;
function pedir({ titulo, texto = "", tipo = null, rotulo = "", valor = "", erro = "", ok = "OK", perigo = false, validar = null, substituir = false }) {
  if (respostaDialogo) respostaDialogo(null);
  $("dialogo-titulo").textContent = titulo;
  $("dialogo-texto").textContent = texto;
  const campo = $("dialogo-campo");
  campo.hidden = !tipo;
  campo.value = valor;
  if (tipo) {
    campo.type = tipo;
    campo.setAttribute("aria-label", rotulo);
    campo.placeholder = rotulo;
    campo.inputMode = tipo === "number" ? "numeric" : "text";
    campo.autocomplete = "off";
  }
  $("dialogo-erro").textContent = erro;
  $("dialogo-ok").textContent = ok;
  $("dialogo-ok").classList.toggle("botao-perigo", perigo);
  abrirFolha("dialogo", { substituir });
  if (tipo) setTimeout(() => campo.focus(), 50);
  return new Promise((resolve) => {
    let resolvido = false;
    const terminar = (v) => {
      if (resolvido) return;
      resolvido = true;
      respostaDialogo = null;
      resolve(v);
    };
    respostaDialogo = terminar;
    // Fechar pela pilha (voltar) conta como cancelar.
    const topo = pilha[pilha.length - 1];
    const fecharOriginal = topo.fechar;
    topo.fechar = () => { fecharOriginal(); terminar(null); };
    $("dialogo-form").onsubmit = (e) => {
      e.preventDefault();
      const v = tipo ? campo.value : true;
      const problema = validar && validar(v);
      if (problema) { $("dialogo-erro").textContent = problema; return; }
      terminar(v);
      voltar();
    };
  });
}
$("dialogo-cancelar").addEventListener("click", voltar);
$("dialogo-fechar").addEventListener("click", voltar);

// ---------- Teclado ----------
document.addEventListener("keydown", (e) => {
  const emCampo = e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName);
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "o") { e.preventDefault(); escolherArquivo(); return; }
  if (e.key === "Escape" && !emCampo && pilha.length) { e.preventDefault(); voltar(); return; }
  if ($("leitor").hidden || pilha[pilha.length - 1]?.nome !== "leitor") return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") { e.preventDefault(); abrirBusca(); return; }
  if (emCampo) return;
  if ((e.ctrlKey || e.metaKey) && (e.key === "+" || e.key === "=")) { e.preventDefault(); mudarZoom(zoom * 1.25); return; }
  if ((e.ctrlKey || e.metaKey) && e.key === "-") { e.preventDefault(); mudarZoom(zoom / 1.25); return; }
  if ((e.ctrlKey || e.metaKey) && e.key === "0") { e.preventDefault(); ajustarLargura(); return; }
  if (e.key === "Home") { e.preventDefault(); irParaPagina(1); }
  else if (e.key === "End") { e.preventDefault(); irParaPagina(paginas.length); }
  else if (e.key === "ArrowRight" && $("paginas").scrollWidth <= $("paginas").clientWidth + 1) { e.preventDefault(); irParaPagina(paginaAtual + 1); }
  else if (e.key === "ArrowLeft" && $("paginas").scrollWidth <= $("paginas").clientWidth + 1) { e.preventDefault(); irParaPagina(paginaAtual - 1); }
});

// Janela mudou de tamanho (girar o celular): mantém a página que estava na tela.
let larguraAnterior = 0;
new ResizeObserver(() => {
  const w = $("paginas").clientWidth;
  if (!paginas.length || !w || Math.abs(w - larguraAnterior) < 2) { larguraAnterior = w; return; }
  larguraAnterior = w;
  if (zoom === 1) ajustarLargura(); else agendarDesenho();
}).observe($("paginas"));

// ---------- PDF aberto por outro app ("Abrir com") ----------
// Android: o plugin ArquivoAberto copia o PDF para o cache do app e diz onde ficou.
const nativoArquivo = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.ArquivoAberto;
async function abrirDoAndroid(dados) {
  if (!dados || !dados.caminho) return;
  try {
    const endereco = window.Capacitor.convertFileSrc ? window.Capacitor.convertFileSrc(dados.caminho) : "/_capacitor_file_" + dados.caminho;
    const resposta = await fetch(endereco);
    const bytes = new Uint8Array(await resposta.arrayBuffer());
    nativoArquivo.descartar({ caminho: dados.caminho }).catch(() => {});
    await abrirBytes(bytes, dados.nome || "documento.pdf");
  } catch (e) {
    ZT.aviso("Não consegui abrir o PDF que veio do outro app.");
  }
}
if (nativoArquivo) {
  nativoArquivo.addListener("arquivo", abrirDoAndroid);
  nativoArquivo.pendente().then(abrirDoAndroid).catch(() => {});
}
// Computador: o app de desktop entrega o arquivo aberto com "Abrir com" ou arrastado para o ícone.
if (window.leitorDesktop) {
  const abrirDoDesktop = (d) => { if (d && d.bytes) abrirBytes(new Uint8Array(d.bytes), d.nome); };
  window.leitorDesktop.aoAbrir(abrirDoDesktop);
  window.leitorDesktop.arquivoInicial().then(abrirDoDesktop).catch(() => {});
}

mostrarRecentes();
window.__leitorPdf = { abrirBytes, estado: () => ({ paginas: paginas.length, paginaAtual, zoom, busca: { termo: busca.termo, total: busca.achados.length, atual: busca.atual }, desenhadas: paginas.filter((p) => p.desenhada).length }) };
