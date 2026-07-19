// 씬 본문 리치 에디터 (TipTap) — 저장은 문단 보존 평문(context 합본·EPUB 소비 형태).
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useTranslation } from "react-i18next";

function toHtml(text: string): string {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const blocks = text
    .split(/\n{2,}/)
    .map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
  return blocks || "<p></p>";
}

export function SceneBodyEditor({ value, onChange }: { value: string; onChange: (text: string) => void }) {
  const { t } = useTranslation();
  const editor = useEditor({
    extensions: [StarterKit],
    content: toHtml(value),
    immediatelyRender: false,
    onUpdate: ({ editor: ed }) => onChange(ed.getText({ blockSeparator: "\n\n" })),
  });

  return (
    <section className="panel scene-body">
      <h3>{t("editor.field.text")}</h3>
      <EditorContent editor={editor} className="tiptap" />
    </section>
  );
}
