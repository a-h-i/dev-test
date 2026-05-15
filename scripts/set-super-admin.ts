import { clerkClient } from "@clerk/nextjs/server";

async function main() {
  const email = process.argv[2];
  if (!email) throw new Error("Usage: tsx scripts/set-super-admin.ts <email>");
  const client = await clerkClient();
  const { data: users, totalCount } = await client.users.getUserList({
    emailAddress: [email],
  });
  if (totalCount === 0) throw new Error(`No user found for ${email}`);
  const user = users[0];
  await client.users.updateUserMetadata(user.id, {
    publicMetadata: { ...user.publicMetadata, super_admin: true },
  });
  console.log(`✓ ${email} is now super_admin`);
}

main();
