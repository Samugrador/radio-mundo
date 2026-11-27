# Rádio Mundo

[Acesse o Rádio Mundo](https://samugrador.github.io/radio-mundo/)

Um projeto web para descobrir e ouvir estações de rádio de diferentes partes do mundo.

Desenvolvi o Rádio Mundo como uma aplicação web para explorar e ouvir estações de rádio reais de diferentes países. Uso o diretório [Radio Browser](https://www.radio-browser.info/) para localizar as estações, e cada transmissão é reproduzida diretamente pelo servidor da emissora.

## Funcionalidades

- Sintonia aleatória de estações e reprodução pelo player integrado.
- Filtros por país e idioma, com base nos metadados do diretório.
- Filtro de qualidade mínima de áudio, de 64 a 320 kbps.
- Seleção de temas para incluir ou excluir, com atalhos para gêneros musicais e outros tipos de programação.
- Pesquisa no catálogo de tags, com carregamento incremental das opções.
- Opção para ocultar tags associadas a menos de quatro estações.
- Filtros especiais para música, temas religiosos e estações sem tags cadastradas.
- Histórico de estações da sessão, botão para voltar e prevenção de repetições recentes.
- Interface responsiva e navegação por teclado nos seletores de temas.
- Reprodução em modo CORS anônimo, com tentativas alternativas quando uma estação não é compatível.

## Dados e filtros

Uso os dados de países, idiomas, temas e taxas de transmissão publicados no Radio Browser. Como esses dados são colaborativos, podem estar ausentes, desatualizados ou incorretos.

Baseio os filtros de temas nas tags cadastradas para cada estação. Os filtros especiais de música e temas religiosos também usam essas tags; não analiso o áudio, a transcrição ou o conteúdo editorial da transmissão. O filtro de idioma depende dos idiomas informados no diretório, e o filtro de qualidade utiliza o bitrate cadastrado. O bitrate é uma medida técnica e não garante, por si só, a qualidade sonora percebida.

O filtro **Sem tag cadastrada** identifica localmente estações cujo campo de tags está vazio. Vários temas em **Quero encontrar** funcionam como alternativas; qualquer correspondência em **Quero evitar** exclui a estação.

## Serviços externos e privacidade

Consulto a API pública do [Radio Browser](https://docs.radio-browser.info/) para localizar estações. Não utilizo serviços pagos, não exijo conta ou chave de API e não mantenho backend ou banco de dados próprios. A disponibilidade da API depende da infraestrutura comunitária do serviço.

O áudio é transmitido diretamente pelos servidores das emissoras. Esses servidores podem receber o endereço IP e os dados técnicos normais da conexão. Quando a reprodução começa, também registro a sintonia no contador público do Radio Browser, usando o identificador da estação. Não solicito nome, e-mail ou localização, não crio contas e não utilizo cookies ou armazenamento persistente para dados do usuário.

Não controlo a disponibilidade, a programação, os anúncios ou o comportamento dos sites e servidores das emissoras. Se o navegador exibir uma solicitação de usuário e senha durante a sintonia, cancele-a: o Rádio Mundo não solicita credenciais.

## Segurança

Implementei uma política de segurança de conteúdo (CSP), validação dos endereços de transmissão, aceitação apenas de URLs HTTPS compatíveis com as regras locais, tratamento dos dados recebidos como conteúdo não confiável e limites para o tamanho das respostas. O player usa modo CORS anônimo e não oferece fallback para reprodução com credenciais em servidores de outras origens.

Essas medidas reduzem riscos, mas não controlam a infraestrutura de terceiros nem garantem que todas as emissoras estejam disponíveis ou configuradas corretamente. Consulte [SECURITY.md](SECURITY.md) para conhecer minha política de divulgação responsável de vulnerabilidades.

## Tecnologias

- HTML5
- CSS3 (Flexbox e Grid)
- JavaScript ES Modules e Fetch API
- Radio Browser API

Não utilizo bibliotecas JavaScript externas, fontes remotas, backend ou dependências de instalação.

## Execução local

Como o projeto utiliza módulos JavaScript e `fetch()`, execute-o por um servidor HTTP local em vez de abrir o arquivo diretamente com o protocolo `file://`.

Na pasta raiz do projeto, execute:

```bash
python -m http.server 5500
```

Em seguida, abra `http://localhost:5500` no navegador. Para encerrar o servidor, pressione `Ctrl + C` no terminal.

Também é possível utilizar qualquer servidor HTTP estático compatível, como a extensão Live Server do Visual Studio Code.

## Publicação

Você pode hospedar o Rádio Mundo em serviços compatíveis com HTML, CSS, JavaScript e HTTPS, incluindo o GitHub Pages. Para publicar, mantenha `index.html` na raiz da pasta configurada como origem do site, junto às pastas `css` e `js`.

## Estrutura do projeto

```text
radio-mundo/
├── index.html
├── css/
│   └── styles.css
├── js/
│   ├── api.js
│   └── app.js
├── .gitignore
├── .nojekyll
├── README.md
└── SECURITY.md
```

## Referências

- [Radio Browser — Diretório](https://www.radio-browser.info/)
- [Radio Browser — Documentação da API](https://docs.radio-browser.info/)
- [Radio Browser — API pública](https://api.radio-browser.info/)
