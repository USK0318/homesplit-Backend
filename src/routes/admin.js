const { Router } = require('express');
const { authenticateAdmin } = require('../middleware/adminAuth');
const {
  adminLogin, getStats,
  getAllUsers, getUserDetail, deleteUser,
  getAllRooms, getRoomDetail, adminDeleteRoom,
  getAllExpenses, adminDeleteExpense,
  getAllMembers, adminDeleteMember,
  getAllNotes, adminDeleteNote,
  getAllSettlements, adminDeleteSettlement,
  getAllChats, adminDeleteChat,
  getSettings, updateSettings,
} = require('../controllers/adminController');

const router = Router();

router.post('/login', adminLogin);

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
router.delete('/settlements/:id', adminDeleteSettlement);

router.get('/chats', getAllChats);
router.delete('/chats/:id', adminDeleteChat);

router.get('/settings', getSettings);
router.put('/settings', updateSettings);

module.exports = router;
