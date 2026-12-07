/**
 * Mismo redondeo que backend/app/money.py (centavos, mitad hacia arriba).
 * Se calcula en enteros para evitar errores de punto flotante.
 */
export function splitAmount(amount: string, rate: string) {
  const cents = Math.round(Number(amount) * 100)
  const basisPoints = Math.round(Number(rate) * 10_000)
  const fee = Math.floor((cents * basisPoints + 5_000) / 10_000)
  return { total: cents / 100, fee: fee / 100, payout: (cents - fee) / 100, percent: basisPoints / 100 }
}
