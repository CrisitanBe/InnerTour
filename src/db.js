const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');
const { DB_PATH } = require('./config');
if (DB_PATH !== ':memory:') fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');   // lecturas y escrituras sin bloquearse entre 1 y 3 personas
db.pragma('foreign_keys = ON');    
// obligatorio en CADA conexión
db.pragma('busy_timeout = 5000');
module.exports = db;