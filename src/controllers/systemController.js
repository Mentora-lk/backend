const systemService = require('../services/systemService');

const health = (_req, res) => res.json({
  status: 'OK',
  message: 'Server is running',
  timestamp: new Date().toISOString(),
});

const apiInfo = (_req, res) => res.json({
  message: 'API Root - use /api/health or /api/courses',
  health: '/api/health',
  courses: '/api/courses',
});

async function checkUser(req, res) {
  try {
    return res.json(await systemService.checkUser(req.params.email));
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
}

async function getDatabaseStatus(_req, res) {
  try {
    return res.status(200).json(await systemService.getDatabaseStatus());
  } catch (error) {
    console.error('Database connection failed:', error);
    return res.status(500).json({
      status: 'error',
      message: 'Database connection failed',
      error: error.message,
    });
  }
}

module.exports = { health, apiInfo, checkUser, getDatabaseStatus };
