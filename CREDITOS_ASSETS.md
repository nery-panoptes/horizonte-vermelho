# Créditos e licenças dos assets · Horizonte Vermelho

Este arquivo lista a origem e a licença de cada asset final do aplicativo. Ele acompanha o aplicativo em qualquer publicação.

## Regras

- Entram só síntese original do projeto e arquivos CC0.
- CC BY entraria apenas se fosse indispensável, com crédito completo aqui. **Nenhum arquivo CC BY foi usado.**
- CC BY-SA, GPL e arquivos sem procedência nunca entram.
- Nenhum arquivo contém chuva, sirene contínua, buzina de submarino ou tagarelice de robô.
- A voz de Phi é síntese original em Web Audio. Nenhum sample é usado como fala.

## Áudio

Todos os arquivos estão em `public/audio/`: AAC em `.m4a`, mono, 48 kHz, 64 kbit/s.

Eles são gerados por `ferramentas/audio/gerar_sons.py` a partir de uma semente fixa. Os derivados CC0 partem da biblioteca de estudo da D05, em `03_ARTE_2D/referencias/delegacao_05/audio_estudo/`.

### Sons originais do projeto

Sintetizados do zero com numpy. Não há obra de terceiros.

| Arquivo | Duração | Uso | Conteúdo |
|---|---|---|---|
| `amb_base.m4a` | 12 s, laço | base estável | zumbido grave de 55 Hz com harmônicos e ar filtrado |
| `amb_life_support.m4a` | 8 s, laço | ambiente do Suporte à Vida | ventilação com respiração mecânica lenta |
| `amb_energy.m4a` | 8 s, laço | ambiente da Energia | zumbido de 62,5 Hz e bolhas do núcleo |
| `amb_biohabitat.m4a` | 8 s, laço | ambiente do Biohabitat | gotejamento e bomba d'água suave |
| `amb_comms.m4a` | 8 s, laço | ambiente da Comunicação | estática leve e relés |
| `amb_contamination.m4a` | 6 s, laço | contaminação na quarentena | depurador de ar pulsante e leito grave |
| `radar_loop.m4a` | 2 s, laço | varredura do radar | ping de 600 Hz com cauda |
| `shield_hum.m4a` | 4 s, laço | Escudo Helios ativo | zumbido estável de 60 Hz com brilho leve |
| `precursor_wave.m4a` | 3,2 s | onda precursora | clarão de ruído com queda de agudos, pancada grave e interferência |
| `power_down.m4a` | 2,6 s | queda de energia | varredura descendente e quatro baques em sequência |
| `reboot_partial.m4a` | 1,9 s | reinicialização parcial | três subidas curtas e zumbido estável |
| `quarantine_seal.m4a` | 2,4 s | quarentena | sopro pneumático, vedação e trava |

**Licença:** obra original do projeto Horizonte Vermelho.

### Sons derivados de arquivos CC0

CC0 1.0 dispensa atribuição. Os créditos ficam aqui por transparência e para rastrear a origem.

| Arquivo | Origem | Autor | Página | Licença | Modificações |
|---|---|---|---|---|---|
| `storm_wind.m4a` | "wind1" (arquivo `wind1.wav`) | Luke.RUSTLTD | https://opengameart.org/content/wind1 | CC0 1.0 | trecho de 10 a 33 s; passa-baixas em 750 Hz; laço de 20 s com emenda cruzada de 2,5 s |
| `storm_approach.m4a` | "wind1" (arquivo `wind1.wav`) | Luke.RUSTLTD | https://opengameart.org/content/wind1 | CC0 1.0 | trecho de 40 a 46 s; filtro que abre de 300 Hz a 1,4 kHz; crescendo; somado a um ronco grave original |
| `impact_external.m4a` | "Muffled Distant Explosion" | NenadSimic | https://opengameart.org/content/muffled-distant-explosion | CC0 1.0 | mono; passa-baixas em 900 Hz; pico em −4 dBFS; cauda de 0,6 s |
| `shield_charge.m4a` | "Space Ship Shield Sounds", arquivo 4 | bart | https://opengameart.org/content/space-ship-shield-sounds | CC0 1.0 | mono; pico em −6 dBFS; rampas de entrada e saída |
| `electric_fail.m4a` | "Electric Buzz" (arquivo `buzz.ogg`) | themightyglider | https://opengameart.org/content/electric-buzz | CC0 1.0 | mono; faixa de 120 Hz a 7 kHz; pico em −9 dBFS |

### Sons sintetizados em tempo real

Não são arquivos. O navegador os gera em Web Audio (`src/audio/synth.ts` e `src/audio/phiSpeech.ts`):

- acerto, erro, pista e missão concluída;
- início do cronômetro, radar restaurado e detecção da Épsilon-21;
- abertura, tradução e fechamento da transmissão de Phi;
- abertura, voto e fechamento da votação;
- empate e Protocolo Hipátia, recusa e alarme curto;
- aviso da Pausa Pedagógica;
- os quatro desfechos;
- a fala de Phi.

**Licença:** obra original do projeto. A fala de Phi usa escala, contorno e timbre próprios, sem sample nem sequência reconhecível de outra obra. Os sinais de abertura e fechamento ficam em 1320 e 1480 Hz, longe dos tons Quindar da NASA (2525 Hz).

## Arquivos de estudo que não entraram

Ficam só na biblioteca de estudo e nunca no aplicativo:

- "Rain + Long Thunder" e "Rain and Thunder Loop": têm chuva;
- "Storm & Siren": tem sirene e não há stems para separar;
- sirene contínua e buzina de submarino: contraexemplos;
- "Robot Chatter SFX Pack": contraexemplo de ritmo, mecânico demais;
- "Force field electric hum": licença múltipla com CC BY-SA, substituído por `shield_hum.m4a` original;
- todos os candidatos de voz: a fala de Phi é síntese original.
