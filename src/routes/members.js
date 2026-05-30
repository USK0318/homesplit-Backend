const { Router } = require('express');
const { getMembers, addMember, removeMember } = require('../controllers/memberController');
const { authenticate } = require('../middleware/auth');

const router = Router();

router.use(authenticate);

router.get('/:code/members', getMembers);
router.post('/:code/members', addMember);
router.delete('/:code/members/:memberId', removeMember);

module.exports = router;
