import { Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import jwt from 'jsonwebtoken';

const prisma = new PrismaClient();

/* ── Admin Login ─────────────────────────────────────────── */
export const adminLogin = async (req: Request, res: Response): Promise<void> => {
  const { email, password } = req.body;
  const adminEmail = process.env.ADMIN_EMAIL || 'admin@splitease.com';
  const adminPassword = process.env.ADMIN_PASSWORD || 'Admin@123';

  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required' });
    return;
  }
  if (email !== adminEmail || password !== adminPassword) {
    res.status(401).json({ error: 'Invalid admin credentials' });
    return;
  }

  const token = jwt.sign(
    { isAdmin: true, email: adminEmail },
    process.env.JWT_SECRET || 'fallback-secret',
    { expiresIn: '1d' }
  );
  res.json({ token, admin: { email: adminEmail, name: 'Admin' } });
};

/* ── Dashboard Stats ─────────────────────────────────────── */
export const getStats = async (_req: Request, res: Response): Promise<void> => {
  try {
    const [totalUsers, totalRooms, totalMembers, totalExpenses, totalSettlements, totalNotes, expenseSum, recentUsers, recentRooms] = await Promise.all([
      prisma.user.count(),
      prisma.room.count(),
      prisma.member.count(),
      prisma.expense.count(),
      prisma.settlement.count(),
      prisma.whiteboardNote.count(),
      prisma.expense.aggregate({ _sum: { amount: true } }),
      prisma.user.findMany({
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: { id: true, name: true, email: true, createdAt: true },
      }),
      prisma.room.findMany({
        take: 5,
        include: {
          _count: { select: { members: true, expenses: true } },
          owner: { select: { name: true, email: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    res.json({
      totalUsers,
      totalRooms,
      totalMembers,
      totalExpenses,
      totalSettlements,
      totalNotes,
      totalExpenseAmount: expenseSum._sum.amount || 0,
      recentUsers,
      recentRooms: recentRooms.map((r) => ({
        code: r.code,
        name: r.name,
        owner: r.owner.name,
        memberCount: r._count.members,
        expenseCount: r._count.expenses,
        createdAt: r.createdAt,
      })),
    });
  } catch (err) {
    console.error('Stats error:', err);
    res.status(500).json({ error: 'Failed to get stats' });
  }
};

/* ── Users ───────────────────────────────────────────────── */
export const getAllUsers = async (req: Request, res: Response): Promise<void> => {
  try {
    const search = req.query.search ? String(req.query.search) : '';
    const users = await prisma.user.findMany({
      where: search ? { OR: [{ name: { contains: search } }, { email: { contains: search } }] } : undefined,
      include: { _count: { select: { ownedRooms: true, roomAccess: true } } },
      orderBy: { createdAt: 'desc' },
    });
    res.json({
      users: users.map((u) => ({
        id: u.id, name: u.name, email: u.email, mobile: u.mobile,
        createdAt: u.createdAt, ownedRooms: u._count.ownedRooms, joinedRooms: u._count.roomAccess,
      })),
    });
  } catch (err) {
    console.error('Get users error:', err);
    res.status(500).json({ error: 'Failed to get users' });
  }
};

export const deleteUser = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;
    const user = await prisma.user.findUnique({ where: { id } });
    if (!user) { res.status(404).json({ error: 'User not found' }); return; }
    await prisma.user.delete({ where: { id } });
    res.json({ message: 'User deleted successfully' });
  } catch (err) {
    console.error('Delete user error:', err);
    res.status(500).json({ error: 'Failed to delete user' });
  }
};

/* ── Rooms ───────────────────────────────────────────────── */
export const getAllRooms = async (req: Request, res: Response): Promise<void> => {
  try {
    const search = req.query.search ? String(req.query.search) : '';
    const rooms = await prisma.room.findMany({
      where: search ? { OR: [{ name: { contains: search } }, { code: { contains: search } }] } : undefined,
      include: {
        owner: { select: { id: true, name: true, email: true } },
        _count: { select: { members: true, expenses: true, notes: true, settlements: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ rooms });
  } catch (err) {
    console.error('Get rooms error:', err);
    res.status(500).json({ error: 'Failed to get rooms' });
  }
};

export const getRoomDetail = async (req: Request, res: Response): Promise<void> => {
  try {
    const code = req.params.code as string;
    const [room, members, expenses, settlements, notes] = await Promise.all([
      prisma.room.findUnique({ where: { code }, include: { owner: { select: { id: true, name: true, email: true } } } }),
      prisma.member.findMany({ where: { roomCode: code }, orderBy: { createdAt: 'asc' } }),
      prisma.expense.findMany({
        where: { roomCode: code },
        include: { paidBy: true, splits: { include: { member: true } } },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.settlement.findMany({
        where: { roomCode: code },
        include: { from: true, to: true },
        orderBy: { date: 'desc' },
      }),
      prisma.whiteboardNote.findMany({ where: { roomCode: code }, orderBy: { createdAt: 'desc' } }),
    ]);

    if (!room) { res.status(404).json({ error: 'Room not found' }); return; }

    res.json({
      room, members,
      expenses: expenses.map((e) => ({
        id: e.id, amount: e.amount, paidBy: e.paidById, paidByName: e.paidBy.name,
        splitAmong: e.splits.map((s) => s.memberId),
        splitNames: e.splits.map((s) => s.member.name),
        category: e.category, notes: e.notes, date: e.date, createdAt: e.createdAt,
      })),
      settlements: settlements.map((s) => ({
        id: s.id, fromName: s.from.name, toName: s.to.name, amount: s.amount, date: s.date,
      })),
      notes,
    });
  } catch (err) {
    console.error('Get room detail error:', err);
    res.status(500).json({ error: 'Failed to get room details' });
  }
};

export const adminDeleteRoom = async (req: Request, res: Response): Promise<void> => {
  try {
    const code = req.params.code as string;
    const room = await prisma.room.findUnique({ where: { code } });
    if (!room) { res.status(404).json({ error: 'Room not found' }); return; }
    await prisma.room.delete({ where: { code } });
    res.json({ message: 'Room deleted successfully' });
  } catch (err) {
    console.error('Admin delete room error:', err);
    res.status(500).json({ error: 'Failed to delete room' });
  }
};

/* ── Expenses ────────────────────────────────────────────── */
export const getAllExpenses = async (req: Request, res: Response): Promise<void> => {
  try {
    const search = req.query.search ? String(req.query.search) : '';
    const expenses = await prisma.expense.findMany({
      where: search ? { category: { contains: search } } : undefined,
      include: {
        paidBy: true,
        room: { select: { code: true, name: true } },
        splits: { include: { member: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    res.json({
      expenses: expenses.map((e) => ({
        id: e.id, roomCode: e.roomCode, roomName: e.room.name,
        amount: e.amount, paidBy: e.paidById, paidByName: e.paidBy.name,
        splitAmong: e.splits.map((s) => s.member.name),
        category: e.category, notes: e.notes, date: e.date, createdAt: e.createdAt,
      })),
    });
  } catch (err) {
    console.error('Get all expenses error:', err);
    res.status(500).json({ error: 'Failed to get expenses' });
  }
};

export const adminDeleteExpense = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;
    const expense = await prisma.expense.findUnique({ where: { id } });
    if (!expense) { res.status(404).json({ error: 'Expense not found' }); return; }
    await prisma.expense.delete({ where: { id } });
    res.json({ message: 'Expense deleted' });
  } catch (err) {
    console.error('Admin delete expense error:', err);
    res.status(500).json({ error: 'Failed to delete expense' });
  }
};

/* ── Members ─────────────────────────────────────────────── */
export const getAllMembers = async (_req: Request, res: Response): Promise<void> => {
  try {
    const members = await prisma.member.findMany({
      include: { room: { select: { code: true, name: true } } },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ members });
  } catch (err) {
    console.error('Get members error:', err);
    res.status(500).json({ error: 'Failed to get members' });
  }
};

export const adminDeleteMember = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;
    const member = await prisma.member.findUnique({ where: { id } });
    if (!member) { res.status(404).json({ error: 'Member not found' }); return; }
    await prisma.member.delete({ where: { id } });
    res.json({ message: 'Member deleted' });
  } catch (err) {
    console.error('Admin delete member error:', err);
    res.status(500).json({ error: 'Failed to delete member' });
  }
};

/* ── Notes ───────────────────────────────────────────────── */
export const getAllNotes = async (_req: Request, res: Response): Promise<void> => {
  try {
    const notes = await prisma.whiteboardNote.findMany({
      include: { room: { select: { code: true, name: true } } },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ notes });
  } catch (err) {
    console.error('Get notes error:', err);
    res.status(500).json({ error: 'Failed to get notes' });
  }
};

export const adminDeleteNote = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;
    const note = await prisma.whiteboardNote.findUnique({ where: { id } });
    if (!note) { res.status(404).json({ error: 'Note not found' }); return; }
    await prisma.whiteboardNote.delete({ where: { id } });
    res.json({ message: 'Note deleted' });
  } catch (err) {
    console.error('Admin delete note error:', err);
    res.status(500).json({ error: 'Failed to delete note' });
  }
};

/* ── User Detail ─────────────────────────────────────────── */
export const getUserDetail = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;
    const user = await prisma.user.findUnique({
      where: { id },
      select: { id: true, name: true, email: true, mobile: true, createdAt: true },
    });
    if (!user) { res.status(404).json({ error: 'User not found' }); return; }

    const access = await prisma.roomAccess.findMany({
      where: { userId: id },
      include: {
        room: {
          include: {
            owner: { select: { id: true, name: true, email: true } },
            members: true,
            expenses: {
              include: { paidBy: true, splits: { include: { member: true } } },
              orderBy: { createdAt: 'desc' },
            },
            settlements: {
              include: { from: true, to: true },
              orderBy: { date: 'desc' },
            },
            notes: { orderBy: { createdAt: 'desc' } },
          },
        },
      },
      orderBy: { joinedAt: 'desc' },
    });

    const rooms = access.map((a) => ({
      code: a.room.code,
      name: a.room.name,
      createdAt: a.room.createdAt,
      isOwner: a.room.ownerId === id,
      owner: a.room.owner,
      members: a.room.members,
      expenses: a.room.expenses.map((e) => ({
        id: e.id, category: e.category, amount: e.amount,
        paidByName: e.paidBy.name, date: e.date,
        splitNames: e.splits.map((s) => s.member.name),
      })),
      settlements: a.room.settlements.map((s) => ({
        id: s.id, fromName: s.from.name, toName: s.to.name, amount: s.amount, date: s.date,
      })),
      notes: a.room.notes.map((n) => ({
        id: n.id, content: n.content, authorName: n.authorName, createdAt: n.createdAt,
      })),
    }));

    res.json({ user, rooms });
  } catch (err) {
    console.error('Get user detail error:', err);
    res.status(500).json({ error: 'Failed to get user details' });
  }
};

/* ── Platform Settings ───────────────────────────────────── */
const DEFAULT_SETTINGS = {
  maxRoomsPerUser: 10,
  maxMembersPerRoom: 20,
};

export const getSettings = async (_req: Request, res: Response): Promise<void> => {
  try {
    const rows = await prisma.platformConfig.findMany();
    const settings: Record<string, number> = { ...DEFAULT_SETTINGS };
    for (const row of rows) {
      settings[row.key] = Number(row.value);
    }
    res.json({ settings });
  } catch (err) {
    console.error('Get settings error:', err);
    res.status(500).json({ error: 'Failed to get settings' });
  }
};

export const updateSettings = async (req: Request, res: Response): Promise<void> => {
  try {
    const { maxRoomsPerUser, maxMembersPerRoom } = req.body;
    const updates: { key: string; value: string }[] = [];

    if (maxRoomsPerUser !== undefined) updates.push({ key: 'maxRoomsPerUser', value: String(Number(maxRoomsPerUser)) });
    if (maxMembersPerRoom !== undefined) updates.push({ key: 'maxMembersPerRoom', value: String(Number(maxMembersPerRoom)) });

    for (const u of updates) {
      await prisma.platformConfig.upsert({
        where: { key: u.key },
        update: { value: u.value },
        create: { key: u.key, value: u.value },
      });
    }

    const rows = await prisma.platformConfig.findMany();
    const settings: Record<string, number> = { ...DEFAULT_SETTINGS };
    for (const row of rows) settings[row.key] = Number(row.value);

    res.json({ settings });
  } catch (err) {
    console.error('Update settings error:', err);
    res.status(500).json({ error: 'Failed to update settings' });
  }
};

/* ── Settlements ─────────────────────────────────────────── */
export const getAllSettlements = async (_req: Request, res: Response): Promise<void> => {
  try {
    const settlements = await prisma.settlement.findMany({
      include: { from: true, to: true, room: { select: { code: true, name: true } } },
      orderBy: { date: 'desc' },
    });
    res.json({
      settlements: settlements.map((s) => ({
        id: s.id, roomCode: s.roomCode, roomName: s.room.name,
        fromName: s.from.name, toName: s.to.name, amount: s.amount, date: s.date,
      })),
    });
  } catch (err) {
    console.error('Get settlements error:', err);
    res.status(500).json({ error: 'Failed to get settlements' });
  }
};
