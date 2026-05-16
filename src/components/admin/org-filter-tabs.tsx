"use client";

type Props = {
  orgs:     { id: string; name: string }[];
  selected: string | null;
  onChange: (orgId: string | null) => void;
};

export function OrgFilterTabs({ orgs, selected, onChange }: Props) {
  return (
    <div className="flex items-center gap-1 bg-muted/50 rounded-lg p-1 w-fit mb-6">
      <button
        onClick={() => onChange(null)}
        className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
          selected === null
            ? "bg-background text-foreground shadow-sm"
            : "text-muted-foreground hover:text-foreground"
        }`}
      >
        All
      </button>
      {orgs.map(({ id, name }) => (
        <button
          key={id}
          onClick={() => onChange(id)}
          className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
            selected === id
              ? "bg-background text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          {name}
        </button>
      ))}
    </div>
  );
}
