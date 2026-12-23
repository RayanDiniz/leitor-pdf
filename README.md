<p align="center">
  <img src="design/icones/leitor-pdf-1024.png" alt="Ícone do Leitor de PDF" width="128">
</p>

<h1 align="center">Leitor de PDF</h1>

<p align="center">
  Leitor de PDF simples e rápido, da <b>ZinidTech</b>.<br>
  Funciona no navegador, no Android, no Linux e no Windows, sem internet, sem anúncios e sem coletar dados.
</p>

<p align="center">
  <a href="https://github.com/RayanDiniz/leitor-pdf/releases/download/teste-atual/Leitor-PDF-Android-teste.apk"><img src="https://img.shields.io/badge/Android-baixar%20APK-101114?style=flat-square&logo=android&logoColor=3DDC84" alt="Android"></a>
  <a href="https://github.com/RayanDiniz/leitor-pdf/releases/latest/download/Leitor-PDF-Windows-Instalador.exe"><img src="https://img.shields.io/badge/Windows-baixar-101114?style=flat-square&logo=windows&logoColor=white" alt="Windows"></a>
  <a href="https://github.com/RayanDiniz/leitor-pdf/releases/latest/download/Leitor-PDF-Linux.AppImage"><img src="https://img.shields.io/badge/Linux-baixar-101114?style=flat-square&logo=linux&logoColor=white" alt="Linux"></a>
</p>

<p align="center">
  <img src="play-store/captura-1-leitura.png" alt="Página de um PDF aberta no leitor" width="260">
</p>

## Baixar

A versão mais nova de cada plataforma fica em **[Releases → Latest](https://github.com/RayanDiniz/leitor-pdf/releases/latest)**,
depois da primeira versão oficial (veja [docs/VERSOES.md](docs/VERSOES.md)).

| Plataforma | Download |
|---|---|
| 🤖 Android | [APK de teste mais novo](https://github.com/RayanDiniz/leitor-pdf/releases/download/teste-atual/Leitor-PDF-Android-teste.apk) |
| 🪟 Windows | [Instalador](https://github.com/RayanDiniz/leitor-pdf/releases/latest/download/Leitor-PDF-Windows-Instalador.exe) · [Portátil, sem instalar](https://github.com/RayanDiniz/leitor-pdf/releases/latest/download/Leitor-PDF-Windows-Portatil.exe) |
| 🐧 Linux | [AppImage](https://github.com/RayanDiniz/leitor-pdf/releases/latest/download/Leitor-PDF-Linux.AppImage) · [.deb (Debian, Ubuntu, Mint)](https://github.com/RayanDiniz/leitor-pdf/releases/latest/download/Leitor-PDF-Linux.deb) |

O APK do Android é sempre o teste mais novo da `main` (atualizado a cada mudança, sem precisar lançar versão).
Os instaláveis de Windows e Linux saem na versão oficial mais nova; veja [docs/VERSOES.md](docs/VERSOES.md).

No Android, permita instalar apps desta fonte quando o celular pedir. No Windows, se aparecer o aviso do SmartScreen,
clique em **Mais informações** e depois em **Executar assim mesmo**.

## Recursos

- **Abrir:** pelo seletor de arquivos do sistema, por "Abrir com" e "Compartilhar" de outros apps no Android, por "Abrir com" no computador ou arrastando o arquivo para a janela.
- **Ler:** páginas em rolagem contínua, zoom com dois dedos, toque duplo, botões ou Ctrl + roda do mouse. Um toque esconde as barras.
- **Buscar no texto:** acha com ou sem acento e frases que passam para a linha de baixo, marca cada ocorrência e pula entre elas.
- **Navegar:** miniaturas de todas as páginas, sumário do PDF, ir para a página pelo número e links internos.
- **Recentes:** lista com capa, página em que você parou e tamanho. Abre de novo de onde parou.
- **Modo noturno** das páginas (fundo escuro e letras claras), **PDFs com senha** e **informações** do documento.
- Seleção e cópia de texto. Links para sites só abrem no navegador depois de perguntar.
- Funciona sem internet. Sem anúncios, sem conta, sem permissões especiais e sem coleta de dados ([política de privacidade](web/politica-de-privacidade.html)).

## Estrutura

```
web/            o app em HTML, CSS e JavaScript: o site e a base de todas as plataformas
web/vendor/     PDF.js da Mozilla (Apache 2.0), copiado para funcionar sem internet
android/        app Android (Capacitor), com o plugin que recebe o PDF de outros apps
desktop/        apps de desktop (Electron): electron/ comum, linux/ e windows/ com os recursos de cada um
play-store/     textos e imagens da página da Play Store
design/icones/  ícone do Leitor de PDF e o gerador de todos os tamanhos
tests/          testes da busca, das páginas, dos recentes e dos links
docs/           documentação
```

Detalhes em [docs/ESTRUTURA.md](docs/ESTRUTURA.md).

## Desenvolvimento

Precisa do Node 24. O Android pede também o JDK 21 e o Android SDK.

```bash
npm install
npm test                 # testes das funções do leitor
npm run desktop          # abre o app de desktop
npm run desktop:linux    # gera AppImage e .deb em dist/
npm run desktop:windows  # gera o instalador e o portátil em dist/
npm run android:apk      # gera o APK de debug
npm run pdfjs            # copia de novo o PDF.js para web/vendor/ (depois de atualizar o pdfjs-dist)
```

Para testar no navegador, sirva a pasta `web/` num endereço local (por exemplo `npx serve web`). Abrir o `index.html` direto do disco
não funciona no navegador, porque o PDF.js é um módulo JavaScript.

## Documentação

- [Estrutura e decisões](docs/ESTRUTURA.md)
- [Análise de segurança](docs/SEGURANCA.md)
- [Versões oficiais e downloads](docs/VERSOES.md)
- [Publicar na Play Store](docs/PLAY-STORE.md)
- [Ícone e estilo](design/icones/ESTILO.md)

## Licença

O código do app segue a licença do repositório (GPL v3, arquivo `LICENSE`). O PDF.js, em `web/vendor/pdfjs/`, é da Mozilla, sob a licença Apache 2.0,
e as fontes padrão e os mapas de caracteres que vêm com ele têm as licenças nas próprias pastas.

## Ajude o projeto

Para apoiar o trabalho, você pode enviar um Pix pelo link https://livepix.gg/rayandiniz
