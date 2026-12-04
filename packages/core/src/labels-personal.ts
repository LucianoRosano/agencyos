/**
 * Textos de Inversiones y ¿Conviene?, aparte de `L` para que las pantallas de la agencia (CRM, proyectos…)
 * no los descarguen (presupuesto de JS inicial < 170 KB por ruta).
 */
export const LP = {
  investKind: {
    crypto: "Cripto",
    cedear: "CEDEAR",
    stock_ar: "Acción argentina",
    stock_us: "Acción del exterior",
    etf: "ETF",
    bond: "Bono / ON",
    fci: "Fondo común (FCI)",
    fixed_term: "Plazo fijo / caución",
    cash: "Dólares / efectivo",
    other: "Otro",
  },
  investTxKind: {
    buy: "Compra",
    sell: "Venta",
    dividend: "Dividendo",
    interest: "Renta / interés",
    fee: "Comisión / gasto",
    reward: "Recompensa (staking, airdrop)",
    split: "Split",
  },
  investStrategy: {
    long_term: "Largo plazo",
    dca: "Aportes periódicos",
    income: "Renta (dividendos, cupones)",
    trading: "Corto plazo",
    reserve: "Reserva / cobertura",
  },
  priceSource: {
    manual: "A mano",
    coingecko: "CoinGecko",
    byma: "Mercado argentino (data912)",
    usa: "Mercado de EE. UU. (data912)",
    operation: "Última operación",
  },
  planFrequency: { weekly: "Semanal", biweekly: "Cada 2 semanas", monthly: "Mensual" },
  decisionKind: {
    sale: "Vender un producto o servicio",
    purchase: "Comprar algo para el negocio",
    installments: "¿Cuotas o contado?",
    business: "Un negocio o proyecto nuevo",
  },
  decisionKindShort: { sale: "Venta", purchase: "Compra", installments: "Cuotas", business: "Negocio" },
  verdictLevel: { good: "Conviene", doubt: "Con dudas", bad: "No conviene" },
  decisionChoice: { pending: "Sin decidir", yes: "Lo hice", no: "No lo hice" },
  decisionOutcome: { better: "Salió mejor de lo esperado", as_expected: "Salió como esperaba", worse: "Salió peor de lo esperado" },
} as const;
