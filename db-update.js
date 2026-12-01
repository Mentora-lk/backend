const db = require('./src/config/db');

async function updateDb() {
    try {
        console.log("Creating post_reactions table...");
        await db.query(`
            CREATE TABLE IF NOT EXISTS post_reactions (
                id SERIAL PRIMARY KEY,
                post_id INTEGER REFERENCES posts(id) ON DELETE CASCADE,
                student_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
                created_at TIMESTAMP DEFAULT NOW(),
                UNIQUE(post_id, student_id)
            );
        `);
        console.log("Successfully created post_reactions table.");

        // Add poll_options column to posts table if it doesn't exist
        console.log("Checking if poll_options column exists in posts table...");
        const checkColumn = await db.query(`
            SELECT column_name FROM information_schema.columns
            WHERE table_name = 'posts' AND column_name = 'poll_options'
        `);

        if (checkColumn.rows.length === 0) {
            console.log("Adding poll_options column to posts table...");
            await db.query(`
                ALTER TABLE posts
                ADD COLUMN IF NOT EXISTS poll_options JSONB
            `);
            console.log("Successfully added poll_options column to posts table.");
        } else {
            console.log("poll_options column already exists in posts table.");
        }

        await db.query(`
            CREATE TABLE IF NOT EXISTS post_comments (
                id SERIAL PRIMARY KEY,
                post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
                author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                content TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT NOW()
            );
        `);

        await db.query(`CREATE INDEX IF NOT EXISTS idx_post_comments_post ON post_comments(post_id);`);

        await db.query(`
            CREATE TABLE IF NOT EXISTS messages (
                id SERIAL PRIMARY KEY,
                sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                recipient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                content TEXT NOT NULL,
                is_read BOOLEAN DEFAULT FALSE,
                created_at TIMESTAMP DEFAULT NOW()
            );
        `);

        await db.query(`CREATE INDEX IF NOT EXISTS idx_messages_sender ON messages(sender_id);`);

        await db.query(`CREATE INDEX IF NOT EXISTS idx_messages_recipient ON messages(recipient_id);`);

        await db.query(`
            CREATE TABLE IF NOT EXISTS deadline_submissions (
                id SERIAL PRIMARY KEY,
                deadline_id INTEGER NOT NULL REFERENCES deadlines(id) ON DELETE CASCADE,
                student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                file_url TEXT NOT NULL,
                file_name TEXT,
                submitted_at TIMESTAMP DEFAULT NOW(),
                UNIQUE(deadline_id, student_id)
            );
        `);
        await db.query(`
            ALTER TABLE IF EXISTS poatad
            ADD COLUMN IF NOT EXISTS mode TEXT DEFAULT 'both';
        `);

        await db.query(`
            ALTER TABLE IF EXISTS tutor_payments
            ADD COLUMN IF NOT EXISTS course_id INTEGER REFERENCES courses(id);
        `);
    } catch (error) {
        console.error("Error updating database:", error);
        process.exitCode = 1;
    } finally {
        await db.pool.end();
    }
}

updateDb();
