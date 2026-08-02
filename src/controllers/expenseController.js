const { PrismaClient } = require('@prisma/client');
const { emitCharts } = require('../services/socket');

const prisma = new PrismaClient();

async function checkRoomAccess(roomCode, userId) {
  const access = await prisma.roomAccess.findUnique({
    where: { roomCode_userId: { roomCode, userId } },
  });
  return !!access;
}

function formatExpense(e) {
  return {
    id: e.id,
    amount: e.amount,
    paidBy: e.paidById,
    paidByMember: e.paidBy,
    splitAmong: e.splits.map((s) => s.memberId),
    splitAmongMembers: e.splits.map((s) => s.member),
    category: e.category,
    notes: e.notes || '',
    date: e.date,
    createdAt: e.createdAt.toISOString(),
  };
}

const getExpenses = async (req, res) => {
  try {
    const code = req.params.code;
    const userId = req.userId;

    if (!(await checkRoomAccess(code, userId))) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    const expenses = await prisma.expense.findMany({
      where: { roomCode: code },
      include: {
        paidBy: true,
        splits: { include: { member: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json({ expenses: expenses.map(formatExpense) });
  } catch (err) {
    console.error('Get expenses error:', err);
    res.status(500).json({ error: 'Failed to get expenses' });
  }
};

const addExpense = async (req, res) => {
  try {
    const code = req.params.code;
    const { amount, paidBy, splitAmong, category, notes, date } = req.body;
    const userId = req.userId;

    if (!(await checkRoomAccess(code, userId))) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    if (!amount || !paidBy || !splitAmong || !category || !date) {
      res.status(400).json({ error: 'amount, paidBy, splitAmong, category, and date are required' });
      return;
    }

    if (!Array.isArray(splitAmong) || splitAmong.length === 0) {
      res.status(400).json({ error: 'splitAmong must be a non-empty array' });
      return;
    }

    const paidByMember = await prisma.member.findFirst({
      where: { id: paidBy, roomCode: code },
    });
    if (!paidByMember) {
      res.status(400).json({ error: 'Invalid paidBy member' });
      return;
    }

    const splitMembers = await prisma.member.findMany({
      where: { id: { in: splitAmong }, roomCode: code },
    });
    if (splitMembers.length !== splitAmong.length) {
      res.status(400).json({ error: 'One or more splitAmong members are invalid' });
      return;
    }

    const expense = await prisma.expense.create({
      data: {
        roomCode: code,
        amount: parseFloat(amount),
        paidById: paidBy,
        category,
        notes: notes || '',
        date,
        splits: {
          create: splitAmong.map((memberId) => ({ memberId })),
        },
      },
      include: {
        paidBy: true,
        splits: { include: { member: true } },
      },
    });

    res.status(201).json({ expense: formatExpense(expense) });
    emitCharts(code);
  } catch (err) {
    console.error('Add expense error:', err);
    res.status(500).json({ error: 'Failed to add expense' });
  }
};

const deleteExpense = async (req, res) => {
  try {
    const code = req.params.code;
    const expenseId = req.params.expenseId;
    const userId = req.userId;

    if (!(await checkRoomAccess(code, userId))) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    const expense = await prisma.expense.findFirst({
      where: { id: expenseId, roomCode: code },
    });

    if (!expense) {
      res.status(404).json({ error: 'Expense not found' });
      return;
    }

    await prisma.expense.delete({ where: { id: expenseId } });

    res.json({ message: 'Expense deleted successfully' });
    emitCharts(code);
  } catch (err) {
    console.error('Delete expense error:', err);
    res.status(500).json({ error: 'Failed to delete expense' });
  }
};

module.exports = { getExpenses, addExpense, deleteExpense };
