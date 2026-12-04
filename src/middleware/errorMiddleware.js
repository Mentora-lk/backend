const errorMiddleware = (err, req, res, next) => {
  console.error('Unhandled Error:', err);

  const isDevelopment = process.env.NODE_ENV !== 'production';
  res.status(err.status || 500).json({
    status: 'error',
    message: err.message || 'Internal Server Error',
    ...(isDevelopment && { stack: err.stack }),
  });
};

module.exports = errorMiddleware;
