jest.mock('../src/config/db', () => ({ pool: { query: jest.fn() } }));

const { pool } = require('../src/config/db');
const { getCourses } = require('../src/services/courseService');

beforeEach(() => pool.query.mockReset());

test('uses the same bound filters for the count and the requested course page', async () => {
  const course = { id: 7, title: "O'Connor's math class", fee: '1500.00' };
  const filters = ["%O'Connor%", 'Math', 'online', 4, 2000, 'active'];
  pool.query
    .mockResolvedValueOnce({ rows: [{ count: '7' }] })
    .mockResolvedValueOnce({ rows: [course] });

  const page = await getCourses({
    q: "O'Connor", subject: 'Math', mode: 'online', minRating: '4', maxFee: '2000',
    sortBy: 'fee_asc', page: '2', limit: '3',
  });

  expect(pool.query.mock.calls).toEqual([
    [expect.stringContaining('SELECT COUNT(*) FROM courses'), filters],
    [expect.stringMatching(/ORDER BY c\.fee ASC\s+LIMIT \$7 OFFSET \$8/), [...filters, 3, 3]],
  ]);
  expect(page).toEqual({ courses: [course], total: 7, totalPages: 3, currentPage: 2 });
});

test('uses the default sort and returns zero pages when no active courses match', async () => {
  pool.query.mockResolvedValueOnce({ rows: [{ count: '0' }] }).mockResolvedValueOnce({ rows: [] });

  const page = await getCourses({ sortBy: 'unknown' });

  expect(pool.query).toHaveBeenLastCalledWith(
    expect.stringMatching(/ORDER BY c\.average_rating DESC\s+LIMIT \$2 OFFSET \$3/),
    ['active', 6, 0]
  );
  expect(page).toEqual({ courses: [], total: 0, totalPages: 0, currentPage: 1 });
});
