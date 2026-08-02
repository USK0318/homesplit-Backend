const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function checkRoomAccess(roomCode, userId) {
  const access = await prisma.roomAccess.findUnique({
    where: { roomCode_userId: { roomCode, userId } },
  });
  return !!access;
}

const getMessages = async (req, res) => {
  try {
    const code = req.params.code;
    const userId = req.userId;

    if (!(await checkRoomAccess(code, userId))) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    const messages = await prisma.chatMessage.findMany({
      where: { roomCode: code },
      orderBy: { createdAt: 'asc' },
      include: {
        readBy: {
          select: {
            userId: true,
            userName: true,
            readAt: true,
          },
        },
      },
    });

    res.json({ messages });
  } catch (err) {
    console.error('Get messages error:', err);
    res.status(500).json({ error: 'Failed to get messages' });
  }
};

const sendMessage = async (req, res) => {
  try {
    const code = req.params.code;
    const { message, senderName } = req.body;
    const userId = req.userId;

    if (!(await checkRoomAccess(code, userId))) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    if (!message || !message.trim()) {
      res.status(400).json({ error: 'message is required' });
      return;
    }

    if (!senderName) {
      res.status(400).json({ error: 'senderName is required' });
      return;
    }

    const chatMessage = await prisma.chatMessage.create({
      data: {
        roomCode: code,
        senderId: userId,
        senderName,
        message: message.trim(),
      },
      include: {
        readBy: {
          select: {
            userId: true,
            userName: true,
            readAt: true,
          },
        },
      },
    });

    res.status(201).json({ message: chatMessage });
  } catch (err) {
    console.error('Send message error:', err);
    res.status(500).json({ error: 'Failed to send message' });
  }
};

const markAsRead = async (req, res) => {
  try {
    const code = req.params.code;
    const { userName } = req.body;
    const userId = req.userId;

    if (!(await checkRoomAccess(code, userId))) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    if (!userName) {
      res.status(400).json({ error: 'userName is required' });
      return;
    }

    // Get all messages in the room that the user hasn't read yet
    const unreadMessages = await prisma.chatMessage.findMany({
      where: {
        roomCode: code,
        senderId: { not: userId }, // Don't mark own messages
        readBy: {
          none: { userId },
        },
      },
      select: { id: true },
    });

    if (unreadMessages.length > 0) {
      await prisma.messageRead.createMany({
        data: unreadMessages.map((msg) => ({
          messageId: msg.id,
          userId,
          userName,
        })),
        skipDuplicates: true,
      });
    }

    res.json({ marked: unreadMessages.length });
  } catch (err) {
    console.error('Mark as read error:', err);
    res.status(500).json({ error: 'Failed to mark messages as read' });
  }
};

module.exports = { getMessages, sendMessage, markAsRead };
