const bcrypt = require('bcryptjs');
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient({
  datasources: { db: { url: 'postgresql://postgres:Admin1234@127.0.0.1:5432/snapevent' } }
});
async function main() {
  const passwordHash = await bcrypt.hash('Sathish@123', 10);
  const admin = await prisma.admin.upsert({
    where: { email: 'samiduraisathish43@gmail.com' },
    update: { passwordHash, name: 'Sathish Admin' },
    create: { name: 'Sathish Admin', email: 'samiduraisathish43@gmail.com', passwordHash }
  });
  console.log('Admin account ready!');
  console.log('Email   :', admin.email);
  console.log('Password: Sathish@123');
  await prisma.$disconnect();
}
main().catch(e => { console.error('Error:', e.message); process.exit(1); });
