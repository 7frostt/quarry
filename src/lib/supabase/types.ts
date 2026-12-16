import type { WorkloadProfile } from "@/types/schema";

export interface CloudWorkspaceRecord {
  id: string;
  short_id: string;
  user_id: string;
  name: string;
  schema_format: string;
  schema_code: string;
  base_scale: number;
  workload: WorkloadProfile;
  applied_fixes: string[];
  health_score: number;
  is_public: boolean;
  created_at: string;
  updated_at: string;
}
