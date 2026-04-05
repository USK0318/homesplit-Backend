import { Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { AuthRequest } from '../middleware/auth';

const prisma = new PrismaClient();

const MEMBER_COLORS = [
  'hsl(220, 80%, 60%)',
  'hsl(340, 80%, 60%)',
  'hsl(120, 50%, 50%)',
  'hsl(40, 90%, 55%)',
  'hsl(280, 70%, 60%)',
  'hsl(180, 60%, 45%)',
  'hsl(0, 70%, 60%)',
  'hsl(60, 80%, 50%)',
];

async function checkRoomAccess(roomCode: string, userId: string): Promise<boolean> {
  const access = await prisma.roomAccess.findUnique({
    where: { roomCode_userId: { roomCode, userId } },
  });
  return !!access;
}

export const getMembers = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const code = req.params.code as string;
    const userId = req.userId!;

    if (!(await checkRoomAccess(code, userId))) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    const members = await prisma.member.findMany({
      where: { roomCode: code },
      orderBy: { createdAt: 'asc' },
    });

    res.json({ members });
  } catch (err) {
    console.error('Get members error:', err);
    res.status(500).json({ error: 'Failed to get members' });
  }
};

export const addMember = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const code = req.params.code as string;
    const { name } = req.body;
    const userId = req.userId!;

    if (!(await checkRoomAccess(code, userId))) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    if (!name || !(name as string).trim()) {
      res.status(400).json({ error: 'Member name is required' });
      return;
    }

    const existingCount = await prisma.member.count({ where: { roomCode: code } });

    // Enforce max members per room limit
    const limitRow = await prisma.platformConfig.findUnique({ where: { key: 'maxMembersPerRoom' } });
    const maxMembers = limitRow ? Number(limitRow.value) : 20;
    if (existingCount >= maxMembers) {
      res.status(403).json({ error: `This room can have at most ${maxMembers} members.` });
      return;
    }

    const color = MEMBER_COLORS[existingCount % MEMBER_COLORS.length];

    const member = await prisma.member.create({
      data: {
        roomCode: code,
        name: (name as string).trim(),
        color,
      },
    });

    res.status(201).json({ member });
  } catch (err) {
    console.error('Add member error:', err);
    res.status(500).json({ error: 'Failed to add member' });
  }
};

export const removeMember = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const code = req.params.code as string;
    const memberId = req.params.memberId as string;
    const userId = req.userId!;

    if (!(await checkRoomAccess(code, userId))) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    const member = await prisma.member.findFirst({
      where: { id: memberId, roomCode: code },
    });

    if (!member) {
      res.status(404).json({ error: 'Member not found' });
      return;
    }

    await prisma.member.delete({ where: { id: memberId } });

    res.json({ message: 'Member removed successfully' });
  } catch (err) {
    console.error('Remove member error:', err);
    res.status(500).json({ error: 'Failed to remove member' });
  }
};
