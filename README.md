<p align="center">
  <img src="public/brand/horizonte-vermelho-emblema-oficial.png" width="220" alt="Emblema oficial da Missão Horizonte Vermelho">
</p>

<h1 align="center">Horizonte Vermelho</h1>

<p align="center">
  Oficina-jogo colaborativa de sequências, progressão aritmética e progressão geométrica ambientada em uma base marciana.
</p>

> **Estado do projeto:** versão candidata à apresentação acadêmica. O código está funcional e testado, mas qualquer publicação de produção continua sendo manual até a conclusão da apresentação e do ensaio físico final.

## Sobre o projeto

Horizonte Vermelho transforma uma oficina de matemática em uma missão cooperativa. Uma onda precursora atinge a Base Horizonte, em Marte, antes da chegada de uma tempestade solar. Quatro setores precisam resolver problemas matemáticos, recuperar recursos e reativar o Escudo Hélios.

O sistema sincroniza experiências diferentes:

- **Estação/TV:** mapa vivo da base, narrativa, alertas e consequências;
- **Controle administrativo:** fases, tempo, pausas, recursos e contingências;
- **Terminais dos setores:** cadastro, questões, eventos e votação;
- **Modo local:** ensaios e diagnóstico em um único navegador.

Aplicação pública atual: [horizonte-vermelho-grupo-9.web.app](https://horizonte-vermelho-grupo-9.web.app)

## Decisões pedagógicas

- Um único celular por setor para favorecer diálogo, cálculo no papel e decisão coletiva;
- aula introdutória antes do credenciamento e da narrativa;
- credenciamento sem cronômetro;
- quatro setores com responsabilidades e informações diferentes;
- Pausa Pedagógica Global, com preservação do estado da missão;
- substituição administrativa de questão travada sem penalizar a equipe;
- recursos visuais que combinam texto, símbolo, cor e contraste;
- participação cooperativa e apoio entre integrantes diante de barreiras de acesso.

## Funcionalidades

- Cadastro de até sete participantes por setor;
- vinte identidades visuais de astronautas;
- 142 questões validadas;
- três rodadas de missão e eventos narrativos;
- contato, tradução e votação relacionados a Phi;
- cronômetros, pausas, penalidades e recursos sincronizados;
- mapa 2,5D com alertas e desfechos;
- recuperação do Controle administrativo sem apagar a sessão;
- transferência de liderança e bloqueio de segundo aparelho no mesmo setor;
- relatório final da oficina.

## Tecnologias

| Camada | Tecnologias |
| --- | --- |
| Interface | React 19, TypeScript/TSX, HTML e CSS |
| Build | Vite |
| Lógica do jogo | TypeScript e máquina de estados própria |
| Backend e sincronização | Google Firebase Authentication, Realtime Database, Hosting e Security Rules |
| QR Codes | `qrcode` |
| Testes | Vitest, Firebase Emulator Suite e ensaios automatizados em navegador |

Não existe um servidor de aplicação tradicional separado. A lógica de domínio é escrita em TypeScript e os serviços Firebase sustentam identificação, persistência e sincronização.

## Requisitos

- Node.js 22 ou superior;
- pnpm 10;
- Java 21 para os testes das regras no emulador Firebase;
- navegador moderno.

## Instalação

```bash
git clone https://github.com/SEU_USUARIO/horizonte-vermelho.git
cd horizonte-vermelho
pnpm install --frozen-lockfile
cp .env.example .env.local
pnpm dev
```

Abra `http://localhost:5173/`.

Sem configuração Firebase, utilize `VITE_DATA_MODE=local`. Esse modo sincroniza abas do mesmo navegador por `localStorage` e `BroadcastChannel`.

## Configuração do Firebase

1. Copie `.env.example` para `.env.local`;
2. preencha apenas localmente as variáveis `VITE_FIREBASE_*`;
3. copie `.firebaserc.example` para `.firebaserc` e informe o projeto Firebase;
4. não envie `.env`, `.env.local`, `.firebaserc` ou credenciais de conta de serviço ao repositório.

As instruções completas estão em [`docs/CONFIGURACAO_FIREBASE.md`](docs/CONFIGURACAO_FIREBASE.md).

## Rotas principais

| Rota | Uso |
| --- | --- |
| `/station/CODIGO` | Estação oficial e autoridade da sessão Firebase |
| `/control/CODIGO` | Controle administrativo aberto pelo QR da Estação |
| `/display/demo` | TV pública e mapa operacional no modo local |
| `/team/demo/life_support` | Terminal de Suporte à Vida |
| `/team/demo/energy` | Terminal de Energia |
| `/team/demo/biohabitat` | Terminal de Biohabitat |
| `/team/demo/communications` | Terminal de Comunicação e Navegação |
| `/admin/demo` | Painel administrativo local de ensaio |

## Verificação local

```bash
pnpm validate:questions
pnpm typecheck
pnpm test
pnpm build
pnpm test:emulator
```

A integração contínua do repositório repete essas verificações, mas **não executa deploy**.

## Publicação

O código pode ser hospedado no GitHub, enquanto a aplicação continua publicada pelo Firebase Hosting. A preparação e a lista de conferência estão em [`docs/PUBLICACAO_GITHUB.md`](docs/PUBLICACAO_GITHUB.md).

O deploy de produção é deliberadamente manual:

```bash
pnpm build:firebase
pnpm preflight:firebase
pnpm exec firebase deploy --only database,hosting
```

Execute esses comandos somente depois de validar a versão no Mac, na TV e nos quatro celulares físicos.

## Autoria e créditos

O projeto foi desenvolvido por **José Nery, Lucas Oliveira e Isis Rocha**, da disciplina Álgebra para o Ensino 1, da Universidade de Brasília.

- José Nery: concepção, desenvolvimento do programa, narrativa, direção visual, integração e testes;
- Lucas Oliveira e Isis Rocha: construção pedagógica, revisão matemática, mediação e apresentação da oficina;
- OpenAI Codex, Anthropic Claude e NVIDIA Nemotron: ferramentas de apoio em implementação, prototipagem, revisão e auditorias complementares.

Consulte [`CREDITS.md`](CREDITS.md) e [`CREDITOS_ASSETS.md`](CREDITOS_ASSETS.md).

## Segurança

Não publique chaves privadas, tokens, arquivos `.env` ou contas de serviço. Para relatar uma vulnerabilidade, siga [`SECURITY.md`](SECURITY.md).

## Licença

Nenhuma licença de reutilização foi concedida até o momento. O código pode ser consultado no repositório público, mas permanece protegido pelos direitos de seus autores até que a equipe escolha formalmente uma licença.

## Agradecimentos

José Nery agradece especialmente aos colegas de oficina **Lucas Oliveira** e **Isis Rocha**. A participação dos dois na construção pedagógica, na revisão matemática, na mediação e na apresentação foi essencial para transformar a ideia da Base Horizonte em uma oficina completa e verdadeiramente coletiva.
