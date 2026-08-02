const { PrismaClient } = require('@prisma/client');
const { emitCharts } = require('../services/socket');

const prisma = new PrismaClient();

async function checkRoomAccess(roomCode, userId) {
  const access = await prisma.roomAccess.findUnique({
    where: { roomCode_userId: { roomCode, userId } },
  });
  return !!access;
}

const getSettlements = async (req, res) => {
  try {
    const code = req.params.code;
    const userId = req.userId;

    if (!(await checkRoomAccess(code, userId))) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    const settlements = await prisma.settlement.findMany({
      where: { roomCode: code },
      include: { from: true, to: true },
      orderBy: { date: 'desc' },
    });

    res.json({
      settlements: settlements.map((s) => ({
        id: s.id,
        fromId: s.fromId,
        from: s.from,
        toId: s.toId,
        to: s.to,
        amount: s.amount,
        date: s.date.toISOString(),
      })),
    });
  } catch (err) {
    console.error('Get settlements error:', err);
    res.status(500).json({ error: 'Failed to get settlements' });
  }
};

const addSettlement = async (req, res) => {
  try {
    const code = req.params.code;
    const { fromId, toId, amount } = req.body;
    const userId = req.userId;

    if (!(await checkRoomAccess(code, userId))) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    if (!fromId || !toId || !amount) {
      res.status(400).json({ error: 'fromId, toId, and amount are required' });
      return;
    }

    const [fromMember, toMember] = await Promise.all([
      prisma.member.findFirst({ where: { id: fromId, roomCode: code } }),
      prisma.member.findFirst({ where: { id: toId, roomCode: code } }),
    ]);

    if (!fromMember || !toMember) {
      res.status(400).json({ error: 'Invalid member IDs' });
      return;
    }

    const settlement = await prisma.settlement.create({
      data: {
        roomCode: code,
        fromId,
        toId,
        amount: parseFloat(amount),
      },
      include: { from: true, to: true },
    });

    res.status(201).json({
      settlement: {
        id: settlement.id,
        fromId: settlement.fromId,
        from: settlement.from,
        toId: settlement.toId,
        to: settlement.to,
        amount: settlement.amount,
        date: settlement.date.toISOString(),
      },
    });
    emitCharts(code);
  } catch (err) {
    console.error('Add settlement error:', err);
    res.status(500).json({ error: 'Failed to add settlement' });
  }
};

const getBalances = async (req, res) => {
  try {
    const code = req.params.code;
    const userId = req.userId;

    if (!(await checkRoomAccess(code, userId))) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    const [members, expenses, settlements] = await Promise.all([
      prisma.member.findMany({ where: { roomCode: code } }),
      prisma.expense.findMany({
        where: { roomCode: code },
        include: { splits: true },
      }),
      prisma.settlement.findMany({ where: { roomCode: code } }),
    ]);

    const owes = {};
    members.forEach((m) => { owes[m.id] = {}; });

    for (const expense of expenses) {
      const share = expense.amount / expense.splits.length;
      for (const split of expense.splits) {
        if (split.memberId !== expense.paidById) {
          if (!owes[split.memberId][expense.paidById]) {
            owes[split.memberId][expense.paidById] = 0;
          }
          owes[split.memberId][expense.paidById] += share;
        }
      }
    }

    for (const s of settlements) {
      if (owes[s.fromId]?.[s.toId]) {
        owes[s.fromId][s.toId] = Math.max(0, owes[s.fromId][s.toId] - s.amount);
      }
    }

    const netBalances = members.map((m) => {
      let balance = 0;
      members.forEach((other) => {
        if (other.id !== m.id) {
          balance += (owes[other.id]?.[m.id] || 0);
          balance -= (owes[m.id]?.[other.id] || 0);
        }
      });
      return { id: m.id, name: m.name, color: m.color, balance };
    });

    res.json({ balances: owes, netBalances });
  } catch (err) {
    console.error('Get balances error:', err);
    res.status(500).json({ error: 'Failed to calculate balances' });
  }
};

module.exports = { getSettlements, addSettlement, getBalances };
