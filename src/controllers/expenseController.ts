import { Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { AuthRequest } from '../middleware/auth';

const prisma = new PrismaClient();

async function checkRoomAccess(roomCode: string, userId: string): Promise<boolean> {
  const access = await prisma.roomAccess.findUnique({
    where: { roomCode_userId: { roomCode, userId } },
  });
  return !!access;
}

function formatExpense(e: {
  id: string; roomCode: string; amount: number; paidById: string; category: string;
  notes: string | null; date: string; createdAt: Date;
  paidBy: { id: string; name: string; color: string };
  splits: Array<{ memberId: string; member: { id: string; name: string; color: string } }>;
}) {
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

export const getExpenses = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const code = req.params.code as string;
    const userId = req.userId!;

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

export const addExpense = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const code = req.params.code as string;
    const { amount, paidBy, splitAmong, category, notes, date } = req.body;
    const userId = req.userId!;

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

    const paidByStr = paidBy as string;
    const splitAmongArr = splitAmong as string[];

    const paidByMember = await prisma.member.findFirst({
      where: { id: paidByStr, roomCode: code },
    });
    if (!paidByMember) {
      res.status(400).json({ error: 'Invalid paidBy member' });
      return;
    }

    const splitMembers = await prisma.member.findMany({
      where: { id: { in: splitAmongArr }, roomCode: code },
    });
    if (splitMembers.length !== splitAmongArr.length) {
      res.status(400).json({ error: 'One or more splitAmong members are invalid' });
      return;
    }

    const expense = await prisma.expense.create({
      data: {
        roomCode: code,
        amount: parseFloat(amount),
        paidById: paidByStr,
        category: category as string,
        notes: (notes as string) || '',
        date: date as string,
        splits: {
          create: splitAmongArr.map((memberId: string) => ({ memberId })),
        },
      },
      include: {
        paidBy: true,
        splits: { include: { member: true } },
      },
    });

    res.status(201).json({ expense: formatExpense(expense) });
  } catch (err) {
    console.error('Add expense error:', err);
    res.status(500).json({ error: 'Failed to add expense' });
  }
};

export const deleteExpense = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const code = req.params.code as string;
    const expenseId = req.params.expenseId as string;
    const userId = req.userId!;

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
  } catch (err) {
    console.error('Delete expense error:', err);
    res.status(500).json({ error: 'Failed to delete expense' });
  }
};
