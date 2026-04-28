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
      banks: {
        Row: {
          active: boolean
          created_at: string
          id: string
          name: string
          notes: string | null
        }
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          name: string
          notes?: string | null
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          name?: string
          notes?: string | null
        }
        Relationships: []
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
        Relationships: []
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
          contract_at: string | null
          created_at: string
          desired_credit: number | null
          email: string | null
          id: string
          internal_notes: string | null
          monthly_income: number | null
          origin: string | null
          paid_at: string | null
          phone: string | null
          product_id: string | null
          property_type: string | null
          property_value: number | null
          rejection_reason: string | null
          status: Database["public"]["Enums"]["lead_status"]
          updated_at: string
        }
        Insert: {
          approved_at?: string | null
          bank_id?: string | null
          broker_id?: string | null
          city?: string | null
          client_name: string
          client_type?: Database["public"]["Enums"]["client_type"]
          contract_at?: string | null
          created_at?: string
          desired_credit?: number | null
          email?: string | null
          id?: string
          internal_notes?: string | null
          monthly_income?: number | null
          origin?: string | null
          paid_at?: string | null
          phone?: string | null
          product_id?: string | null
          property_type?: string | null
          property_value?: number | null
          rejection_reason?: string | null
          status?: Database["public"]["Enums"]["lead_status"]
          updated_at?: string
        }
        Update: {
          approved_at?: string | null
          bank_id?: string | null
          broker_id?: string | null
          city?: string | null
          client_name?: string
          client_type?: Database["public"]["Enums"]["client_type"]
          contract_at?: string | null
          created_at?: string
          desired_credit?: number | null
          email?: string | null
          id?: string
          internal_notes?: string | null
          monthly_income?: number | null
          origin?: string | null
          paid_at?: string | null
          phone?: string | null
          product_id?: string | null
          property_type?: string | null
          property_value?: number | null
          rejection_reason?: string | null
          status?: Database["public"]["Enums"]["lead_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "leads_broker_id_fkey"
            columns: ["broker_id"]
            isOneToOne: false
            referencedRelation: "brokers"
            referencedColumns: ["id"]
          },
        ]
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
          avatar_url: string | null
          city: string | null
          created_at: string
          full_name: string
          id: string
          phone: string | null
          updated_at: string
        }
        Insert: {
          avatar_url?: string | null
          city?: string | null
          created_at?: string
          full_name?: string
          id: string
          phone?: string | null
          updated_at?: string
        }
        Update: {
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
      can_access_lead_file: {
        Args: { _lead_id: string; _user_id: string }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_admin_or_manager: { Args: { _user_id: string }; Returns: boolean }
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
