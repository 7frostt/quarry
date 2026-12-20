import type { WorkloadProfile } from "@/types/schema";

export interface PublicWorkspaceSnapshot {
  short_id: string;
  name: string;
  schema_format: string;
  schema_code: string;
  base_scale: number;
  workload: WorkloadProfile;
  applied_fixes: string[];
  health_score: number;
  updated_at: string;
}

export interface CloudWorkspaceRecord extends PublicWorkspaceSnapshot {
  id: string;
  user_id: string;
  is_public: boolean;
  created_at: string;
}
