import type { BookFormat, DocElement, ExtractionMethod } from "@/lib/document/model";

/** Tidied ebook pages are kept in study_state, because this table allows only these two. */
type PageMethod = Exclude<ExtractionMethod, "ebook">;

// Hand-maintained to mirror supabase/migrations.
// Regenerate with `supabase gen types typescript` once the project is linked,
// but keep the four generic slots below — omitting any of them collapses
// query results to `never` at compile time with @supabase/supabase-js 2.45+.

export type Database = {
  public: {
    Tables: {
      books: {
        Row: {
          id: string;
          user_id: string;
          title: string;
          storage_path: string;
          format: BookFormat;
          page_count: number;
          last_page: number;
          thumbnail_url: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          title: string;
          storage_path: string;
          format?: BookFormat;
          page_count: number;
          last_page?: number;
          thumbnail_url?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["books"]["Insert"]>;
        Relationships: [];
      };
      page_text: {
        Row: {
          id: string;
          book_id: string;
          page_number: number;
          content: string;
          source: "native" | "ocr" | "gemini";
          char_count: number;
          method: PageMethod;
          elements: DocElement[] | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          book_id: string;
          page_number: number;
          content: string;
          source: "native" | "ocr" | "gemini";
          char_count: number;
          method?: PageMethod;
          elements?: DocElement[] | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["page_text"]["Insert"]>;
        Relationships: [];
      };
      reading_progress: {
        Row: {
          id: string;
          book_id: string;
          user_id: string;
          pages_completed: number;
          percentage: number;
          updated_at: string;
        };
        Insert: {
          id?: string;
          book_id: string;
          user_id: string;
          pages_completed?: number;
          percentage?: number;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["reading_progress"]["Insert"]>;
        Relationships: [];
      };
      notes: {
        Row: {
          id: string;
          book_id: string;
          user_id: string;
          content_html: string;
          content_text: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          book_id: string;
          user_id: string;
          content_html?: string;
          content_text?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["notes"]["Insert"]>;
        Relationships: [];
      };
      ai_messages: {
        Row: {
          id: string;
          book_id: string;
          user_id: string;
          role: "user" | "assistant";
          content: string;
          page_number: number | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          book_id: string;
          user_id: string;
          role: "user" | "assistant";
          content: string;
          page_number?: number | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["ai_messages"]["Insert"]>;
        Relationships: [];
      };
      study_state: {
        Row: { user_id: string; scope: string; key: string; book_id: string | null; value: unknown; updated_at: string };
        Insert: { user_id: string; scope: string; key: string; book_id?: string | null; value: unknown; updated_at?: string };
        Update: Partial<Database["public"]["Tables"]["study_state"]["Insert"]>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: { use_ai_credit: { Args: { p_kind: string }; Returns: boolean } };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

export type Book = Database["public"]["Tables"]["books"]["Row"];
export type PageText = Database["public"]["Tables"]["page_text"]["Row"];
export type ReadingProgress = Database["public"]["Tables"]["reading_progress"]["Row"];
export type Note = Database["public"]["Tables"]["notes"]["Row"];
export type AiMessage = Database["public"]["Tables"]["ai_messages"]["Row"];
