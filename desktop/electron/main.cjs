// App de desktop do Leitor de PDF (o mesmo para Linux e Windows).
// Abre a versão web (pasta web/) numa janela, com o Electron travado: sem Node na página, sem abrir outros sites
// e sem nenhuma permissão (câmera, microfone, localização...). O único caminho do sistema para a página é o
// preload.cjs, que entrega o PDF aberto com "Abrir com" ou arrastado para o ícone do app.
const { app, BrowserWindow, ipcMain, session, shell } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

app.commandLine.appendSwitch("lang", "pt-BR");

const PAGINA = path.join(__dirname, "..", "..", "web", "index.html");
const ICONE = path.join(__dirname, "..", "linux", "icon.png");
const MAX_BYTES = 512 * 1024 * 1024;

let janela = null;
let arquivoInicial = pdfDosArgumentos(process.argv);

// Acha um .pdf nos argumentos (o sistema passa o caminho do arquivo ao abrir com o app).
function pdfDosArgumentos(argv) {
  for (const arg of argv.slice(1)) {
    if (!arg || arg.startsWith("-") || !/\.pdf$/i.test(arg)) continue;
    try {
      const caminho = path.resolve(arg);
      if (fs.statSync(caminho).isFile()) return caminho;
    } catch (e) { /* não existe */ }
  }
  return null;
}

function lerPdf(caminho) {
  if (!caminho) return null;
  try {
    const info = fs.statSync(caminho);
    if (!info.isFile() || info.size > MAX_BYTES) return null;
    return { nome: path.basename(caminho), bytes: new Uint8Array(fs.readFileSync(caminho)) };
  } catch (e) {
    return null;
  }
}

// Um app só: abrir outro PDF com o app já aberto manda o arquivo para a mesma janela.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", (_evento, argv) => {
    const caminho = pdfDosArgumentos(argv);
    if (!janela) return;
    if (janela.isMinimized()) janela.restore();
    janela.focus();
    const dados = lerPdf(caminho);
    if (dados) janela.webContents.send("abrir-arquivo", dados);
  });
}

// macOS: abrir arquivo pelo Finder.
app.on("open-file", (evento, caminho) => {
  evento.preventDefault();
  if (janela) {
    const dados = lerPdf(caminho);
    if (dados) janela.webContents.send("abrir-arquivo", dados);
  } else {
    arquivoInicial = caminho;
  }
});

ipcMain.handle("arquivo-inicial", (evento) => {
  if (!janela || evento.sender !== janela.webContents) return null;
  const dados = lerPdf(arquivoInicial);
  arquivoInicial = null; // entrega uma vez só
  return dados;
});

function criarJanela() {
  janela = new BrowserWindow({
    width: 1000,
    height: 820,
    minWidth: 360,
    minHeight: 520,
    title: "Leitor de PDF",
    backgroundColor: "#101114",
    icon: process.platform === "linux" ? ICONE : undefined,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
    },
  });
  janela.removeMenu();
  janela.on("page-title-updated", (evento) => evento.preventDefault());
  janela.on("closed", () => { janela = null; });

  // Links: só https, http e e-mail, e sempre no navegador do sistema (a página já perguntou antes).
  // A política de privacidade é uma página do próprio app e abre numa janela simples, sem Node.
  janela.webContents.setWindowOpenHandler(({ url }) => {
    if (/^(https?:|mailto:)/i.test(url)) shell.openExternal(url);
    else if (url.startsWith("file://") && url.endsWith("/politica-de-privacidade.html")) {
      return { action: "allow", overrideBrowserWindowOptions: { autoHideMenuBar: true, backgroundColor: "#101114", webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } } };
    }
    return { action: "deny" };
  });
  janela.webContents.on("will-navigate", (evento, url) => {
    if (url !== janela.webContents.getURL()) evento.preventDefault();
  });

  janela.loadFile(PAGINA);
}

app.whenReady().then(() => {
  // Nenhuma permissão é liberada: o leitor não usa câmera, microfone, localização nem notificações.
  session.defaultSession.setPermissionRequestHandler((_conteudo, _permissao, responder) => responder(false));
  session.defaultSession.setPermissionCheckHandler(() => false);

  criarJanela();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) criarJanela();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
