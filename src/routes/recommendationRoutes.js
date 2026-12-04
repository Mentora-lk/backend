const express = require('express');
const router = express.Router();
const { getRecommendations, getStatus } = require('../controllers/recommendationController');

router.get('/', getStatus);
router.post('/', getRecommendations);
router.post('/generate', getRecommendations);

module.exports = router;
