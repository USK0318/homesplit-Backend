const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

/**
 * Aggregate all dashboard chart data for a room in a single pass.
 * Mirrors the client-side computations so the UI renders identically
 * whether it computes locally or consumes this payload.
 *
 * @param {string} roomCode
 * @returns {Promise<{
 *   totalSpending: number,
 *   thisMonth: number,
 *   byCategory: { name: string, value: number }[],
 *   perPerson: { id: string, name: string, amount: number }[],
 *   monthly: { month: string, label: string, total: number }[],
 *   netBalances: { id: string, name: string, balance: number }[],
 *   updatedAt: string,
 * }>}
 */
async function computeCharts(roomCode) {
  const [members, expenses, settlements] = await Promise.all([
    prisma.member.findMany({ where: { roomCode }, orderBy: { createdAt: 'asc' } }),
    prisma.expense.findMany({
      where: { roomCode },
      include: { splits: true },
    }),
    prisma.settlement.findMany({ where: { roomCode } }),
  ]);

  const totalSpending = expenses.reduce((sum, e) => sum + e.amount, 0);

  const nowMonth = new Date().toISOString().slice(0, 7); // YYYY-MM
  const thisMonth = expenses
    .filter((e) => typeof e.date === 'string' && e.date.startsWith(nowMonth))
    .reduce((sum, e) => sum + e.amount, 0);

  // By category ─ descending by spend
  const categoryMap = {};
  for (const e of expenses) {
    categoryMap[e.category] = (categoryMap[e.category] || 0) + e.amount;
  }
  const byCategory = Object.entries(categoryMap)
    .map(([name, value]) => ({ name, value: round2(value) }))
    .sort((a, b) => b.value - a.value);

  // Per person ─ each member's share of every expense they're split into
  const perPersonMap = {};
  for (const e of expenses) {
    const split = e.splits;
    if (!split.length) continue;
    const share = e.amount / split.length;
    for (const s of split) {
      perPersonMap[s.memberId] = (perPersonMap[s.memberId] || 0) + share;
    }
  }
  const perPerson = members.map((m) => ({
    id: m.id,
    name: m.name,
    amount: round2(perPersonMap[m.id] || 0),
  }));

  // Monthly trend ─ last 6 months with activity
  const monthlyMap = {};
  for (const e of expenses) {
    if (typeof e.date !== 'string' || e.date.length < 7) continue;
    const key = e.date.slice(0, 7);
    monthlyMap[key] = (monthlyMap[key] || 0) + e.amount;
  }
  const monthly = Object.entries(monthlyMap)
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-6)
    .map(([month, total]) => ({
      month,
      label: new Date(month + '-01').toLocaleDateString('en', { month: 'short' }),
      total: round2(total),
    }));

  // Net balances ─ positive = owed to them, negative = they owe
  const net = {};
  for (const m of members) net[m.id] = 0;
  for (const e of expenses) {
    const split = e.splits;
    if (!split.length) continue;
    const share = e.amount / split.length;
    net[e.paidById] = (net[e.paidById] || 0) + e.amount - share;
    for (const s of split) {
      if (s.memberId !== e.paidById) {
        net[s.memberId] = (net[s.memberId] || 0) - share;
      }
    }
  }
  for (const s of settlements) {
    net[s.fromId] = (net[s.fromId] || 0) + s.amount;
    net[s.toId] = (net[s.toId] || 0) - s.amount;
  }
  const netBalances = members.map((m) => ({
    id: m.id,
    name: m.name,
    balance: round2(net[m.id] || 0),
  }));

  return {
    totalSpending: round2(totalSpending),
    thisMonth: round2(thisMonth),
    byCategory,
    perPerson,
    monthly,
    netBalances,
    updatedAt: new Date().toISOString(),
  };
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

module.exports = { computeCharts };
