# Segurança

Revisão feita em 21/12/2026, na criação do app. Um leitor de PDF abre arquivos que vêm de qualquer lugar (e-mail, WhatsApp, sites),
então o cuidado principal é que um PDF malicioso não consiga fazer nada além de ser mostrado, e que os PDFs da pessoa não saiam do aparelho.

## PDFs de terceiros

| Ponto | Proteção |
|---|---|
| Código dentro do PDF | O PDF.js roda com `isEvalSupported: false` (corrige a falha CVE-2024-4367, de 2024) e sem o motor de JavaScript de PDF (`enableScripting` desligado, o sandbox nem vai junto). Formulários XFA desligados. |
| Versão do PDF.js | 6.5.438, a mais nova em 21/12/2026. Para atualizar: subir a versão do `pdfjs-dist` no `package.json` e rodar `npm run pdfjs`. |
| Leitura do arquivo | O PDF é lido num worker separado da página. Desenho limitado a 12 milhões de pixels por página e no máximo 8 páginas desenhadas, para um PDF gigante não travar o celular. |
| CSP da página | `script-src 'self' 'wasm-unsafe-eval'`: só scripts do próprio app; o `wasm-unsafe-eval` libera apenas os decodificadores WebAssembly de imagens (JPEG 2000, JBIG2), não `eval`. `object-src 'none'`, `base-uri 'none'`, `form-action 'none'`, sem estilos inline. |
| Links | Só `https:`, `http:` e `mailto:` são aceitos (`javascript:`, `file:` e o resto são ignorados). O app mostra o endereço e pergunta antes de abrir; abre no navegador do sistema, fora do app. |
| Textos do PDF | Título, autor, sumário e nomes de arquivo aparecem como texto, nunca como HTML. |
| Arquivo que não é PDF | Recusado antes de chegar ao PDF.js (confere o `%PDF-` do começo). |
| PDF com senha | A senha é digitada num campo do app, vai só para o PDF.js e não é guardada. |

## Arquivos e dados

| Ponto | Proteção |
|---|---|
| Internet | O app não faz nenhum pedido para a rede. A CSP libera `connect-src 'self'` só para ler arquivos do próprio app (as fontes padrão do PDF.js e, no Android, a cópia do PDF recebido de outro app). Sem anúncios, análise de uso ou servidor. |
| Permissões no Android | Nenhuma além da `INTERNET` que o Capacitor usa para servir a página local. Sem acesso a todos os arquivos (`MANAGE_EXTERNAL_STORAGE`), câmera ou microfone. |
| "Abrir com" no Android | O plugin aceita só `content://` (o jeito que o Android empresta um arquivo de outro app), copia até 512 MB para `cache/abertos/`, limpa a pasta ao abrir o app e só apaga arquivos dentro dela. Nome do arquivo limpo de caracteres especiais. |
| Backup automático do Android | Desligado (`allowBackup="false"` e `regras_backup.xml`): as cópias dos PDFs e a lista não vão para a nuvem do Google nem para outro aparelho. |
| Cópias guardadas | Ficam no IndexedDB do app, isolado dos outros apps. A opção pode ser desligada, e desligar apaga as cópias. "Limpar recentes" apaga a lista e as cópias. |
| Electron | `contextIsolation`, `sandbox`, sem Node na página, sem navegar para outros sites, sem menu e com todas as permissões negadas. O `preload.cjs` só entrega nome e bytes do PDF aberto pelo sistema, nunca o caminho. Uma instância só: abrir outro PDF manda para a mesma janela. |
| Chave de assinatura do Android | Nunca fica no repositório: os workflows usam secrets do GitHub (veja `PLAY-STORE.md`). |

## Não testado ainda

- Aparelho Android de verdade: abrir pelo seletor, "Abrir com" de outro app, pinça e memória com PDFs grandes.
- Associação de `.pdf` no Windows e no Linux depois de instalado (testado só passando o arquivo na linha de comando).
