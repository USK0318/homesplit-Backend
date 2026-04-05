import { Router } from 'express';
import { authenticateAdmin } from '../middleware/adminAuth';
import {
  adminLogin, getStats,
  getAllUsers, getUserDetail, deleteUser,
  getAllRooms, getRoomDetail, adminDeleteRoom,
  getAllExpenses, adminDeleteExpense,
  getAllMembers, adminDeleteMember,
  getAllNotes, adminDeleteNote,
  getAllSettlements,
  getSettings, updateSettings,
} from '../controllers/adminController';

const router = Router();

// Public admin login
router.post('/login', adminLogin);

// All routes below require admin JWT
router.use(authenticateAdmin);

router.get('/stats', getStats);

router.get('/users', getAllUsers);
router.get('/users/:id', getUserDetail);
router.delete('/users/:id', deleteUser);

router.get('/rooms', getAllRooms);
router.get('/rooms/:code', getRoomDetail);
router.delete('/rooms/:code', adminDeleteRoom);

router.get('/expenses', getAllExpenses);
router.delete('/expenses/:id', adminDeleteExpense);

router.get('/members', getAllMembers);
router.delete('/members/:id', adminDeleteMember);

router.get('/notes', getAllNotes);
router.delete('/notes/:id', adminDeleteNote);

router.get('/settlements', getAllSettlements);

router.get('/settings', getSettings);
router.put('/settings', updateSettings);

export default router;
