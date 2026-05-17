"use client";

import { useActionState, useState, useEffect } from "react";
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

  useEffect(() => {
    if (state.status === "success") {
      toast.success("Request submitted successfully");
      onOpenChange(false);
      setStep(1);
      setCategory(null);
    }
  }, [state.status, onOpenChange]);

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
            <form action={formAction} className="px-6 py-6 space-y-5" noValidate>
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