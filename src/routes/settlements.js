const { Router } = require('express');
const { getSettlements, addSettlement, getBalances } = require('../controllers/settlementController');
const { authenticate } = require('../middleware/auth');

const router = Router();

router.use(authenticate);

router.get('/:code/balances', getBalances);
router.get('/:code/settlements', getSettlements);
router.post('/:code/settlements', addSettlement);

module.exports = router;
