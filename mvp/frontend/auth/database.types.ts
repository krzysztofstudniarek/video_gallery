export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  "public": {
    Tables: {
      "album_exports": {
        Row: {
          "album_id": string;
          "created_at": string;
          "id": string;
          "owner_id": string;
          "ready_count": number;
          "revision": number;
        };
        ComputedFields: never;
        Insert: {
          "album_id": string;
          "created_at"?: string;
          "id": string;
          "owner_id": string;
          "ready_count": number;
          "revision": number;
        };
        Update: {
          "album_id"?: string;
          "created_at"?: string;
          "id"?: string;
          "owner_id"?: string;
          "ready_count"?: number;
          "revision"?: number;
        };
        Relationships: [
          {
            foreignKeyName: "album_exports_album_id_owner_id_fkey";
            columns: ["album_id", "owner_id"];
            isOneToOne: false;
            referencedRelation: "albums";
            referencedColumns: ["id", "owner_id"];
          },
        ];
      };
      "albums": {
        Row: {
          "authored_revision": number;
          "client_name": string;
          "created_at": string;
          "event_date": string | null;
          "exported_revision": number | null;
          "id": string;
          "last_exported_at": string | null;
          "orientation": string;
          "owner_id": string;
          "print_captions": boolean;
          "qr_preset_id": number;
          "qr_size_mm": number;
          "revision": number;
          "sort_order": number;
          "title": string;
          "updated_at": string;
        };
        ComputedFields: never;
        Insert: {
          "authored_revision"?: number;
          "client_name"?: string;
          "created_at"?: string;
          "event_date"?: string | null;
          "exported_revision"?: number | null;
          "id"?: string;
          "last_exported_at"?: string | null;
          "orientation"?: string;
          "owner_id"?: string;
          "print_captions"?: boolean;
          "qr_preset_id"?: number;
          "qr_size_mm"?: number;
          "revision"?: number;
          "sort_order"?: number;
          "title": string;
          "updated_at"?: string;
        };
        Update: {
          "authored_revision"?: number;
          "client_name"?: string;
          "created_at"?: string;
          "event_date"?: string | null;
          "exported_revision"?: number | null;
          "id"?: string;
          "last_exported_at"?: string | null;
          "orientation"?: string;
          "owner_id"?: string;
          "print_captions"?: boolean;
          "qr_preset_id"?: number;
          "qr_size_mm"?: number;
          "revision"?: number;
          "sort_order"?: number;
          "title"?: string;
          "updated_at"?: string;
        };
        Relationships: [];
      };
      "profiles": {
        Row: {
          "created_at": string;
          "deletion_requested_at": string | null;
          "display_name": string;
          "owner_id": string;
        };
        ComputedFields: never;
        Insert: {
          "created_at"?: string;
          "deletion_requested_at"?: string | null;
          "display_name"?: string;
          "owner_id"?: string;
        };
        Update: {
          "created_at"?: string;
          "deletion_requested_at"?: string | null;
          "display_name"?: string;
          "owner_id"?: string;
        };
        Relationships: [];
      };
      "saved_video_associations": {
        Row: {
          "album_id": string;
          "connection_id": string;
          "duration_seconds": number | null;
          "expires_at": string;
          "owner_id": string;
          "processing": string;
          "provider_title": string;
          "provider_video_id": string;
          "refresh_after": string;
          "thumbnail_url": string | null;
          "verified_at": string;
          "video_id": string;
          "visibility": string;
        };
        ComputedFields: never;
        Insert: {
          "album_id": string;
          "connection_id": string;
          "duration_seconds"?: number | null;
          "expires_at": string;
          "owner_id": string;
          "processing": string;
          "provider_title": string;
          "provider_video_id": string;
          "refresh_after": string;
          "thumbnail_url"?: string | null;
          "verified_at": string;
          "video_id": string;
          "visibility": string;
        };
        Update: {
          "album_id"?: string;
          "connection_id"?: string;
          "duration_seconds"?: number | null;
          "expires_at"?: string;
          "owner_id"?: string;
          "processing"?: string;
          "provider_title"?: string;
          "provider_video_id"?: string;
          "refresh_after"?: string;
          "thumbnail_url"?: string | null;
          "verified_at"?: string;
          "video_id"?: string;
          "visibility"?: string;
        };
        Relationships: [
          {
            foreignKeyName: "saved_video_associations_video_id_album_id_owner_id_fkey";
            columns: ["video_id", "album_id", "owner_id"];
            isOneToOne: false;
            referencedRelation: "videos";
            referencedColumns: ["id", "album_id", "owner_id"];
          },
        ];
      };
      "spike_items": {
        Row: {
          "caption": string;
          "id": string;
          "owner_id": string;
          "share_token": string;
          "sharing_enabled": boolean;
          "video_id": string;
        };
        ComputedFields: never;
        Insert: {
          "caption": string;
          "id"?: string;
          "owner_id"?: string;
          "share_token"?: string;
          "sharing_enabled"?: boolean;
          "video_id": string;
        };
        Update: {
          "caption"?: string;
          "id"?: string;
          "owner_id"?: string;
          "share_token"?: string;
          "sharing_enabled"?: boolean;
          "video_id"?: string;
        };
        Relationships: [];
      };
      "upload_jobs": {
        Row: {
          "album_id": string;
          "anonymous_playback_verified_at": string | null;
          "channel_verified": boolean;
          "created_at": string;
          "effective_visibility": string | null;
          "id": string;
          "idempotency_key": string;
          "owner_id": string;
          "processing_status": string;
          "provider_video_id": string | null;
          "public_confirmed_at": string | null;
          "requested_visibility": string;
          "state": string;
          "upload_description": string;
          "upload_title": string;
          "verified_at": string | null;
          "verified_duration_seconds": number | null;
          "verified_size_bytes": number | null;
          "video_id": string;
          "workflow_id": string;
        };
        ComputedFields: never;
        Insert: {
          "album_id": string;
          "anonymous_playback_verified_at"?: string | null;
          "channel_verified"?: boolean;
          "created_at"?: string;
          "effective_visibility"?: string | null;
          "id"?: string;
          "idempotency_key": string;
          "owner_id": string;
          "processing_status"?: string;
          "provider_video_id"?: string | null;
          "public_confirmed_at"?: string | null;
          "requested_visibility"?: string;
          "state"?: string;
          "upload_description"?: string;
          "upload_title": string;
          "verified_at"?: string | null;
          "verified_duration_seconds"?: number | null;
          "verified_size_bytes"?: number | null;
          "video_id": string;
          "workflow_id": string;
        };
        Update: {
          "album_id"?: string;
          "anonymous_playback_verified_at"?: string | null;
          "channel_verified"?: boolean;
          "created_at"?: string;
          "effective_visibility"?: string | null;
          "id"?: string;
          "idempotency_key"?: string;
          "owner_id"?: string;
          "processing_status"?: string;
          "provider_video_id"?: string | null;
          "public_confirmed_at"?: string | null;
          "requested_visibility"?: string;
          "state"?: string;
          "upload_description"?: string;
          "upload_title"?: string;
          "verified_at"?: string | null;
          "verified_duration_seconds"?: number | null;
          "verified_size_bytes"?: number | null;
          "video_id"?: string;
          "workflow_id"?: string;
        };
        Relationships: [
          {
            foreignKeyName: "upload_jobs_video_id_album_id_owner_id_fkey";
            columns: ["video_id", "album_id", "owner_id"];
            isOneToOne: false;
            referencedRelation: "videos";
            referencedColumns: ["id", "album_id", "owner_id"];
          },
          {
            foreignKeyName: "upload_jobs_workflow_id_album_id_owner_id_fkey";
            columns: ["workflow_id", "album_id", "owner_id"];
            isOneToOne: false;
            referencedRelation: "upload_workflows";
            referencedColumns: ["id", "album_id", "owner_id"];
          },
        ];
      };
      "upload_workflows": {
        Row: {
          "album_id": string;
          "continuing_connection_id": string | null;
          "created_at": string;
          "expires_at": string;
          "id": string;
          "owner_id": string;
        };
        ComputedFields: never;
        Insert: {
          "album_id": string;
          "continuing_connection_id"?: string | null;
          "created_at"?: string;
          "expires_at"?: string;
          "id"?: string;
          "owner_id"?: string;
        };
        Update: {
          "album_id"?: string;
          "continuing_connection_id"?: string | null;
          "created_at"?: string;
          "expires_at"?: string;
          "id"?: string;
          "owner_id"?: string;
        };
        Relationships: [
          {
            foreignKeyName: "upload_workflows_album_id_owner_id_fkey";
            columns: ["album_id", "owner_id"];
            isOneToOne: false;
            referencedRelation: "albums";
            referencedColumns: ["id", "owner_id"];
          },
        ];
      };
      "videos": {
        Row: {
          "album_id": string;
          "association_state": string;
          "caption": string;
          "created_at": string;
          "id": string;
          "owner_id": string;
          "sort_order": number;
        };
        ComputedFields: never;
        Insert: {
          "album_id": string;
          "association_state"?: string;
          "caption"?: string;
          "created_at"?: string;
          "id"?: string;
          "owner_id"?: string;
          "sort_order"?: number;
        };
        Update: {
          "album_id"?: string;
          "association_state"?: string;
          "caption"?: string;
          "created_at"?: string;
          "id"?: string;
          "owner_id"?: string;
          "sort_order"?: number;
        };
        Relationships: [
          {
            foreignKeyName: "videos_album_id_owner_id_fkey";
            columns: ["album_id", "owner_id"];
            isOneToOne: false;
            referencedRelation: "albums";
            referencedColumns: ["id", "owner_id"];
          },
        ];
      };
      "youtube_connections": {
        Row: {
          "channel_id": string;
          "channel_title": string;
          "owner_id": string;
          "verified_at": string;
          "workflow_id": string;
        };
        ComputedFields: never;
        Insert: {
          "channel_id": string;
          "channel_title": string;
          "owner_id": string;
          "verified_at": string;
          "workflow_id": string;
        };
        Update: {
          "channel_id"?: string;
          "channel_title"?: string;
          "owner_id"?: string;
          "verified_at"?: string;
          "workflow_id"?: string;
        };
        Relationships: [
          {
            foreignKeyName: "youtube_connections_workflow_id_owner_id_fkey";
            columns: ["workflow_id", "owner_id"];
            isOneToOne: false;
            referencedRelation: "upload_workflows";
            referencedColumns: ["id", "owner_id"];
          },
        ];
      };
    };
    Views: {
      "qr_ready_uploads": {
        Row: {
          "effective_visibility": string | null;
          "id": string | null;
          "owner_id": string | null;
          "provider_video_id": string | null;
          "verified_at": string | null;
          "video_id": string | null;
          "workflow_id": string | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      "video_library": {
        Row: {
          "album_id": string | null;
          "album_sort_order": number | null;
          "album_title": string | null;
          "caption": string | null;
          "effective_visibility": string | null;
          "id": string | null;
          "job_id": string | null;
          "job_state": string | null;
          "owner_id": string | null;
          "processing_status": string | null;
          "provider_video_id": string | null;
          "qr_ready": boolean | null;
          "qr_visibility": string | null;
          "verified_at": string | null;
          "video_sort_order": number | null;
          "workflow_expires_at": string | null;
          "workflow_id": string | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
    };
    Functions: {
      "acknowledge_album_export": {
        Args: { "p_album": string; "p_snapshot": string };
        Returns: boolean;
      };
      "acknowledge_upload_download": {
        Args: { "p_batch": string; "p_kind": string; "p_owner": string; "p_workflow": string };
        Returns: boolean;
      };
      "begin_account_deletion": { Args: { "p_owner": string }; Returns: undefined };
      "begin_temporary_account_deletion": { Args: { "p_owner": string }; Returns: undefined };
      "cancel_upload_job": { Args: { "p_job": string; "p_owner": string }; Returns: boolean };
      "channel_library_context": {
        Args: { "p_owner": string; "p_workflow"?: string };
        Returns: {
          "channel_id": string;
          "channel_title": string;
          "credential_id": string;
          "expires_at": string;
          "key_id": string;
          "refresh_cipher": string;
          "workflow_id": string;
        }[];
      };
      "claim_upload_dispatch": {
        Args: { "p_job": string; "p_lease": string; "p_owner": string };
        Returns: string;
      };
      "claim_upload_playback": { Args: { "p_claim": string }; Returns: Json };
      "complete_upload_delivery": {
        Args: { "p_batch": string; "p_owner": string; "p_workflow": string };
        Returns: boolean;
      };
      "consume_upload_oauth": {
        Args: { "p_hash": string; "p_owner": string; "p_workflow": string };
        Returns: {
          "key_id": string;
          "verifier_cipher": string;
        }[];
      };
      "consume_youtube_workflow": {
        Args: { "p_hash": string; "p_owner": string };
        Returns: {
          "key_id": string;
          "verifier_cipher": string;
          "workflow_id": string;
        }[];
      };
      "create_upload_job": {
        Args: {
          "p_caption": string;
          "p_description": string;
          "p_hash": string;
          "p_key": string;
          "p_kids": boolean;
          "p_owner": string;
          "p_public": boolean;
          "p_size": number;
          "p_title": string;
          "p_visibility": string;
          "p_workflow": string;
        };
        Returns: string;
      };
      "current_app_session": { Args: Record<PropertyKey, never>; Returns: Json };
      "current_upload_destination": {
        Args: { "p_job": string; "p_owner": string; "p_video": string; "p_workflow": string };
        Returns: string;
      };
      "disconnect_temporary_youtube_workflows": { Args: { "p_owner": string }; Returns: undefined };
      "disconnect_youtube_workflows": { Args: { "p_owner": string }; Returns: undefined };
      "ensure_app_profile": { Args: Record<PropertyKey, never>; Returns: undefined };
      "finish_account_deletion": { Args: { "p_owner": string }; Returns: undefined };
      "finish_provider_revocation": { Args: { "p_id": string }; Returns: undefined };
      "finish_upload_playback": {
        Args: { "p_claim": string; "p_passed": boolean };
        Returns: boolean;
      };
      "finish_upload_workflow": {
        Args: { "p_owner": string; "p_workflow": string };
        Returns: boolean;
      };
      "note_account_deletion_attempt": { Args: { "p_owner": string }; Returns: undefined };
      "note_provider_revocation_attempt": { Args: { "p_id": string }; Returns: undefined };
      "pending_account_deletions": {
        Args: Record<PropertyKey, never>;
        Returns: unknown[];
        SetofOptions: {
          from: "*";
          to: "account_deletions";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      "pending_provider_revocations": {
        Args: { "p_owner"?: string };
        Returns: unknown[];
        SetofOptions: {
          from: "*";
          to: "provider_revocations";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      "pending_youtube_workflow": {
        Args: { "p_owner": string; "p_workflow": string };
        Returns: boolean;
      };
      "prepare_upload_downloads": {
        Args: { "p_owner": string; "p_workflow": string };
        Returns: Json;
      };
      "purge_expired_upload_data": { Args: { "p_before"?: string }; Returns: undefined };
      "record_upload_result": {
        Args: {
          "p_channel": boolean;
          "p_duration": number;
          "p_failure"?: string;
          "p_job": string;
          "p_owner": string;
          "p_processing": string;
          "p_size": number;
          "p_video": string;
          "p_visibility": string;
        };
        Returns: boolean;
      };
      "reject_upload_authorization": {
        Args: { "p_owner": string; "p_workflow": string };
        Returns: undefined;
      };
      "request_upload": {
        Args: {
          "p_confirm_public"?: boolean;
          "p_idempotency_key": string;
          "p_requested_visibility"?: string;
          "p_upload_description"?: string;
          "p_upload_title": string;
          "p_video_id": string;
          "p_workflow_id": string;
        };
        Returns: string;
      };
      "request_upload_playback": { Args: { "p_job": string; "p_owner": string }; Returns: boolean };
      "resolve_spike_share": {
        Args: { "token": string };
        Returns: {
          "video_id": string;
        }[];
      };
      "rotate_channel_library_credential": {
        Args: {
          "p_cipher": string;
          "p_key_id": string;
          "p_owner": string;
          "p_previous_cipher": string;
          "p_workflow": string;
        };
        Returns: boolean;
      };
      "save_album_entries": {
        Args: { "p_album": string; "p_entries": Json; "p_revision": number };
        Returns: number;
      };
      "save_upload_session": {
        Args: {
          "p_cipher": string;
          "p_job": string;
          "p_key_id": string;
          "p_lease": string;
          "p_owner": string;
        };
        Returns: boolean;
      };
      "save_youtube_workflow": {
        Args: {
          "p_channel": string;
          "p_cipher": string;
          "p_key_id": string;
          "p_owner": string;
          "p_title": string;
          "p_workflow": string;
        };
        Returns: undefined;
      };
      "start_youtube_workflow": {
        Args: {
          "p_album"?: string;
          "p_cipher": string;
          "p_hash": string;
          "p_key_id": string;
          "p_owner": string;
          "p_workflow": string;
        };
        Returns: string;
      };
      "studio_album": { Args: { "p_album": string; "p_owner": string }; Returns: Json };
      "studio_assign": {
        Args: {
          "p_album": string;
          "p_connection": string;
          "p_duration"?: number;
          "p_entry"?: string;
          "p_owner": string;
          "p_processing": string;
          "p_provider": string;
          "p_revision"?: number;
          "p_thumbnail"?: string;
          "p_title": string;
          "p_visibility": string;
        };
        Returns: string;
      };
      "studio_claim_maintenance": { Args: Record<PropertyKey, never>; Returns: Json };
      "studio_configure_maintenance": {
        Args: { "p_service_key": string; "p_url": string };
        Returns: undefined;
      };
      "studio_connection": { Args: { "p_id"?: string; "p_owner": string }; Returns: Json };
      "studio_consume_connection": { Args: { "p_hash": string; "p_owner": string }; Returns: Json };
      "studio_disconnect": { Args: { "p_id"?: string; "p_owner": string }; Returns: undefined };
      "studio_expire": { Args: Record<PropertyKey, never>; Returns: undefined };
      "studio_maintenance_entries": {
        Args: { "p_connection": string; "p_owner": string };
        Returns: Json;
      };
      "studio_note_maintenance": {
        Args: { "p_connection": string; "p_ok": boolean; "p_owner": string };
        Returns: undefined;
      };
      "studio_operations_status": { Args: Record<PropertyKey, never>; Returns: Json };
      "studio_pending_connection": {
        Args: { "p_id": string; "p_owner": string };
        Returns: boolean;
      };
      "studio_prepare_export": {
        Args: { "p_album": string; "p_owner": string; "p_revision": number; "p_since": string };
        Returns: Json;
      };
      "studio_prepare_upload": {
        Args: { "p_album": string; "p_connection": string; "p_owner": string };
        Returns: string;
      };
      "studio_queue_orphan_token": {
        Args: { "p_cipher": string; "p_id": string; "p_key_id": string; "p_owner": string };
        Returns: undefined;
      };
      "studio_refresh_connection": {
        Args: { "p_channel": string; "p_id": string; "p_owner": string; "p_title": string };
        Returns: boolean;
      };
      "studio_refresh_entry": {
        Args: {
          "p_connection": string;
          "p_duration"?: number;
          "p_entry": string;
          "p_missing"?: boolean;
          "p_owner": string;
          "p_processing": string;
          "p_provider": string;
          "p_thumbnail"?: string;
          "p_title": string;
          "p_visibility": string;
        };
        Returns: boolean;
      };
      "studio_rotate_connection": {
        Args: {
          "p_cipher": string;
          "p_id": string;
          "p_key_id": string;
          "p_owner": string;
          "p_previous_cipher": string;
        };
        Returns: boolean;
      };
      "studio_sanitize_restore": { Args: { "p_ledger": Json }; Returns: undefined };
      "studio_save_connection": {
        Args: {
          "p_channel": string;
          "p_cipher": string;
          "p_id": string;
          "p_key_id": string;
          "p_owner": string;
          "p_title": string;
        };
        Returns: boolean;
      };
      "studio_start_connection": {
        Args: {
          "p_cipher": string;
          "p_hash": string;
          "p_id": string;
          "p_key_id": string;
          "p_owner": string;
        };
        Returns: undefined;
      };
      "studio_unassign": {
        Args: { "p_album": string; "p_entry": string; "p_owner": string; "p_revision"?: number };
        Returns: boolean;
      };
      "upload_delivery_context": {
        Args: { "p_owner": string; "p_workflow": string };
        Returns: Json;
      };
      "upload_delivery_receipt": {
        Args: { "p_owner": string; "p_workflow": string };
        Returns: boolean;
      };
      "upload_job_context": { Args: { "p_job": string; "p_owner": string }; Returns: Json };
      "upload_job_receipt": { Args: { "p_job": string; "p_owner": string }; Returns: Json };
      "upload_poll_claim": { Args: { "p_job": string; "p_owner": string }; Returns: boolean };
      "upload_transfer_permit": {
        Args: { "p_acquire"?: boolean; "p_job": string; "p_lease": string; "p_owner": string };
        Returns: boolean;
      };
      "yt_probe_clear_job": { Args: { "p_owner": string }; Returns: undefined };
      "yt_probe_consume": {
        Args: { "p_hash": string; "p_owner": string };
        Returns: {
          "verifier": string;
        }[];
      };
      "yt_probe_credentials": {
        Args: { "p_owner": string };
        Returns: {
          "channel_id": string;
          "channel_title": string;
          "refresh_cipher": string;
        }[];
      };
      "yt_probe_forget": { Args: { "p_owner": string }; Returns: undefined };
      "yt_probe_job": {
        Args: { "p_owner": string };
        Returns: {
          "created_at": string;
          "file_sha256": string;
          "job_id": string;
          "session_cipher": string;
          "size_bytes": number;
        }[];
      };
      "yt_probe_reserve": {
        Args: { "p_hash": string; "p_job": string; "p_owner": string; "p_size": number };
        Returns: undefined;
      };
      "yt_probe_save": {
        Args: { "p_channel": string; "p_cipher": string; "p_owner": string; "p_title": string };
        Returns: undefined;
      };
      "yt_probe_session": {
        Args: { "p_cipher": string; "p_job": string; "p_owner": string };
        Returns: undefined;
      };
      "yt_probe_start": {
        Args: { "p_hash": string; "p_owner": string; "p_verifier": string };
        Returns: undefined;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  } ? keyof (
      & DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
      & DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"]
    )
    : never = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals } ? (
    & DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    & DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"]
  )[TableName] extends {
    Row: infer R;
  } ? R
  : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R;
    } ? R
    : never
  : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  } ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends
    {
      Insert: infer I;
    } ? I
  : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I;
    } ? I
    : never
  : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  } ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends
    {
      Update: infer U;
    } ? U
  : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U;
    } ? U
    : never
  : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  } ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  } ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][
    CompositeTypeName
  ]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never;

export const Constants = {
  "public": {
    Enums: {},
  },
} as const;
