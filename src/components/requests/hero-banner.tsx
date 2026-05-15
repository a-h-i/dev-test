const CATEGORY_CHIPS = [
  "Google Ads", "Hubspot", "Facebook Ads", "Sales", "Product",
  "Finance", "Legal", "Design", "Talent", "Engineering",
  "Webflow", "Fulfillment", "Management", "Operations",
];

export function HeroBanner() {
  return (
    <div
      className="rounded-xl p-8 flex flex-col md:flex-row items-start justify-between gap-6 mb-8"
      style={{ backgroundColor: "var(--nav-background)" }}
    >
      <div className="max-w-md">
        <h1 className="text-2xl font-bold text-white mb-2">
          Get expert help, instantly
        </h1>
        <p className="text-sm text-white/60 leading-relaxed">
          Rapidly pinpoint bottlenecks, schedule a targeted advisory session with
          our subject matter experts, and drive decisive improvements in your
          business performance.
        </p>
      </div>
      <div className="flex flex-wrap gap-2 max-w-xs">
        {CATEGORY_CHIPS.map((chip) => (
          <span
            key={chip}
            className="text-xs px-2.5 py-1 rounded-full border border-white/20
                       text-white/70 bg-white/5"
          >
            {chip}
          </span>
        ))}
      </div>
    </div>
  );
}
