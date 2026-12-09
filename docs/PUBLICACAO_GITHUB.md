# Preparação para publicação no GitHub

## Estratégia

Este diretório é a raiz do repositório. A pasta completa da oficina não deve ser versionada, pois contém apresentações, auditorias, temporários e materiais acadêmicos que não são necessários para executar o aplicativo.

O código fica no GitHub. A aplicação pública continua no Firebase Hosting.

## Antes do primeiro push

- [ ] Confirmar com José Nery, Lucas Oliveira e Isis Rocha se o repositório será público ou privado;
- [ ] decidir a licença do código;
- [ ] revisar `git status` e `git diff --cached`;
- [ ] confirmar que `.env`, `.env.local` e `.firebaserc` estão ignorados;
- [ ] procurar chaves privadas, tokens e contas de serviço;
- [ ] executar a suíte completa;
- [ ] conferir os créditos e as licenças dos assets;
- [ ] confirmar que nenhum arquivo ultrapassa o limite normal do GitHub;
- [ ] fazer o primeiro push sem configurar deploy automático.

## Criar o repositório no GitHub

Crie no GitHub um repositório vazio chamado `horizonte-vermelho`. Não adicione README, licença ou `.gitignore` pelo site, pois esses arquivos já existem localmente.

Depois conecte o repositório:

```bash
git remote add origin git@github.com:SEU_USUARIO/horizonte-vermelho.git
git push -u origin main
```

Alternativa por HTTPS:

```bash
git remote add origin https://github.com/SEU_USUARIO/horizonte-vermelho.git
git push -u origin main
```

## Publicação do aplicativo

Enviar código ao GitHub não publica uma nova versão no Firebase. O deploy permanece manual e separado:

```bash
pnpm build:firebase
pnpm preflight:firebase
pnpm exec firebase deploy --only database,hosting
```

## Automação incluída

O workflow `.github/workflows/ci.yml` instala dependências e executa validação das questões, typecheck, testes, build e testes das regras no emulador.

Ele não contém credenciais e não faz deploy.
