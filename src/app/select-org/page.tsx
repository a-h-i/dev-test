import { OrganizationList } from "@clerk/nextjs";

export default function SelectOrgPage() {
  return (
    <div className="min-h-screen grid place-items-center bg-background p-6">
      <OrganizationList
        afterSelectOrganizationUrl="/requests"
        afterCreateOrganizationUrl="/requests"
      />
    </div>
  );
}
