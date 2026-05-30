const { Router } = require('express');
const { createRoom, getUserRooms, getRoom, joinRoom, leaveRoom, deleteRoom } = require('../controllers/roomController');
const { authenticate } = require('../middleware/auth');

const router = Router();

router.use(authenticate);

router.get('/', getUserRooms);
router.post('/', createRoom);
router.post('/join', joinRoom);
router.get('/:code', getRoom);
router.delete('/:code', deleteRoom);
router.delete('/:code/leave', leaveRoom);

module.exports = router;
