const { PrismaClient } = require('@prisma/client');
const jwt = require('jsonwebtoken');

const prisma = new PrismaClient();

const adminLogin = async (req, res) => {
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

const getStats = async (_req, res) => {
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

const getAllUsers = async (req, res) => {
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

const deleteUser = async (req, res) => {
  try {
    const id = req.params.id;
    const user = await prisma.user.findUnique({ where: { id } });
    if (!user) { res.status(404).json({ error: 'User not found' }); return; }

    // Fully remove every room this user owns (with all of its data), then drop
    // their membership access, OTP requests, and finally the user record.
    const ownedRooms = await prisma.room.findMany({ where: { ownerId: id }, select: { code: true } });
    for (const room of ownedRooms) {
      await purgeRoomData(room.code);
    }
    await prisma.roomAccess.deleteMany({ where: { userId: id } });
    await prisma.otpRequest.deleteMany({ where: { userId: id } });
    await prisma.user.delete({ where: { id } });

    res.json({ message: 'User and all related data deleted successfully' });
  } catch (err) {
    console.error('Delete user error:', err);
    res.status(500).json({ error: 'Failed to delete user' });
  }
};

const getAllRooms = async (req, res) => {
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

const getRoomDetail = async (req, res) => {
  try {
    const code = req.params.code;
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

// MongoDB + Prisma does not enforce cascading deletes, so we must remove every
// child record by hand (children first) to avoid leaving orphaned data behind.
const purgeRoomData = async (code) => {
  const messages = await prisma.chatMessage.findMany({ where: { roomCode: code }, select: { id: true } });
  const messageIds = messages.map((m) => m.id);
  if (messageIds.length) {
    await prisma.messageRead.deleteMany({ where: { messageId: { in: messageIds } } });
  }
  await prisma.chatMessage.deleteMany({ where: { roomCode: code } });

  const expenses = await prisma.expense.findMany({ where: { roomCode: code }, select: { id: true } });
  const expenseIds = expenses.map((e) => e.id);
  if (expenseIds.length) {
    await prisma.expenseSplit.deleteMany({ where: { expenseId: { in: expenseIds } } });
  }
  await prisma.expense.deleteMany({ where: { roomCode: code } });

  await prisma.settlement.deleteMany({ where: { roomCode: code } });
  await prisma.whiteboardNote.deleteMany({ where: { roomCode: code } });
  await prisma.member.deleteMany({ where: { roomCode: code } });
  await prisma.roomAccess.deleteMany({ where: { roomCode: code } });
  await prisma.room.delete({ where: { code } });
};

const adminDeleteRoom = async (req, res) => {
  try {
    const code = req.params.code;
    const room = await prisma.room.findUnique({ where: { code } });
    if (!room) { res.status(404).json({ error: 'Room not found' }); return; }
    await purgeRoomData(code);
    res.json({ message: 'Room and all related data deleted successfully' });
  } catch (err) {
    console.error('Admin delete room error:', err);
    res.status(500).json({ error: 'Failed to delete room' });
  }
};

const getAllExpenses = async (req, res) => {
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

const adminDeleteExpense = async (req, res) => {
  try {
    const id = req.params.id;
    const expense = await prisma.expense.findUnique({ where: { id } });
    if (!expense) { res.status(404).json({ error: 'Expense not found' }); return; }
    await prisma.expenseSplit.deleteMany({ where: { expenseId: id } });
    await prisma.expense.delete({ where: { id } });
    res.json({ message: 'Expense deleted' });
  } catch (err) {
    console.error('Admin delete expense error:', err);
    res.status(500).json({ error: 'Failed to delete expense' });
  }
};

const getAllMembers = async (_req, res) => {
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

const adminDeleteMember = async (req, res) => {
  try {
    const id = req.params.id;
    const member = await prisma.member.findUnique({ where: { id } });
    if (!member) { res.status(404).json({ error: 'Member not found' }); return; }

    // Remove expenses paid by this member (and their splits), any splits the
    // member participates in, and settlements involving them, then the member.
    const paidExpenses = await prisma.expense.findMany({ where: { paidById: id }, select: { id: true } });
    const paidExpenseIds = paidExpenses.map((e) => e.id);
    if (paidExpenseIds.length) {
      await prisma.expenseSplit.deleteMany({ where: { expenseId: { in: paidExpenseIds } } });
      await prisma.expense.deleteMany({ where: { paidById: id } });
    }
    await prisma.expenseSplit.deleteMany({ where: { memberId: id } });
    await prisma.settlement.deleteMany({ where: { OR: [{ fromId: id }, { toId: id }] } });
    await prisma.member.delete({ where: { id } });

    res.json({ message: 'Member and all related data deleted' });
  } catch (err) {
    console.error('Admin delete member error:', err);
    res.status(500).json({ error: 'Failed to delete member' });
  }
};

const getAllNotes = async (_req, res) => {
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

const adminDeleteNote = async (req, res) => {
  try {
    const id = req.params.id;
    const note = await prisma.whiteboardNote.findUnique({ where: { id } });
    if (!note) { res.status(404).json({ error: 'Note not found' }); return; }
    await prisma.whiteboardNote.delete({ where: { id } });
    res.json({ message: 'Note deleted' });
  } catch (err) {
    console.error('Admin delete note error:', err);
    res.status(500).json({ error: 'Failed to delete note' });
  }
};

const getUserDetail = async (req, res) => {
  try {
    const id = req.params.id;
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

const DEFAULT_SETTINGS = {
  maxRoomsPerUser: 10,
  maxMembersPerRoom: 20,
};

const getSettings = async (_req, res) => {
  try {
    const rows = await prisma.platformConfig.findMany();
    const settings = { ...DEFAULT_SETTINGS };
    for (const row of rows) {
      settings[row.key] = Number(row.value);
    }
    res.json({ settings });
  } catch (err) {
    console.error('Get settings error:', err);
    res.status(500).json({ error: 'Failed to get settings' });
  }
};

const updateSettings = async (req, res) => {
  try {
    const { maxRoomsPerUser, maxMembersPerRoom } = req.body;
    const updates = [];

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
    const settings = { ...DEFAULT_SETTINGS };
    for (const row of rows) settings[row.key] = Number(row.value);

    res.json({ settings });
  } catch (err) {
    console.error('Update settings error:', err);
    res.status(500).json({ error: 'Failed to update settings' });
  }
};

const getAllSettlements = async (_req, res) => {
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

const adminDeleteSettlement = async (req, res) => {
  try {
    const id = req.params.id;
    const settlement = await prisma.settlement.findUnique({ where: { id } });
    if (!settlement) { res.status(404).json({ error: 'Settlement not found' }); return; }
    await prisma.settlement.delete({ where: { id } });
    res.json({ message: 'Settlement deleted' });
  } catch (err) {
    console.error('Admin delete settlement error:', err);
    res.status(500).json({ error: 'Failed to delete settlement' });
  }
};

const getAllChats = async (req, res) => {
  try {
    const search = req.query.search ? String(req.query.search) : '';
    const messages = await prisma.chatMessage.findMany({
      where: search ? { OR: [{ message: { contains: search } }, { senderName: { contains: search } }] } : undefined,
      include: { room: { select: { code: true, name: true } } },
      orderBy: { createdAt: 'desc' },
      take: 300,
    });
    res.json({
      messages: messages.map((m) => ({
        id: m.id, roomCode: m.roomCode, roomName: m.room?.name || m.roomCode,
        senderName: m.senderName, message: m.message, createdAt: m.createdAt,
      })),
    });
  } catch (err) {
    console.error('Get chats error:', err);
    res.status(500).json({ error: 'Failed to get chat messages' });
  }
};

const adminDeleteChat = async (req, res) => {
  try {
    const id = req.params.id;
    const message = await prisma.chatMessage.findUnique({ where: { id } });
    if (!message) { res.status(404).json({ error: 'Chat message not found' }); return; }
    await prisma.messageRead.deleteMany({ where: { messageId: id } });
    await prisma.chatMessage.delete({ where: { id } });
    res.json({ message: 'Chat message deleted' });
  } catch (err) {
    console.error('Admin delete chat error:', err);
    res.status(500).json({ error: 'Failed to delete chat message' });
  }
};

module.exports = {
  adminLogin,
  getStats,
  getAllUsers,
  deleteUser,
  getAllRooms,
  getRoomDetail,
  adminDeleteRoom,
  getAllExpenses,
  adminDeleteExpense,
  getAllMembers,
  adminDeleteMember,
  getAllNotes,
  adminDeleteNote,
  getUserDetail,
  getSettings,
  updateSettings,
  getAllSettlements,
  adminDeleteSettlement,
  getAllChats,
  adminDeleteChat,
};
