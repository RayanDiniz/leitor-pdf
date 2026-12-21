// Testes das funções puras do leitor (busca, páginas, recentes, links). Rode com: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  normalizar, prepararTexto, buscarNaPagina, interpretarPagina, formatarTamanho, nomeExibicao,
  limitarZoom, escalaParaLargura, limitarRecentes, linkSeguro, parecePdf,
} from "../web/js/util.mjs";

test("normalizar tira acento e deixa minúscula sem mudar o tamanho", () => {
  assert.equal(normalizar("AÇÃO Óptica"), "acao optica");
  assert.equal(normalizar("ação").length, "ação".length);
  assert.equal(normalizar("ß"), "ß"); // vira "ss" em maiúscula, mas aqui fica igual
});

test("prepararTexto junta os pedaços e põe espaço na quebra de linha", () => {
  const { texto, mapa } = prepararTexto([{ str: "Olá", hasEOL: true }, { str: "Mundo", hasEOL: false }]);
  assert.equal(texto, "ola mundo");
  assert.deepEqual(mapa[0], [0, 0]);
  assert.equal(mapa[3], null);
  assert.deepEqual(mapa[4], [1, 0]);
});

test("busca acha com e sem acento, maiúscula ou minúscula", () => {
  const itens = [{ str: "A palavra AÇÃO aparece e também ação.", hasEOL: false }];
  const achados = buscarNaPagina(itens, "acao");
  assert.equal(achados.length, 2);
  assert.deepEqual(achados[0], [{ item: 0, de: 10, ate: 14 }]);
  assert.equal(buscarNaPagina(itens, "AÇÃO").length, 2);
});

test("busca acha frase que passa para a linha de baixo", () => {
  const itens = [{ str: "quebrada em", hasEOL: true }, { str: "duas linhas", hasEOL: false }];
  const achados = buscarNaPagina(itens, "em duas");
  assert.equal(achados.length, 1);
  assert.deepEqual(achados[0], [{ item: 0, de: 9, ate: 11 }, { item: 1, de: 0, ate: 4 }]);
});

test("busca vazia ou só espaços não acha nada", () => {
  assert.deepEqual(buscarNaPagina([{ str: "abc" }], "   "), []);
  assert.deepEqual(buscarNaPagina([], "abc"), []);
});

test("busca respeita o limite de ocorrências", () => {
  const itens = [{ str: "a ".repeat(50) }];
  assert.equal(buscarNaPagina(itens, "a", 10).length, 10);
});

test("interpretarPagina aceita só números dentro do documento", () => {
  assert.equal(interpretarPagina("3", 10), 3);
  assert.equal(interpretarPagina(" 10 ", 10), 10);
  assert.equal(interpretarPagina("0", 10), null);
  assert.equal(interpretarPagina("11", 10), null);
  assert.equal(interpretarPagina("2a", 10), null);
  assert.equal(interpretarPagina("", 10), null);
  assert.equal(interpretarPagina("-1", 10), null);
});

test("formatarTamanho em B, KB e MB", () => {
  assert.equal(formatarTamanho(500), "500 B");
  assert.equal(formatarTamanho(2048), "2 KB");
  assert.equal(formatarTamanho(1.5 * 1024 * 1024), "1,5 MB");
  assert.equal(formatarTamanho(25 * 1024 * 1024), "25 MB");
});

test("nomeExibicao tira pasta e extensão", () => {
  assert.equal(nomeExibicao("C:\\Docs\\Contrato.PDF"), "Contrato");
  assert.equal(nomeExibicao("/home/a/manual.pdf"), "manual");
  assert.equal(nomeExibicao(""), "Documento sem nome");
  assert.equal(nomeExibicao(".pdf"), "Documento sem nome");
});

test("limitarZoom fica entre 50% e 500%", () => {
  assert.equal(limitarZoom(0.1), 0.5);
  assert.equal(limitarZoom(9), 5);
  assert.equal(limitarZoom("x"), 1);
  assert.equal(limitarZoom(1.5), 1.5);
});

test("escalaParaLargura cabe na tela e não passa de 2x", () => {
  assert.equal(escalaParaLargura(600, 632), 1);
  assert.equal(escalaParaLargura(100, 5000), 2);
  assert.ok(escalaParaLargura(595, 360) < 0.6);
});

test("limitarRecentes ordena, tira repetidos e respeita os limites", () => {
  const lista = [
    { id: "a", abertoEm: 1, guardado: true, tamanho: 10 },
    { id: "b", abertoEm: 3, guardado: true, tamanho: 10 },
    { id: "a", abertoEm: 2, guardado: true, tamanho: 10 },
    { id: "c", abertoEm: 2, guardado: true, tamanho: 90 },
  ];
  const { manter, apagar } = limitarRecentes(lista, { maxItens: 10, maxGuardados: 5, maxBytes: 50 });
  assert.deepEqual(manter.map((r) => r.id), ["b", "c", "a"]);
  assert.equal(manter.find((r) => r.id === "c").guardado, false); // grande demais para o limite
  assert.deepEqual(apagar, ["c"]);
  const muitos = Array.from({ length: 5 }, (_, i) => ({ id: "x" + i, abertoEm: i, guardado: true, tamanho: 1 }));
  const r = limitarRecentes(muitos, { maxItens: 3, maxGuardados: 2, maxBytes: 100 });
  assert.deepEqual(r.manter.map((x) => x.id), ["x4", "x3", "x2"]);
  assert.deepEqual(r.manter.map((x) => x.guardado), [true, true, false]);
  assert.deepEqual(r.apagar.sort(), ["x0", "x1", "x2"]);
});

test("limitarRecentes não muda a lista original", () => {
  const lista = [{ id: "a", abertoEm: 1, guardado: true, tamanho: 999 }];
  limitarRecentes(lista, { maxBytes: 1 });
  assert.equal(lista[0].guardado, true);
});

test("linkSeguro só deixa passar internet e e-mail", () => {
  assert.equal(linkSeguro("https://zinidtech.com.br"), "https://zinidtech.com.br/");
  assert.equal(linkSeguro("mailto:oi@exemplo.com"), "mailto:oi@exemplo.com");
  assert.equal(linkSeguro("javascript:alert(1)"), null);
  assert.equal(linkSeguro("file:///etc/passwd"), null);
  assert.equal(linkSeguro("nada"), null);
});

test("parecePdf confere o começo do arquivo", () => {
  const enc = new TextEncoder();
  assert.equal(parecePdf(enc.encode("%PDF-1.7\n...")), true);
  assert.equal(parecePdf(enc.encode("lixo antes %PDF-1.4")), true);
  assert.equal(parecePdf(enc.encode("isto não é pdf")), false);
  assert.equal(parecePdf(new Uint8Array(0)), false);
});
