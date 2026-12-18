const { hashPassword } = require("../src/utils/auth");

async function main() {
  const password = process.argv[2];
  if (!password) {
    console.error('Usage: npm run hash-password -- "your-password"');
    process.exit(1);
  }
  const hash = await hashPassword(password);
  console.log(hash);
}

main();
