import "dotenv/config";
import { PrismaClient, Role } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;

  if (!email || !password || password.length < 12) {
    throw new Error(
      "Set ADMIN_EMAIL and ADMIN_PASSWORD (at least 12 characters) before running the seed.",
    );
  }

  await prisma.user.upsert({
    where: { email },
    update: { role: Role.SUPER_ADMIN },
    create: {
      name: process.env.ADMIN_NAME?.trim() || "Super Admin",
      email,
      passwordHash: await bcrypt.hash(password, 12),
      role: Role.SUPER_ADMIN,
    },
  });
  console.log(`Super Admin ready: ${email}`);
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
