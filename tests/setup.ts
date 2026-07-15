import { execSync } from "child_process";
import dotenv from "dotenv";
dotenv.config({ path: ".env.test" });
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

const connectionString = `${process.env.DATABASE_URL}`;

const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });




beforeAll(async () => {
  execSync("npx prisma migrate deploy", {
    stdio: "inherit",
    env: process.env,
  });
});

beforeEach(async () => {
  await prisma.approvalEvent.deleteMany();
  await prisma.approvalRequest.deleteMany();
});

afterAll(async () => {
  await prisma.$disconnect();
});