"use client";

import { FileUpIcon } from "lucide-react";
import { useRef } from "react";
import { Button } from "@/components/ui/button";

/** A button that opens the file chooser. The file is read here, never uploaded. */
export function FilePicker({
  accept,
  label,
  onFile,
  variant = "outline",
  size = "lg",
}: {
  accept: string;
  label: string;
  onFile: (file: File) => void;
  variant?: "outline" | "ghost" | "default";
  size?: "lg" | "default";
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        accept={accept}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) onFile(file);
        }}
      />
      <Button type="button" variant={variant} size={size} onClick={() => input.current?.click()}>
        <FileUpIcon aria-hidden />
        {label}
      </Button>
    </>
  );
}
