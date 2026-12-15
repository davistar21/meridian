import { eq } from "drizzle-orm";
import { generateStaffCredentials } from "../src/server/auth/credentials";
import { hashPassword } from "../src/server/auth/password";
import { createDb } from "../src/server/db/connect";
import { users } from "../src/server/db/schema";

/**
 * Create the first admin of a fresh database. Every other account is made by
 * an admin in the app, so this refuses once any admin exists.
 *
 *   ADMIN_EMAIL=you@example.org ADMIN_NAME="Your Name" pnpm first-admin
 *
 * The password and authenticator secret are printed once to this terminal and
 * stored only as a hash and a secret, the same as accounts made in the app.
 */
const url = process.env.DATABASE_URL;
const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
const displayName = process.env.ADMIN_NAME?.trim();
if (!url) throw new Error("DATABASE_URL is required");
if (!email || !displayName) throw new Error("ADMIN_EMAIL and ADMIN_NAME are required");

const { db, sql } = createDb(url, { max: 1 });
try {
  const [admin] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.role, "admin"))
    .limit(1);
  if (admin) throw new Error("An admin already exists. Add more people from the Users page.");

  const credentials = generateStaffCredentials(email);
  await db.insert(users).values({
    email,
    displayName,
    role: "admin",
    passwordHash: await hashPassword(credentials.password),
    totpSecret: credentials.totpSecret,
  });
  process.stdout.write(
    [
      `Admin created: ${email}`,
      `Password (shown once): ${credentials.password}`,
      `Add to an authenticator app: ${credentials.otpauthUrl}`,
      "",
    ].join("\n"),
  );
} finally {
  await sql.end();
}
