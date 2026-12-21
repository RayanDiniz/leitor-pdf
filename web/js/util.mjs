// Funções puras do Leitor de PDF (sem tela e sem PDF.js), testadas em tests/util.test.mjs.

// Letra sem acento e minúscula, uma por uma, para a busca achar "acao" em "Ação"
// sem mudar a posição de cada letra no texto (assim dá para marcar o trecho certo na página).
export function normalizarCaractere(c) {
  const sem = c.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (sem.length === 1) return sem;
  const minuscula = c.toLowerCase();
  return minuscula.length === 1 ? minuscula : c;
}

export function normalizar(texto) {
  let r = "";
  for (const c of String(texto)) r += normalizarCaractere(c);
  return r;
}

// Junta os pedaços de texto de uma página num texto só, guardando de onde veio cada letra.
// itens: [{ str, hasEOL }] (só os que têm str, na mesma ordem das camadas de texto do PDF.js).
// Quebra de linha vira espaço, para achar frases que passam de uma linha para a outra.
export function prepararTexto(itens) {
  let texto = "";
  const mapa = [];
  itens.forEach((item, i) => {
    const str = String(item.str || "");
    for (let j = 0; j < str.length; j++) {
      const c = str[j];
      // Letras fora do plano básico (emoji etc.) ocupam duas posições: cada metade fica como está.
      texto += /[\ud800-\udfff]/.test(c) ? c : normalizarCaractere(c);
      mapa.push([i, j]);
    }
    if (item.hasEOL && !/\s$/.test(texto)) {
      texto += " ";
      mapa.push(null);
    }
  });
  return { texto, mapa };
}

// Acha o termo na página. Devolve uma lista de ocorrências; cada uma é uma lista de partes
// { item, de, ate } (o trecho de cada pedaço de texto que deve ficar marcado).
export function buscarNaPagina(itens, termo, limite = 1000) {
  const alvo = normalizar(String(termo).replace(/\s+/g, " ").trim());
  if (!alvo) return [];
  const { texto, mapa } = prepararTexto(itens);
  const achados = [];
  let pos = texto.indexOf(alvo);
  while (pos !== -1 && achados.length < limite) {
    const partes = [];
    for (let k = pos; k < pos + alvo.length; k++) {
      const m = mapa[k];
      if (!m) continue;
      const ultima = partes[partes.length - 1];
      if (ultima && ultima.item === m[0] && ultima.ate === m[1]) ultima.ate = m[1] + 1;
      else partes.push({ item: m[0], de: m[1], ate: m[1] + 1 });
    }
    if (partes.length) achados.push(partes);
    pos = texto.indexOf(alvo, pos + alvo.length);
  }
  return achados;
}

// "12" -> 12; vazio, letras ou fora do PDF -> null.
export function interpretarPagina(entrada, total) {
  const t = String(entrada).trim();
  if (!/^\d{1,6}$/.test(t)) return null;
  const n = Number(t);
  return n >= 1 && n <= total ? n : null;
}

export function formatarTamanho(bytes) {
  const b = Number(bytes) || 0;
  if (b < 1024) return b + " B";
  if (b < 1024 * 1024) return Math.round(b / 1024) + " KB";
  const mb = b / (1024 * 1024);
  return (mb < 10 ? mb.toFixed(1).replace(".", ",") : String(Math.round(mb))) + " MB";
}

// Nome para mostrar: sem pasta e sem ".pdf"; nunca vazio.
export function nomeExibicao(nome) {
  const base = String(nome || "").split(/[\\/]/).pop().replace(/\.pdf$/i, "").trim();
  return base || "Documento sem nome";
}

// Zoom entre 50% e 500%.
export function limitarZoom(z) {
  const n = Number(z);
  if (!Number.isFinite(n)) return 1;
  return Math.min(5, Math.max(0.5, n));
}

// Escala para a página caber na largura disponível (sem passar de 2x num monitor largo).
export function escalaParaLargura(larguraPagina, larguraTela, margem = 16) {
  const util = Math.max(100, larguraTela - margem * 2);
  return Math.min(2, util / Math.max(1, larguraPagina));
}

// Lista de recentes: a mais nova primeiro, sem repetir o mesmo arquivo.
// Diz quais cópias guardadas apagar para ficar dentro dos limites.
export function limitarRecentes(lista, { maxItens = 20, maxGuardados = 12, maxBytes = 300 * 1024 * 1024 } = {}) {
  const vistos = new Set();
  const ordenada = [...lista]
    .filter((r) => r && r.id && !vistos.has(r.id) && vistos.add(r.id))
    .sort((a, b) => (b.abertoEm || 0) - (a.abertoEm || 0));
  const manter = ordenada.slice(0, maxItens).map((r) => ({ ...r }));
  const apagar = ordenada.slice(maxItens).filter((r) => r.guardado).map((r) => r.id);
  let guardados = 0;
  let bytes = 0;
  for (const r of manter) {
    if (!r.guardado) continue;
    if (guardados < maxGuardados && bytes + (r.tamanho || 0) <= maxBytes) {
      guardados++;
      bytes += r.tamanho || 0;
    } else {
      r.guardado = false;
      apagar.push(r.id);
    }
  }
  return { manter, apagar };
}

// Só links de internet e e-mail saem do app; o resto (javascript:, file: etc.) é ignorado.
export function linkSeguro(url) {
  try {
    const u = new URL(String(url));
    return ["https:", "http:", "mailto:"].includes(u.protocol) ? u.href : null;
  } catch (e) {
    return null;
  }
}

// O arquivo começa com "%PDF-" (pode ter até 1 KB de lixo antes, como alguns geradores fazem).
export function parecePdf(bytes) {
  const n = Math.min(bytes.length, 1024);
  for (let i = 0; i + 4 < n; i++) {
    if (bytes[i] === 0x25 && bytes[i + 1] === 0x50 && bytes[i + 2] === 0x44 && bytes[i + 3] === 0x46 && bytes[i + 4] === 0x2d) return true;
  }
  return false;
}
