import { Router } from 'express';
import { getSettlements, addSettlement, getBalances } from '../controllers/settlementController';
import { authenticate } from '../middleware/auth';

const router = Router();

router.use(authenticate);

router.get('/:code/balances', getBalances);
router.get('/:code/settlements', getSettlements);
router.post('/:code/settlements', addSettlement);

export default router;
