export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "api_keys": {
                  Row: {
                    "created_at": string,"created_by": string,"id": string,"key_hash": string,"last_used_at": string | null,"org_id": string,"prefix": string,"revoked_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by": string,"id"?: string,"key_hash": string,"last_used_at"?: string | null,"org_id": string,"prefix": string,"revoked_at"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string,"id"?: string,"key_hash"?: string,"last_used_at"?: string | null,"org_id"?: string,"prefix"?: string,"revoked_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "api_keys_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "api_keys_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"challenges": {
                  Row: {
                    "agent_rationale": string | null,"auto_merge": boolean,"claim_duration_minutes": number | null,"created_at": string,"day_number": number | null,"difficulty": Database["public"]['Enums']["difficulty"] | null,"id": string,"issue_node_id": string,"issue_number": number,"max_claim_days": number | null,"repo_id": string,"season_id": string,"source": Database["public"]['Enums']["challenge_source"],"status": Database["public"]['Enums']["challenge_status"],"title": string,"type": Database["public"]['Enums']["challenge_type"],"unlock_at": string,"url": string
                  }
                  ComputedFields: never
                  Insert: {
                    "agent_rationale"?: string | null,"auto_merge"?: boolean,"claim_duration_minutes"?: number | null,"created_at"?: string,"day_number"?: number | null,"difficulty"?: Database["public"]['Enums']["difficulty"] | null,"id"?: string,"issue_node_id": string,"issue_number": number,"max_claim_days"?: number | null,"repo_id": string,"season_id": string,"source"?: Database["public"]['Enums']["challenge_source"],"status"?: Database["public"]['Enums']["challenge_status"],"title": string,"type": Database["public"]['Enums']["challenge_type"],"unlock_at": string,"url": string
                  }
                  Update: {
                    "agent_rationale"?: string | null,"auto_merge"?: boolean,"claim_duration_minutes"?: number | null,"created_at"?: string,"day_number"?: number | null,"difficulty"?: Database["public"]['Enums']["difficulty"] | null,"id"?: string,"issue_node_id"?: string,"issue_number"?: number,"max_claim_days"?: number | null,"repo_id"?: string,"season_id"?: string,"source"?: Database["public"]['Enums']["challenge_source"],"status"?: Database["public"]['Enums']["challenge_status"],"title"?: string,"type"?: Database["public"]['Enums']["challenge_type"],"unlock_at"?: string,"url"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "challenges_repo_id_fkey"
      columns: ["repo_id"]
isOneToOne: false
      referencedRelation: "repos"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "challenges_season_id_fkey"
      columns: ["season_id"]
isOneToOne: false
      referencedRelation: "seasons"
      referencedColumns: ["id"]
    }
                  ]
                },"claims": {
                  Row: {
                    "challenge_id": string,"claimed_at": string,"comment_id": number | null,"created_at": string,"custom_comment": string | null,"expires_at": string | null,"id": string,"last_renewed_at": string,"max_expires_at": string | null,"member_id": string,"pr_number": number | null,"status": Database["public"]['Enums']["claim_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "challenge_id": string,"claimed_at"?: string,"comment_id"?: number | null,"created_at"?: string,"custom_comment"?: string | null,"expires_at"?: string | null,"id"?: string,"last_renewed_at"?: string,"max_expires_at"?: string | null,"member_id": string,"pr_number"?: number | null,"status"?: Database["public"]['Enums']["claim_status"]
                  }
                  Update: {
                    "challenge_id"?: string,"claimed_at"?: string,"comment_id"?: number | null,"created_at"?: string,"custom_comment"?: string | null,"expires_at"?: string | null,"id"?: string,"last_renewed_at"?: string,"max_expires_at"?: string | null,"member_id"?: string,"pr_number"?: number | null,"status"?: Database["public"]['Enums']["claim_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "claims_challenge_id_fkey"
      columns: ["challenge_id"]
isOneToOne: false
      referencedRelation: "challenges"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "claims_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"github_tokens": {
                  Row: {
                    "access_token": string,"created_at": string,"expires_at": string | null,"member_id": string,"refresh_token": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "access_token": string,"created_at"?: string,"expires_at"?: string | null,"member_id": string,"refresh_token"?: string | null
                  }
                  Update: {
                    "access_token"?: string,"created_at"?: string,"expires_at"?: string | null,"member_id"?: string,"refresh_token"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "github_tokens_member_id_fkey"
      columns: ["member_id"]
isOneToOne: true
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"members": {
                  Row: {
                    "avatar_url": string,"created_at": string,"github_user_id": number,"id": string,"login": string
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar_url"?: string,"created_at"?: string,"github_user_id": number,"id"?: string,"login": string
                  }
                  Update: {
                    "avatar_url"?: string,"created_at"?: string,"github_user_id"?: number,"id"?: string,"login"?: string
                  }
                  Relationships: [
                    
                  ]
                },"merge_agent_activity": {
                  Row: {
                    "action": string,"actor": string,"approval_id": string | null,"created_at": string,"decision": string | null,"details": NonNullable<Json>,"head_sha": string | null,"id": string,"org_id": string,"outcome": string,"policy_version": number | null,"pr_number": number | null,"repo_full_name": string | null,"repo_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor": string,"approval_id"?: string | null,"created_at"?: string,"decision"?: string | null,"details"?: NonNullable<Json>,"head_sha"?: string | null,"id"?: string,"org_id": string,"outcome": string,"policy_version"?: number | null,"pr_number"?: number | null,"repo_full_name"?: string | null,"repo_id"?: string | null
                  }
                  Update: {
                    "action"?: string,"actor"?: string,"approval_id"?: string | null,"created_at"?: string,"decision"?: string | null,"details"?: NonNullable<Json>,"head_sha"?: string | null,"id"?: string,"org_id"?: string,"outcome"?: string,"policy_version"?: number | null,"pr_number"?: number | null,"repo_full_name"?: string | null,"repo_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "merge_agent_activity_approval_id_fkey"
      columns: ["approval_id"]
isOneToOne: false
      referencedRelation: "merge_approvals"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "merge_agent_activity_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "merge_agent_activity_repo_id_fkey"
      columns: ["repo_id"]
isOneToOne: false
      referencedRelation: "repos"
      referencedColumns: ["id"]
    }
                  ]
                },"merge_approvals": {
                  Row: {
                    "approved_by": string | null,"blockers": NonNullable<Json>,"created_at": string,"decided_at": string | null,"decision_note": string | null,"head_sha": string,"id": string,"org_id": string,"pr_number": number,"pr_url": string,"recommendation": string | null,"repo_id": string,"requested_by": string,"review_summary": string,"status": Database["public"]['Enums']["merge_approval_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "approved_by"?: string | null,"blockers"?: NonNullable<Json>,"created_at"?: string,"decided_at"?: string | null,"decision_note"?: string | null,"head_sha": string,"id"?: string,"org_id": string,"pr_number": number,"pr_url"?: string,"recommendation"?: string | null,"repo_id": string,"requested_by"?: string,"review_summary"?: string,"status"?: Database["public"]['Enums']["merge_approval_status"]
                  }
                  Update: {
                    "approved_by"?: string | null,"blockers"?: NonNullable<Json>,"created_at"?: string,"decided_at"?: string | null,"decision_note"?: string | null,"head_sha"?: string,"id"?: string,"org_id"?: string,"pr_number"?: number,"pr_url"?: string,"recommendation"?: string | null,"repo_id"?: string,"requested_by"?: string,"review_summary"?: string,"status"?: Database["public"]['Enums']["merge_approval_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "merge_approvals_approved_by_fkey"
      columns: ["approved_by"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "merge_approvals_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "merge_approvals_repo_id_fkey"
      columns: ["repo_id"]
isOneToOne: false
      referencedRelation: "repos"
      referencedColumns: ["id"]
    }
                  ]
                },"merge_policies": {
                  Row: {
                    "allow_close_pr": boolean,"allowed_merge_methods": (string)[],"allowed_repositories": (string)[],"created_at": string,"high_risk_requires_review": boolean,"id": string,"max_changed_files": number | null,"max_diff_size": number | null,"merge_mode": Database["public"]['Enums']["merge_mode"],"org_id": string,"policy_version": number,"repo_id": string | null,"require_human_review": boolean,"require_linked_issue": boolean,"required_ci_checks": (string)[],"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "allow_close_pr"?: boolean,"allowed_merge_methods"?: (string)[],"allowed_repositories"?: (string)[],"created_at"?: string,"high_risk_requires_review"?: boolean,"id"?: string,"max_changed_files"?: number | null,"max_diff_size"?: number | null,"merge_mode"?: Database["public"]['Enums']["merge_mode"],"org_id": string,"policy_version"?: number,"repo_id"?: string | null,"require_human_review"?: boolean,"require_linked_issue"?: boolean,"required_ci_checks"?: (string)[],"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "allow_close_pr"?: boolean,"allowed_merge_methods"?: (string)[],"allowed_repositories"?: (string)[],"created_at"?: string,"high_risk_requires_review"?: boolean,"id"?: string,"max_changed_files"?: number | null,"max_diff_size"?: number | null,"merge_mode"?: Database["public"]['Enums']["merge_mode"],"org_id"?: string,"policy_version"?: number,"repo_id"?: string | null,"require_human_review"?: boolean,"require_linked_issue"?: boolean,"required_ci_checks"?: (string)[],"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "merge_policies_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "merge_policies_repo_id_fkey"
      columns: ["repo_id"]
isOneToOne: false
      referencedRelation: "repos"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "merge_policies_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"org_roles": {
                  Row: {
                    "checked_at": string,"created_at": string,"id": string,"member_id": string,"org_id": string,"role": Database["public"]['Enums']["org_role"]
                  }
                  ComputedFields: never
                  Insert: {
                    "checked_at"?: string,"created_at"?: string,"id"?: string,"member_id": string,"org_id": string,"role": Database["public"]['Enums']["org_role"]
                  }
                  Update: {
                    "checked_at"?: string,"created_at"?: string,"id"?: string,"member_id"?: string,"org_id"?: string,"role"?: Database["public"]['Enums']["org_role"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "org_roles_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "org_roles_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"orgs": {
                  Row: {
                    "created_at": string,"github_org_id": number,"id": string,"installation_id": number | null,"login": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"github_org_id": number,"id"?: string,"installation_id"?: number | null,"login": string
                  }
                  Update: {
                    "created_at"?: string,"github_org_id"?: number,"id"?: string,"installation_id"?: number | null,"login"?: string
                  }
                  Relationships: [
                    
                  ]
                },"pull_requests": {
                  Row: {
                    "author_member_id": string | null,"challenge_id": string | null,"claim_id": string | null,"created_at": string,"id": string,"merged_at": string | null,"number": number,"opened_at": string,"repo_id": string,"state": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author_member_id"?: string | null,"challenge_id"?: string | null,"claim_id"?: string | null,"created_at"?: string,"id"?: string,"merged_at"?: string | null,"number": number,"opened_at": string,"repo_id": string,"state": string
                  }
                  Update: {
                    "author_member_id"?: string | null,"challenge_id"?: string | null,"claim_id"?: string | null,"created_at"?: string,"id"?: string,"merged_at"?: string | null,"number"?: number,"opened_at"?: string,"repo_id"?: string,"state"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "pull_requests_author_member_id_fkey"
      columns: ["author_member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "pull_requests_challenge_id_fkey"
      columns: ["challenge_id"]
isOneToOne: false
      referencedRelation: "challenges"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "pull_requests_claim_id_fkey"
      columns: ["claim_id"]
isOneToOne: false
      referencedRelation: "claims"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "pull_requests_repo_id_fkey"
      columns: ["repo_id"]
isOneToOne: false
      referencedRelation: "repos"
      referencedColumns: ["id"]
    }
                  ]
                },"repos": {
                  Row: {
                    "created_at": string,"enabled": boolean,"full_name": string,"github_repo_id": number,"id": string,"org_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"enabled"?: boolean,"full_name": string,"github_repo_id": number,"id"?: string,"org_id": string
                  }
                  Update: {
                    "created_at"?: string,"enabled"?: boolean,"full_name"?: string,"github_repo_id"?: number,"id"?: string,"org_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "repos_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"season_members": {
                  Row: {
                    "joined_at": string,"member_id": string,"season_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "joined_at"?: string,"member_id": string,"season_id": string
                  }
                  Update: {
                    "joined_at"?: string,"member_id"?: string,"season_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "season_members_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "season_members_season_id_fkey"
      columns: ["season_id"]
isOneToOne: false
      referencedRelation: "seasons"
      referencedColumns: ["id"]
    }
                  ]
                },"seasons": {
                  Row: {
                    "created_at": string,"defaults": NonNullable<Json>,"id": string,"invite_code": string,"length_days": number,"name": string,"org_id": string,"starts_on": string,"status": Database["public"]['Enums']["season_status"],"timezone": string,"unlock_time": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"defaults"?: NonNullable<Json>,"id"?: string,"invite_code"?: string,"length_days": number,"name": string,"org_id": string,"starts_on": string,"status"?: Database["public"]['Enums']["season_status"],"timezone"?: string,"unlock_time": string
                  }
                  Update: {
                    "created_at"?: string,"defaults"?: NonNullable<Json>,"id"?: string,"invite_code"?: string,"length_days"?: number,"name"?: string,"org_id"?: string,"starts_on"?: string,"status"?: Database["public"]['Enums']["season_status"],"timezone"?: string,"unlock_time"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "seasons_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"stars": {
                  Row: {
                    "challenge_id": string,"created_at": string,"earned_at": string,"earned_on": string,"id": string,"kind": Database["public"]['Enums']["star_kind"],"member_id": string,"season_id": string,"track": Database["public"]['Enums']["track"]
                  }
                  ComputedFields: never
                  Insert: {
                    "challenge_id": string,"created_at"?: string,"earned_at"?: string,"earned_on": string,"id"?: string,"kind": Database["public"]['Enums']["star_kind"],"member_id": string,"season_id": string,"track": Database["public"]['Enums']["track"]
                  }
                  Update: {
                    "challenge_id"?: string,"created_at"?: string,"earned_at"?: string,"earned_on"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["star_kind"],"member_id"?: string,"season_id"?: string,"track"?: Database["public"]['Enums']["track"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "stars_challenge_id_fkey"
      columns: ["challenge_id"]
isOneToOne: false
      referencedRelation: "challenges"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stars_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stars_season_id_fkey"
      columns: ["season_id"]
isOneToOne: false
      referencedRelation: "seasons"
      referencedColumns: ["id"]
    }
                  ]
                },"webhook_deliveries": {
                  Row: {
                    "created_at": string,"delivery_id": string,"event": string,"received_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"delivery_id": string,"event": string,"received_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"delivery_id"?: string,"event"?: string,"received_at"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            "leaderboard": {
                  Row: {
                    "last_star_at": string | null,"member_id": string | null,"season_id": string | null,"star_count": number | null,"track": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                }
          }
          Functions: {
            "gen_invite_code": { Args: never; Returns: string }
          }
          Enums: {
            "challenge_source": "agent"|"maintainer","challenge_status": "open"|"pr_open"|"merged"|"closed","challenge_type": "daily"|"season","claim_status": "active"|"pr_linked"|"released"|"expired"|"done","difficulty": "easy"|"medium"|"hard","merge_approval_status": "pending"|"approved"|"rejected"|"expired","merge_mode": "approval_required"|"autonomous","org_role": "maintainer"|"member","season_status": "draft"|"active"|"ended","star_kind": "pr"|"merge","track": "easy"|"medium"|"hard"|"season"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            "challenge_source": ["agent", "maintainer"],"challenge_status": ["open", "pr_open", "merged", "closed"],"challenge_type": ["daily", "season"],"claim_status": ["active", "pr_linked", "released", "expired", "done"],"difficulty": ["easy", "medium", "hard"],"merge_approval_status": ["pending", "approved", "rejected", "expired"],"merge_mode": ["approval_required", "autonomous"],"org_role": ["maintainer", "member"],"season_status": ["draft", "active", "ended"],"star_kind": ["pr", "merge"],"track": ["easy", "medium", "hard", "season"]
          }
        }
} as const
