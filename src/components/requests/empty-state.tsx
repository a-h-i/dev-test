import { FileText } from "lucide-react";

export function RequestsEmpty() {
  return (
    <div className="flex flex-col items-center justify-center py-20 px-6 text-center">
      <div className="rounded-full bg-muted p-3 mb-4">
        <FileText className="h-6 w-6 text-muted-foreground" />
      </div>
      <p className="font-medium text-sm mb-1">No requests found!</p>
      <p className="text-xs text-muted-foreground">
        You can create a new request here.
      </p>
    </div>
  );
}
