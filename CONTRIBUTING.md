# Como contribuir

Horizonte Vermelho é uma oficina acadêmica com regras pedagógicas, narrativas e técnicas integradas. Mudanças devem preservar essa coerência.

## Preparação

```bash
pnpm install --frozen-lockfile
cp .env.example .env.local
pnpm dev
```

Use `VITE_DATA_MODE=local` quando não precisar testar aparelhos diferentes.

## Fluxo recomendado

1. Crie uma branch curta a partir de `main`;
2. faça uma mudança por vez;
3. acrescente ou atualize testes;
4. execute a verificação completa;
5. abra um pull request explicando o impacto pedagógico, visual e técnico.

```bash
pnpm validate:questions
pnpm typecheck
pnpm test
pnpm build
pnpm test:emulator
```

## Regras do projeto

- Não altere a arquitetura, a narrativa ou as regras pedagógicas sem registrar a decisão;
- não publique credenciais ou arquivos locais;
- não inclua assets sem procedência e licença verificáveis;
- toda frase exibida ao público deve começar com letra maiúscula;
- preserve o funcionamento responsivo e o modo de movimento reduzido;
- não dependa exclusivamente de cor para comunicar estado;
- alterações no banco de questões devem permanecer dentro do escopo de sequências, PA e PG aprovado pela equipe;
- mudanças no Firebase devem ser verificadas no emulador antes de qualquer deploy.

## Pull requests

O pull request deve informar:

- problema resolvido;
- telas e fluxos afetados;
- testes executados;
- impacto no Firebase;
- impacto de acessibilidade;
- capturas antes e depois, quando houver alteração visual.
