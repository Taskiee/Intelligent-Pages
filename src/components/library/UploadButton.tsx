"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { loadPdfDocument } from "@/lib/pdf/extractPageText";

const MAX_FILE_BYTES = 100 * 1024 * 1024; // 100MB

export default function UploadButton() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  async function handleFile(file: File) {
    setError(null);

    if (file.type !== "application/pdf") {
      setError("Please choose a PDF file.");
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setError("File is larger than the 100MB limit.");
      return;
    }

    setIsUploading(true);
    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error("Not signed in");

      const objectUrl = URL.createObjectURL(file);
      const pdf = await loadPdfDocument(objectUrl);
      const pageCount = pdf.numPages;
      URL.revokeObjectURL(objectUrl);

      const path = `${user.id}/${crypto.randomUUID()}.pdf`;
      const { error: uploadError } = await supabase.storage.from("books").upload(path, file, {
        contentType: "application/pdf",
      });
      if (uploadError) throw uploadError;

      const title = file.name.replace(/\.pdf$/i, "");
      const { data: book, error: insertError } = await supabase
        .from("books")
        .insert({ user_id: user.id, title, storage_path: path, page_count: pageCount })
        .select()
        .single();
      if (insertError) throw insertError;

      router.push(`/book/${book.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setIsUploading(false);
    }
  }

  return (
    <div>
      <input
        ref={inputRef}
        type="file"
        accept="application/pdf"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleFile(file);
          e.target.value = "";
        }}
      />
      <button
        onClick={() => inputRef.current?.click()}
        disabled={isUploading}
        className="focus-ring rounded-md bg-accent px-4 py-2.5 text-sm font-medium text-white transition hover:bg-accent/90 disabled:opacity-60 dark:bg-accent-dark dark:hover:bg-accent-dark/90"
      >
        {isUploading ? "Uploading…" : "Upload PDF"}
      </button>
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
    </div>
  );
}
