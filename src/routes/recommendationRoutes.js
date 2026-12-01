const express = require('express');
const router = express.Router();
const { getRecommendations } = require('../controllers/recommendationController');

router.get('/', (_req, res) => res.json({ status: 'success', endpoint: 'POST /api/recommendations' }));
router.post('/', getRecommendations);
router.post('/generate', getRecommendations);

module.exports = router;
