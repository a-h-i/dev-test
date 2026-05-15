# Phase 6: Request Submission (Form + Server Action)

> **Status:** - [ ] Complete

**Goal:** Build the multi-step "New Request" Sheet (matching Figma's Business Area → Details flow), wire it to a `submitRequest` server action that validates with Zod and writes to the DB (tenant-scoped). No Linear yet — status hardcoded to `PENDING`. No Pusher yet — page refreshes after submit.

**Prerequisite:** Phase 5 complete.

---

## Figma reference

- "New Request" card on the `/requests` page opens a slide-in Sheet.
- Sheet header: "New Request" + X close button.
- Step indicator: "Business Area" → "Details" → (Time — skip for this brief).
- **Step 1**: a selectable list of categories with icon + name + description + chevron. Active row is highlighted.
- **Step 2**: title field + description textarea + Submit button + Back button.

We map the Figma's rich category list to our 4 DB categories: `BUG`, `FEATURE`, `QUESTION`, `OTHER`.

---

## Files Created / Modified

| Action | Path |
|---|---|
| Create | `src/server/actions/requests.ts` |
| Create | `src/components/requests/new-request-sheet.tsx` |
| Modify | `src/app/(app)/requests/page.tsx` |

---

## Steps

- [ ] **1. Write `src/server/actions/requests.ts`**
  ```ts
  "use server";

  import { z } from "zod";
  import { revalidatePath } from "next/cache";
  import { redirect } from "next/navigation";
  import { StatusEventSource } from "@prisma/client";
  import { requireOrg } from "@/lib/auth";
  import { tenantRequests } from "@/lib/tenant";

  const SubmitSchema = z.object({
    title:       z.string().min(3, "Title must be at least 3 characters").max(200),
    category:    z.enum(["BUG", "FEATURE", "QUESTION", "OTHER"]),
    description: z.string().min(10, "Description must be at least 10 characters").max(5000),
  });

  export type SubmitState =
    | { status: "idle" }
    | { status: "error"; message: string; fieldErrors?: Record<string, string[]> }
    | { status: "success"; id: string };

  export async function submitRequest(
    _prev: SubmitState,
    formData: FormData,
  ): Promise<SubmitState> {
    const parsed = SubmitSchema.safeParse({
      title:       formData.get("title"),
      category:    formData.get("category"),
      description: formData.get("description"),
    });

    if (!parsed.success) {
      return {
        status: "error",
        message: "Please fix the errors below.",
        fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
      };
    }

    const { userId, orgId } = await requireOrg();

    const created = await tenantRequests(orgId).create({
      submittedById: userId,
      title:         parsed.data.title,
      description:   parsed.data.description,
      category:      parsed.data.category,
    });

    // Linear + Pusher wired in Phases 7 and 9.

    revalidatePath("/requests");
    return { status: "success", id: created.id };
  }

  export async function updateRequestStatus(
    requestId: string,
    toStatus: import("@prisma/client").RequestStatus,
  ) {
    const { userId, orgId } = await requireOrg();
    await tenantRequests(orgId).updateStatus(
      requestId, toStatus, StatusEventSource.manual, userId,
    );
    revalidatePath("/requests");
  }
  ```

- [ ] **2. Write `src/components/requests/new-request-sheet.tsx`**
  ```tsx
  "use client";

  import { useActionState, useState } from "react";
  import { toast } from "sonner";
  import {
    Sheet,
    SheetContent,
    SheetHeader,
    SheetTitle,
  } from "@/components/ui/sheet";
  import { Button } from "@/components/ui/button";
  import { Input } from "@/components/ui/input";
  import { Label } from "@/components/ui/label";
  import { Textarea } from "@/components/ui/textarea";
  import { ChevronRight, Bug, Lightbulb, HelpCircle, MoreHorizontal } from "lucide-react";
  import { submitRequest, type SubmitState } from "@/server/actions/requests";

  const CATEGORIES = [
    {
      value: "BUG" as const,
      label: "Bug Report",
      description: "Something isn't working as expected",
      icon: Bug,
    },
    {
      value: "FEATURE" as const,
      label: "Feature Request",
      description: "Suggest an improvement or new capability",
      icon: Lightbulb,
    },
    {
      value: "QUESTION" as const,
      label: "Question",
      description: "Need clarification or guidance",
      icon: HelpCircle,
    },
    {
      value: "OTHER" as const,
      label: "Other",
      description: "Anything that doesn't fit above",
      icon: MoreHorizontal,
    },
  ] as const;

  type Category = (typeof CATEGORIES)[number]["value"];

  const initialState: SubmitState = { status: "idle" };

  export function NewRequestSheet({
    open,
    onOpenChange,
  }: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
  }) {
    const [step, setStep] = useState<1 | 2>(1);
    const [category, setCategory] = useState<Category | null>(null);
    const [state, formAction, pending] = useActionState(submitRequest, initialState);

    // Show success toast and close on success
    if (state.status === "success") {
      toast.success("Request submitted successfully");
      onOpenChange(false);
      setStep(1);
      setCategory(null);
    }

    const handleCategorySelect = (cat: Category) => {
      setCategory(cat);
      setStep(2);
    };

    const handleBack = () => {
      setStep(1);
      setCategory(null);
    };

    const handleOpenChange = (open: boolean) => {
      if (!open) {
        setStep(1);
        setCategory(null);
      }
      onOpenChange(open);
    };

    return (
      <Sheet open={open} onOpenChange={handleOpenChange}>
        <SheetContent className="w-full sm:max-w-md flex flex-col p-0">
          <SheetHeader className="px-6 py-5 border-b">
            <SheetTitle className="text-base">New Request</SheetTitle>
            {/* Step indicator */}
            <div className="flex items-center gap-1 text-xs text-muted-foreground mt-1">
              <span className={step === 1 ? "font-medium text-foreground" : ""}>
                Business Area
              </span>
              <ChevronRight className="w-3 h-3" />
              <span className={step === 2 ? "font-medium text-foreground" : ""}>
                Details
              </span>
            </div>
          </SheetHeader>

          <div className="flex-1 overflow-y-auto">
            {step === 1 && (
              <ul className="divide-y">
                {CATEGORIES.map(({ value, label, description, icon: Icon }) => (
                  <li key={value}>
                    <button
                      onClick={() => handleCategorySelect(value)}
                      className="w-full flex items-center gap-4 px-6 py-4
                                 hover:bg-muted/50 transition-colors text-left group"
                    >
                      <Icon className="w-5 h-5 text-muted-foreground shrink-0" />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium">{label}</p>
                        <p className="text-xs text-muted-foreground">{description}</p>
                      </div>
                      <ChevronRight className="w-4 h-4 text-muted-foreground
                                               group-hover:text-foreground transition-colors" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {step === 2 && category && (
              <form action={formAction} className="px-6 py-6 space-y-5">
                {/* Hidden category */}
                <input type="hidden" name="category" value={category} />

                <div className="space-y-1.5">
                  <Label htmlFor="title">Title</Label>
                  <Input
                    id="title"
                    name="title"
                    placeholder="Briefly describe your request"
                    required
                    autoFocus
                  />
                  {state.status === "error" && state.fieldErrors?.title && (
                    <p className="text-xs text-destructive">
                      {state.fieldErrors.title[0]}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="description">Description</Label>
                  <Textarea
                    id="description"
                    name="description"
                    placeholder="Provide as much detail as possible…"
                    rows={8}
                    required
                  />
                  {state.status === "error" && state.fieldErrors?.description && (
                    <p className="text-xs text-destructive">
                      {state.fieldErrors.description[0]}
                    </p>
                  )}
                </div>

                {state.status === "error" && !state.fieldErrors && (
                  <p className="text-xs text-destructive">{state.message}</p>
                )}

                <div className="flex gap-3 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleBack}
                    className="flex-1"
                  >
                    Back
                  </Button>
                  <Button type="submit" disabled={pending} className="flex-1">
                    {pending ? "Submitting…" : "Submit request"}
                  </Button>
                </div>
              </form>
            )}
          </div>
        </SheetContent>
      </Sheet>
    );
  }
  ```

- [ ] **3. Update `src/app/(app)/requests/page.tsx`** — make the "New Request" card open the Sheet

  Replace the page content (this is the full file now):
  ```tsx
  import { requireOrg } from "@/lib/auth";
  import { tenantRequests } from "@/lib/tenant";
  import { HeroBanner } from "@/components/requests/hero-banner";
  import { RequestGrid } from "@/components/requests/request-grid";
  import { NewRequestTrigger } from "@/components/requests/new-request-trigger";

  export default async function RequestsPage() {
    const { orgId } = await requireOrg();
    const requests = await tenantRequests(orgId).list();

    const serialized = requests.map((r) => ({
      id: r.id,
      title: r.title,
      category: r.category,
      description: r.description,
      status: r.status,
      createdAt: r.createdAt.toISOString(),
      linearIdentifier: r.linearIdentifier,
    }));

    return (
      <div className="px-6 py-8 max-w-7xl mx-auto">
        <HeroBanner />

        <section className="mb-8">
          <h2 className="text-base font-semibold mb-3">Create Request</h2>
          <NewRequestTrigger />
        </section>

        <section>
          <h2 className="text-base font-semibold mb-4">All Requests</h2>
          <RequestGrid requests={serialized} />
        </section>
      </div>
    );
  }
  ```

- [ ] **4. Write `src/components/requests/new-request-trigger.tsx`** (client wrapper so it can hold Sheet state)
  ```tsx
  "use client";

  import { useState } from "react";
  import { FileText, Plus } from "lucide-react";
  import { NewRequestSheet } from "./new-request-sheet";

  export function NewRequestTrigger() {
    const [open, setOpen] = useState(false);

    return (
      <>
        <button
          onClick={() => setOpen(true)}
          className="inline-flex flex-col items-center gap-1 p-3 border border-border
                     rounded-lg bg-card hover:bg-muted/50 transition-colors w-28"
        >
          <div className="w-8 h-8 rounded bg-muted flex items-center justify-center relative">
            <FileText className="w-4 h-4 text-muted-foreground" />
            <Plus className="w-3 h-3 absolute -top-1 -right-1 text-foreground" />
          </div>
          <span className="text-xs font-medium">New Request</span>
        </button>

        <NewRequestSheet open={open} onOpenChange={setOpen} />
      </>
    );
  }
  ```

- [ ] **5. Verify submission end-to-end**
  ```bash
  pnpm dev
  ```
  - Sign in as `member@acme.test`.
  - Click "New Request" → Sheet opens.
  - Select "Bug Report" → Step 2 appears.
  - Fill title (≥3 chars) and description (≥10 chars) → Submit.
  - Sheet closes, toast shows "Request submitted successfully".
  - The new card appears in the list (via `revalidatePath`).

- [ ] **6. Verify validation**
  - Submit with empty title → field error appears under the input.
  - Submit with 2-char title → "Title must be at least 3 characters" error.

- [ ] **7. Verify tenant isolation**
  - Submit a request as Acme.
  - Switch org (via `OrganizationSwitcher`) to Globex.
  - The Acme request must NOT appear in the Globex list.

- [ ] **8. Commit**
  ```bash
  git add src/server/actions/requests.ts \
          src/components/requests/new-request-sheet.tsx \
          src/components/requests/new-request-trigger.tsx \
          src/app/\(app\)/requests/page.tsx
  git commit -m "feat: request submission — multi-step Sheet, Zod validation, tenant-scoped DB write"
  ```

---

## Playwright note
The submission flow will be tested in Phase 12 (`submit-request.spec.ts`). The tenant isolation test is also in Phase 12 — it relies on this form being functional.

---

- [ ] **Phase 6 complete** ✓