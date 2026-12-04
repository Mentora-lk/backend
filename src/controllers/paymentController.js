const { jsonEndpoint, textEndpoint } = require('../middleware/endpoint');
const paymentService = require('../services/paymentService');

module.exports = {
  initiateAdPayment: jsonEndpoint((req) => paymentService.initiateAdPayment(req.body, req.user, req.file), 201),
  handlePayhereNotify: textEndpoint((req) => paymentService.handlePayhereNotify(req.body)),
  getAdPaymentStatus: jsonEndpoint((req) => paymentService.getAdPaymentStatus(req.params, req.user)),
  getAllPayments: (_req, res) => res.json({ message: 'Get all payments' }),
  devCompleteAdPayment: jsonEndpoint((req) => paymentService.devCompleteAdPayment(req.params, req.user)),
};
