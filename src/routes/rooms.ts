import { Router } from 'express';
import { createRoom, getUserRooms, getRoom, joinRoom, leaveRoom, deleteRoom } from '../controllers/roomController';
import { authenticate } from '../middleware/auth';

const router = Router();

router.use(authenticate);

router.get('/', getUserRooms);
router.post('/', createRoom);
router.post('/join', joinRoom);
router.get('/:code', getRoom);
router.delete('/:code', deleteRoom);
router.delete('/:code/leave', leaveRoom);

export default router;
