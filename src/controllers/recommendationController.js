const { getRecommendedCourses } = require('../services/recommendationService');

const getRecommendations = async (req, res, next) => {
  try {
    const data = await getRecommendedCourses(req.body || {});
    res.json({ status: 'success', count: data.length, data });
  } catch (err) {
    next(err);
  }
};

module.exports = { getRecommendations };
