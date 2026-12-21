// Ponte mínima entre o app de desktop e a página: só entrega o PDF aberto com "Abrir com".
// A página não recebe nada do Node nem caminhos de arquivo, só o nome e os bytes do PDF.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("leitorDesktop", {
  arquivoInicial: () => ipcRenderer.invoke("arquivo-inicial"),
  aoAbrir: (funcao) => {
    if (typeof funcao !== "function") return;
    ipcRenderer.on("abrir-arquivo", (_evento, dados) => funcao(dados));
  },
});
