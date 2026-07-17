import { useQuery } from "@tanstack/react-query";

import { api } from "../../shared/api/client";

export interface ProjectSummary {
  project_id: string;
  title_i18n: Record<string, string>;
  primary_locale: string;
  status: string;
  node_count: Record<string, number>;
  created_at: string | null;
  updated_at: string | null;
}

export function useProjects() {
  return useQuery({
    queryKey: ["projects"],
    queryFn: () => api<ProjectSummary[]>("/api/v1/studio/projects"),
    retry: false,
  });
}
