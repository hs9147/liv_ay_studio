import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { useCreateProject, type ProjectSummary } from "./useProjects";

function projectTitle(p: ProjectSummary): string {
  return p.title_i18n[p.primary_locale] ?? Object.values(p.title_i18n)[0] ?? p.project_id;
}

export function ProjectListScreen({ projects }: { projects: ProjectSummary[] }) {
  const { t } = useTranslation();
  const create = useCreateProject();
  const [title, setTitle] = useState("");

  return (
    <main>
      <h2>{t("projects.title")}</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (title.trim()) create.mutate(title.trim(), { onSuccess: () => setTitle("") });
        }}
      >
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={t("projects.newPlaceholder")}
        />
        <button type="submit" disabled={!title.trim() || create.isPending}>
          {t("projects.create")}
        </button>
        {create.isError && <p role="alert">{t("projects.createFailed")}</p>}
      </form>
      {projects.length === 0 ? (
        <p>{t("projects.empty")}</p>
      ) : (
        <ul>
          {projects.map((p) => (
            <li key={p.project_id}>
              <Link to={`/projects/${p.project_id}`}>{projectTitle(p)}</Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
