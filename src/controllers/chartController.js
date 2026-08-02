const { PrismaClient } = require('@prisma/client');
const { computeCharts } = require('../services/charts');

const prisma = new PrismaClient();

async function checkRoomAccess(roomCode, userId) {
  const access = await prisma.roomAccess.findUnique({
    where: { roomCode_userId: { roomCode, userId } },
  });
  return !!access;
}

const getCharts = async (req, res) => {
  try {
    const code = req.params.code;
    const userId = req.userId;

    if (!(await checkRoomAccess(code, userId))) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    const charts = await computeCharts(code);
    res.json({ charts });
  } catch (err) {
    console.error('Get charts error:', err);
    res.status(500).json({ error: 'Failed to get charts' });
  }
};

module.exports = { getCharts };
