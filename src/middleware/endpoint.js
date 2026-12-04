const ApplicationError = require('../utils/ApplicationError');

const errorStatuses = {
  invalidInput: 400,
  unauthorized: 401,
  forbidden: 403,
  notFound: 404,
  conflict: 409,
  internal: 500,
  unavailable: 503,
};

const endpoint = (serviceCall, successStatus, format) => async (req, res, next) => {
  try {
    const data = await serviceCall(req);
    if (successStatus !== 200 || format === 'send') res.status(successStatus);
    return res[format](data);
  } catch (error) {
    if (!(error instanceof ApplicationError)) return next(error);
    return res.status(errorStatuses[error.code])[format](error.details);
  }
};

const jsonEndpoint = (serviceCall, successStatus = 200) => endpoint(serviceCall, successStatus, 'json');
const textEndpoint = (serviceCall) => endpoint(serviceCall, 200, 'send');

module.exports = { jsonEndpoint, textEndpoint };
