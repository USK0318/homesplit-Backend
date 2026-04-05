import { Router } from 'express';
import { getMembers, addMember, removeMember } from '../controllers/memberController';
import { authenticate } from '../middleware/auth';

const router = Router();

router.use(authenticate);

router.get('/:code/members', getMembers);
router.post('/:code/members', addMember);
router.delete('/:code/members/:memberId', removeMember);

export default router;
