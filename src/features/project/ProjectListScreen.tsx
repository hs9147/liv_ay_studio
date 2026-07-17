import { useTranslation } from "react-i18next";

import type { ProjectSummary } from "./useProjects";

function projectTitle(p: ProjectSummary): string {
  return p.title_i18n[p.primary_locale] ?? Object.values(p.title_i18n)[0] ?? p.project_id;
}

export function ProjectListScreen({ projects }: { projects: ProjectSummary[] }) {
  const { t } = useTranslation();

  return (
    <main>
      <h2>{t("projects.title")}</h2>
      {projects.length === 0 ? (
        <p>{t("projects.empty")}</p>
      ) : (
        <ul>
          {projects.map((p) => (
            <li key={p.project_id}>{projectTitle(p)}</li>
          ))}
        </ul>
      )}
    </main>
  );
}
