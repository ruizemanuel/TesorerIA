import type { ReactNode } from "react";
import type { CountryCode } from "../countries";
import type { Locale } from "./locales";

const SOMEONE = "alguien";

const sentenceStart = (who: string) => (who === SOMEONE ? "Alguien" : who);

/**
 * A sentence with values takes them already formatted, and a value that stands out on screen as a ReactNode. What
 * changes by country (its bank account, its token, its clock) comes in as a value too, from COUNTRIES.
 */
export const es = {
  locale: "es" as Locale,
  meta: {
    description: "La plata del grupo, sin tesorero.",
    publicDescription: (fund: string) => `${fund}, en vivo: lo que hay en el fondo, quién pagó la cuota y lo que hizo el agente.`,
    invitationTitle: (fund: string) => `Te invitaron a ${fund}`,
    invitationDescription: "Sumate al fondo del grupo en TesorerIA.",
    /** What the link preview's image says, as app/opengraph-image.alt.txt has it. */
    imageAlt: "TesorerIA: la plata del grupo, sin tesorero.",
  },
  language: {
    label: "Idioma",
  },
  common: {
    you: " (vos)",
    confirm: "Confirmá con tu huella, tu cara o el PIN",
    sending: "Enviando…",
    member: (n: number) => `Miembro ${n}`,
  },
  errors: {
    logIn: "Entrá con tu passkey.",
    fundNotFound: "No encontramos ese fondo.",
    badRequest: "Faltan datos o no son válidos.",
    failed: "Algo falló. Probá de nuevo.",
    onItsWay: "Tu operación está en camino. En unos minutos la vas a ver reflejada: no la mandes de nuevo.",
    cancelled: "Cancelaste la confirmación. Probá de nuevo.",
    generic: "No se pudo completar. Probá de nuevo en un rato.",
    noPasskey: "No se pudo entrar. Si no te aparece tu passkey, probá desde el teléfono donde creaste tu cuenta.",
    wrongPasskey: "Tu passkey no coincide con tu cuenta. Entrá de nuevo.",
    notCompleted: "La operación no se pudo completar. No se movió plata.",
    /** The paymaster refused for its cap per account, or for one of the whole policy: trying again doesn't help. */
    accountSponsorCap: "Tu cuenta llegó al tope de operaciones que paga TesorerIA este mes. No se movió plata. Escribinos y lo destrabamos.",
    sponsorCap: "TesorerIA llegó al tope de operaciones que paga este mes. No se movió plata. Escribinos y lo destrabamos.",
    amountFormat: (whole: string, cents: string) => `Escribilo como ${whole} o ${cents}.`,
    amountTooBig: (max: string) => `No puede pasar de ${max}.`,
    notInAFund: "No estás en ningún fondo.",
    agentJustRan: "El agente acaba de correr.",
    notYourDraft: "Ese borrador no es tuyo.",
    countryNotOffered: "Todavía no se pueden crear fondos de ese país.",
  },
  checks: {
    personName: "Poné tu nombre, de hasta 30 letras.",
    personEmail: "Ese mail no parece válido.",
    fundName: "Poné un nombre para el fondo, de hasta 40 letras.",
    agreedExpense: "Poné cuál es el gasto acordado, de hasta 40 letras.",
    feeZero: "La cuota tiene que ser más que cero.",
    capZero: "El tope tiene que ser más que cero.",
    feeTooBig: (max: string) => `La cuota no puede pasar de ${max}.`,
    capTooBig: (max: string) => `El tope no puede pasar de ${max}.`,
    /** `cap` is the fund's cap on its balance: the weekly cap can't pass it (FundV2 reverts otherwise). */
    capAboveFundCap: (cap: string) => `El tope semanal no puede pasar el tope del fondo, de ${cap}.`,
    feeUnreadable: (whole: string, cents: string) => `No entendimos la cuota. Escribila como ${whole} o ${cents}.`,
    capUnreadable: (whole: string, cents: string) => `No entendimos el tope. Escribilo como ${whole} o ${cents}.`,
  },
  funds: {
    badInvite: "Ese link de invitación no es válido.",
    alreadyMember: "Ya sos parte de este fondo.",
    /** A live fund, with as many members as the contract takes. */
    liveFull: "El fondo ya tiene 10 miembros, que es el máximo.",
    manyRequests: "Ya hay muchos pedidos para sumarse a este fondo. Probá en unos días.",
    alreadyCreated: "El fondo ya está creado.",
    onlyCreator: "Solo quien armó el fondo puede crearlo.",
    beingCreated: "El fondo se está creando en este momento. Probá en un rato.",
    unconfirmed: "La operación todavía no se confirmó. Probá en un rato.",
    full: "El fondo ya tiene 10 personas, que es el máximo.",
    mismatch: "Ya se creó un fondo desde tu cuenta, pero con otros datos. No lo crees de nuevo: tendrías dos.",
    accountCap: (max: number) =>
      `Tu cuenta ya usó los ${max} intentos de crear un fondo que paga TesorerIA. Escribinos y lo destrabamos.`,
    dayCap: "Hoy ya se crearon muchos fondos en TesorerIA. Probá de nuevo mañana.",
    tooFewMembers: "Hacen falta al menos 3 personas para crear el fondo.",
    tooManyMembers: (max: number, n: number) => `Un fondo puede tener hasta ${max} personas, y este tiene ${n}.`,
    votesRange: (n: number) => `Con ${n} personas, los votos necesarios van de 2 a ${n - 1}.`,
    votesLocked: (votes: number) => `Ya empezaste a crear el fondo con ${votes} votos necesarios: elegí ${votes} para seguir.`,
    createFirst: "Primero hay que crear el fondo.",
    notInOperation: "No encontramos el fondo en esa operación.",
  },
  auth: {
    late: "Pasó demasiado tiempo. Probá de nuevo.",
    badPasskey: "No pudimos crear tu passkey. Probá de nuevo.",
    taken: "Esa passkey ya tiene una cuenta. Entrá con ella.",
    unknownPasskey: "No pudimos reconocer tu passkey.",
  },
  expenses: {
    amountUnreadable: "No entendimos el monto.",
    amountZero: "El monto tiene que ser más que cero.",
    amountTooBig: (max: string) => `El monto no puede pasar de ${max}.`,
    noteTooLong: (max: number) => `La nota puede tener hasta ${max} letras.`,
  },
  home: {
    title: "La plata del grupo, sin tesorero.",
    lead: "Un fondo en pesos para tu grupo, que administra un agente con límites que nadie puede cambiar solo.",
    create: "Crear un fondo",
    seeReal: "Ver un fondo real",
    logIn: "Entrar",
    haveFund: "Ya tengo un fondo: entrar",
    live: (name: ReactNode) => <>{name}, en vivo.</>,
    howItWorks: "Cómo funciona",
    steps: (hasDollar: boolean) => [
      "Armás el fondo y sumás a tus amigos con un link.",
      hasDollar
        ? "Cada uno aporta su cuota semanal, en pesos desde Ripio o en USDT desde cualquier exchange."
        : "Cada uno aporta su cuota semanal, en pesos desde Ripio.",
      "El agente devuelve lo acordado, lleva la cuenta de quién debe, y lo demás se vota.",
    ],
    rules: {
      title: "Qué hace el agente solo y qué se vota",
      alone: (expense: string, cap: ReactNode) => (
        <>
          Solo, el agente pasa a pesos los USDT que entran y devuelve {expense} hasta {cap} por semana, siempre a un miembro.
        </>
      ),
      vote: (fund: string, votes: number, members: number) =>
        `Todo lo demás se vota: otro pago, sumar o sacar a alguien, cambiar el tope o el agente, cerrar el fondo. En ${fund} hacen falta ${votes} de ${members} votos.`,
      money: (contract: ReactNode) => <>La plata está en {contract}, no en una cuenta nuestra, y nadie puede cambiar estas reglas solo.</>,
      contractLink: "el contrato del propio fondo",
      leaving:
        "Si te vas, el grupo vota tu salida y te llevás tu parte de lo que hay en el fondo, en proporción a lo que aportaste. Si se cierra, se reparte todo de la misma forma entre los que quedan.",
    },
    judges: (celo: ReactNode, contracts: ReactNode, agent: ReactNode, code: ReactNode) => (
      <>
        Corre en {celo}, con {contracts}, {agent} y {code}.
      </>
    ),
    judgesLinks: {
      celo: "Celo mainnet",
      contracts: (v1: ReactNode, v2: ReactNode) => (
        <>
          las FundFactory verificadas ({v1} y {v2})
        </>
      ),
      agent: "el agente registrado en ERC-8004 (#9887)",
      code: "el código abierto",
    },
  },
  notFound: {
    title: "No encontramos esa página",
    body: "Puede que el link esté mal o que no seas parte de este fondo.",
    home: "Ir al inicio",
  },
  login: {
    title: "Entrá a tu fondo",
    lead: "Usá la passkey que creaste cuando te sumaste. Tu teléfono te la va a pedir.",
    firstTime: (create: ReactNode) => <>¿Es tu primera vez? Entrá con el link de invitación que te pasaron, o {create}.</>,
    createLink: "creá un fondo",
    button: "Entrar con mi passkey",
    logOut: "Salir",
    loggingOut: "Saliendo…",
  },
  keyChange: {
    title: "Actualizá tu passkey",
    lead: "TesorerIA se mudó a tesoreria.finance. Creá una passkey para el dominio nuevo: tu cuenta, tu plata y tus fondos no cambian.",
    twice:
      "Tu teléfono te va a pedir la cara o la huella dos veces: una para crear la passkey nueva y otra para confirmar el cambio con la de siempre.",
    button: "Actualizar mi passkey",
    resume: "Terminá de actualizar tu passkey",
    later: "Ahora no",
    working: "Actualizando tu passkey…",
    step: {
      create: "Creando tu passkey nueva…",
      prove: "Confirmá con la passkey nueva que habías creado antes…",
      sign: "Confirmá el cambio con tu passkey de siempre…",
      confirm: "Esperando que se confirme el cambio…",
    },
    waiting: "El cambio está en camino. Volvé en un rato.",
    done: "Listo, tu passkey está actualizada.",
  },
  create: {
    title: "Armá el fondo del grupo",
    lead: "Después te damos un link para pasar por WhatsApp. Cuando se sumen al menos 3, lo creás. Los votos necesarios se eligen en ese momento.",
    country: "¿De dónde es el grupo?",
    countryName: { AR: "Argentina", MX: "México", BR: "Brasil", CO: "Colombia" } satisfies Record<CountryCode, string>,
    fundName: "Nombre del fondo",
    weeklyFee: "Cuota de cada uno por semana",
    agreedExpense: "Gasto acordado",
    agreedExpenseHint: "El agente lo devuelve sin votación, hasta el tope de cada semana.",
    weeklyCap: "Tope por semana para ese gasto",
    defaults: {
      fundNamePlaceholder: "Fútbol de los jueves",
      agreedExpense: "la cancha",
    },
    creating: "Creando…",
    submit: "Crear fondo",
    submitWithPasskey: "Crear mi passkey y el fondo",
  },
  deploy: {
    joined: "Se sumaron",
    shareTitle: "Compartí este link en el grupo",
    waitingForMembers: "Cuando se sumen al menos 3 personas, vas a poder crear el fondo.",
    waitingForCreator: (creator: string) => `Cuando estén todos, ${creator} crea el fondo y empieza a andar.`,
    votesNeeded: "Votos necesarios para lo que no es el gasto acordado",
    votesOption: (n: number, members: number) => `${n} de ${members}`,
    feeNote: (percent: string) => `De cada aporte, el ${percent} va a TesorerIA para cubrir lo que cuestan las operaciones del fondo. Queda fijo cuando se crea.`,
    creating: "Creando fondo…",
    submit: "Crear fondo",
  },
  share: {
    whatsApp: (fundName: string, url: string) => `Sumate al fondo "${fundName}" en TesorerIA: ${url}`,
    send: "Mandar por WhatsApp",
    copy: "Copiar el link",
    copied: "Copiado",
  },
  /** The bullets, the blank lines and the first line ("TesorerIA · {fund}") are the code's. */
  summary: {
    heading: (week: number, from: string, to: string) => `Resumen de la semana ${week} (del ${from} al ${to})`,
    balance: (amount: string) => `En el fondo hay ${amount}.`,
    paid: (paid: number, members: number) => `Pagaron la cuota ${paid} de ${members}. Les faltó pagar:`,
    /** What each one owes is the total of every week so far, less what they put in: it reads the summaries kept before 14/12/2026. */
    paidInTotal: (paid: number, members: number) => `Pagaron la cuota ${paid} de ${members}. Deben, en total:`,
    owes: (who: string, amount: string) => `${sentenceStart(who)}, ${amount}`,
    allPaid: "Todos pagaron la cuota.",
    happened: "Lo que pasó:",
    contributed: (amount: string) => `Aportaron ${amount} entre todos.`,
    /** `what` is timeline.proposal.pay: "pagarle $ 8.000 a Ale por las pelotas". */
    approvedPayment: (what: string) => `Se aprobó ${what}.`,
    nothing: "No hubo movimientos.",
    toContribute: (link: string) => `Para aportar: ${link}`,
    copy: "Copiar",
  },
  person: {
    name: "Tu nombre",
  },
  invitation: {
    title: (creator: string, fund: ReactNode) => (
      <>
        {creator} te invitó a {fund}
      </>
    ),
    rules: (fee: ReactNode, cap: ReactNode, expense: string) => (
      <>
        Cada uno pone {fee} por semana. El agente devuelve hasta {cap} por semana por {expense}. Todo lo demás se vota. Nadie puede cambiar esto solo, ni
        el agente.
      </>
    ),
    /** The same words as deploy.feeNote. */
    feeNote: (percent: string) => `De cada aporte, el ${percent} va a TesorerIA para cubrir lo que cuestan las operaciones del fondo. Queda fijo cuando se crea.`,
    passkeyNote: "Tu cuenta se protege con una passkey: tu huella, tu cara o el PIN del teléfono. No hay contraseña ni frase para guardar.",
    join: "Sumarme",
    alreadyJoined: (names: string) => `Ya se sumaron: ${names}.`,
    full: "Este fondo ya está completo.",
    beingCreated: "Este fondo ya se está creando.",
    running: "Este fondo ya está andando.",
    goToFund: "Ir al fondo",
    request: "Pedir sumarme",
    requestAgain: "Pedir de nuevo",
    requested: "Pediste sumarte. Alguien del grupo tiene que proponerte, y después se vota. Cuando se apruebe, vas a ver el fondo acá.",
    proposed: (who: string, votes: number, required: number) => `${sentenceStart(who)} propuso sumarte. Lleva ${votes} de ${required} votos.`,
    expired: "Tu pedido venció. Pedile a alguien del grupo que te proponga.",
  },
  /**
   * The agent speaks in first person, a member's actions in third, and what the group decided is the fund's. What the
   * members wrote comes in as it is, never translated. A sentence that goes after another comes without the space
   * between them: the server joins them.
   */
  timeline: {
    someone: SOMEONE,
    newAccount: "una cuenta nueva",
    you: "Vos",
    contributed: (who: string, what: string) => `${sentenceStart(who)} aportó ${what}.`,
    converted: (usdt: string, pesos: string) => `Pasé a pesos los ${usdt} que entraron: ${pesos}.`,
    convertedLess: (usdt: string, pesos: string, diff: string, who: string | null) =>
      `Pasé a pesos los ${usdt} que entraron: ${pesos}, ${diff} menos de lo que valían al aportarlos. ${who === null ? "Esa diferencia la ponen quienes los aportaron." : `Esa diferencia la pone ${who}.`}`,
    convertedMore: (usdt: string, pesos: string, diff: string, who: string | null) =>
      `Pasé a pesos los ${usdt} que entraron: ${pesos}, ${diff} más de lo que valían al aportarlos. ${who === null ? "Esa diferencia les queda a favor a quienes los aportaron." : `Esa diferencia le queda a favor a ${who}.`}`,
    convertedFor: (usdt: string, pesos: string, who: string) => `Pasé a pesos los ${usdt} de ${who}: ${pesos}.`,
    // Plain words, no jargon: the exchange and the price feed stay out of what people read.
    convertedDetail: "Los cambié a pesos y revisé que el precio no se alejara más de 2 % del precio de referencia del dólar, como dicen mis reglas.",
    feePaid: (pesos: string, percent: string) =>
      `Pasé ${pesos} de la comisión del ${percent} a TesorerIA, para cubrir lo que cuestan las operaciones del fondo.`,
    feePaidDetail: (percent: string) => `De cada aporte, el ${percent} cubre lo que cuestan las operaciones del fondo. Lo junto y lo mando una vez por semana.`,
    reimbursed: (amount: string, who: string, expense: string) => `Le devolví ${amount} a ${who} por ${expense}.`,
    reimbursedLeftThisWeek: (left: string) => `Quedan ${left} del tope de esta semana.`,
    reimbursedLeftThatWeek: (left: string) => `Quedaban ${left} del tope de esa semana.`,
    reimbursedDetail: (expense: string, cap: string) => `Era ${expense}, que devuelvo sin votación hasta ${cap} por semana.`,
    proposal: {
      byAgent: (what: string) => `Propuse ${what}.`,
      byMember: (who: string, what: string) => `${sentenceStart(who)} propuso ${what}.`,
      agentDetail: (votes: number) => `Lo que no puedo devolver por mi cuenta lo tienen que votar: hacen falta ${votes} votos.`,
      pay: (amount: string, who: string, note: string) => `pagarle ${amount} a ${who}${note ? ` por ${note}` : ""}`,
      giveBack: (amount: string, who: string, note: string) => `devolverle ${amount} de su aporte a ${who}${note ? ` (${note})` : ""}`,
      addMember: (who: string) => `sumar a ${who} al fondo`,
      removeMember: (who: string) => `sacar a ${who} del fondo`,
      replaceMember: (who: string) => `cambiar la cuenta de ${who}`,
      setWeeklyCap: (expense: string, cap: string) => `cambiar el tope semanal de ${expense} a ${cap}`,
      setVotesRequired: (votes: number, expense: string) => `pedir ${votes} votos para lo que no es ${expense}`,
      setAgent: "cambiar el agente",
      close: "cerrar el fondo y repartir el saldo",
      approved: "Se aprobó.",
      expiredWithVotes: "Venció sin ejecutarse.",
      expiredWithoutVotes: "Venció sin los votos necesarios.",
      short: (amount: string) => `Tiene los votos, pero al fondo le faltan ${amount} para pagarlo.`,
      needsCarryingOut: "Tiene los votos: falta ejecutarla.",
      votes: (votes: number, required: number) => `Lleva ${votes} de ${required} votos.`,
    },
    paid: (amount: string, who: string) => `El fondo le pagó ${amount} a ${who}: la propuesta se aprobó.`,
    givenBack: (amount: string, who: string) => `El fondo le devolvió ${amount} de su aporte a ${who}: la propuesta se aprobó.`,
    memberAdded: (who: string) => `Se sumó ${who} al fondo.`,
    joinRequest: (who: string) => `${sentenceStart(who)} pidió sumarse al fondo.`,
    joinRequestExpired: (who: string) => `Venció el pedido de ${who}.`,
    joinRequestSameName: (who: string) => `Ojo: hay otra persona que se llama ${who}. Antes de proponer, confirmá en el grupo que es quien esperan.`,
    weekClosed: (week: number) => `Cerré la semana ${week}. Te dejo el resumen para el grupo.`,
    memberRemoved: (who: string) => `${sentenceStart(who)} dejó el fondo y se llevó su parte.`,
    memberReplaced: (who: string) => `${sentenceStart(who)} cambió de cuenta.`,
    weeklyCapChanged: (expense: string, cap: string) => `El tope semanal de ${expense} ahora es ${cap}.`,
    votesRequiredChanged: (votes: number, expense: string) => `Ahora hacen falta ${votes} votos para lo que no es ${expense}.`,
    agentChanged: "Cambió el agente del fondo.",
    fundClosed: "Se cerró el fondo y se repartió el saldo según lo que aportó cada uno.",
    remainderDistributed: "Se repartió lo que llegó después del cierre.",
    hold: (usdt: string, why: string) => `Todavía no pasé a pesos ${usdt}: ${why}. Lo vuelvo a intentar en unos minutos.`,
    /** By the agent's skip codes, and `other` for anything else. */
    holdWhy: {
      "daily-limit": "ya cambié todo lo que puedo cambiar por día en este fondo",
      "price-reference": "el precio de referencia del dólar no está al día",
      "pool-depth": "en el mercado donde los cambio no hay suficientes pesos",
      "price-gap": "el precio del mercado se alejó más de 2 % del de referencia",
      "price-floor": "el mercado paga menos de lo que permiten mis reglas",
      other: "no pude hacer la operación",
    },
    expense: {
      what: (amount: string, by: string, note: string) => `el gasto de ${amount} que cargó ${by}${note ? ` (${note})` : ""}`,
      looking: (what: string) => `Estoy mirando ${what}.`,
      waiting: (what: string) => `Guardé ${what}: lo devuelvo cuando el fondo tenga los pesos.`,
      blocked: (what: string) => `No pude procesar ${what}. Lo vuelvo a intentar en un rato.`,
      rejected: (what: string) => `No puedo devolver ${what}.`,
      quota: (what: string) => `Guardé ${what}: lo propongo cuando empiece la semana que viene.`,
    },
    onItsWay: {
      vote: "Tu voto está en camino.",
      execute: "Tu ejecución de la propuesta está en camino.",
      propose: "Tu propuesta está en camino.",
      contribution: (what: string) => `Tu aporte de ${what} está en camino.`,
    },
  },
  fund: {
    /** The label above the balance, so the balance doesn't read as "$ X en el fondo. Estás al día…". */
    inFund: "En el fondo",
    owe: (amount: ReactNode) => <>Esta semana te falta pagar {amount}.</>,
    upToDateAhead: (amount: ReactNode) => <>Estás al día, con {amount} adelantados.</>,
    upToDate: "Estás al día.",
    share: (amount: ReactNode) => <>Si se cerrara hoy, te tocan {amount}.</>,
    contribute: "Aportar",
    addExpense: "Cargar gasto",
    /** Not "sin aportar": the agent's reimbursements land there too, and those are the member's to keep. */
    inYourAccount: (amounts: ReactNode) => <>En tu cuenta tenés {amounts}.</>,
    and: "y",
    /** It opens the panel of the same name. */
    cashOut: "Pasar a pesos",
    publicNotice: "Estás viendo un fondo real, en solo lectura.",
    loading: "Cargando",
  },
  week: {
    title: "Esta semana",
    dues: (amount: string) => `Cuota semanal de ${amount}`,
    owes: (amount: string) => `falta pagar ${amount}`,
    paid: "pagó",
    paidCount: (paid: number, members: number) =>
      paid === 0 ? "Todavía nadie pagó la cuota." : paid === members ? "Ya pagaron todos." : paid === 1 ? `Pagó la cuota 1 de ${members}.` : `Pagaron la cuota ${paid} de ${members}.`,
  },
  rules: {
    title: "Las reglas",
    text: (cap: ReactNode, expense: string, left: ReactNode, votes: number, members: number) => (
      <>
        El agente devuelve hasta {cap} por semana por {expense}. Esta semana quedan {left}. Todo lo demás necesita {votes} de {members} votos. Nadie puede
        cambiar esto solo, ni el agente.
      </>
    ),
    fee: (percent: string) =>
      `El ${percent} de cada aporte va a TesorerIA para cubrir lo que cuestan las operaciones del fondo. Sale una vez por semana, sin votación, y nadie puede cambiarlo.`,
  },
  nav: {
    home: "Inicio",
    activity: "Movimientos",
    agent: "Agente",
    account: "Tu cuenta",
    sections: "Secciones del fondo",
    askAgent: "Preguntale al agente",
  },
  movements: {
    title: "Movimientos",
    latest: "Lo último del agente",
    seeAll: "Ver todos",
    empty: "Todavía no hay movimientos. El primero puede ser tu aporte.",
    onItsWay: "En camino",
    viewReceipt: "Ver comprobante",
    viewSummary: "Ver el resumen",
    voted: "Votaste",
    yourTurn: "Te toca",
  },
  receipt: {
    viewOnExplorer: "Ver en el explorador de Celo",
  },
  fundError: {
    title: "No pudimos leer el fondo en este momento.",
    moneyIsFine: "La plata está bien: es la lectura la que falló.",
    tryLater: "Probá de nuevo en un rato.",
    retrying: "Lo volvemos a intentar en unos segundos.",
    retry: "Probar de nuevo",
  },
  panels: {
    back: "Volver",
    titles: {
      aportar: "Aportar",
      gasto: "Cargar un gasto",
      cuenta: "Tu cuenta",
      pesos: "Pasar a pesos",
      agente: "Agente",
      comprobante: "Comprobante",
      resumen: "Resumen de la semana",
    },
  },
  account: {
    reading: "Mirando tu cuenta…",
    readFailed: "No pudimos mirar tu cuenta. Probamos de nuevo en unos segundos.",
    youHave: (amount: ReactNode) => <>Tenés {amount} en tu cuenta.</>,
    loggedInAs: (name: string) => `Entraste como ${name}.`,
    /** Big and without a full stop. */
    holds: (pesos: ReactNode) => <>En tu cuenta tenés {pesos}</>,
    holdsAnd: (pesos: ReactNode, usdt: ReactNode) => (
      <>
        En tu cuenta tenés {pesos} y {usdt}
      </>
    ),
    reimbursementsLand: "Acá llegan los reintegros del agente.",
    cashOut: "Pasar a pesos con Ripio",
    nothingYet: "Cuando el agente te devuelva un gasto, lo vas a ver acá.",
    yourFunds: "Tus fondos",
    fundTags: { here: "estás acá", draft: "borrador", requested: "pediste sumarte" },
    createAnother: "Crear otro fondo",
    invite: "Invitar a alguien",
    inviteHow: (fund: string) => `Quien abra el link pide sumarse a ${fund}, y el grupo lo vota.`,
  },
  contribute: {
    haveUsdt: "Tengo USDT",
    havePesos: "Tengo pesos en Ripio",
    sendAtLeast: (usdt: ReactNode, pesos: ReactNode) => (
      <>
        Mandá al menos {usdt} a tu cuenta del fondo desde Binance o cualquier exchange: con eso cubrís {pesos} al precio de ahora, con lo que se pierde
        al pasarlos a pesos incluido.
      </>
    ),
    sendAtLeastMore: (usdt: ReactNode, pesos: ReactNode) => (
      <>
        Mandá al menos {usdt} más a tu cuenta del fondo desde Binance o cualquier exchange: con lo que ya tenés, cubrís {pesos} al precio de ahora,
        con lo que se pierde al pasarlos a pesos incluido.
      </>
    ),
    sendUsdt: "Mandá USDT a tu cuenta del fondo desde Binance o cualquier exchange.",
    binanceMinimum: (min: ReactNode) => <>Si lo retirás de Binance, el mínimo es {min}.</>,
    binanceMinimumLeftover: (min: ReactNode) => <>Si lo retirás de Binance, el mínimo es {min}: lo que sobre queda en tu cuenta para la próxima.</>,
    ripioWithdraw: (token: string) => `En la app de Ripio, retirá ${token} por la red Celo a tu cuenta del fondo. O cargalos directo:`,
    rampOnly: (token: string) => `Comprá ${token} con Ripio y llegan directo a tu cuenta del fondo.`,
    loadWithRipio: "Cargar pesos con Ripio",
    onItsWay: "Tu aporte está en camino. Cuando se confirme, lo ves en el fondo.",
    nothingYet: "Todavía no llegó nada. Cuando llegue, aparece acá; puede tardar unos minutos.",
    capReachedNotice: (cap: ReactNode) => <>El fondo llegó a su tope de {cap}: no entra más.</>,
    amountLabel: "Cuánto aportás",
    youHold: (amount: ReactNode) => <>Tenés {amount}</>,
    submit: (amount: string) => `Aportar ${amount}`,
    accountHolds: (held: string) => `En tu cuenta tenés ${held}.`,
    capReached: (cap: string) => `El fondo llegó a su tope de ${cap}: no entra más.`,
    roomLeft: (room: string, cap: string) => `Al fondo le entran hasta ${room} más, porque tiene un tope de ${cap}.`,
    usdtFormat: "Escribilo como 6 o 6,25.",
    covers: (pesos: string) => `Cubre los ${pesos}, al precio de ahora.`,
    worth: (pesos: string) => `Son unos ${pesos} al precio de ahora.`,
    feeNote: (percent: string) => `Incluye el ${percent} que cubre lo que cuestan las operaciones del fondo: lo demás cuenta como tu aporte.`,
  },
  expense: {
    which: "¿Qué gasto es?",
    agreed: (expense: string) => `${expense} (el gasto acordado)`,
    other: "Otro gasto (se vota)",
    amountLabel: "Cuánto pagaste",
    noteLabel: "Nota (opcional)",
    notePlaceholder: "La cancha del jueves",
    submit: "Cargar el gasto",
    looking: "El agente lo está mirando…",
    twin: (amount: ReactNode) => <>Hace unos minutos cargaste un gasto de {amount}. ¿Es otro gasto igual?</>,
    another: "Sí, es otro",
    same: "No, es el mismo",
    giveBack: "Devolverme un aporte (se vota)",
    giveBackAmountLabel: "Cuánto te devolvemos",
    giveBackNoteLabel: "¿Por qué?",
    giveBackNotePlaceholder: "Deposité en otro fondo",
    giveBackSubmit: "Pedir la devolución",
    giveBackProposed: "El agente propuso devolvértelo y ahora lo vota el grupo.",
    /** It is also what an amount over it says. */
    giveBackMax: (amount: string) => `Podés pedir hasta ${amount}, lo que cuenta como aportado.`,
    proposalsLeft: (left: number) => (left === 1 ? "Te queda 1 pedido que se vota esta semana." : `Te quedan ${left} pedidos que se votan esta semana.`),
    noProposalsLeft: "Ya usaste los pedidos que se votan de esta semana: si lo cargás, el agente lo propone cuando empiece la próxima.",
  },
  /** The panel and the agent's card say the same. */
  outcome: {
    reimbursed: "Listo: el agente te devolvió la plata.",
    proposed: "No entraba sin votación: el agente lo propuso y ahora lo vota el grupo.",
    waiting: "El fondo todavía no tiene esos pesos: el agente te lo devuelve cuando entren.",
    rejected: "El agente no puede devolver este gasto.",
    blocked: "No se pudo procesar ahora. El agente lo vuelve a intentar en un rato.",
    sending: "El agente ya lo mandó. En un rato aparece en los movimientos.",
    quota: "Ya se usaron los pedidos que se votan de esta semana: el agente lo propone cuando empiece la próxima.",
    new: "El agente está ocupado: lo procesa en unos minutos.",
  },
  cashOut: {
    passed: (amount: ReactNode, ripioApp: boolean) => (
      <>
        Pasaste {amount} a Ripio. Si la dirección es de Vender con Ripio, los pesos llegan solos a tu banco y Ripio te avisa por mail.
        {ripioApp && " Si es de la app, vendelos ahí 1:1."}
      </>
    ),
    sellIntro: (bankAccount: string) =>
      `Con Vender con Ripio cargás tu ${bankAccount}, y Ripio te da una dirección en la red Celo. Pegala acá y mandá: los pesos llegan a tu banco.`,
    sellIntroSaved: "Con Vender con Ripio los pesos llegan directo a tu banco: Ripio te da una dirección en la red Celo. Tocá Cambiar y pegala acá.",
    sellWithRipio: "Vender con Ripio",
    depositInstructions: (token: string) => `O desde la app de Ripio: tocá Depositar, elegí ${token} y la red Celo, y copiá la dirección. Ahí los vendés 1:1.`,
    addressLabel: "Tu dirección de Ripio",
    savedAddress: "A tu cuenta de Ripio",
    change: "Cambiar",
    onItsWay: "Tu pase a pesos está en camino.",
    nothingToPass: "No tenés pesos en tu cuenta para pasar.",
    amountLabel: "Cuánto pasás",
    submit: "Pasar a Ripio",
    submitAmount: (amount: string) => `Pasar ${amount} a Ripio`,
    badAddress: "Esa dirección no parece válida. Copiala de nuevo desde Ripio.",
    ownAccount: "Esa es tu cuenta del fondo. Pegá la de Ripio.",
    ours: "Esa dirección es de TesorerIA, no de Ripio.",
    accountHolds: (held: string) => `Tenés ${held} en tu cuenta.`,
  },
  network: {
    warning: "Elegí la red CELO. Si elegís otra, la plata se pierde.",
    copy: "Copiar la dirección",
    copied: "Copiada",
    copiedStatus: "Dirección copiada.",
    copyFailed: "No se pudo copiar. Seleccioná la dirección y copiala.",
  },
  vote: {
    button: "Votar",
  },
  execute: {
    button: "Ejecutar",
  },
  proposeMember: {
    button: "Proponer sumarlo",
  },
  chat: {
    /** In the interface's voice. */
    unavailable: "El agente no puede responder ahora. Probá más tarde.",
    memberLimit: "Por hoy ya hablamos bastante. Mañana seguimos.",
    refused: "No puedo ayudarte con eso.",
    badCard: "No pude armar el gasto. Contame de nuevo el monto y qué fue.",
    sendFailed: "No pudimos mandar tu mensaje.",
    longMessage: (max: number) => `Tu mensaje puede tener hasta ${max} letras.`,
    badRequest: "Faltan datos o no son válidos.",
    notFound: "No encontramos ese fondo.",
    remaining: (n: number) => (n === 1 ? "Te queda 1 mensaje por hoy." : `Te quedan ${n} mensajes por hoy.`),
    greeting: (name: string) => `Hola, ${name}. Preguntame lo que quieras del fondo.`,
    /** Tapping one sends it as the member's own words. */
    suggestions: ["¿Quién debe esta semana?", "¿Cuánto queda del tope de la semana?", "Quiero cargar un gasto"],
    /** Before the three dots that move. */
    typing: "El agente está escribiendo",
    questionLabel: "Tu pregunta",
    placeholder: "Escribí tu pregunta",
    send: "Enviar",
    count: (used: number, max: number) => `${used} de ${max}`,
    card: {
      otherExpense: "Otro gasto",
      agreedNext: (left: string) => `Si entra en lo que queda del tope de la semana (${left}), te lo devuelvo enseguida. Si no, se vota.`,
      otherNext: (votes: number, members: number) => `Se vota: necesita ${votes} de ${members} votos.`,
      kindLabel: "Qué gasto es",
      amountLabel: "Cuánto",
      noteLabel: "Nota",
      confirm: "Confirmar",
      cancel: "Cancelar",
      notLoaded: "No lo cargué.",
    },
    /** The leading spaces of `reason`, `youVoted` and `closed` are part of their text. */
    brief: {
      agent: "El agente",
      group: "El grupo",
      account: "una cuenta",
      reason: (detail: string) => ` Motivo: ${detail}`,
      youVoted: " Ya la votaste.",
      now: (today: string, week: string, timeName: string) => `Ahora es ${today}, ${timeName}. El fondo va por su semana ${week}.`,
      fund: (name: string, balance: string) => `Fondo: ${name}. Saldo: ${balance}.`,
      closed: " El fondo está cerrado.",
      rules: (fee: string, cap: string, expense: string, spent: string, left: string, votes: number, members: number) =>
        `Reglas: cada uno pone ${fee} por semana. El agente devuelve hasta ${cap} por semana por ${expense}, el gasto acordado: esta semana devolvió ${spent} y quedan ${left}. Todo lo demás necesita ${votes} de ${members} votos. Nadie puede cambiar esto solo, ni el agente.`,
      fee: (percent: string) =>
        `Comisión: el ${percent} de cada aporte va a la cuenta de TesorerIA, una vez por semana, para cubrir lo que cuestan las operaciones del fondo. El monto que pide Aportar ya la incluye: lo demás cuenta como aporte.`,
      speaking: (name: string) => `Te habla: ${name}.`,
      owe: (amount: string) => `Esta semana te falta pagar ${amount}.`,
      upToDateAhead: (amount: string) => `Estás al día, con ${amount} adelantados.`,
      upToDate: "Estás al día.",
      situation: (standing: string, share: string) => `Tu situación: ${standing} Si el fondo se cerrara hoy, te tocarían ${share}.`,
      weekList: "La lista de la semana, en el orden en que entraron:",
      noProposals: "Propuestas abiertas: ninguna.",
      proposals: "Propuestas abiertas:",
      noMovements: "Movimientos: todavía no hay.",
      movementsCut: (shown: number, total: number) => `Movimientos, del más nuevo al más viejo (los ${shown} más nuevos de ${total}; los anteriores no los ves):`,
      movements: "Movimientos, del más nuevo al más viejo:",
    },
  },
};

export type Dictionary = typeof es;
