const { Router } = require('express');
const { getMessages, sendMessage, markAsRead } = require('../controllers/chatController');
const { authenticate } = require('../middleware/auth');

const router = Router();

router.use(authenticate);

router.get('/:code/chat', getMessages);
router.post('/:code/chat', sendMessage);
router.post('/:code/chat/read', markAsRead);

module.exports = router;
