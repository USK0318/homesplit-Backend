const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function checkRoomAccess(roomCode, userId) {
  const access = await prisma.roomAccess.findUnique({
    where: { roomCode_userId: { roomCode, userId } },
  });
  return !!access;
}

const getNotes = async (req, res) => {
  try {
    const code = req.params.code;
    const userId = req.userId;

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

const addNote = async (req, res) => {
  try {
    const code = req.params.code;
    const { content, color, authorName } = req.body;
    const userId = req.userId;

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
        content: content.trim(),
        color: color || 'yellow',
        authorName,
      },
    });

    res.status(201).json({ note });
  } catch (err) {
    console.error('Add note error:', err);
    res.status(500).json({ error: 'Failed to add note' });
  }
};

const updateNote = async (req, res) => {
  try {
    const code = req.params.code;
    const noteId = req.params.noteId;
    const { content } = req.body;
    const userId = req.userId;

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
      data: { content: content.trim() },
    });

    res.json({ note: updated });
  } catch (err) {
    console.error('Update note error:', err);
    res.status(500).json({ error: 'Failed to update note' });
  }
};

const deleteNote = async (req, res) => {
  try {
    const code = req.params.code;
    const noteId = req.params.noteId;
    const userId = req.userId;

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

module.exports = { getNotes, addNote, updateNote, deleteNote };
