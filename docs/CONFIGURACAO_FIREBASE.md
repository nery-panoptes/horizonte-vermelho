# Configuração do Firebase

## Desenvolvimento local sem Firebase

Crie `.env.local` com:

```env
VITE_DATA_MODE=local
```

Nesse modo, abas do mesmo navegador usam `localStorage` e `BroadcastChannel`.

## Aparelhos diferentes

Para TV, Controle e celulares reais, copie `.env.example` para `.env.local` e preencha:

```env
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_DATABASE_URL=
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_STORAGE_BUCKET=
VITE_FIREBASE_MESSAGING_SENDER_ID=
VITE_FIREBASE_APP_ID=
VITE_DATA_MODE=firebase
```

Depois copie `.firebaserc.example` para `.firebaserc` e substitua o identificador de exemplo pelo projeto correto.

## Serviços necessários

- Firebase Authentication com autenticação anônima;
- Firebase Realtime Database;
- Firebase Hosting.

## Validação

```bash
pnpm test:emulator
pnpm build:firebase
pnpm preflight:firebase
```

## Deploy manual

```bash
pnpm exec firebase deploy --only database,hosting
```

Não automatize o deploy antes de concluir o ensaio físico. Nunca envie `.env`, `.env.local`, `.firebaserc` ou uma conta de serviço ao GitHub.
