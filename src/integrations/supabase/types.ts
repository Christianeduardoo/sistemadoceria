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
    PostgrestVersion: "14.17"
  }
  public: {
    Tables: {
      audit_logs: {
        Row: {
          action: string
          actor_email: string | null
          actor_user_id: string | null
          created_at: string
          id: string
          metadata: Json
          target_id: string | null
          target_type: string | null
        }
        Insert: {
          action: string
          actor_email?: string | null
          actor_user_id?: string | null
          created_at?: string
          id?: string
          metadata?: Json
          target_id?: string | null
          target_type?: string | null
        }
        Update: {
          action?: string
          actor_email?: string | null
          actor_user_id?: string | null
          created_at?: string
          id?: string
          metadata?: Json
          target_id?: string | null
          target_type?: string | null
        }
        Relationships: []
      }
      chat_messages: {
        Row: {
          created_at: string
          id: string
          parts: Json
          role: string
          thread_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          parts: Json
          role: string
          thread_id: string
        }
        Update: {
          created_at?: string
          id?: string
          parts?: Json
          role?: string
          thread_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_messages_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "chat_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_threads: {
        Row: {
          assigned_agent_id: string | null
          assigned_agent_name: string | null
          created_at: string
          customer_name: string | null
          customer_phone: string | null
          handoff_ended_at: string | null
          handoff_requested_at: string | null
          handoff_status: Database["public"]["Enums"]["handoff_status"]
          handoff_taken_at: string | null
          id: string
          last_message_at: string | null
          last_message_preview: string | null
          title: string
          updated_at: string
        }
        Insert: {
          assigned_agent_id?: string | null
          assigned_agent_name?: string | null
          created_at?: string
          customer_name?: string | null
          customer_phone?: string | null
          handoff_ended_at?: string | null
          handoff_requested_at?: string | null
          handoff_status?: Database["public"]["Enums"]["handoff_status"]
          handoff_taken_at?: string | null
          id?: string
          last_message_at?: string | null
          last_message_preview?: string | null
          title?: string
          updated_at?: string
        }
        Update: {
          assigned_agent_id?: string | null
          assigned_agent_name?: string | null
          created_at?: string
          customer_name?: string | null
          customer_phone?: string | null
          handoff_ended_at?: string | null
          handoff_requested_at?: string | null
          handoff_status?: Database["public"]["Enums"]["handoff_status"]
          handoff_taken_at?: string | null
          id?: string
          last_message_at?: string | null
          last_message_preview?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      customers: {
        Row: {
          address: string | null
          cep: string | null
          created_at: string
          id: string
          name: string | null
          phone: string
          preferences: string | null
          updated_at: string
        }
        Insert: {
          address?: string | null
          cep?: string | null
          created_at?: string
          id?: string
          name?: string | null
          phone: string
          preferences?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          cep?: string | null
          created_at?: string
          id?: string
          name?: string | null
          phone?: string
          preferences?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      handoff_events: {
        Row: {
          agent_id: string | null
          agent_name: string | null
          created_at: string
          event_type: string
          id: string
          payload: Json
          thread_id: string
        }
        Insert: {
          agent_id?: string | null
          agent_name?: string | null
          created_at?: string
          event_type: string
          id?: string
          payload?: Json
          thread_id: string
        }
        Update: {
          agent_id?: string | null
          agent_name?: string | null
          created_at?: string
          event_type?: string
          id?: string
          payload?: Json
          thread_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "handoff_events_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "chat_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          cake_weight_kg: number | null
          created_at: string
          customer_id: string | null
          customer_snapshot: Json
          decoration: string | null
          delivered_at: string | null
          delivered_by: string | null
          delivery_address: string | null
          delivery_fee: number
          deposit_amount: number
          deposit_paid: boolean
          filling: string | null
          handoff_requested: boolean
          id: string
          items: Json
          notes: string | null
          order_number: number
          payment_method: string | null
          pickup_date: string | null
          pickup_time: string | null
          status: Database["public"]["Enums"]["order_status"]
          subtotal: number
          total: number
          updated_at: string
        }
        Insert: {
          cake_weight_kg?: number | null
          created_at?: string
          customer_id?: string | null
          customer_snapshot: Json
          decoration?: string | null
          delivered_at?: string | null
          delivered_by?: string | null
          delivery_address?: string | null
          delivery_fee?: number
          deposit_amount?: number
          deposit_paid?: boolean
          filling?: string | null
          handoff_requested?: boolean
          id?: string
          items: Json
          notes?: string | null
          order_number?: number
          payment_method?: string | null
          pickup_date?: string | null
          pickup_time?: string | null
          status?: Database["public"]["Enums"]["order_status"]
          subtotal: number
          total: number
          updated_at?: string
        }
        Update: {
          cake_weight_kg?: number | null
          created_at?: string
          customer_id?: string | null
          customer_snapshot?: Json
          decoration?: string | null
          delivered_at?: string | null
          delivered_by?: string | null
          delivery_address?: string | null
          delivery_fee?: number
          deposit_amount?: number
          deposit_paid?: boolean
          filling?: string | null
          handoff_requested?: boolean
          id?: string
          items?: Json
          notes?: string | null
          order_number?: number
          payment_method?: string | null
          pickup_date?: string | null
          pickup_time?: string | null
          status?: Database["public"]["Enums"]["order_status"]
          subtotal?: number
          total?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "orders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      production_settings: {
        Row: {
          afternoon_limit: number
          afternoon_slots: string[]
          created_at: string
          id: string
          morning_limit: number
          morning_slots: string[]
          per_slot_limit: number
          sunday_cutoff_dow: number
          sunday_cutoff_time: string
          sunday_production_blocked: boolean
          updated_at: string
        }
        Insert: {
          afternoon_limit?: number
          afternoon_slots?: string[]
          created_at?: string
          id?: string
          morning_limit?: number
          morning_slots?: string[]
          per_slot_limit?: number
          sunday_cutoff_dow?: number
          sunday_cutoff_time?: string
          sunday_production_blocked?: boolean
          updated_at?: string
        }
        Update: {
          afternoon_limit?: number
          afternoon_slots?: string[]
          created_at?: string
          id?: string
          morning_limit?: number
          morning_slots?: string[]
          per_slot_limit?: number
          sunday_cutoff_dow?: number
          sunday_cutoff_time?: string
          sunday_production_blocked?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      products: {
        Row: {
          available: boolean
          category: string
          created_at: string
          description: string | null
          flavors: string[]
          id: string
          image_url: string | null
          name: string
          price: number
          sizes: string[]
          updated_at: string
          weight: string | null
        }
        Insert: {
          available?: boolean
          category: string
          created_at?: string
          description?: string | null
          flavors?: string[]
          id?: string
          image_url?: string | null
          name: string
          price: number
          sizes?: string[]
          updated_at?: string
          weight?: string | null
        }
        Update: {
          available?: boolean
          category?: string
          created_at?: string
          description?: string | null
          flavors?: string[]
          id?: string
          image_url?: string | null
          name?: string
          price?: number
          sizes?: string[]
          updated_at?: string
          weight?: string | null
        }
        Relationships: []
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
      purge_test_data: {
        Args: {
          _customer_ids: string[]
          _order_ids: string[]
          _thread_ids: string[]
        }
        Returns: Json
      }
    }
    Enums: {
      app_role: "admin" | "agent"
      handoff_status:
        | "bot"
        | "aguardando"
        | "em_atendimento"
        | "finalizado"
        | "retornado_bot"
      order_status:
        | "recebido"
        | "em_producao"
        | "em_finalizacao"
        | "saiu_para_entrega"
        | "entregue"
        | "cancelado"
        | "aguardando_sinal"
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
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
      app_role: ["admin", "agent"],
      handoff_status: [
        "bot",
        "aguardando",
        "em_atendimento",
        "finalizado",
        "retornado_bot",
      ],
      order_status: [
        "recebido",
        "em_producao",
        "em_finalizacao",
        "saiu_para_entrega",
        "entregue",
        "cancelado",
        "aguardando_sinal",
      ],
    },
  },
} as const
