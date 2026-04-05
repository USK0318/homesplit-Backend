import { Router } from 'express';
import { getExpenses, addExpense, deleteExpense } from '../controllers/expenseController';
import { authenticate } from '../middleware/auth';

const router = Router();

router.use(authenticate);

router.get('/:code/expenses', getExpenses);
router.post('/:code/expenses', addExpense);
router.delete('/:code/expenses/:expenseId', deleteExpense);

export default router;
