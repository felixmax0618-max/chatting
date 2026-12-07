const bcrypt = require("bcryptjs");
const hash = bcrypt.hashSync("felixmax0508", 12);
const escaped = hash.replace(/\$/g, "\\$");
console.log('ADMIN_PASSWORD_HASH="' + escaped + '"');
