// Gerado a partir de 03_ARTE_2D/identidade/propostas_claude/banco_astronautas/banco_astronautas.json (banco aprovado na D05).
// Não edite à mão: os retratos correspondentes estão em public/crew/<codigo>/.

export type CrewBankSector = "vida" | "energia" | "bio" | "com";

export interface CrewIdentity {
  code: string;
  bank: CrewBankSector;
  role: string;
  equipment: string;
  alt: string;
  altLeader: string;
}

export const CREW_BANK: readonly CrewIdentity[] = [
  {
    code: "vida-01",
    bank: "vida",
    role: "vedação de juntas e escotilhas",
    equipment: "pistola de vedação",
    alt: "Técnica de Suporte à Vida, pele marrom-escura, tranças presas em coque alto e argolas douradas. Jaqueta azul-petróleo de gola alta com arnês escuro, meia-máscara respiratória de filtros ciano pendurada no pescoço e cilindro de filtro nas costas. Segura uma pistola de vedação.",
    altLeader: "Técnica de Suporte à Vida, pele marrom-escura, tranças presas em coque alto e argolas douradas. Jaqueta azul-petróleo de gola alta com arnês escuro, meia-máscara respiratória de filtros ciano pendurada no pescoço e cilindro de filtro nas costas. Segura uma pistola de vedação. Usa braçadeira marfim de liderança no braço."
  },
  {
    code: "vida-02",
    bank: "vida",
    role: "leitura de sensores atmosféricos",
    equipment: "analisador de gases",
    alt: "Técnico de Suporte à Vida, pele clara, cabelo grisalho com entradas, bigode e óculos retangulares, porte largo. Jaqueta azul-petróleo com arnês e meia-máscara respiratória pendurada. Segura um analisador de gases com tela e sonda curta.",
    altLeader: "Técnico de Suporte à Vida, pele clara, cabelo grisalho com entradas, bigode e óculos retangulares, porte largo. Jaqueta azul-petróleo com arnês e meia-máscara respiratória pendurada. Segura um analisador de gases com tela e sonda curta. Usa braçadeira marfim de liderança no braço."
  },
  {
    code: "vida-03",
    bank: "vida",
    role: "troca de filtros de ar",
    equipment: "cartucho de filtro de ar",
    alt: "Pessoa técnica de Suporte à Vida, pele morena média, cabelo raspado nas laterais com topete escuro e brincos pequenos, porte esguio. Jaqueta azul-petróleo com arnês e meia-máscara de filtros. Carrega pela alça um cartucho de filtro de ar.",
    altLeader: "Pessoa técnica de Suporte à Vida, pele morena média, cabelo raspado nas laterais com topete escuro e brincos pequenos, porte esguio. Jaqueta azul-petróleo com arnês e meia-máscara de filtros. Carrega pela alça um cartucho de filtro de ar. Usa braçadeira marfim de liderança no braço."
  },
  {
    code: "vida-04",
    bank: "vida",
    role: "detecção de vazamentos de pressão",
    equipment: "sonda detectora de vazamento",
    alt: "Técnica de Suporte à Vida, pele morena, hijab azul-acinzentado. Jaqueta azul-petróleo com arnês, sensor de oxigênio no peito e meia-máscara respiratória. Ergue uma sonda detectora de vazamento com ponta luminosa ciano.",
    altLeader: "Técnica de Suporte à Vida, pele morena, hijab azul-acinzentado. Jaqueta azul-petróleo com arnês, sensor de oxigênio no peito e meia-máscara respiratória. Ergue uma sonda detectora de vazamento com ponta luminosa ciano. Usa braçadeira marfim de liderança no braço."
  },
  {
    code: "vida-05",
    bank: "vida",
    role: "ajuste de válvulas e pressão",
    equipment: "manômetro no cinto e chave de aperto",
    alt: "Técnico de Suporte à Vida, pele retinta, cabelo crespo em degradê e barba curta, alto e de porte largo. Jaqueta azul-petróleo com arnês e manômetro no cinto. Carrega uma chave de aperto de cabo azul.",
    altLeader: "Técnico de Suporte à Vida, pele retinta, cabelo crespo em degradê e barba curta, alto e de porte largo. Jaqueta azul-petróleo com arnês e manômetro no cinto. Carrega uma chave de aperto de cabo azul. Usa braçadeira marfim de liderança no braço."
  },
  {
    code: "energia-01",
    bank: "energia",
    role: "medição de tensão e continuidade",
    equipment: "multímetro com pontas de prova",
    alt: "Técnica de Energia, pele clara com sardas, cabelo ruivo em rabo lateral. Macacão ocre isolante com gola enrolada, ombreiras segmentadas, faixa refletiva e protetor auricular no pescoço. Segura um multímetro com pontas de prova vermelha e preta.",
    altLeader: "Técnica de Energia, pele clara com sardas, cabelo ruivo em rabo lateral. Macacão ocre isolante com gola enrolada, ombreiras segmentadas, faixa refletiva e protetor auricular no pescoço. Segura um multímetro com pontas de prova vermelha e preta. Usa braçadeira marfim de liderança no braço."
  },
  {
    code: "energia-02",
    bank: "energia",
    role: "lançamento de cabos de força",
    equipment: "carretel de cabo",
    alt: "Técnico de Energia, pele marrom-escura, cabeça raspada e barba cheia, porte largo. Macacão ocre isolante com placas segmentadas nos ombros e joelhos e luvas dielétricas longas. Carrega um carretel de cabo laranja.",
    altLeader: "Técnico de Energia, pele marrom-escura, cabeça raspada e barba cheia, porte largo. Macacão ocre isolante com placas segmentadas nos ombros e joelhos e luvas dielétricas longas. Carrega um carretel de cabo laranja. Usa braçadeira marfim de liderança no braço."
  },
  {
    code: "energia-03",
    bank: "energia",
    role: "inspeção térmica do núcleo",
    equipment: "câmera térmica do núcleo",
    alt: "Técnica de Energia, pele muito clara, cabelo prateado em corte chanel e óculos de proteção âmbar no alto da cabeça. Macacão ocre isolante com gola segmentada e ombreiras. Segura uma câmera térmica com imagem em cores quentes.",
    altLeader: "Técnica de Energia, pele muito clara, cabelo prateado em corte chanel e óculos de proteção âmbar no alto da cabeça. Macacão ocre isolante com gola segmentada e ombreiras. Segura uma câmera térmica com imagem em cores quentes. Usa braçadeira marfim de liderança no braço."
  },
  {
    code: "energia-04",
    bank: "energia",
    role: "manobra segura de chaves de alta tensão",
    equipment: "vara de manobra isolada",
    alt: "Técnico de Energia, pele marrom, cabelo crespo alto em estilo hi-top, esguio e alto. Macacão ocre isolante com ombreiras segmentadas e luvas dielétricas. Segura na vertical uma vara de manobra amarela com gancho metálico acima da cabeça.",
    altLeader: "Técnico de Energia, pele marrom, cabelo crespo alto em estilo hi-top, esguio e alto. Macacão ocre isolante com ombreiras segmentadas e luvas dielétricas. Segura na vertical uma vara de manobra amarela com gancho metálico acima da cabeça. Usa braçadeira marfim de liderança no braço."
  },
  {
    code: "energia-05",
    bank: "energia",
    role: "leitura de corrente nos barramentos",
    equipment: "alicate amperímetro",
    alt: "Pessoa técnica de Energia, pele oliva clara, cabelo curto com mecha âmbar e aparelho auditivo. Macacão ocre isolante com faixa refletiva, gola segmentada e luvas dielétricas. Segura um alicate amperímetro.",
    altLeader: "Pessoa técnica de Energia, pele oliva clara, cabelo curto com mecha âmbar e aparelho auditivo. Macacão ocre isolante com faixa refletiva, gola segmentada e luvas dielétricas. Segura um alicate amperímetro. Usa braçadeira marfim de liderança no braço."
  },
  {
    code: "bio-01",
    bank: "bio",
    role: "coleta e transporte de amostras",
    equipment: "maleta de amostras",
    alt: "Técnica de Biohabitat, pele marrom, cabelo crespo volumoso com lupa de cabeça. Jaleco claro transpassado até o joelho com vivo verde, frasco de cultura no bolso e máscara de quarentena pendurada. Carrega uma maleta de amostras com tubos coloridos.",
    altLeader: "Técnica de Biohabitat, pele marrom, cabelo crespo volumoso com lupa de cabeça. Jaleco claro transpassado até o joelho com vivo verde, frasco de cultura no bolso e máscara de quarentena pendurada. Carrega uma maleta de amostras com tubos coloridos. Usa braçadeira marfim de liderança no braço."
  },
  {
    code: "bio-02",
    bank: "bio",
    role: "cultivo e replantio",
    equipment: "bandeja de mudas",
    alt: "Técnico de Biohabitat, pele morena, cabelo e barba brancos e óculos redondos. Jaleco claro transpassado com vivo verde e luvas verde-claras. Segura uma bandeja de mudas.",
    altLeader: "Técnico de Biohabitat, pele morena, cabelo e barba brancos e óculos redondos. Jaleco claro transpassado com vivo verde e luvas verde-claras. Segura uma bandeja de mudas. Usa braçadeira marfim de liderança no braço."
  },
  {
    code: "bio-03",
    bank: "bio",
    role: "análise de culturas em laboratório",
    equipment: "pipeta e frasco de cultura",
    alt: "Técnica de Biohabitat, pele clara, cabelo loiro ondulado com faixa verde. Jaleco claro transpassado com vivo verde, máscara de quarentena pendurada e luvas verde-claras. Segura um frasco de cultura e uma pipeta.",
    altLeader: "Técnica de Biohabitat, pele clara, cabelo loiro ondulado com faixa verde. Jaleco claro transpassado com vivo verde, máscara de quarentena pendurada e luvas verde-claras. Segura um frasco de cultura e uma pipeta. Usa braçadeira marfim de liderança no braço."
  },
  {
    code: "bio-04",
    bank: "bio",
    role: "diagnóstico de plantas e quarentena",
    equipment: "tablet de leitura foliar",
    alt: "Técnico de Biohabitat, pele morena, cabelo preto liso repartido de lado. Jaleco claro transpassado com vivo verde e máscara de quarentena pendurada. Segura um tablet com leitura de folha.",
    altLeader: "Técnico de Biohabitat, pele morena, cabelo preto liso repartido de lado. Jaleco claro transpassado com vivo verde e máscara de quarentena pendurada. Segura um tablet com leitura de folha. Usa braçadeira marfim de liderança no braço."
  },
  {
    code: "bio-05",
    bank: "bio",
    role: "inspeção de folhas e raízes",
    equipment: "lupa de inspeção",
    alt: "Técnica de Biohabitat, pele retinta, locs presos em coque com fios grisalhos e faixa verde, porte largo. Jaleco claro transpassado até o joelho e luvas verde-claras. Segura uma lupa de inspeção de aro verde.",
    altLeader: "Técnica de Biohabitat, pele retinta, locs presos em coque com fios grisalhos e faixa verde, porte largo. Jaleco claro transpassado até o joelho e luvas verde-claras. Segura uma lupa de inspeção de aro verde. Usa braçadeira marfim de liderança no braço."
  },
  {
    code: "com-01",
    bank: "com",
    role: "apontamento de antena e captação de sinal",
    equipment: "antena direcional de mão",
    alt: "Técnico de Comunicação e Navegação, pele muito clara, cabelo castanho curto, barba curta e headset. Camisa grafite, colete violeta de bolsos, bandoleira e rádio com antena de chicote sobre o ombro. Ergue uma antena direcional de mão.",
    altLeader: "Técnico de Comunicação e Navegação, pele muito clara, cabelo castanho curto, barba curta e headset. Camisa grafite, colete violeta de bolsos, bandoleira e rádio com antena de chicote sobre o ombro. Ergue uma antena direcional de mão. Usa braçadeira marfim de liderança no braço."
  },
  {
    code: "com-02",
    bank: "com",
    role: "traçado de rotas e navegação",
    equipment: "tablet de rotas",
    alt: "Técnica de Comunicação e Navegação, pele marrom-escura, cabelo crespo curto, argolas e headset. Camisa grafite e colete violeta com rádio de antena no ombro. Segura um tablet com rota tracejada.",
    altLeader: "Técnica de Comunicação e Navegação, pele marrom-escura, cabelo crespo curto, argolas e headset. Camisa grafite e colete violeta com rádio de antena no ombro. Segura um tablet com rota tracejada. Usa braçadeira marfim de liderança no braço."
  },
  {
    code: "com-03",
    bank: "com",
    role: "telemetria e acompanhamento de sondas",
    equipment: "terminal de telemetria de pulso",
    alt: "Pessoa técnica de Comunicação e Navegação, pele clara dourada, cabelo preto em chanel com franja. Camisa grafite de mangas dobradas, colete violeta, terminal de telemetria no pulso e rádio de antena no ombro. Consulta um cartão de dados.",
    altLeader: "Pessoa técnica de Comunicação e Navegação, pele clara dourada, cabelo preto em chanel com franja. Camisa grafite de mangas dobradas, colete violeta, terminal de telemetria no pulso e rádio de antena no ombro. Consulta um cartão de dados. Usa braçadeira marfim de liderança no braço."
  },
  {
    code: "com-04",
    bank: "com",
    role: "varredura de interferência e radar",
    equipment: "rastreador de sinal",
    alt: "Técnico de Comunicação e Navegação, pele marrom-escura, cabelo grisalho curto, cavanhaque e óculos retangulares, porte largo. Camisa grafite, colete violeta e rádio de antena no ombro. Segura um rastreador de sinal com tela de radar.",
    altLeader: "Técnico de Comunicação e Navegação, pele marrom-escura, cabelo grisalho curto, cavanhaque e óculos retangulares, porte largo. Camisa grafite, colete violeta e rádio de antena no ombro. Segura um rastreador de sinal com tela de radar. Usa braçadeira marfim de liderança no braço."
  },
  {
    code: "com-05",
    bank: "com",
    role: "instalação de retransmissores de campo",
    equipment: "baliza retransmissora portátil",
    alt: "Técnica de Comunicação e Navegação, pele oliva clara, cabelo castanho-escuro longo e ondulado. Camisa grafite, colete violeta, bandoleira e rádio com antena de chicote no ombro. Carrega uma baliza retransmissora portátil.",
    altLeader: "Técnica de Comunicação e Navegação, pele oliva clara, cabelo castanho-escuro longo e ondulado. Camisa grafite, colete violeta, bandoleira e rádio com antena de chicote no ombro. Carrega uma baliza retransmissora portátil. Usa braçadeira marfim de liderança no braço."
  }
];
