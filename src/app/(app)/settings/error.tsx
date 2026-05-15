"use client";

export default function SettingsError({ error }: { error: Error & { digest?: string } }) {
  const isForbidden = error.message.includes("Admin role required");

  return (
    <div className="px-6 py-8 max-w-lg mx-auto">
      <h2 className="text-lg font-semibold mb-2">
        {isForbidden ? "Access denied" : "Something went wrong"}
      </h2>
      <p className="text-sm text-muted-foreground">
        {isForbidden
          ? "Only organisation admins can access settings."
          : error.message}
      </p>
    </div>
  );
}