jest.mock('../src/config/db', () => {
  const query = jest.fn();
  return { query, pool: { query } };
});
jest.mock('../src/utils/cloudinaryUpload', () => ({ uploadToCloudinary: jest.fn() }));
jest.mock('dotenv', () => ({ config: jest.fn() }));
jest.mock('nodemailer');

const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const nodemailer = require('nodemailer');
const { OAuth2Client } = require('google-auth-library');
const app = require('../src/app');
const { query } = require('../src/config/db');

const fetchApi = global.fetch;
const password = 'Test-password-1';
const newPassword = 'Test-password-2';
const student = { id: 7, email: 'student@example.test', role: 'student' };
const admin = { id: 9, email: 'admin@example.test', full_name: 'Test Admin' };
const resetMessage = {
  message: 'If an account exists for that email, a verification code has been sent.',
};
const adminResetMessage = { message: 'If that email exists, a reset link has been sent.' };
const hashCode = (code) => crypto.createHash('sha256').update(code).digest('hex');

let server;
let baseUrl;
let passwordHash;
let sendMail;
let sendBrevoRequest;
let verifyGoogleToken;

async function request(path, { body, token } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetchApi(`${baseUrl}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    body: JSON.stringify(body),
    headers,
    signal: AbortSignal.timeout(3_000),
  });
  return { status: response.status, data: await response.json() };
}

beforeAll(async () => {
  passwordHash = await bcrypt.hash(password, 4);
  await new Promise((resolve, reject) => {
    server = app.listen(0, '127.0.0.1', resolve);
    server.once('error', reject);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

afterAll(async () => {
  if (server?.listening) {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});

beforeEach(() => {
  jest.replaceProperty(process, 'env', {
    ...process.env,
    JWT_SECRET: 'test-jwt-secret',
    JWT_EXPIRES_IN: '1h',
    GOOGLE_CLIENT_ID: 'test-google-client-id',
    BREVO_API_KEY: 'test-brevo-key',
    BREVO_SENDER_EMAIL: 'noreply@example.test',
    FRONTEND_URL: 'https://mentora.example.test',
  });
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
  query.mockReset().mockRejectedValue(new Error('Unexpected database query'));
  verifyGoogleToken = jest.spyOn(OAuth2Client.prototype, 'verifyIdToken')
    .mockRejectedValue(new Error('Unexpected Google request'));
  sendBrevoRequest = jest.spyOn(global, 'fetch')
    .mockRejectedValue(new Error('Unexpected outbound request'));
  sendMail = jest.fn().mockResolvedValue(undefined);
  nodemailer.createTransport.mockReturnValue({ sendMail });
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('Backend health', () => {
  it('serves the health endpoint without accessing the database', async () => {
    const response = await request('/api/health');
    expect(response.status).toBe(200);
    expect(response.data).toMatchObject({
      status: 'OK',
      timestamp: expect.any(String),
    });
    expect(query).not.toHaveBeenCalled();
  });
});

describe('Email sign-in', () => {
  it.each(['student', 'tutor'])('signs in a %s and grants access to their dashboard', async (role) => {
    const user = { ...student, role, email: `${role}@example.test` };
    query
      .mockResolvedValueOnce({ rows: [{ ...user, password_hash: passwordHash }] })
      .mockResolvedValueOnce({ rows: [{ full_name: 'Test User' }] });

    const { status, data } = await request('/api/auth/login', {
      body: { email: user.email.toUpperCase(), password },
    });

    expect(status).toBe(200);
    expect(query).toHaveBeenNthCalledWith(1, expect.stringContaining('FROM users'), [user.email]);
    expect(data.user).toEqual({ ...user, fullName: 'Test User' });
    expect(jwt.verify(data.token, process.env.JWT_SECRET)).toMatchObject({ id: user.id, role });

    const dashboard = await request(`/api/auth/${role}-dashboard`, { token: data.token });
    expect(dashboard.status).toBe(200);
    expect(dashboard.data.userId).toBe(user.id);

    const otherRole = role === 'student' ? 'tutor' : 'student';
    const otherDashboard = await request(`/api/auth/${otherRole}-dashboard`, { token: data.token });
    expect(otherDashboard.status).toBe(403);
  });

  it.each([
    ['an unknown email', false],
    ['an incorrect password', true],
  ])('rejects %s without issuing a session', async (_description, accountExists) => {
    query.mockResolvedValueOnce({
      rows: accountExists ? [{ ...student, password_hash: passwordHash }] : [],
    });

    const response = await request('/api/auth/login', {
      body: { email: student.email, password: 'wrong-password' },
    });

    expect(response).toEqual({ status: 400, data: { message: 'Invalid credentials' } });
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('requires a session token to open a student dashboard', async () => {
    expect(await request('/api/auth/student-dashboard')).toEqual({
      status: 401,
      data: { message: 'Not authorized, no token' },
    });
  });
});

describe('Google sign-in', () => {
  it('starts a session for a verified Google email tied to an existing account', async () => {
    verifyGoogleToken.mockResolvedValueOnce({
      getPayload: () => ({ email: student.email, email_verified: true }),
    });
    query
      .mockResolvedValueOnce({ rows: [student] })
      .mockResolvedValueOnce({ rows: [{ full_name: 'Test Student' }] });

    const { status, data } = await request('/api/auth/google', { body: { idToken: 'google-token' } });

    expect(status).toBe(200);
    expect(verifyGoogleToken).toHaveBeenCalledWith({
      idToken: 'google-token',
      audience: process.env.GOOGLE_CLIENT_ID,
    });
    expect(data.user).toEqual({ ...student, fullName: 'Test Student' });
    expect(data.isNewUser).toBe(false);
    expect(jwt.verify(data.token, process.env.JWT_SECRET)).toMatchObject({
      id: student.id,
      role: student.role,
    });
  });

  it('reports an unknown Google account when no role was selected', async () => {
    verifyGoogleToken.mockResolvedValueOnce({
      getPayload: () => ({ email: student.email, email_verified: true }),
    });
    query.mockResolvedValueOnce({ rows: [] });

    const response = await request('/api/auth/google', { body: { idToken: 'google-token' } });

    expect(response.status).toBe(404);
    expect(response.data.message).toMatch(/No account found/);
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('rejects a token that Google could not verify', async () => {
    verifyGoogleToken.mockRejectedValueOnce(new Error('Invalid ID token'));

    expect(await request('/api/auth/google', { body: { idToken: 'invalid-token' } })).toEqual({
      status: 401,
      data: { message: 'Google authentication failed' },
    });
    expect(query).not.toHaveBeenCalled();
  });
});

describe('Student and tutor password reset', () => {
  it('emails a six-digit code, stores its hash, and updates the password when the code is submitted', async () => {
    const code = '000425';
    const codeHash = hashCode(code);
    jest.spyOn(crypto, 'randomInt').mockReturnValueOnce(425);
    sendBrevoRequest.mockResolvedValueOnce({ ok: true });
    query
      .mockResolvedValueOnce({ rows: [student] })
      .mockResolvedValueOnce({ rows: [student] })
      .mockResolvedValueOnce({ rows: [student] })
      .mockResolvedValueOnce({ rows: [student] });

    const requestedAt = Date.now();
    const forgot = await request('/api/auth/forgot-password', { body: { email: student.email } });

    expect(forgot).toEqual({ status: 200, data: resetMessage });
    expect(query).toHaveBeenNthCalledWith(2, expect.stringContaining('reset_password_attempts = 0'), [
      codeHash, expect.any(Date), student.email,
    ]);
    const expiresAt = query.mock.calls[1][1][1].getTime();
    expect(expiresAt).toBeGreaterThanOrEqual(requestedAt + 600_000);
    expect(expiresAt).toBeLessThanOrEqual(Date.now() + 600_000);
    expect(sendBrevoRequest).toHaveBeenCalledWith('https://api.brevo.com/v3/smtp/email', expect.objectContaining({
      method: 'POST',
    }));
    const email = JSON.parse(sendBrevoRequest.mock.calls[0][1].body);
    expect(email.to).toEqual([{ email: student.email }]);
    expect(email.htmlContent).toContain(`>${code}</p>`);

    const reset = await request('/api/auth/reset-password', {
      body: { email: student.email, otp: code, newPassword },
    });

    expect(reset).toEqual({ status: 200, data: { message: 'Password reset successfully' } });
    expect(query).toHaveBeenNthCalledWith(3, expect.stringContaining('reset_password_expires > NOW()'), [
      student.email, codeHash,
    ]);
    expect(query).toHaveBeenNthCalledWith(4, expect.stringContaining('reset_password_token = NULL'), [
      expect.any(String), student.id,
    ]);
    expect(await bcrypt.compare(newPassword, query.mock.calls[3][1][0])).toBe(true);
  });

  it('returns the generic response for an unknown email and sends no code', async () => {
    query.mockResolvedValueOnce({ rows: [] });

    expect(await request('/api/auth/forgot-password', { body: { email: 'unknown@example.test' } }))
      .toEqual({ status: 200, data: resetMessage });
    expect(query).toHaveBeenCalledTimes(1);
    expect(sendBrevoRequest).not.toHaveBeenCalled();
  });

  it('clears the stored code if the email provider rejects the request', async () => {
    query.mockResolvedValue({ rows: [student] });
    sendBrevoRequest.mockResolvedValueOnce({ ok: false, status: 503, text: async () => 'Unavailable' });

    expect(await request('/api/auth/forgot-password', { body: { email: student.email } }))
      .toEqual({ status: 500, data: { message: 'Email could not be sent' } });
    expect(query).toHaveBeenCalledTimes(3);
    expect(query).toHaveBeenLastCalledWith(expect.stringContaining('reset_password_token = $1'), [
      null, null, student.email,
    ]);
  });

  it('rejects a matching expired code without incrementing attempts', async () => {
    query.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [student] });

    const response = await request('/api/auth/reset-password', {
      body: { email: student.email, otp: '123456', newPassword },
    });

    expect(response.status).toBe(400);
    expect(response.data.message).toMatch(/code has expired/);
    expect(query).toHaveBeenCalledTimes(2);
  });

  it('counts an incorrect code against the reset attempt limit', async () => {
    query
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ reset_password_attempts: 1 }] });

    const response = await request('/api/auth/reset-password', {
      body: { email: student.email, otp: '123456', newPassword },
    });

    expect(response.status).toBe(400);
    expect(response.data.message).toMatch(/current code/);
    expect(query).toHaveBeenLastCalledWith(expect.stringContaining('SET reset_password_attempts'), [
      student.email, 5,
    ]);
  });

  it.each([
    [{ otp: '123456', newPassword }, 'Email is required'],
    [{ email: student.email, newPassword }, 'Verification code is required'],
    [{ email: student.email, otp: '123456', newPassword: 'short' }, 'Password must be at least 8 characters long'],
  ])('validates reset fields before looking up the code (%j)', async (body, message) => {
    expect(await request('/api/auth/reset-password', { body })).toEqual({
      status: 400,
      data: { message },
    });
    expect(query).not.toHaveBeenCalled();
  });
});

describe('Admin authentication', () => {
  it('issues an admin session from the dedicated login route', async () => {
    query.mockResolvedValueOnce({ rows: [{ ...admin, password_hash: passwordHash }] });

    const { status, data } = await request('/api/admin/auth/login', {
      body: { email: admin.email, password },
    });

    expect(status).toBe(200);
    expect(query).toHaveBeenCalledWith(expect.stringContaining('FROM admins'), [admin.email]);
    expect(data.admin).toEqual({ id: admin.id, email: admin.email, fullName: admin.full_name });
    expect(jwt.verify(data.token, process.env.JWT_SECRET)).toMatchObject({
      id: admin.id,
      role: 'admin',
      purpose: 'admin_session',
    });
  });

  it('rejects an incorrect admin password', async () => {
    query.mockResolvedValueOnce({ rows: [{ ...admin, password_hash: passwordHash }] });

    expect(await request('/api/admin/auth/login', { body: { email: admin.email, password: 'wrong' } }))
      .toEqual({ status: 401, data: { message: 'Invalid email or password' } });
  });

  it('emails a reset link and clears the token after saving the new password', async () => {
    query
      .mockResolvedValueOnce({ rows: [admin] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [admin] })
      .mockResolvedValueOnce({ rows: [] });

    expect(await request('/api/admin/auth/forgot-password', { body: { email: admin.email } }))
      .toEqual({ status: 200, data: adminResetMessage });
    const [token, expiry, adminId] = query.mock.calls[1][1];
    expect(token).toMatch(/^[a-f0-9]{64}$/);
    expect(expiry.getTime()).toBeGreaterThan(Date.now());
    expect(adminId).toBe(admin.id);
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({
      to: admin.email,
      html: expect.stringContaining(`https://mentora.example.test/dashboard/admin/reset-password/${token}`),
    }));

    expect(await request('/api/admin/auth/reset-password', { body: { token, newPassword } }))
      .toEqual({ status: 200, data: { message: 'Password reset successful' } });
    expect(query).toHaveBeenNthCalledWith(3, expect.stringContaining('reset_token_expiry > NOW()'), [token]);
    expect(query).toHaveBeenNthCalledWith(4, expect.stringContaining('reset_token = NULL'), [
      expect.any(String), admin.id,
    ]);
    expect(await bcrypt.compare(newPassword, query.mock.calls[3][1][0])).toBe(true);
  });

  it('rejects an unknown or expired admin reset token', async () => {
    query.mockResolvedValueOnce({ rows: [] });

    expect(await request('/api/admin/auth/reset-password', { body: { token: 'invalid', newPassword } }))
      .toEqual({ status: 400, data: { message: 'Invalid or expired reset link' } });
    expect(query).toHaveBeenCalledTimes(1);
  });
});
