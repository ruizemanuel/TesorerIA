import type { ReactNode } from "react";
import type { Dictionary } from "./es";

const SOMEONE = "alguém";
const NEW_ACCOUNT = "uma conta nova";

/** The two stand-ins for a name, as they read where they start a sentence. */
const STAND_INS = new Map([
  [SOMEONE, "Alguém"],
  [NEW_ACCOUNT, "Uma conta nova"],
]);

/** Capitalizes a stand-in where it starts a sentence, and leaves a member's name as they wrote it (spec, 9.3). */
const sentenceStart = (who: string) => STAND_INS.get(who) ?? who;

/**
 * Everything the web says in Brazilian Portuguese, the one a fund of Brazil speaks (Country.dictionary, spec, 8),
 * written sentence by sentence from the neutral Spanish: você, "dinheiro", "reais", and none of Argentina's or
 * Mexico's words. What changes by country (the Pix key, the token, the clock) comes in as a value, from COUNTRIES.
 * What the group wrote (the agreed expense, a note) follows "com" or goes in parentheses, which never contract with
 * its article ("com a quadra"). The off-ramp's button is ours, "Vender com Ripio"; Ripio's app keeps its own
 * ("Depositar"), though a page of Brazil never names the app. A native speaker's review set the words that carry
 * the money: it goes in with "Contribuir" ("Contribuir com R$ 30", a "contribuição"), never the investor's "aportar",
 * while the week's due is still "pagar a cota"; the agent "reembolsa" an expense and "devolve" money; and it goes out
 * to the bank with "Sacar via Pix", into "a sua conta do banco".
 */
export const pt: Dictionary = {
  locale: "pt",
  meta: {
    description: "O dinheiro do grupo, sem tesoureiro.",
    publicDescription: (fund: string) => `${fund}, ao vivo: quanto tem no fundo, quem pagou a cota e o que o agente fez.`,
    invitationTitle: (fund: string) => `Convite para ${fund}`,
    invitationDescription: "Participe do fundo do grupo na TesorerIA.",
    imageAlt: "TesorerIA: o dinheiro do grupo, sem tesoureiro.",
  },
  language: {
    label: "Idioma",
  },
  common: {
    you: " (você)",
    confirm: "Confirme com sua digital, seu rosto ou o PIN do celular",
    sending: "Enviando…",
    member: (n: number) => `Membro ${n}`,
  },
  errors: {
    logIn: "Entre com sua passkey.",
    fundNotFound: "Não encontramos esse fundo.",
    badRequest: "Algum dado está faltando ou não é válido.",
    failed: "Algo deu errado. Tente de novo.",
    onItsWay: "Sua operação está a caminho. Em alguns minutos ela vai aparecer aqui: não envie de novo.",
    cancelled: "Você cancelou a confirmação. Tente de novo.",
    generic: "Não foi possível concluir. Tente de novo daqui a pouco.",
    noPasskey: "Não foi possível entrar. Se sua passkey não aparecer, tente pelo celular onde você criou sua conta.",
    wrongPasskey: "Sua passkey não corresponde à sua conta. Entre de novo.",
    notCompleted: "Não foi possível concluir a operação. Nenhum valor foi movimentado.",
    accountSponsorCap:
      "Sua conta chegou ao limite de operações que a TesorerIA paga neste mês. Nenhum valor foi movimentado. Fale com a gente que nós liberamos.",
    sponsorCap: "A TesorerIA chegou ao limite de operações que paga neste mês. Nenhum valor foi movimentado. Fale com a gente que nós liberamos.",
    amountFormat: (whole: string, cents: string) => `Digite como ${whole} ou ${cents}.`,
    amountTooBig: (max: string) => `Não pode passar de ${max}.`,
    notInAFund: "Você não está em nenhum fundo.",
    agentJustRan: "O agente acabou de agir. Tente de novo daqui a pouco.",
    notYourDraft: "Esse rascunho não é seu.",
    countryNotOffered: "Ainda não é possível criar fundos desse país.",
  },
  checks: {
    personName: "Digite seu nome, com até 30 caracteres.",
    personEmail: "Esse e-mail não parece válido.",
    fundName: "Digite um nome para o fundo, com até 40 caracteres.",
    agreedExpense: "Digite qual é a despesa combinada, com até 40 caracteres.",
    feeZero: "A cota tem que ser maior que zero.",
    capZero: "O limite tem que ser maior que zero.",
    feeTooBig: (max: string) => `A cota não pode passar de ${max}.`,
    capTooBig: (max: string) => `O limite não pode passar de ${max}.`,
    capAboveFundCap: (cap: string) => `O limite semanal não pode passar do limite do fundo, de ${cap}.`,
    feeUnreadable: (whole: string, cents: string) => `Não entendemos a cota. Digite como ${whole} ou ${cents}.`,
    capUnreadable: (whole: string, cents: string) => `Não entendemos o limite. Digite como ${whole} ou ${cents}.`,
  },
  funds: {
    badInvite: "Esse link de convite não é válido.",
    alreadyMember: "Você já faz parte deste fundo.",
    liveFull: "O fundo já tem 10 membros, que é o máximo.",
    manyRequests: "Já há muitos pedidos para participar deste fundo. Tente daqui a alguns dias.",
    alreadyCreated: "O fundo já foi criado.",
    onlyCreator: "Só quem montou o fundo pode criar.",
    beingCreated: "O fundo está sendo criado neste momento. Tente daqui a pouco.",
    unconfirmed: "A operação ainda não foi confirmada. Tente daqui a pouco.",
    full: "O fundo já tem 10 pessoas, que é o máximo.",
    mismatch: "Já foi criado um fundo pela sua conta, mas com outros dados. Não crie de novo: você ficaria com dois.",
    accountCap: (max: number) => `Sua conta já usou as ${max} tentativas de criar um fundo que a TesorerIA paga. Fale com a gente que nós liberamos.`,
    dayCap: "Hoje já foram criados muitos fundos na TesorerIA. Tente de novo amanhã.",
    tooFewMembers: "São necessárias pelo menos 3 pessoas para criar o fundo.",
    tooManyMembers: (max: number, n: number) => `Um fundo pode ter até ${max} pessoas, e este tem ${n}.`,
    votesRange: (n: number) => `Com ${n} pessoas, os votos necessários vão de 2 a ${n - 1}.`,
    votesLocked: (votes: number) => `Você já começou a criar o fundo com ${votes} votos necessários: escolha ${votes} para continuar.`,
    createFirst: "Primeiro é preciso criar o fundo.",
    notInOperation: "Não encontramos o fundo nessa operação.",
  },
  auth: {
    late: "Demorou demais. Tente de novo.",
    badPasskey: "Não conseguimos criar sua passkey. Tente de novo.",
    taken: "Essa passkey já tem uma conta. Entre com ela.",
    unknownPasskey: "Não conseguimos reconhecer sua passkey.",
  },
  expenses: {
    amountUnreadable: "Não entendemos o valor.",
    amountZero: "O valor tem que ser maior que zero.",
    amountTooBig: (max: string) => `O valor não pode passar de ${max}.`,
    noteTooLong: (max: number) => `A observação pode ter até ${max} caracteres.`,
  },
  home: {
    title: "O dinheiro do grupo, sem tesoureiro.",
    lead: "Um fundo em reais para o seu grupo, administrado por um agente de IA com limites que ninguém pode mudar sozinho.",
    create: "Criar um fundo",
    seeReal: "Ver um fundo de verdade",
    logIn: "Entrar",
    haveFund: "Já tenho um fundo: entrar",
    live: (name: ReactNode) => <>{name}, ao vivo.</>,
    howItWorks: "Como funciona",
    steps: (hasDollar: boolean) => [
      "Você monta o fundo e convida seus amigos com um link.",
      hasDollar
        ? "Cada um paga sua cota semanal em reais por Pix pela Ripio ou em USDT de qualquer exchange."
        : "Cada um paga sua cota semanal em reais, por Pix, pela Ripio.",
      "O agente reembolsa a despesa combinada, controla quem está devendo, e o resto vai para votação.",
    ],
    rules: {
      title: "O que o agente faz por conta própria e o que vai para votação",
      // The showcase's rules, an Argentine fund on any country's portada: its USDT turn into its own currency, not reais,
      // and its expense goes in quotes, as its group wrote it.
      alone: (expense: string, cap: ReactNode) => (
        <>
          Por conta própria, o agente converte os USDT que entram para a moeda do fundo e reembolsa as despesas com “{expense}”, até {cap} por semana,
          sempre para um membro.
        </>
      ),
      vote: (fund: string, votes: number, members: number) =>
        `Todo o resto vai para votação: outro pagamento, adicionar ou tirar alguém, mudar o limite ou o agente, encerrar o fundo. Em ${fund}, são necessários ${votes} de ${members} votos.`,
      money: (contract: ReactNode) => <>O dinheiro fica no {contract}, não numa conta nossa, e ninguém pode mudar estas regras sozinho.</>,
      contractLink: "contrato do próprio fundo",
      leaving:
        "Se você sair, o grupo vota sua saída e você leva sua parte do que tem no fundo, proporcional às suas contribuições. Se o fundo for encerrado, tudo é dividido do mesmo jeito entre os que ficam.",
    },
    judges: (celo: ReactNode, contracts: ReactNode, agent: ReactNode, code: ReactNode) => (
      <>
        Roda na {celo}, com {contracts}, {agent} e {code}.
      </>
    ),
    judgesLinks: {
      celo: "Celo mainnet",
      contracts: (v1: ReactNode, v2: ReactNode) => (
        <>
          os contratos FundFactory verificados ({v1} e {v2})
        </>
      ),
      agent: "o agente registrado no ERC-8004 (#9887)",
      code: "o código aberto",
    },
  },
  notFound: {
    title: "Não encontramos essa página",
    body: "Pode ser que o link esteja errado ou que você não faça parte deste fundo.",
    home: "Ir para o início",
  },
  login: {
    title: "Entre no seu fundo",
    lead: "Use a passkey que você criou quando entrou no fundo. Seu celular vai pedir a confirmação.",
    firstTime: (create: ReactNode) => <>É sua primeira vez? Entre pelo link de convite que você recebeu, ou {create}.</>,
    createLink: "crie um fundo",
    button: "Entrar com minha passkey",
    logOut: "Sair",
    loggingOut: "Saindo…",
  },
  keyChange: {
    title: "Atualize sua passkey",
    lead: "A TesorerIA se mudou para tesoreria.finance. Crie uma passkey para o novo endereço: sua conta, seu dinheiro e seus fundos continuam os mesmos.",
    twice: "Seu celular vai pedir seu rosto ou sua digital duas vezes: uma para criar a passkey nova e outra para confirmar a troca com a de sempre.",
    button: "Atualizar minha passkey",
    resume: "Termine de atualizar sua passkey",
    later: "Agora não",
    working: "Atualizando sua passkey…",
    step: {
      create: "Criando sua passkey nova…",
      prove: "Confirme com a passkey nova que você criou antes…",
      sign: "Confirme a troca com sua passkey de sempre…",
      confirm: "Aguardando a confirmação da troca…",
    },
    waiting: "A troca está a caminho. Volte daqui a pouco.",
    done: "Pronto, sua passkey está atualizada.",
  },
  create: {
    title: "Monte o fundo do grupo",
    lead: "Depois você recebe um link para compartilhar no WhatsApp. Quando pelo menos 3 pessoas entrarem, você cria o fundo e, nessa hora, escolhe quantos votos são necessários.",
    country: "De onde é o grupo?",
    countryName: { AR: "Argentina", MX: "México", BR: "Brasil", CO: "Colômbia" },
    fundName: "Nome do fundo",
    weeklyFee: "Cota de cada um por semana",
    agreedExpense: "Despesa combinada",
    agreedExpenseHint: "O agente reembolsa sem votação, até o limite da semana.",
    weeklyCap: "Limite por semana para essa despesa",
    defaults: {
      fundNamePlaceholder: "Futebol de quinta",
      agreedExpense: "a quadra",
    },
    creating: "Criando…",
    submit: "Criar fundo",
    submitWithPasskey: "Criar minha passkey e o fundo",
  },
  deploy: {
    joined: "Já entraram",
    shareTitle: "Compartilhe este link no grupo",
    waitingForMembers: "Quando pelo menos 3 pessoas entrarem, você vai poder criar o fundo.",
    waitingForCreator: (creator: string) => `Quando todos tiverem entrado, ${creator} cria o fundo e ele começa a funcionar.`,
    votesNeeded: "Votos necessários para o que não for a despesa combinada",
    votesOption: (n: number, members: number) => `${n} de ${members}`,
    feeNote: (percent: string) =>
      `De cada contribuição, ${percent} vai para a TesorerIA, para cobrir o custo das operações do fundo. Esse percentual não muda depois que o fundo é criado.`,
    creating: "Criando fundo…",
    submit: "Criar fundo",
  },
  share: {
    whatsApp: (fundName: string, url: string) => `Participe do fundo "${fundName}" na TesorerIA: ${url}`,
    send: "Enviar pelo WhatsApp",
    copy: "Copiar o link",
    copied: "Copiado",
  },
  summary: {
    heading: (week: number, from: string, to: string) => `Resumo da semana ${week} (de ${from} a ${to})`,
    balance: (amount: string) => `O fundo tem ${amount}.`,
    paid: (paid: number, members: number) => `${paid} de ${members} pagaram a cota. Faltou pagar:`,
    paidInTotal: (paid: number, members: number) => `${paid} de ${members} pagaram a cota. Ainda devem, no total:`,
    owes: (who: string, amount: string) => `${sentenceStart(who)}: ${amount}`,
    allPaid: "Todos pagaram a cota.",
    happened: "O que aconteceu:",
    contributed: (amount: string) => `O grupo contribuiu com ${amount} no total.`,
    /** `what` is timeline.proposal.pay: "pagar R$ 30 para Ana (as bolas)". */
    approvedPayment: (what: string) => `Aprovado: ${what}.`,
    nothing: "Não houve movimentações.",
    toContribute: (link: string) => `Para pagar a cota: ${link}`,
    copy: "Copiar",
  },
  person: {
    name: "Seu nome",
  },
  invitation: {
    title: (creator: string, fund: ReactNode) => (
      <>
        {creator} convidou você para {fund}
      </>
    ),
    rules: (fee: ReactNode, cap: ReactNode, expense: string) => (
      <>
        Cada um põe {fee} por semana. O agente devolve até {cap} por semana em despesas com {expense}. Todo o resto vai para votação. Ninguém pode mudar
        isso sozinho, nem o agente.
      </>
    ),
    feeNote: (percent: string) =>
      `De cada contribuição, ${percent} vai para a TesorerIA, para cobrir o custo das operações do fundo. Esse percentual não muda depois que o fundo é criado.`,
    passkeyNote:
      "Sua conta é protegida por uma passkey (no celular aparece como “chave de acesso” ou “chave-senha”): você entra com sua digital, seu rosto ou o PIN do celular. Sem senha para decorar nem frase para anotar.",
    join: "Participar",
    alreadyJoined: (names: string) => `Já entraram: ${names}.`,
    full: "Este fundo já está completo.",
    beingCreated: "Este fundo já está sendo criado.",
    running: "Este fundo já está funcionando.",
    goToFund: "Ir para o fundo",
    request: "Pedir para participar",
    requestAgain: "Pedir de novo",
    requested:
      "Você pediu para participar. Alguém do grupo precisa propor a sua entrada, e depois o grupo vota. Quando for aprovada, você vai ver o fundo aqui.",
    proposed: (who: string, votes: number, required: number) => `${sentenceStart(who)} propôs a sua entrada. A proposta tem ${votes} de ${required} votos.`,
    expired: "Seu pedido expirou. Peça para alguém do grupo propor a sua entrada.",
  },
  timeline: {
    someone: SOMEONE,
    newAccount: NEW_ACCOUNT,
    you: "Você",
    contributed: (who: string, what: string) => `${sentenceStart(who)} contribuiu com ${what}.`,
    converted: (usdt: string, pesos: string) => `Converti os ${usdt} que entraram: deu ${pesos}.`,
    convertedLess: (usdt: string, pesos: string, diff: string, who: string | null) =>
      `Converti os ${usdt} que entraram: deu ${pesos}, ${diff} a menos do que valiam na hora da contribuição. ${who === null ? "Essa diferença fica por conta de quem contribuiu com eles." : `Essa diferença fica por conta de ${who}.`}`,
    convertedMore: (usdt: string, pesos: string, diff: string, who: string | null) =>
      `Converti os ${usdt} que entraram: deu ${pesos}, ${diff} a mais do que valiam na hora da contribuição. ${who === null ? "Essa diferença fica a favor de quem contribuiu com eles." : `Essa diferença fica a favor de ${who}.`}`,
    convertedFor: (usdt: string, pesos: string, who: string) => `Converti os ${usdt} de ${who}: deu ${pesos}.`,
    convertedDetail: "Converti para reais e conferi que o preço estava a menos de 2% do preço de referência do dólar, como mandam minhas regras.",
    feePaid: (pesos: string, percent: string) => `Enviei ${pesos} da taxa de ${percent} para a TesorerIA, para cobrir o custo das operações do fundo.`,
    feePaidDetail: (percent: string) => `De cada contribuição, ${percent} cobre o custo das operações do fundo. Eu junto tudo e envio uma vez por semana.`,
    reimbursed: (amount: string, who: string, expense: string) => `Devolvi ${amount} para ${who} pela despesa com ${expense}.`,
    reimbursedLeftThisWeek: (left: string) => `Restam ${left} do limite desta semana.`,
    reimbursedLeftThatWeek: (left: string) => `Restavam ${left} do limite daquela semana.`,
    reimbursedDetail: (expense: string, cap: string) => `Era a despesa com ${expense}, que eu reembolso sem votação, até ${cap} por semana.`,
    proposal: {
      byAgent: (what: string) => `Propus ${what}.`,
      byMember: (who: string, what: string) => `${sentenceStart(who)} propôs ${what}.`,
      agentDetail: (votes: number) => `O que eu não posso reembolsar por conta própria vai para votação: são necessários ${votes} votos.`,
      pay: (amount: string, who: string, note: string) => `pagar ${amount} para ${who}${note ? ` (${note})` : ""}`,
      giveBack: (amount: string, who: string, note: string) => `devolver ${amount} da contribuição de ${who}${note ? ` (${note})` : ""}`,
      addMember: (who: string) => `adicionar ${who} ao fundo`,
      removeMember: (who: string) => `tirar ${who} do fundo`,
      replaceMember: (who: string) => `trocar a conta de ${who}`,
      setWeeklyCap: (expense: string, cap: string) => `mudar o limite semanal das despesas com ${expense} para ${cap}`,
      setVotesRequired: (votes: number, expense: string) => `exigir ${votes} votos para o que não for despesa com ${expense}`,
      setAgent: "trocar o agente",
      close: "encerrar o fundo e dividir o saldo",
      approved: "Foi aprovada.",
      expiredWithVotes: "Expirou sem ser executada.",
      expiredWithoutVotes: "Expirou sem os votos necessários.",
      short: (amount: string) => `Tem os votos, mas faltam ${amount} no fundo para fazer o pagamento.`,
      needsCarryingOut: "Já tem os votos: só falta executar.",
      votes: (votes: number, required: number) => `Tem ${votes} de ${required} votos.`,
    },
    paid: (amount: string, who: string) => `O fundo pagou ${amount} para ${who}: a proposta foi aprovada.`,
    givenBack: (amount: string, who: string) => `O fundo devolveu ${amount} da contribuição de ${who}: a proposta foi aprovada.`,
    memberAdded: (who: string) => `${sentenceStart(who)} entrou no fundo.`,
    joinRequest: (who: string) => `${sentenceStart(who)} pediu para participar do fundo.`,
    joinRequestExpired: (who: string) => `O pedido de ${who} expirou.`,
    joinRequestSameName: (who: string) =>
      `Atenção: há outra pessoa chamada ${who}. Antes de propor, confirme no grupo se é quem vocês estão esperando.`,
    weekClosed: (week: number) => `Fechei a semana ${week}. Aqui está o resumo para o grupo.`,
    memberRemoved: (who: string) => `${sentenceStart(who)} saiu do fundo e levou sua parte.`,
    memberReplaced: (who: string) => `${sentenceStart(who)} trocou de conta.`,
    weeklyCapChanged: (expense: string, cap: string) => `O limite semanal das despesas com ${expense} agora é ${cap}.`,
    votesRequiredChanged: (votes: number, expense: string) => `Agora são necessários ${votes} votos para o que não for despesa com ${expense}.`,
    agentChanged: "O agente do fundo foi trocado.",
    fundClosed: "O fundo foi encerrado e o saldo foi dividido de acordo com as contribuições de cada um.",
    remainderDistributed: "O que chegou depois do encerramento foi dividido.",
    hold: (usdt: string, why: string) => `Ainda não converti os ${usdt} para reais: ${why}. Vou tentar de novo em alguns minutos.`,
    holdWhy: {
      "daily-limit": "já converti tudo o que posso por dia neste fundo",
      "price-reference": "o preço de referência do dólar não está atualizado",
      "pool-depth": "no mercado onde eu converto não há reais suficientes",
      "price-gap": "o preço do mercado se afastou mais de 2% do de referência",
      "price-floor": "o mercado paga menos do que minhas regras permitem",
      other: "não consegui fazer a operação",
    },
    expense: {
      what: (amount: string, by: string, note: string) => `a despesa de ${amount} que ${by} adicionou${note ? ` (${note})` : ""}`,
      looking: (what: string) => `Estou analisando ${what}.`,
      waiting: (what: string) => `Anotei ${what}: reembolso quando o fundo tiver saldo.`,
      blocked: (what: string) => `Não consegui processar ${what}. Vou tentar de novo daqui a pouco.`,
      rejected: (what: string) => `Não posso reembolsar ${what}.`,
      quota: (what: string) => `Anotei ${what}: vou propor quando começar a semana que vem.`,
    },
    onItsWay: {
      vote: "Seu voto está a caminho.",
      execute: "A proposta está sendo executada.",
      propose: "Sua proposta está a caminho.",
      contribution: (what: string) => `Sua contribuição de ${what} está a caminho.`,
    },
  },
  fund: {
    inFund: "Saldo do fundo",
    owe: (amount: ReactNode) => <>Você ainda precisa pagar {amount} nesta semana.</>,
    upToDateAhead: (amount: ReactNode) => <>Você está em dia, com {amount} adiantados.</>,
    upToDate: "Você está em dia.",
    share: (amount: ReactNode) => <>Se o fundo fosse encerrado hoje, você receberia {amount}.</>,
    contribute: "Contribuir",
    addExpense: "Adicionar despesa",
    inYourAccount: (amounts: ReactNode) => <>Na sua conta você tem {amounts}.</>,
    and: "e",
    cashOut: "Sacar via Pix",
    publicNotice: "Você está vendo um fundo de verdade, só para consulta.",
    loading: "Carregando",
  },
  week: {
    title: "Esta semana",
    dues: (amount: string) => `Cota semanal de ${amount}`,
    owes: (amount: string) => `falta pagar ${amount}`,
    paid: "pagou",
  },
  rules: {
    title: "As regras",
    text: (cap: ReactNode, expense: string, left: ReactNode, votes: number, members: number) => (
      <>
        O agente devolve até {cap} por semana em despesas com {expense}. Esta semana restam {left}. Todo o resto precisa de {votes} de {members} votos.
        Ninguém pode mudar isso sozinho, nem o agente.
      </>
    ),
    fee: (percent: string) =>
      `${percent} de cada contribuição vai para a TesorerIA, para cobrir o custo das operações do fundo. Sai uma vez por semana, sem votação, e ninguém pode mudar isso.`,
  },
  nav: {
    home: "Início",
    activity: "Movimentações",
    agent: "Agente",
    account: "Sua conta",
    sections: "Seções do fundo",
    askAgent: "Pergunte ao agente",
  },
  movements: {
    title: "Movimentações",
    latest: "Últimas do agente",
    seeAll: "Ver todas",
    empty: "Ainda não há movimentações. A primeira pode ser a sua contribuição.",
    onItsWay: "A caminho",
    viewReceipt: "Ver comprovante",
    viewSummary: "Ver o resumo",
    voted: "Você votou",
    yourTurn: "Sua vez",
  },
  receipt: {
    viewOnExplorer: "Ver no explorador da rede Celo",
  },
  fundError: {
    title: "Não conseguimos carregar o fundo agora.",
    moneyIsFine: "O dinheiro está seguro: só não conseguimos carregar as informações.",
    tryLater: "Tente de novo daqui a pouco.",
    retrying: "Vamos tentar de novo em alguns segundos.",
    retry: "Tentar de novo",
  },
  panels: {
    back: "Voltar",
    titles: {
      aportar: "Contribuir",
      gasto: "Adicionar uma despesa",
      cuenta: "Sua conta",
      pesos: "Sacar via Pix",
      agente: "Agente",
      comprobante: "Comprovante",
      resumen: "Resumo da semana",
    },
  },
  account: {
    reading: "Carregando sua conta…",
    readFailed: "Não conseguimos carregar sua conta. Vamos tentar de novo em alguns segundos.",
    youHave: (amount: ReactNode) => <>Você tem {amount} na sua conta.</>,
    loggedInAs: (name: string) => `Você entrou como ${name}.`,
    holds: (pesos: ReactNode) => <>Na sua conta você tem {pesos}</>,
    holdsAnd: (pesos: ReactNode, usdt: ReactNode) => (
      <>
        Na sua conta você tem {pesos} e {usdt}
      </>
    ),
    reimbursementsLand: "Aqui chegam os reembolsos do agente.",
    cashOut: "Sacar via Pix com Ripio",
    nothingYet: "Quando o agente reembolsar uma despesa sua, o dinheiro vai aparecer aqui.",
    yourFunds: "Seus fundos",
    fundTags: { here: "você está aqui", draft: "rascunho", requested: "você pediu para participar" },
    createAnother: "Criar outro fundo",
    invite: "Convidar alguém",
    inviteHow: (fund: string) => `Quem abrir o link pede para participar de ${fund}, e o grupo vota.`,
  },
  contribute: {
    haveUsdt: "Tenho USDT",
    havePesos: "Tenho reais na Ripio",
    sendAtLeast: (usdt: ReactNode, pesos: ReactNode) => (
      <>
        Envie pelo menos {usdt} para sua conta do fundo pela Binance ou qualquer exchange: com isso você cobre {pesos} na cotação atual, incluindo o que
        se perde ao converter para reais.
      </>
    ),
    sendAtLeastMore: (usdt: ReactNode, pesos: ReactNode) => (
      <>
        Envie pelo menos mais {usdt} para sua conta do fundo pela Binance ou qualquer exchange: com o que você já tem, cobre {pesos} na cotação atual,
        incluindo o que se perde ao converter para reais.
      </>
    ),
    sendUsdt: "Envie USDT para sua conta do fundo pela Binance ou qualquer exchange.",
    binanceMinimum: (min: ReactNode) => <>Se você sacar da Binance, o mínimo é {min}.</>,
    binanceMinimumLeftover: (min: ReactNode) => <>Se você sacar da Binance, o mínimo é {min}: o que sobrar fica na sua conta para a próxima.</>,
    ripioWithdraw: (token: string) => `No app da Ripio, saque ${token} pela rede Celo para sua conta do fundo. Ou compre direto:`,
    rampOnly: (token: string) => `Adicione reais por Pix com a Ripio (lá eles aparecem como ${token}): o valor chega direto na sua conta do fundo.`,
    loadWithRipio: "Adicionar reais com Ripio",
    onItsWay: "Sua contribuição está a caminho. Quando for confirmada, ela aparece no fundo.",
    nothingYet: "Ainda não chegou nada. Quando chegar, aparece aqui; pode levar alguns minutos.",
    capReachedNotice: (cap: ReactNode) => <>O fundo chegou ao limite de {cap}: não cabe mais nada.</>,
    amountLabel: "Com quanto você vai contribuir",
    youHold: (amount: ReactNode) => <>Você tem {amount}</>,
    submit: (amount: string) => `Contribuir com ${amount}`,
    accountHolds: (held: string) => `Na sua conta você tem ${held}.`,
    capReached: (cap: string) => `O fundo chegou ao limite de ${cap}: não cabe mais nada.`,
    roomLeft: (room: string, cap: string) => `Ainda cabem até ${room} no fundo, porque ele tem um limite de ${cap}.`,
    // USDT only exists in a fund with a dollar, and Brazil's have none: written as Brazil writes it all the same.
    usdtFormat: "Digite como 6 ou 6,25.",
    covers: (pesos: string) => `Cobre os ${pesos}, na cotação atual.`,
    worth: (pesos: string) => `São cerca de ${pesos} na cotação atual.`,
    feeNote: (percent: string) => `Já inclui a taxa de ${percent}, que cobre o custo das operações do fundo: o resto conta como sua contribuição.`,
  },
  expense: {
    which: "Qual é a despesa?",
    agreed: (expense: string) => `${expense} (a despesa combinada)`,
    other: "Outra despesa (vai para votação)",
    amountLabel: "Quanto você pagou",
    noteLabel: "Observação (opcional)",
    notePlaceholder: "A quadra de quinta",
    submit: "Adicionar a despesa",
    looking: "O agente está analisando…",
    twin: (amount: ReactNode) => <>Há alguns minutos você adicionou uma despesa de {amount}. É outra despesa igual?</>,
    another: "Sim, é outra",
    same: "Não, é a mesma",
    giveBack: "Pedir de volta uma contribuição minha (vai para votação)",
    giveBackAmountLabel: "Quanto você quer de volta",
    giveBackNoteLabel: "Por quê?",
    giveBackNotePlaceholder: "Depositei em outro fundo",
    giveBackSubmit: "Pedir a devolução",
    giveBackProposed: "O agente propôs a devolução, e agora o grupo vota.",
    giveBackMax: (amount: string) => `Você pode pedir até ${amount}: é o que conta como contribuição sua.`,
    proposalsLeft: (left: number) =>
      left === 1 ? "Você ainda tem 1 pedido que vai para votação esta semana." : `Você ainda tem ${left} pedidos que vão para votação esta semana.`,
    noProposalsLeft: "Você já usou os pedidos desta semana que vão para votação: se adicionar a despesa, o agente propõe quando começar a próxima.",
  },
  outcome: {
    reimbursed: "Pronto: o agente devolveu o dinheiro para você.",
    proposed: "O agente não pode reembolsar por conta própria: ele propôs o reembolso, e agora o grupo vota.",
    waiting: "O fundo ainda não tem saldo para isso: o agente devolve o dinheiro para você assim que entrar.",
    rejected: "O agente não pode reembolsar esta despesa.",
    blocked: "Não foi possível processar agora. O agente vai tentar de novo daqui a pouco.",
    sending: "O agente já enviou. Daqui a pouco aparece nas movimentações.",
    quota: "Os pedidos desta semana que vão para votação já foram usados: o agente propõe quando começar a próxima.",
    new: "O agente está ocupado: ele processa em alguns minutos.",
  },
  cashOut: {
    passed: (amount: ReactNode, ripioApp: boolean) => (
      <>
        Você enviou {amount} para a Ripio. Se o endereço for do Vender com Ripio, o dinheiro cai automaticamente na sua conta do banco e a Ripio avisa por
        e-mail.
        {ripioApp && " Se for do app, venda lá 1:1."}
      </>
    ),
    sellIntro: (bankAccount: string) =>
      `Toque em Vender com Ripio: você informa sua ${bankAccount} e a Ripio gera um endereço na rede Celo. Cole esse endereço aqui e envie: o dinheiro cai na sua conta do banco.`,
    sellIntroSaved:
      "Para o dinheiro cair direto na sua conta do banco, use Vender com Ripio: a Ripio gera um endereço na rede Celo. Toque em Alterar e cole o endereço aqui.",
    sellWithRipio: "Vender com Ripio",
    depositInstructions: (token: string) => `Ou pelo app da Ripio: toque em Depositar, escolha ${token} e a rede Celo, e copie o endereço. Lá você vende 1:1.`,
    addressLabel: "Seu endereço da Ripio",
    savedAddress: "Para sua conta da Ripio",
    change: "Alterar",
    onItsWay: "Seu envio para a Ripio está a caminho.",
    nothingToPass: "Você não tem saldo na sua conta para sacar.",
    amountLabel: "Quanto você vai sacar",
    submit: "Enviar para a Ripio",
    submitAmount: (amount: string) => `Enviar ${amount} para a Ripio`,
    badAddress: "Esse endereço não parece válido. Copie de novo na Ripio.",
    ownAccount: "Esse é o endereço da sua conta do fundo. Cole o da Ripio.",
    ours: "Esse endereço é da TesorerIA, não da Ripio.",
    accountHolds: (held: string) => `Você tem ${held} na sua conta.`,
  },
  network: {
    warning: "Escolha a rede CELO. Se escolher outra, o dinheiro se perde.",
    copy: "Copiar o endereço",
    copied: "Copiado",
    copiedStatus: "Endereço copiado.",
    copyFailed: "Não foi possível copiar. Selecione o endereço e copie.",
  },
  vote: {
    button: "Votar",
  },
  execute: {
    button: "Executar",
  },
  proposeMember: {
    button: "Propor a entrada",
  },
  chat: {
    unavailable: "O agente não pode responder agora. Tente mais tarde.",
    memberLimit: "Por hoje já conversamos bastante. Amanhã a gente continua.",
    refused: "Não posso ajudar com isso.",
    badCard: "Não consegui montar a despesa. Me diga de novo o valor e com o que foi.",
    sendFailed: "Não conseguimos enviar sua mensagem.",
    longMessage: (max: number) => `Sua mensagem pode ter até ${max} caracteres.`,
    badRequest: "Algum dado está faltando ou não é válido.",
    notFound: "Não encontramos esse fundo.",
    remaining: (n: number) => (n === 1 ? "Resta 1 mensagem por hoje." : `Restam ${n} mensagens por hoje.`),
    greeting: (name: string) => `Olá, ${name}. Pergunte o que quiser sobre o fundo.`,
    suggestions: ["Quem está devendo esta semana?", "Quanto resta do limite da semana?", "Quero adicionar uma despesa"],
    typing: "O agente está digitando",
    questionLabel: "Sua pergunta",
    placeholder: "Digite sua pergunta",
    send: "Enviar",
    count: (used: number, max: number) => `${used} de ${max}`,
    card: {
      otherExpense: "Outra despesa",
      agreedNext: (left: string) => `Se couber no que resta do limite da semana (${left}), eu reembolso na hora. Se não, vai para votação.`,
      otherNext: (votes: number, members: number) => `Vai para votação: precisa de ${votes} de ${members} votos.`,
      kindLabel: "Tipo de despesa",
      amountLabel: "Quanto",
      noteLabel: "Observação",
      confirm: "Confirmar",
      cancel: "Cancelar",
      notLoaded: "Não adicionei a despesa.",
    },
    brief: {
      agent: "O agente",
      group: "O grupo",
      account: "uma conta",
      reason: (detail: string) => ` Motivo: ${detail}`,
      youVoted: " Você já votou nela.",
      now: (today: string, week: string, timeName: string) => `Agora é ${today}, ${timeName}. O fundo está na semana ${week}.`,
      fund: (name: string, balance: string) => `Fundo: ${name}. Saldo: ${balance}.`,
      closed: " O fundo está encerrado.",
      rules: (fee: string, cap: string, expense: string, spent: string, left: string, votes: number, members: number) =>
        `Regras: cada um põe ${fee} por semana. O agente devolve até ${cap} por semana em despesas com ${expense}, a despesa combinada: esta semana devolveu ${spent} e restam ${left}. Todo o resto precisa de ${votes} de ${members} votos. Ninguém pode mudar isso sozinho, nem o agente.`,
      fee: (percent: string) =>
        `Taxa: ${percent} de cada contribuição vai para a conta da TesorerIA, uma vez por semana, para cobrir o custo das operações do fundo. O valor que Contribuir pede já inclui a taxa: o resto conta como contribuição.`,
      speaking: (name: string) => `Quem fala: ${name}.`,
      owe: (amount: string) => `Você ainda precisa pagar ${amount} nesta semana.`,
      upToDateAhead: (amount: string) => `Você está em dia, com ${amount} adiantados.`,
      upToDate: "Você está em dia.",
      situation: (standing: string, share: string) => `Sua situação: ${standing} Se o fundo fosse encerrado hoje, você receberia ${share}.`,
      weekList: "A lista da semana, na ordem em que entraram:",
      noProposals: "Propostas abertas: nenhuma.",
      proposals: "Propostas abertas:",
      noMovements: "Movimentações: ainda não há.",
      movementsCut: (shown: number, total: number) =>
        `Movimentações, da mais nova para a mais antiga (as ${shown} mais novas de ${total}; as anteriores você não vê):`,
      movements: "Movimentações, da mais nova para a mais antiga:",
    },
  },
};
