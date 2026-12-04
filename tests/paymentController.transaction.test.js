jest.mock('../src/config/db', () => ({ pool: { connect: jest.fn(), query: jest.fn() } }));

const { createHash } = require('node:crypto');
const { pool } = require('../src/config/db');
const { config } = require('../src/config/payhere');
const { handlePayhereNotify } = require('../src/controllers/paymentController');

const payment = { id: 14, ad_id: 21, status: 'PENDING', amount: '1000.00', currency: 'LKR' };
const draft = { id: 21, tutor_id: 10, title: 'Math', subject: 'Math', fee: 500, schedule: { Monday: ['10:00'] } };
const rows = (...items) => ({ rows: items });
const md5 = (value) => createHash('md5').update(value).digest('hex').toUpperCase();

function makeNotifyBody() {
  const body = {
    merchant_id: config.merchantId,
    order_id: 'AD-21-test',
    payhere_amount: payment.amount,
    payhere_currency: payment.currency,
    status_code: '2',
    payment_id: 'gateway-payment-id',
  };
  body.md5sig = md5([
    body.merchant_id, body.order_id, body.payhere_amount, body.payhere_currency, body.status_code,
    md5(config.merchantSecret),
  ].join(''));
  return body;
}

function makeResponse() {
  const res = { send: jest.fn() };
  res.status = jest.fn().mockReturnValue(res);
  return res;
}

describe('PayHere notification transaction', () => {
  let client;

  beforeEach(() => {
    jest.clearAllMocks();
    config.merchantId = 'test-merchant';
    config.merchantSecret = 'test-merchant-secret';
    client = { query: jest.fn().mockResolvedValue(rows()), release: jest.fn() };
    pool.connect.mockResolvedValue(client);
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => jest.restoreAllMocks());

  test('publishes the draft and completes the order under the same row-locked transaction', async () => {
    client.query
      .mockResolvedValueOnce(rows())
      .mockResolvedValueOnce(rows(payment))
      .mockResolvedValueOnce(rows(draft))
      .mockResolvedValueOnce(rows({ id: 34 }));

    const body = makeNotifyBody();
    const res = makeResponse();
    await handlePayhereNotify({ body }, res);

    expect(client.query.mock.calls).toEqual([
      ['BEGIN'],
      [expect.stringContaining('FOR UPDATE'), [body.order_id]],
      [expect.stringContaining('FROM poatad'), [payment.ad_id]],
      [expect.stringContaining('INSERT INTO courses'), [10, 'Math', 'Math', undefined, 500, draft.schedule, 'both', undefined, undefined, undefined]],
      [expect.stringContaining("SET status = 'published'"), [draft.id]],
      [expect.stringContaining("SET status = 'COMPLETED'"), [body.payment_id, 34, payment.id]],
      ['COMMIT'],
    ]);
    expect(client.release).toHaveBeenCalledTimes(1);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.send).toHaveBeenCalledWith('OK');
  });

  test('acknowledges a repeated success notification without republishing', async () => {
    client.query.mockResolvedValueOnce(rows()).mockResolvedValueOnce(rows({ ...payment, status: 'COMPLETED' }));
    const body = makeNotifyBody();
    const res = makeResponse();

    await handlePayhereNotify({ body }, res);

    expect(client.query.mock.calls).toEqual([
      ['BEGIN'], [expect.stringContaining('FOR UPDATE'), [body.order_id]], ['COMMIT'],
    ]);
    expect(client.release).toHaveBeenCalledTimes(1);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.send).toHaveBeenCalledWith('OK');
  });

  test('rolls back and releases the client if publishing fails, so PayHere can retry', async () => {
    client.query
      .mockResolvedValueOnce(rows())
      .mockResolvedValueOnce(rows(payment))
      .mockResolvedValueOnce(rows(draft))
      .mockResolvedValueOnce(rows({ id: 34 }))
      .mockResolvedValueOnce(rows())
      .mockRejectedValueOnce(new Error('Failed to update the payment'));
    const res = makeResponse();

    await handlePayhereNotify({ body: makeNotifyBody() }, res);

    expect(client.query.mock.calls.at(-1)).toEqual(['ROLLBACK']);
    expect(client.query).not.toHaveBeenCalledWith('COMMIT');
    expect(client.release).toHaveBeenCalledTimes(1);
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.send).toHaveBeenCalledWith('Error');
  });

  test('rejects an invalid signature before opening a transaction', async () => {
    const res = makeResponse();

    await handlePayhereNotify({ body: { ...makeNotifyBody(), md5sig: 'incorrect' } }, res);

    expect(pool.connect).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.send).toHaveBeenCalledWith('Invalid signature');
  });
});
