const { Router } = require('express');
const { getExpenses, addExpense, deleteExpense } = require('../controllers/expenseController');
const { authenticate } = require('../middleware/auth');

const router = Router();

router.use(authenticate);

router.get('/:code/expenses', getExpenses);
router.post('/:code/expenses', addExpense);
router.delete('/:code/expenses/:expenseId', deleteExpense);

module.exports = router;
