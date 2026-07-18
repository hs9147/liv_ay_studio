// E8 세계관 용어집 편집 — world.glossary[] = {term, definition, aliases[]}. 소스 공용 데이터.
import { useTranslation } from "react-i18next";

export interface GlossaryTerm {
  id?: string;
  term?: string;
  definition?: string;
  aliases?: string[];
}

export function GlossaryEditor({
  value,
  onChange,
}: {
  value: GlossaryTerm[];
  onChange: (v: GlossaryTerm[]) => void;
}) {
  const { t } = useTranslation();
  const terms = value ?? [];
  const update = (i: number, next: GlossaryTerm) =>
    onChange(terms.map((x, idx) => (idx === i ? next : x)));

  return (
    <section className="panel glossary">
      <h3>{t("glossary.title")}</h3>
      {terms.length === 0 && <p>{t("glossary.empty")}</p>}
      {terms.map((term, i) => (
        <div key={i} className="term">
          <label>
            <span>{t("glossary.term")}</span>
            <input value={term.term ?? ""} onChange={(e) => update(i, { ...term, term: e.target.value })} />
          </label>
          <label>
            <span>{t("glossary.definition")}</span>
            <textarea
              value={term.definition ?? ""}
              rows={2}
              onChange={(e) => update(i, { ...term, definition: e.target.value })}
            />
          </label>
          <label>
            <span>{t("glossary.aliases")}</span>
            <input
              value={(term.aliases ?? []).join(", ")}
              onChange={(e) =>
                update(i, {
                  ...term,
                  aliases: e.target.value.split(",").map((s) => s.trim()).filter(Boolean),
                })
              }
            />
          </label>
          <button type="button" onClick={() => onChange(terms.filter((_, idx) => idx !== i))}>
            {t("glossary.remove")}
          </button>
        </div>
      ))}
      <button type="button" onClick={() => onChange([...terms, { term: "", definition: "", aliases: [] }])}>
        {t("glossary.add")}
      </button>
    </section>
  );
}
