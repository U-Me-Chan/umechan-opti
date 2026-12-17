-- One-off orphan checker for existing epds SQLite databases.
-- Run BEFORE enabling `PRAGMA foreign_keys = ON` (dataSource.ts prepareDatabase).
-- Any row returned by these queries will violate the FK constraints below once enforcement is on.
--
-- Usage (from packages/backend):
--   sqlite3 data/dev.db < scripts/check-orphans.sql
-- or via better-sqlite3:
--   node -e "const db=require('better-sqlite3')('data/dev.db'); ..." 

-- Post.boardId -> Board.id (RESTRICT)
SELECT 'Post.boardId orphan' AS check_name, p.id, p.boardId
FROM Post p LEFT JOIN Board b ON b.id = p.boardId
WHERE p.boardId IS NOT NULL AND b.id IS NULL;

-- Post.parentId -> Post.id (SET NULL)
SELECT 'Post.parentId orphan' AS check_name, p.id, p.parentId
FROM Post p LEFT JOIN Post parent ON parent.id = p.parentId
WHERE p.parentId IS NOT NULL AND parent.id IS NULL;

-- ChatFolder.profileId -> ChatProfile.id (CASCADE)
SELECT 'ChatFolder.profileId orphan' AS check_name, f.id, f.profileId
FROM ChatFolder f LEFT JOIN ChatProfile cp ON cp.id = f.profileId
WHERE f.profileId IS NOT NULL AND cp.id IS NULL;

-- ChatFolder.boardId -> Board.id (CASCADE)
SELECT 'ChatFolder.boardId orphan' AS check_name, f.id, f.boardId
FROM ChatFolder f LEFT JOIN Board b ON b.id = f.boardId
WHERE f.boardId IS NOT NULL AND b.id IS NULL;

-- ProfileThreadState.profileId -> ChatProfile.id (CASCADE)
SELECT 'ProfileThreadState.profileId orphan' AS check_name, s.id, s.profileId
FROM ProfileThreadState s LEFT JOIN ChatProfile cp ON cp.id = s.profileId
WHERE s.profileId IS NOT NULL AND cp.id IS NULL;

-- ProfileThreadState.threadId -> Post.id (SET NULL on delete; must exist on insert)
SELECT 'ProfileThreadState.threadId orphan' AS check_name, s.id, s.threadId
FROM ProfileThreadState s LEFT JOIN Post p ON p.id = s.threadId
WHERE s.threadId IS NOT NULL AND p.id IS NULL;

-- ProfileThreadState.folderId -> ChatFolder.id (SET NULL)
SELECT 'ProfileThreadState.folderId orphan' AS check_name, s.id, s.folderId
FROM ProfileThreadState s LEFT JOIN ChatFolder f ON f.id = s.folderId
WHERE s.folderId IS NOT NULL AND f.id IS NULL;

-- ProfileOwnPost -> ChatProfile / Post (CASCADE)
SELECT 'ProfileOwnPost.profileId orphan' AS check_name, o.id, o.profileId
FROM ProfileOwnPost o LEFT JOIN ChatProfile cp ON cp.id = o.profileId
WHERE o.profileId IS NOT NULL AND cp.id IS NULL;

SELECT 'ProfileOwnPost.postId orphan' AS check_name, o.id, o.postId
FROM ProfileOwnPost o LEFT JOIN Post p ON p.id = o.postId
WHERE o.postId IS NOT NULL AND p.id IS NULL;

-- Media.postId -> Post.id (if FK exists in your DB version)
SELECT 'Media.postId orphan' AS check_name, m.id, m.postId
FROM Media m LEFT JOIN Post p ON p.id = m.postId
WHERE m.postId IS NOT NULL AND p.id IS NULL;