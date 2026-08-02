const { Router } = require('express');
const { getCharts } = require('../controllers/chartController');
const { authenticate } = require('../middleware/auth');

const router = Router();

router.use(authenticate);

router.get('/:code/charts', getCharts);

module.exports = router;
