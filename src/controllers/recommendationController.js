const { getRecommendedCourses } = require('../services/recommendationService');

const getRecommendations = async (req, res, next) => {
  try {
    const data = await getRecommendedCourses(req.body || {});
    res.json({ status: 'success', count: data.length, data });
  } catch (err) {
    next(err);
  }
};

const getStatus = (_req, res) => res.json({ status: 'success', endpoint: 'POST /api/recommendations' });

module.exports = { getRecommendations, getStatus };
