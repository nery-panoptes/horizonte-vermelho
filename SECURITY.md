# Política de segurança

## Como relatar uma vulnerabilidade

Não abra uma issue pública contendo credenciais, dados de sessão, caminhos de exploração ou informações de participantes.

Use a função **Report a vulnerability** na aba **Security** do repositório GitHub. Se o repositório ainda não possuir Security Advisories habilitados, entre em contato diretamente com a equipe antes de publicar detalhes.

Inclua:

- versão ou commit afetado;
- rota e papel do aparelho afetado;
- passos mínimos para reprodução;
- impacto observado;
- capturas sem dados pessoais;
- sugestão de correção, quando disponível.

## Informações que nunca devem ser versionadas

- arquivos `.env` e `.env.local`;
- chaves privadas ou contas de serviço Google;
- tokens de acesso pessoal;
- credenciais de GitHub Actions;
- exportações reais do Realtime Database;
- dados identificáveis dos participantes.

## Firebase

A configuração web do cliente não substitui as regras de segurança. Toda alteração em `database.rules.json` deve passar pelos testes do emulador antes do deploy.
