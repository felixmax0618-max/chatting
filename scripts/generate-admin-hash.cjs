const bcrypt = require("bcryptjs");

const input = process.stdin;
let password = "";

if (!input.isTTY || typeof input.setRawMode !== "function") {
  console.error("Run this script directly in PowerShell.");
  process.exit(1);
}

process.stdout.write("Enter your new administrator password: ");
input.setRawMode(true);
input.resume();

input.on("data", async (chunk) => {
  for (const ch of chunk.toString("utf8")) {
    if (ch === "\u0003") process.exit();
    if (ch === "\r" || ch === "\n") {
      input.setRawMode(false);
      input.pause();

      if (!password) {
        console.log("\nPassword cannot be empty.");
        process.exit(1);
      }

      const hash = await bcrypt.hash(password, 12);
      password = "";
      console.log("\nGenerated ADMIN_PASSWORD_HASH:");
      console.log(hash);
      process.exit(0);
    }

    if (ch === "\u007f" || ch === "\b") {
      password = password.slice(0, -1);
    } else {
      password += ch;
    }
  }
});
