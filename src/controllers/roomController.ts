import { Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { AuthRequest } from '../middleware/auth';

const prisma = new PrismaClient();

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 8; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

export const createRoom = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { name, description } = req.body;
    const userId = req.userId!;

    if (!name) {
      res.status(400).json({ error: 'Room name is required' });
      return;
    }

    // Enforce max rooms per user limit
    const limitRow = await prisma.platformConfig.findUnique({ where: { key: 'maxRoomsPerUser' } });
    const maxRooms = limitRow ? Number(limitRow.value) : 10;
    const existingRoomCount = await prisma.roomAccess.count({ where: { userId } });
    if (existingRoomCount >= maxRooms) {
      res.status(403).json({ error: `You can only be in up to ${maxRooms} rooms.` });
      return;
    }

    let code = generateRoomCode();
    let exists = await prisma.room.findUnique({ where: { code } });
    while (exists) {
      code = generateRoomCode();
      exists = await prisma.room.findUnique({ where: { code } });
    }

    const room = await prisma.room.create({
      data: {
        code,
        name,
        description: (description as string) || '',
        ownerId: userId,
        access: { create: { userId } },
      },
    });

    res.status(201).json({ room });
  } catch (err) {
    console.error('Create room error:', err);
    res.status(500).json({ error: 'Failed to create room' });
  }
};

export const getUserRooms = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = req.userId!;

    const access = await prisma.roomAccess.findMany({
      where: { userId },
      include: { room: true },
      orderBy: { joinedAt: 'desc' },
    });

    const rooms = access.map((a) => ({
      ...a.room,
      isOwner: a.room.ownerId === userId,
    }));

    res.json({ rooms });
  } catch (err) {
    console.error('Get rooms error:', err);
    res.status(500).json({ error: 'Failed to get rooms' });
  }
};

export const getRoom = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const code = req.params.code as string;
    const userId = req.userId!;

    const access = await prisma.roomAccess.findUnique({
      where: { roomCode_userId: { roomCode: code, userId } },
      include: { room: true },
    });

    if (!access) {
      res.status(404).json({ error: 'Room not found or you do not have access' });
      return;
    }

    res.json({
      room: {
        ...access.room,
        isOwner: access.room.ownerId === userId,
      },
    });
  } catch (err) {
    console.error('Get room error:', err);
    res.status(500).json({ error: 'Failed to get room' });
  }
};

export const joinRoom = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { code } = req.body;
    const userId = req.userId!;

    if (!code) {
      res.status(400).json({ error: 'Room code is required' });
      return;
    }

    const roomCode = (code as string).toUpperCase();
    const room = await prisma.room.findUnique({ where: { code: roomCode } });
    if (!room) {
      res.status(404).json({ error: 'Room not found. Check the invite code.' });
      return;
    }

    const alreadyJoined = await prisma.roomAccess.findUnique({
      where: { roomCode_userId: { roomCode: room.code, userId } },
    });

    if (alreadyJoined) {
      res.status(409).json({ error: 'You have already joined this room' });
      return;
    }

    // Enforce max rooms per user limit
    const limitRow = await prisma.platformConfig.findUnique({ where: { key: 'maxRoomsPerUser' } });
    const maxRooms = limitRow ? Number(limitRow.value) : 10;
    const existingRoomCount = await prisma.roomAccess.count({ where: { userId } });
    if (existingRoomCount >= maxRooms) {
      res.status(403).json({ error: `You can only be in up to ${maxRooms} rooms.` });
      return;
    }

    await prisma.roomAccess.create({
      data: { roomCode: room.code, userId },
    });

    res.json({
      room: {
        ...room,
        isOwner: room.ownerId === userId,
      },
    });
  } catch (err) {
    console.error('Join room error:', err);
    res.status(500).json({ error: 'Failed to join room' });
  }
};

export const leaveRoom = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const code = req.params.code as string;
    const userId = req.userId!;

    const room = await prisma.room.findUnique({ where: { code } });
    if (!room) {
      res.status(404).json({ error: 'Room not found' });
      return;
    }

    if (room.ownerId === userId) {
      res.status(400).json({ error: 'Room owner cannot leave. Delete the room instead.' });
      return;
    }

    await prisma.roomAccess.delete({
      where: { roomCode_userId: { roomCode: code, userId } },
    });

    res.json({ message: 'Left room successfully' });
  } catch (err) {
    console.error('Leave room error:', err);
    res.status(500).json({ error: 'Failed to leave room' });
  }
};

export const deleteRoom = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const code = req.params.code as string;
    const userId = req.userId!;

    const room = await prisma.room.findUnique({ where: { code } });
    if (!room) {
      res.status(404).json({ error: 'Room not found' });
      return;
    }

    if (room.ownerId !== userId) {
      res.status(403).json({ error: 'Only the room owner can delete this room' });
      return;
    }

    await prisma.room.delete({ where: { code } });

    res.json({ message: 'Room deleted successfully' });
  } catch (err) {
    console.error('Delete room error:', err);
    res.status(500).json({ error: 'Failed to delete room' });
  }
};
