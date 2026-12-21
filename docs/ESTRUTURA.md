# Estrutura do repositório

O Leitor de PDF é um app web feito com HTML, CSS e JavaScript puro, com o PDF.js da Mozilla para desenhar as páginas.
Esse mesmo código vira o site, o app Android e os apps de desktop. Cada plataforma tem a sua pasta, e o que é comum fica em `web/`.
É o mesmo modelo da Calculadora, da Câmera, do Autenticador e dos outros apps simples da ZinidTech.

```
leitor-pdf/
├── web/                         Base de tudo: o site e o conteúdo dos apps
│   ├── index.html               recentes, leitor, busca, menu, miniaturas, sumário, informações, opções e diálogo
│   ├── css/zt-apps.css          padrão visual dos apps ZinidTech (cores, fonte, componentes)
│   ├── css/style.css            o que é só do leitor (páginas, camada de texto, miniaturas)
│   ├── css/politica.css         estilo da política de privacidade
│   ├── js/zt-comum.js           funções comuns dos apps (avisos, dados no aparelho, ícones)
│   ├── js/util.mjs              busca sem acento, número de página, tamanhos, limites dos recentes, links (sem tela, testado)
│   ├── js/app.js                telas, abrir arquivos, desenhar páginas, zoom, busca, recentes
│   ├── vendor/pdfjs/            PDF.js 6.5.438 (versão legacy), fontes padrão, mapas de caracteres e decodificadores WebAssembly
│   ├── fontes/                  fonte Inter (vai junto, funciona sem internet) e a licença dela
│   ├── icone.svg                ícone da aba do navegador
│   └── politica-de-privacidade.html
├── android/                     App Android (projeto nativo do Capacitor)
│   └── app/src/main/java/com/rayandiniz/leitorpdf/
│       ├── MainActivity.java         registra o plugin abaixo
│       └── ArquivoAbertoPlugin.java  recebe o PDF de "Abrir com" e "Compartilhar" e entrega para a página
├── desktop/                     Apps de desktop (Electron)
│   ├── electron/main.cjs        janela do app, comum a Linux e Windows; recebe o PDF de "Abrir com"
│   ├── electron/preload.cjs     ponte mínima: só entrega o nome e os bytes do PDF aberto pelo sistema
│   ├── linux/icon.png           recurso só do Linux (AppImage e .deb)
│   └── windows/icon.ico         recurso só do Windows (instalador e portátil)
├── scripts/copiar-pdfjs.mjs     copia o PDF.js do node_modules para web/vendor/pdfjs/
├── play-store/                  Textos, ícone, destaque e capturas da página da Play Store
├── design/icones/               Ícone do Leitor de PDF e o script que gera todos os tamanhos
├── tests/                       Testes das funções do leitor (npm test)
├── docs/                        Esta documentação
├── .github/workflows/           Builds, APK de teste, AAB da loja e versões oficiais
├── capacitor.config.json        Configuração do app Android (lê a pasta web/)
├── netlify.toml                 Publica só a pasta web/, se um site for ligado, e define os cabeçalhos de segurança
└── package.json                 Comandos (npm run ...) e configuração do empacotamento do desktop
```

## Como cada plataforma usa a pasta web/

| Plataforma | Como funciona | Comando |
|---|---|---|
| Site | Nenhum site da Netlify está ligado a este repositório. Se for ligado, ele publica `web/` (ver `netlify.toml`) | automático a cada push na `main` |
| Android | O Capacitor copia `web/` para dentro do app | `npm run android:sync` e `npm run android:apk` |
| Linux | O Electron abre `web/index.html` numa janela | `npm run desktop` e `npm run desktop:linux` |
| Windows | O mesmo app do Electron, empacotado para Windows | `npm run desktop:windows` |

## Como o app funciona

- **Abrir:** o botão usa o seletor de arquivos do sistema (sem permissão de armazenamento). No Android, "Abrir com" e "Compartilhar"
  entregam o arquivo ao plugin `ArquivoAberto`, que copia para o cache do app; a página lê a cópia e manda apagar. No computador, o
  sistema passa o caminho do arquivo ao app (associação de `.pdf` no instalador), e o `preload.cjs` entrega só o nome e os bytes.
  Arrastar o arquivo para a janela também abre.
- **Páginas:** cada página é um retângulo do tamanho certo; só as que estão perto da tela são desenhadas (no máximo 8 de uma vez),
  em resolução de tela e com limite de 12 milhões de pixels por página, para não estourar a memória do celular.
- **Zoom:** de 50% a 500%. Com dois dedos, a página aumenta na hora (CSS) e é redesenhada nítida ao soltar. O ponto sob os dedos
  continua no mesmo lugar.
- **Busca:** lê o texto de todas as páginas com o PDF.js, procura sem acento e sem diferença de maiúscula (`util.mjs`) e marca os
  trechos na camada de texto. Mostra o primeiro achado a partir da página atual assim que encontra.
- **Recentes:** até 20 na lista. Com a opção ligada, até 12 PDFs (100 MB cada, 300 MB no total) ficam com cópia no IndexedDB para abrir
  de novo pela lista. Tirar da lista tem Desfazer; a cópia só é apagada quando o aviso some.
- **Voltar:** cada tela e folha entra no histórico da página, então o botão voltar do Android, o Esc e o voltar do navegador fecham
  a de cima.
- **Teclado (computador):** Ctrl+O abre, Ctrl+F busca, Ctrl + e Ctrl − dão zoom, Ctrl+0 ajusta à largura, Home e End vão ao início
  e ao fim, setas trocam de página.

## Onde os dados ficam

| Chave | O que guarda |
|---|---|
| `localStorage` `leitorpdf.recentes` | lista de recentes: nome, tamanho, páginas, última página, data e uma capa pequena (JPEG) |
| `localStorage` `leitorpdf.opcoes` | guardar cópias (sim/não) e modo noturno |
| IndexedDB `leitor-pdf`, tabela `arquivos` | as cópias dos PDFs, pela impressão digital (SHA-256) de cada arquivo |

## Decisões

- **PDF.js em vez de um visualizador nativo.** O mesmo código mostra o PDF no Android, no Linux, no Windows e no site, com busca e seleção
  de texto. É o leitor do Firefox, mantido pela Mozilla. Vai copiado em `web/vendor/` (5,7 MB) para funcionar sem internet.
- **Versão legacy do PDF.js.** Ela traz adaptações para navegadores mais antigos, o que ajuda nos WebViews de Androids antigos.
- **Módulos JavaScript.** Os outros apps usam scripts clássicos, mas o PDF.js só existe como módulo. Funciona no app Android
  (`https://localhost`), no Electron e no site; só não funciona abrindo o `index.html` direto do disco num navegador.
- **Sem permissão de armazenamento.** A Play Store só libera "acesso a todos os arquivos" para gerenciadores de arquivos e similares.
  O seletor do sistema e "Abrir com" bastam para um leitor, e ninguém precisa dar permissão nenhuma.
- **Lista de recentes com cópia.** Pelo seletor do sistema, o app não consegue abrir o mesmo arquivo de novo depois. A cópia resolve
  isso e pode ser desligada nas opções (desligar apaga as cópias).
- **Sem exportar e importar.** O padrão dos apps pede exportar e importar os dados em `.json`; aqui os dados são os próprios PDFs,
  que já estão no aparelho, então ficou de fora.
- **Nomes fixos nos instaláveis.** Cada versão oficial usa os mesmos nomes de arquivo (`Leitor-PDF-...`), então o link de
  "baixar a última versão" no README nunca muda.

## Antes deste app

Este repositório guardava o `simmpa-backend` (uma API em Node com Express e Sequelize, três arquivos em `src/`). A versão atual da API
do SIMMPA está no repositório `simmpa`, na pasta `api/`. O código antigo continua na `main` até o merge desta mudança, e o histórico de
commits continua aqui no Git.

Veja também `SEGURANCA.md`, `VERSOES.md` e `PLAY-STORE.md`.
