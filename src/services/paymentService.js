const ApplicationError = require('../utils/ApplicationError');
const validators = require('../validators/paymentValidator');
// Payment service — PayHere ad-posting payment flow.
//
// Flow:
//  1. Tutor submits the post-ad form -> initiateAdPayment() stages it in
//     `poatad` (status='pending_payment') and opens a `tutor_payments` order.
//  2. Frontend opens PayHere's checkout using the returned order/hash.
//  3. PayHere POSTs the result to handlePayhereNotify() (server-to-server,
//     signature-verified) — on success the draft is copied into the live
//     `courses` table; the ad only ever goes public once payment clears.
//  4. Frontend polls getAdPaymentStatus() (the browser-side onCompleted
//     callback alone is not trusted — the webhook is the source of truth).
const paymentRepository = require('../repositories/paymentRepository');
const { uploadToCloudinary } = require('../utils/cloudinaryUpload');
const { toScheduleJsonb } = require('../utils/courseSchedule');
const { config, formatAmount, generateCheckoutHash, verifyNotifySignature } = require('../config/payhere');

// POST /api/payments/ad/initiate (tutor only)
const initiateAdPayment = async (payload, actor, uploadFile) => {
  const { title, subject, description, fee, schedule, medium, grade, mode = 'both' } = payload;

  validators.requireAdFields(title, subject, fee);

  validators.validateClassMode(mode);

  if (!config.merchantId || !config.merchantSecret) {
    throw new ApplicationError('unavailable', { message: 'PayHere checkout is unavailable' });
  }

  const tutorId = actor.id;

  let imageUrl = '';
  if (uploadFile) {
    imageUrl = await uploadToCloudinary(uploadFile.buffer, 'mentora/ad-banners', uploadFile.originalname);
  }

  // Billing details PayHere's checkout form requires.
  const [profileResult, userResult] = await Promise.all([
    paymentRepository.findTutorBillingProfile(tutorId),
    paymentRepository.findUserEmail(tutorId),
  ]);
  const profile = profileResult.rows[0] || {};
  const trim = (v) => (typeof v === 'string' ? v.trim() : v);
  const [firstName, ...rest] = (trim(profile.full_name) || 'Mentora Tutor').split(/\s+/);

  const { ad, orderId, amount } = await paymentRepository.withTransaction(async (transaction) => {
    // Stage the ad — it only reaches the public `courses` table once the
    // PayHere webhook confirms payment (see handlePayhereNotify below).
    const adResult = await transaction.insertAdDraft({
      tutorId,
      title,
      subject,
      description: description || '',
      fee,
      schedule: toScheduleJsonb(schedule),
      grade: grade || '',
      medium: medium || '',
      image: imageUrl,
      mode,
    });
    const ad = adResult.rows[0];

    const orderId = `AD-${ad.id}-${Date.now()}`;
    const amount = formatAmount(config.adPostFee);

    await transaction.insertPayment(tutorId, ad.id, orderId, amount, config.currency);
    return { ad, orderId, amount };
  });

  return {
    adId: ad.id,
    orderId,
    amount,
    currency: config.currency,
    hash: generateCheckoutHash(orderId, amount),
    merchantId: config.merchantId,
    items: `Mentora ad posting fee — ${title}`,
    firstName: firstName || 'Mentora',
    lastName: rest.join(' ') || 'Tutor',
    email: trim(profile.email) || trim(userResult.rows[0]?.email) || '',
    phone: trim(profile.phone) || '0770000000',
    address: trim(profile.address) || 'N/A',
    city: trim(profile.city) || 'Colombo',
    country: 'Sri Lanka',
    notifyUrl: config.notifyUrl,
    returnUrl: config.returnUrl,
    cancelUrl: config.cancelUrl,
  };
};

// Shared by the real PayHere webhook and the local-dev test-completion route
// below — copies a staged `poatad` draft into the live `courses` table and
// marks the order COMPLETED. Caller must already have confirmed the order is
// genuinely PENDING (both call sites below do this before invoking it).
const publishAdForPayment = async (transaction, payment, paymentId) => {
  const adResult = await transaction.findAdDraft(payment.ad_id);
  const ad = adResult.rows[0];
  if (!ad) throw new Error('Payment draft was not found');

  const courseResult = await transaction.insertPublishedCourse({
    tutorId: ad.tutor_id,
    title: ad.title,
    subject: ad.subject,
    description: ad.description,
    fee: ad.fee,
    schedule: ad.schedule,
    mode: ad.mode || 'both',
    image: ad.image,
    grade: ad.grade,
    medium: ad.medium,
  });

  await transaction.markAdPublished(ad.id);
  await transaction.completePayment(paymentId || null, courseResult.rows[0].id, payment.id);

  return courseResult.rows[0].id;
};

// POST /api/payments/payhere/notify — server-to-server webhook, PayHere calls
// this directly (no session/JWT available), so trust is established purely
// via the md5 signature instead of the `protect` middleware.
const handlePayhereNotify = async (payload) => {
  try {
    const { merchant_id, order_id, payhere_amount, payhere_currency, status_code, md5sig, payment_id } = payload || {};
    if (!verifyNotifySignature({ merchant_id, order_id, payhere_amount, payhere_currency, status_code, md5sig })) {
      console.warn('⚠️  PayHere notify: signature verification failed for order', order_id);
      throw new ApplicationError('invalidInput', 'Invalid signature');
    }

    const rejection = await paymentRepository.withTransaction(async (transaction) => {
      const { rows: [payment] } = await transaction.lockPayment(order_id);
      if (!payment) return new ApplicationError('notFound', 'Order not found');
      if (formatAmount(payment.amount) !== formatAmount(payhere_amount) || payment.currency !== payhere_currency) {
        return new ApplicationError('invalidInput', 'Order amount or currency does not match');
      }
      if (payment.status === 'PENDING') {
        if (status_code === '2') {
          await publishAdForPayment(transaction, payment, payment_id);
        } else if (['-1', '-2', '-3'].includes(status_code)) {
          await transaction.failPayment(payment_id || null, payment.id);
          await transaction.markAdPaymentFailed(payment.ad_id);
        }
      }
      return null;
    });
    if (rejection) throw rejection;
    return 'OK';
  } catch (err) {
    if (err instanceof ApplicationError) throw err;
    console.error('PayHere notify handler error:', err);
    // 500 so PayHere retries the webhook later instead of losing the event.
    throw new ApplicationError('internal', 'Error');
  }
};

// GET /api/payments/ad/status/:orderId (tutor only, must own the order) —
// polled by the frontend while waiting for the webhook above to land.
const getAdPaymentStatus = async (routeParams, actor) => {
  const { orderId } = routeParams;
  const result = await paymentRepository.findOwnedPaymentStatus(orderId, actor.id);

  if (result.rows.length === 0) {
    throw new ApplicationError('notFound', { message: 'Payment not found' });
  }

  return result.rows[0];
};

// POST /api/payments/ad/dev-complete/:orderId — LOCAL DEVELOPMENT ONLY.
// Lets a tutor skip PayHere's sandbox card entry while testing the rest of
// the post-ad flow. Hard-gated server-side on NODE_ENV so no client-side
// flag or build config can make this reachable in production; there is no
// separate "test mode" toggle to accidentally leave on.
const devCompleteAdPayment = async (routeParams, actor) => {
  if (process.env.NODE_ENV === 'production') {
    throw new ApplicationError('notFound', { message: 'Not found' });
  }

  const { orderId } = routeParams;
  const result = await paymentRepository.withTransaction(async (transaction) => {
    const { rows: [payment] } = await transaction.lockOwnedPayment(orderId, actor.id);
    if (!payment) return null;
    if (payment.status !== 'PENDING') return { status: payment.status, course_id: payment.course_id };
    const courseId = await publishAdForPayment(transaction, payment, `DEV-${Date.now()}`);
    return { status: 'COMPLETED', course_id: courseId };
  });
  if (!result) throw new ApplicationError('notFound', { message: 'Payment not found' });
  return result;
};

module.exports = {
  initiateAdPayment,
  handlePayhereNotify,
  getAdPaymentStatus,
  devCompleteAdPayment,
};
