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

export const getNotes = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const code = req.params.code as string;
    const userId = req.userId!;

    if (!(await checkRoomAccess(code, userId))) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    const notes = await prisma.whiteboardNote.findMany({
      where: { roomCode: code },
      orderBy: { createdAt: 'desc' },
    });

    res.json({ notes });
  } catch (err) {
    console.error('Get notes error:', err);
    res.status(500).json({ error: 'Failed to get notes' });
  }
};

export const addNote = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const code = req.params.code as string;
    const { content, color, authorName } = req.body;
    const userId = req.userId!;

    if (!(await checkRoomAccess(code, userId))) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    if (!content || !authorName) {
      res.status(400).json({ error: 'content and authorName are required' });
      return;
    }

    const note = await prisma.whiteboardNote.create({
      data: {
        roomCode: code,
        content: (content as string).trim(),
        color: (color as string) || 'yellow',
        authorName: authorName as string,
      },
    });

    res.status(201).json({ note });
  } catch (err) {
    console.error('Add note error:', err);
    res.status(500).json({ error: 'Failed to add note' });
  }
};

export const updateNote = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const code = req.params.code as string;
    const noteId = req.params.noteId as string;
    const { content } = req.body;
    const userId = req.userId!;

    if (!(await checkRoomAccess(code, userId))) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    if (!content) {
      res.status(400).json({ error: 'content is required' });
      return;
    }

    const note = await prisma.whiteboardNote.findFirst({
      where: { id: noteId, roomCode: code },
    });

    if (!note) {
      res.status(404).json({ error: 'Note not found' });
      return;
    }

    const updated = await prisma.whiteboardNote.update({
      where: { id: noteId },
      data: { content: (content as string).trim() },
    });

    res.json({ note: updated });
  } catch (err) {
    console.error('Update note error:', err);
    res.status(500).json({ error: 'Failed to update note' });
  }
};

export const deleteNote = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const code = req.params.code as string;
    const noteId = req.params.noteId as string;
    const userId = req.userId!;

    if (!(await checkRoomAccess(code, userId))) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    const note = await prisma.whiteboardNote.findFirst({
      where: { id: noteId, roomCode: code },
    });

    if (!note) {
      res.status(404).json({ error: 'Note not found' });
      return;
    }

    await prisma.whiteboardNote.delete({ where: { id: noteId } });

    res.json({ message: 'Note deleted successfully' });
  } catch (err) {
    console.error('Delete note error:', err);
    res.status(500).json({ error: 'Failed to delete note' });
  }
};
