export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      access_logs: {
        Row: {
          actor_email: string | null
          created_at: string
          event_type: string
          id: string
          ip_address: string | null
          metadata: Json | null
          target_user_id: string | null
          user_agent: string | null
          user_id: string | null
        }
        Insert: {
          actor_email?: string | null
          created_at?: string
          event_type: string
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          target_user_id?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          actor_email?: string | null
          created_at?: string
          event_type?: string
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          target_user_id?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      banks: {
        Row: {
          accepted_client_types: string[] | null
          accepted_products: string[] | null
          accepted_property_types: string[] | null
          active: boolean
          created_at: string
          id: string
          max_ltv: number | null
          max_value: number | null
          min_income: number | null
          min_value: number | null
          name: string
          notes: string | null
          observations: string | null
        }
        Insert: {
          accepted_client_types?: string[] | null
          accepted_products?: string[] | null
          accepted_property_types?: string[] | null
          active?: boolean
          created_at?: string
          id?: string
          max_ltv?: number | null
          max_value?: number | null
          min_income?: number | null
          min_value?: number | null
          name: string
          notes?: string | null
          observations?: string | null
        }
        Update: {
          accepted_client_types?: string[] | null
          accepted_products?: string[] | null
          accepted_property_types?: string[] | null
          active?: boolean
          created_at?: string
          id?: string
          max_ltv?: number | null
          max_value?: number | null
          min_income?: number | null
          min_value?: number | null
          name?: string
          notes?: string | null
          observations?: string | null
        }
        Relationships: []
      }
      broker_members: {
        Row: {
          broker_id: string
          created_at: string
          id: string
          invited_by: string
          member_user_id: string
          status: string
        }
        Insert: {
          broker_id: string
          created_at?: string
          id?: string
          invited_by: string
          member_user_id: string
          status?: string
        }
        Update: {
          broker_id?: string
          created_at?: string
          id?: string
          invited_by?: string
          member_user_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "broker_members_broker_id_fkey"
            columns: ["broker_id"]
            isOneToOne: false
            referencedRelation: "brokers"
            referencedColumns: ["id"]
          },
        ]
      }
      brokers: {
        Row: {
          city: string | null
          commission_percent: number
          created_at: string
          email: string
          full_name: string
          id: string
          phone: string | null
          status: Database["public"]["Enums"]["broker_status"]
          updated_at: string
          user_id: string | null
        }
        Insert: {
          city?: string | null
          commission_percent?: number
          created_at?: string
          email: string
          full_name: string
          id?: string
          phone?: string | null
          status?: Database["public"]["Enums"]["broker_status"]
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          city?: string | null
          commission_percent?: number
          created_at?: string
          email?: string
          full_name?: string
          id?: string
          phone?: string | null
          status?: Database["public"]["Enums"]["broker_status"]
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      commissions: {
        Row: {
          amount: number
          broker_id: string
          created_at: string
          id: string
          lead_id: string
          operation_value: number
          paid_at: string | null
          percent: number
          status: Database["public"]["Enums"]["commission_status"]
        }
        Insert: {
          amount: number
          broker_id: string
          created_at?: string
          id?: string
          lead_id: string
          operation_value: number
          paid_at?: string | null
          percent: number
          status?: Database["public"]["Enums"]["commission_status"]
        }
        Update: {
          amount?: number
          broker_id?: string
          created_at?: string
          id?: string
          lead_id?: string
          operation_value?: number
          paid_at?: string | null
          percent?: number
          status?: Database["public"]["Enums"]["commission_status"]
        }
        Relationships: [
          {
            foreignKeyName: "commissions_broker_id_fkey"
            columns: ["broker_id"]
            isOneToOne: false
            referencedRelation: "brokers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commissions_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_logs: {
        Row: {
          channel: string
          created_at: string
          created_by: string | null
          direction: string
          id: string
          lead_id: string
          next_contact_at: string | null
          summary: string
        }
        Insert: {
          channel: string
          created_at?: string
          created_by?: string | null
          direction?: string
          id?: string
          lead_id: string
          next_contact_at?: string | null
          summary: string
        }
        Update: {
          channel?: string
          created_at?: string
          created_by?: string | null
          direction?: string
          id?: string
          lead_id?: string
          next_contact_at?: string | null
          summary?: string
        }
        Relationships: [
          {
            foreignKeyName: "contact_logs_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      data_deletion_requests: {
        Row: {
          id: string
          reason: string | null
          requested_at: string
          review_notes: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          user_email: string | null
          user_id: string
        }
        Insert: {
          id?: string
          reason?: string | null
          requested_at?: string
          review_notes?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          user_email?: string | null
          user_id: string
        }
        Update: {
          id?: string
          reason?: string | null
          requested_at?: string
          review_notes?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          user_email?: string | null
          user_id?: string
        }
        Relationships: []
      }
      document_requirements: {
        Row: {
          active: boolean
          client_type: string | null
          created_at: string
          description: string | null
          doc_name: string
          id: string
          marital_status: string | null
          operation_type: string | null
          property_status: string | null
          required: boolean
        }
        Insert: {
          active?: boolean
          client_type?: string | null
          created_at?: string
          description?: string | null
          doc_name: string
          id?: string
          marital_status?: string | null
          operation_type?: string | null
          property_status?: string | null
          required?: boolean
        }
        Update: {
          active?: boolean
          client_type?: string | null
          created_at?: string
          description?: string | null
          doc_name?: string
          id?: string
          marital_status?: string | null
          operation_type?: string | null
          property_status?: string | null
          required?: boolean
        }
        Relationships: []
      }
      document_versions: {
        Row: {
          created_at: string
          doc_name: string
          file_path: string
          id: string
          is_current: boolean
          lead_id: string
          mime_type: string | null
          original_filename: string
          size_bytes: number | null
          uploaded_by: string | null
          version: number
        }
        Insert: {
          created_at?: string
          doc_name: string
          file_path: string
          id?: string
          is_current?: boolean
          lead_id: string
          mime_type?: string | null
          original_filename: string
          size_bytes?: number | null
          uploaded_by?: string | null
          version?: number
        }
        Update: {
          created_at?: string
          doc_name?: string
          file_path?: string
          id?: string
          is_current?: boolean
          lead_id?: string
          mime_type?: string | null
          original_filename?: string
          size_bytes?: number | null
          uploaded_by?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "doc_versions_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      documents: {
        Row: {
          created_at: string
          doc_name: string
          doc_status: Database["public"]["Enums"]["doc_status"]
          file_url: string | null
          id: string
          lead_id: string
          notes: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          doc_name: string
          doc_status?: Database["public"]["Enums"]["doc_status"]
          file_url?: string | null
          id?: string
          lead_id: string
          notes?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          doc_name?: string
          doc_status?: Database["public"]["Enums"]["doc_status"]
          file_url?: string | null
          id?: string
          lead_id?: string
          notes?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "documents_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      leads: {
        Row: {
          approved_at: string | null
          bank_id: string | null
          broker_id: string | null
          city: string | null
          client_name: string
          client_type: Database["public"]["Enums"]["client_type"]
          commercial_defense: string | null
          commercial_defense_generated_at: string | null
          contract_at: string | null
          created_at: string
          credit_purpose: string | null
          desired_credit: number | null
          docs_completion_percent: number | null
          email: string | null
          id: string
          internal_notes: string | null
          internal_score: number | null
          last_stage_change_at: string | null
          loss_reason_id: string | null
          ltv: number | null
          marital_status: string | null
          max_releasable: number | null
          monthly_income: number | null
          occupation: string | null
          operation_data: Json;
          operation_type: string | null
          origin: string | null
          paid_at: string | null
          phone: string | null
          pre_analysis_status: string | null
          product_id: string | null
          professional_situation: string | null
          public_has_property: string | null;
          property_cep: string | null
          property_city: string | null
          property_complement: string | null
          property_neighborhood: string | null
          property_number: string | null
          property_paid_off: boolean | null
          property_remaining_balance: number | null
          property_state: string | null
          property_street: string | null
          property_type: string | null
          property_value: number | null
          rejection_reason: string | null
          spouse_email: string | null
          spouse_name: string | null
          spouse_phone: string | null
          spouse_tax_id: string | null
          status: Database["public"]["Enums"]["lead_status"]
          tax_id: string | null
          updated_at: string
        }
        Insert: {
          approved_at?: string | null
          bank_id?: string | null
          broker_id?: string | null
          city?: string | null
          client_name: string
          client_type?: Database["public"]["Enums"]["client_type"]
          commercial_defense?: string | null
          commercial_defense_generated_at?: string | null
          contract_at?: string | null
          created_at?: string
          credit_purpose?: string | null
          desired_credit?: number | null
          docs_completion_percent?: number | null
          email?: string | null
          id?: string
          internal_notes?: string | null
          internal_score?: number | null
          last_stage_change_at?: string | null
          loss_reason_id?: string | null
          ltv?: number | null
          marital_status?: string | null
          max_releasable?: number | null
          monthly_income?: number | null
          occupation?: string | null
          operation_data?: Json;
          operation_type?: string | null
          origin?: string | null
          paid_at?: string | null
          phone?: string | null
          pre_analysis_status?: string | null
          product_id?: string | null
          professional_situation?: string | null
          property_cep?: string | null
          property_city?: string | null
          property_complement?: string | null
          property_neighborhood?: string | null
          property_number?: string | null
          property_paid_off?: boolean | null
          property_remaining_balance?: number | null
          property_state?: string | null
          property_street?: string | null
          property_type?: string | null
          property_value?: number | null
          rejection_reason?: string | null
          spouse_email?: string | null
          spouse_name?: string | null
          spouse_phone?: string | null
          spouse_tax_id?: string | null
          status?: Database["public"]["Enums"]["lead_status"]
          tax_id?: string | null
          updated_at?: string
        }
        Update: {
          approved_at?: string | null
          bank_id?: string | null
          broker_id?: string | null
          city?: string | null
          client_name?: string
          client_type?: Database["public"]["Enums"]["client_type"]
          commercial_defense?: string | null
          commercial_defense_generated_at?: string | null
          contract_at?: string | null
          created_at?: string
          credit_purpose?: string | null
          desired_credit?: number | null
          docs_completion_percent?: number | null
          email?: string | null
          id?: string
          internal_notes?: string | null
          internal_score?: number | null
          last_stage_change_at?: string | null
          loss_reason_id?: string | null
          ltv?: number | null
          marital_status?: string | null
          max_releasable?: number | null
          monthly_income?: number | null
          occupation?: string | null
          operation_data?: Json;
          operation_type?: string | null
          origin?: string | null
          paid_at?: string | null
          phone?: string | null
          pre_analysis_status?: string | null
          product_id?: string | null
          professional_situation?: string | null
          property_cep?: string | null
          property_city?: string | null
          property_complement?: string | null
          property_neighborhood?: string | null
          property_number?: string | null
          property_paid_off?: boolean | null
          property_remaining_balance?: number | null
          property_state?: string | null
          property_street?: string | null
          property_type?: string | null
          property_value?: number | null
          rejection_reason?: string | null
          spouse_email?: string | null
          spouse_name?: string | null
          spouse_phone?: string | null
          spouse_tax_id?: string | null
          status?: Database["public"]["Enums"]["lead_status"]
          tax_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "leads_bank_id_fkey"
            columns: ["bank_id"]
            isOneToOne: false
            referencedRelation: "banks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_broker_id_fkey"
            columns: ["broker_id"]
            isOneToOne: false
            referencedRelation: "brokers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_loss_reason_id_fkey"
            columns: ["loss_reason_id"]
            isOneToOne: false
            referencedRelation: "loss_reasons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      loss_reasons: {
        Row: {
          active: boolean
          category: string
          created_at: string
          id: string
          label: string
        }
        Insert: {
          active?: boolean
          category?: string
          created_at?: string
          id?: string
          label: string
        }
        Update: {
          active?: boolean
          category?: string
          created_at?: string
          id?: string
          label?: string
        }
        Relationships: []
      }
      message_templates: {
        Row: {
          body: string
          category: string | null
          channel: string
          created_at: string
          id: string
          title: string
        }
        Insert: {
          body: string
          category?: string | null
          channel?: string
          created_at?: string
          id?: string
          title: string
        }
        Update: {
          body?: string
          category?: string | null
          channel?: string
          created_at?: string
          id?: string
          title?: string
        }
        Relationships: []
      }
      notification_preferences: {
        Row: {
          document_reviewed: boolean
          lead_stage_changed: boolean
          sla_breached: boolean
          task_assigned: boolean
          updated_at: string
          user_id: string
        }
        Insert: {
          document_reviewed?: boolean
          lead_stage_changed?: boolean
          sla_breached?: boolean
          task_assigned?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          document_reviewed?: boolean
          lead_stage_changed?: boolean
          sla_breached?: boolean
          task_assigned?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          body: string | null
          created_at: string
          id: string
          lead_id: string | null
          link: string | null
          metadata: Json | null
          read_at: string | null
          title: string
          type: string
          user_id: string
        }
        Insert: {
          body?: string | null
          created_at?: string
          id?: string
          lead_id?: string | null
          link?: string | null
          metadata?: Json | null
          read_at?: string | null
          title: string
          type: string
          user_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          id?: string
          lead_id?: string | null
          link?: string | null
          metadata?: Json | null
          read_at?: string | null
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      products: {
        Row: {
          active: boolean
          created_at: string
          description: string | null
          id: string
          name: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          description?: string | null
          id?: string
          name: string
        }
        Update: {
          active?: boolean
          created_at?: string
          description?: string | null
          id?: string
          name?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          approval_status: string
          approved_at: string | null
          approved_by: string | null
          avatar_url: string | null
          city: string | null
          created_at: string
          full_name: string
          id: string
          phone: string | null
          updated_at: string
        }
        Insert: {
          approval_status?: string
          approved_at?: string | null
          approved_by?: string | null
          avatar_url?: string | null
          city?: string | null
          created_at?: string
          full_name?: string
          id: string
          phone?: string | null
          updated_at?: string
        }
        Update: {
          approval_status?: string
          approved_at?: string | null
          approved_by?: string | null
          avatar_url?: string | null
          city?: string | null
          created_at?: string
          full_name?: string
          id?: string
          phone?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      proposal_history: {
        Row: {
          action: string
          created_at: string
          details: Json | null
          id: string
          lead_id: string
          user_id: string | null
        }
        Insert: {
          action: string
          created_at?: string
          details?: Json | null
          id?: string
          lead_id: string
          user_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          details?: Json | null
          id?: string
          lead_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "proposal_history_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      stage_sla: {
        Row: {
          created_at: string
          id: string
          max_days: number
          stage: string
          warning_days: number
        }
        Insert: {
          created_at?: string
          id?: string
          max_days: number
          stage: string
          warning_days: number
        }
        Update: {
          created_at?: string
          id?: string
          max_days?: number
          stage?: string
          warning_days?: number
        }
        Relationships: []
      }
      support_materials: {
        Row: {
          active: boolean
          body: string | null
          created_at: string
          created_by: string | null
          description: string | null
          external_url: string | null
          file_name: string | null
          file_path: string | null
          id: string
          kind: string
          mime_type: string | null
          size_bytes: number | null
          sort_order: number
          title: string
          topic_id: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          body?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          external_url?: string | null
          file_name?: string | null
          file_path?: string | null
          id?: string
          kind?: string
          mime_type?: string | null
          size_bytes?: number | null
          sort_order?: number
          title: string
          topic_id: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          body?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          external_url?: string | null
          file_name?: string | null
          file_path?: string | null
          id?: string
          kind?: string
          mime_type?: string | null
          size_bytes?: number | null
          sort_order?: number
          title?: string
          topic_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_materials_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "support_topics"
            referencedColumns: ["id"]
          },
        ]
      }
      support_topics: {
        Row: {
          active: boolean
          created_at: string
          created_by: string | null
          description: string | null
          icon: string | null
          id: string
          name: string
          slug: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          description?: string | null
          icon?: string | null
          id?: string
          name: string
          slug: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          description?: string | null
          icon?: string | null
          id?: string
          name?: string
          slug?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      tasks: {
        Row: {
          assigned_to: string | null
          completed_at: string | null
          created_at: string
          created_by: string | null
          description: string | null
          due_at: string | null
          id: string
          lead_id: string | null
          priority: string
          status: string
          title: string
          updated_at: string
        }
        Insert: {
          assigned_to?: string | null
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_at?: string | null
          id?: string
          lead_id?: string | null
          priority?: string
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          assigned_to?: string | null
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_at?: string | null
          id?: string
          lead_id?: string | null
          priority?: string
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      record_lead_contact: {
        Args: {
          p_intent: string
          p_lead: string
          p_channel: string
          p_direction: string
          p_summary: string
          p_next_contact?: string
        }
        Returns: string
      }
      search_operational_leads: {
        Args: {
          p_term?: string
          p_status?: string
          p_product?: string
          p_client_type?: string
          p_asset?: string
          p_sort?: string
          p_page?: number
        }
        Returns: Json
      }
      can_operate_commercial_leads: { Args: never; Returns: boolean };
      list_commercial_leads: {
        Args: {
          _query?: string;
          _origin?: string;
          _kind?: string;
          _status?: string;
          _before?: string;
          _before_id?: string;
        };
        Returns: Json;
      };
      commercial_lead_detail: { Args: { _id: string }; Returns: Json };
      update_commercial_lead: {
        Args: { _id: string; _status: string; _claim?: boolean };
        Returns: undefined;
      };
      admin_can_manage_users: { Args: never; Returns: boolean }
      is_operational_user: { Args: never; Returns: boolean }
      list_lead_assignment_brokers: { Args: never; Returns: { id: string; full_name: string; is_owned: boolean }[] }
      register_lead_document_version: {
        Args: { _lead_id: string; _doc_name: string; _file_path: string; _original_filename: string; _size_bytes: number; _mime_type?: string }
        Returns: string
      }
      admin_approve_deletion: {
        Args: { _notes?: string; _request_id: string }
        Returns: undefined
      }
      admin_approve_user: {
        Args: { _target_user_id: string }
        Returns: undefined
      }
      admin_reject_deletion: {
        Args: { _notes?: string; _request_id: string }
        Returns: undefined
      }
      admin_reject_user: {
        Args: { _target_user_id: string }
        Returns: undefined
      }
      can_access_lead_file: {
        Args: { _lead_id: string; _user_id: string }
        Returns: boolean
      }
      check_sla_breaches: { Args: never; Returns: number }
      create_notification: {
        Args: {
          _body: string
          _lead_id: string
          _link: string
          _metadata: Json
          _title: string
          _type: string
          _user_id: string
        }
        Returns: undefined
      }
      get_lead_recipients: { Args: { _lead_id: string }; Returns: string[] }
      get_member_broker_ids: { Args: { _user_id: string }; Returns: string[] }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_admin_or_manager: { Args: { _user_id: string }; Returns: boolean }
      is_broker_owner: {
        Args: { _broker_id: string; _user_id: string }
        Returns: boolean
      }
      is_user_approved: { Args: { _user_id: string }; Returns: boolean }
      log_access_event: {
        Args: {
          _event_type: string
          _ip?: string
          _metadata?: Json
          _ua?: string
        }
        Returns: undefined
      }
      request_account_deletion: { Args: { _reason?: string }; Returns: string }
    }
    Enums: {
      app_role: "admin" | "gerente" | "corretor"
      broker_status: "ativo" | "inativo"
      client_type: "PF" | "PJ"
      commission_status: "pendente" | "liberada" | "paga"
      doc_status: "pendente" | "recebido" | "invalido" | "aprovado"
      lead_status:
        | "novo_lead"
        | "em_contato"
        | "documentacao_pendente"
        | "documentacao_recebida"
        | "em_analise_interna"
        | "defesa_enviada_banco"
        | "aprovado"
        | "reprovado"
        | "contrato_emitido"
        | "pago"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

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
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "gerente", "corretor"],
      broker_status: ["ativo", "inativo"],
      client_type: ["PF", "PJ"],
      commission_status: ["pendente", "liberada", "paga"],
      doc_status: ["pendente", "recebido", "invalido", "aprovado"],
      lead_status: [
        "novo_lead",
        "em_contato",
        "documentacao_pendente",
        "documentacao_recebida",
        "em_analise_interna",
        "defesa_enviada_banco",
        "aprovado",
        "reprovado",
        "contrato_emitido",
        "pago",
      ],
    },
  },
} as const
