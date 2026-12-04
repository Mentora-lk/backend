const systemRepository = require('../repositories/systemRepository');

async function getDatabaseStatus() {
  const serverTime = await systemRepository.getDatabaseTime();
  return { status: 'success', message: 'Database is connected!', serverTime };
}

async function checkUser(email) {
  const user = await systemRepository.findDebugAccount(email);
  if (!user) return { found: false, message: 'No user found with this email' };

  return {
    found: true,
    id: user.id,
    email: user.email,
    role: user.role,
    hasPasswordHash: !!user.password_hash,
    passwordHashLength: user.password_hash ? user.password_hash.length : 0,
    passwordHashPrefix: user.password_hash ? user.password_hash.substring(0, 7) : null,
    createdAt: user.created_at,
  };
}

module.exports = { getDatabaseStatus, checkUser };
