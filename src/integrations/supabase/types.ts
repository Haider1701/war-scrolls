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
      ability_scores: {
        Row: {
          character_id: string
          charisma: number | null
          constitution: number | null
          dexterity: number | null
          id: string
          intelligence: number | null
          strength: number | null
          wisdom: number | null
        }
        ComputedFields: never
        Insert: {
          character_id: string
          charisma?: number | null
          constitution?: number | null
          dexterity?: number | null
          id?: string
          intelligence?: number | null
          strength?: number | null
          wisdom?: number | null
        }
        Update: {
          character_id?: string
          charisma?: number | null
          constitution?: number | null
          dexterity?: number | null
          id?: string
          intelligence?: number | null
          strength?: number | null
          wisdom?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "ability_scores_character_id_fkey"
            columns: ["character_id"]
            isOneToOne: true
            referencedRelation: "characters"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_backstory_usage: {
        Row: {
          updated_at: string
          used: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          updated_at?: string
          used?: number
          user_id: string
        }
        Update: {
          updated_at?: string
          used?: number
          user_id?: string
        }
        Relationships: []
      }
      ai_usage: {
        Row: {
          count: number
          day: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          count?: number
          day?: string
          user_id: string
        }
        Update: {
          count?: number
          day?: string
          user_id?: string
        }
        Relationships: []
      }
      attacks: {
        Row: {
          attack_bonus: string | null
          character_id: string
          damage_dice: string | null
          damage_type: string | null
          id: string
          weapon_name: string | null
        }
        ComputedFields: never
        Insert: {
          attack_bonus?: string | null
          character_id: string
          damage_dice?: string | null
          damage_type?: string | null
          id?: string
          weapon_name?: string | null
        }
        Update: {
          attack_bonus?: string | null
          character_id?: string
          damage_dice?: string | null
          damage_type?: string | null
          id?: string
          weapon_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "attacks_character_id_fkey"
            columns: ["character_id"]
            isOneToOne: false
            referencedRelation: "characters"
            referencedColumns: ["id"]
          },
        ]
      }
      auth_email_codes: {
        Row: {
          attempts: number
          code_hash: string
          consumed_at: string | null
          created_at: string
          email: string
          expires_at: string
          id: string
          ip: string | null
          purpose: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          code_hash: string
          consumed_at?: string | null
          created_at?: string
          email: string
          expires_at: string
          id?: string
          ip?: string | null
          purpose: string
        }
        Update: {
          attempts?: number
          code_hash?: string
          consumed_at?: string | null
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          ip?: string | null
          purpose?: string
        }
        Relationships: []
      }
      campaign_dm_notes: {
        Row: {
          campaign_id: string
          notes: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          notes?: string
          updated_at?: string
        }
        Update: {
          campaign_id?: string
          notes?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_dm_notes_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: true
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_journal_entries: {
        Row: {
          author_user_id: string
          campaign_id: string
          content: string
          created_at: string
          entry_type: string
          id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          author_user_id: string
          campaign_id: string
          content: string
          created_at?: string
          entry_type?: string
          id?: string
          status?: string
        }
        Update: {
          author_user_id?: string
          campaign_id?: string
          content?: string
          created_at?: string
          entry_type?: string
          id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_journal_entries_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_maps: {
        Row: {
          campaign_id: string
          created_at: string
          height_px: number
          id: string
          image_url: string
          is_active: boolean
          name: string
          storage_path: string | null
          updated_at: string
          width_px: number
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          created_at?: string
          height_px?: number
          id?: string
          image_url: string
          is_active?: boolean
          name?: string
          storage_path?: string | null
          updated_at?: string
          width_px?: number
        }
        Update: {
          campaign_id?: string
          created_at?: string
          height_px?: number
          id?: string
          image_url?: string
          is_active?: boolean
          name?: string
          storage_path?: string | null
          updated_at?: string
          width_px?: number
        }
        Relationships: [
          {
            foreignKeyName: "campaign_maps_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_members: {
        Row: {
          campaign_id: string
          character_id: string | null
          id: string
          joined_at: string
          player_user_id: string
          share_sheet_with_dm: boolean
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          character_id?: string | null
          id?: string
          joined_at?: string
          player_user_id: string
          share_sheet_with_dm?: boolean
        }
        Update: {
          campaign_id?: string
          character_id?: string | null
          id?: string
          joined_at?: string
          player_user_id?: string
          share_sheet_with_dm?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "campaign_members_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_members_character_id_fkey"
            columns: ["character_id"]
            isOneToOne: false
            referencedRelation: "characters"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_party_pings: {
        Row: {
          campaign_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          updated_at?: string
        }
        Update: {
          campaign_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_party_pings_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: true
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_prep_items: {
        Row: {
          campaign_id: string
          created_at: string
          done: boolean
          id: string
          position: number
          text: string
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          created_at?: string
          done?: boolean
          id?: string
          position?: number
          text: string
        }
        Update: {
          campaign_id?: string
          created_at?: string
          done?: boolean
          id?: string
          position?: number
          text?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_prep_items_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_random_tables: {
        Row: {
          campaign_id: string
          created_at: string
          entries: string[]
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          created_at?: string
          entries?: string[]
          id?: string
          name: string
        }
        Update: {
          campaign_id?: string
          created_at?: string
          entries?: string[]
          id?: string
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_random_tables_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_whispers: {
        Row: {
          body: string
          campaign_id: string
          created_at: string
          id: string
          read_at: string | null
          recipient_id: string
          sender_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          campaign_id: string
          created_at?: string
          id?: string
          read_at?: string | null
          recipient_id: string
          sender_id?: string
        }
        Update: {
          body?: string
          campaign_id?: string
          created_at?: string
          id?: string
          read_at?: string | null
          recipient_id?: string
          sender_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_whispers_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      campaigns: {
        Row: {
          created_at: string
          description: string | null
          dm_user_id: string
          id: string
          join_code: string
          name: string
          show_party_hp: boolean
          updated_at: string
          world_calendar: Json | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          dm_user_id: string
          id?: string
          join_code: string
          name: string
          show_party_hp?: boolean
          updated_at?: string
          world_calendar?: Json | null
        }
        Update: {
          created_at?: string
          description?: string | null
          dm_user_id?: string
          id?: string
          join_code?: string
          name?: string
          show_party_hp?: boolean
          updated_at?: string
          world_calendar?: Json | null
        }
        Relationships: []
      }
      character_events: {
        Row: {
          character_id: string
          created_at: string
          description: string
          event_date: string | null
          event_type: string
          id: string
          level_at: number | null
          linked_npc_id: string | null
          linked_session_id: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          character_id: string
          created_at?: string
          description?: string
          event_date?: string | null
          event_type: string
          id?: string
          level_at?: number | null
          linked_npc_id?: string | null
          linked_session_id?: string | null
          title?: string
        }
        Update: {
          character_id?: string
          created_at?: string
          description?: string
          event_date?: string | null
          event_type?: string
          id?: string
          level_at?: number | null
          linked_npc_id?: string | null
          linked_session_id?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "character_events_character_id_fkey"
            columns: ["character_id"]
            isOneToOne: false
            referencedRelation: "characters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "character_events_linked_npc_id_fkey"
            columns: ["linked_npc_id"]
            isOneToOne: false
            referencedRelation: "npcs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "character_events_linked_session_id_fkey"
            columns: ["linked_session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      character_images: {
        Row: {
          character_id: string
          created_at: string
          id: string
          image_url: string
          is_primary: boolean
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          character_id: string
          created_at?: string
          id?: string
          image_url: string
          is_primary?: boolean
          sort_order?: number
        }
        Update: {
          character_id?: string
          created_at?: string
          id?: string
          image_url?: string
          is_primary?: boolean
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "character_images_character_id_fkey"
            columns: ["character_id"]
            isOneToOne: false
            referencedRelation: "characters"
            referencedColumns: ["id"]
          },
        ]
      }
      characters: {
        Row: {
          affliction_note: string | null
          ai_generated: boolean
          alignment: string | null
          armor_class: number | null
          armor_notes: string
          armor_prof: string | null
          background: string | null
          backpack: string
          backstory: string | null
          campaign_name: string
          character_quote: string
          character_type: string
          class_level: string | null
          class_level_2: string | null
          class_resources: NonNullable<Json>
          combat_notes: string
          concentration_spell: string | null
          consumables: string
          created_at: string
          custom_theme: Json | null
          death_save_failures: number
          death_save_successes: number
          feats: string
          features: Json | null
          goals: string
          hit_dice: string
          hit_dice_used: number
          hp_current: number | null
          hp_max: number | null
          id: string
          image_url: string | null
          important_notes: string
          in_game_age: string | null
          initiative: number
          is_at_zero_hp: boolean | null
          languages: string | null
          level_up_approved_by_dm: boolean
          magic_items: string
          name: string
          npc_actions: string | null
          npc_quotes: string | null
          passive_perception: number | null
          pending_level_up: boolean
          player_name: string
          proficiency_bonus: number | null
          race: string | null
          racial_traits: string
          speed: number | null
          status_conditions: string[]
          subtitle: string | null
          temp_hp: number
          theme: string | null
          tools_prof: string | null
          user_id: string
          weapons_prof: string | null
        }
        ComputedFields: never
        Insert: {
          affliction_note?: string | null
          ai_generated?: boolean
          alignment?: string | null
          armor_class?: number | null
          armor_notes?: string
          armor_prof?: string | null
          background?: string | null
          backpack?: string
          backstory?: string | null
          campaign_name?: string
          character_quote?: string
          character_type?: string
          class_level?: string | null
          class_level_2?: string | null
          class_resources?: NonNullable<Json>
          combat_notes?: string
          concentration_spell?: string | null
          consumables?: string
          created_at?: string
          custom_theme?: Json | null
          death_save_failures?: number
          death_save_successes?: number
          feats?: string
          features?: Json | null
          goals?: string
          hit_dice?: string
          hit_dice_used?: number
          hp_current?: number | null
          hp_max?: number | null
          id?: string
          image_url?: string | null
          important_notes?: string
          in_game_age?: string | null
          initiative?: number
          is_at_zero_hp?: never
          languages?: string | null
          level_up_approved_by_dm?: boolean
          magic_items?: string
          name?: string
          npc_actions?: string | null
          npc_quotes?: string | null
          passive_perception?: number | null
          pending_level_up?: boolean
          player_name?: string
          proficiency_bonus?: number | null
          race?: string | null
          racial_traits?: string
          speed?: number | null
          status_conditions?: string[]
          subtitle?: string | null
          temp_hp?: number
          theme?: string | null
          tools_prof?: string | null
          user_id: string
          weapons_prof?: string | null
        }
        Update: {
          affliction_note?: string | null
          ai_generated?: boolean
          alignment?: string | null
          armor_class?: number | null
          armor_notes?: string
          armor_prof?: string | null
          background?: string | null
          backpack?: string
          backstory?: string | null
          campaign_name?: string
          character_quote?: string
          character_type?: string
          class_level?: string | null
          class_level_2?: string | null
          class_resources?: NonNullable<Json>
          combat_notes?: string
          concentration_spell?: string | null
          consumables?: string
          created_at?: string
          custom_theme?: Json | null
          death_save_failures?: number
          death_save_successes?: number
          feats?: string
          features?: Json | null
          goals?: string
          hit_dice?: string
          hit_dice_used?: number
          hp_current?: number | null
          hp_max?: number | null
          id?: string
          image_url?: string | null
          important_notes?: string
          in_game_age?: string | null
          initiative?: number
          is_at_zero_hp?: never
          languages?: string | null
          level_up_approved_by_dm?: boolean
          magic_items?: string
          name?: string
          npc_actions?: string | null
          npc_quotes?: string | null
          passive_perception?: number | null
          pending_level_up?: boolean
          player_name?: string
          proficiency_bonus?: number | null
          race?: string | null
          racial_traits?: string
          speed?: number | null
          status_conditions?: string[]
          subtitle?: string | null
          temp_hp?: number
          theme?: string | null
          tools_prof?: string | null
          user_id?: string
          weapons_prof?: string | null
        }
        Relationships: []
      }
      combat_combatants: {
        Row: {
          ac: number
          campaign_id: string
          character_id: string | null
          color: string
          combat_session_id: string
          combatant_type: string
          concentration_spell: string | null
          created_at: string
          death_save_failures: number
          death_save_successes: number
          dex_score: number
          hp_current: number
          hp_max: number
          hp_temp: number
          id: string
          initiative_modifier: number
          initiative_roll: number
          is_defeated: boolean
          name: string
          notes: string
          player_user_id: string | null
          speed: number
          status_conditions: string[]
          turn_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ac?: number
          campaign_id: string
          character_id?: string | null
          color?: string
          combat_session_id: string
          combatant_type?: string
          concentration_spell?: string | null
          created_at?: string
          death_save_failures?: number
          death_save_successes?: number
          dex_score?: number
          hp_current?: number
          hp_max?: number
          hp_temp?: number
          id?: string
          initiative_modifier?: number
          initiative_roll?: number
          is_defeated?: boolean
          name?: string
          notes?: string
          player_user_id?: string | null
          speed?: number
          status_conditions?: string[]
          turn_order?: number
          updated_at?: string
        }
        Update: {
          ac?: number
          campaign_id?: string
          character_id?: string | null
          color?: string
          combat_session_id?: string
          combatant_type?: string
          concentration_spell?: string | null
          created_at?: string
          death_save_failures?: number
          death_save_successes?: number
          dex_score?: number
          hp_current?: number
          hp_max?: number
          hp_temp?: number
          id?: string
          initiative_modifier?: number
          initiative_roll?: number
          is_defeated?: boolean
          name?: string
          notes?: string
          player_user_id?: string | null
          speed?: number
          status_conditions?: string[]
          turn_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "combat_combatants_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "combat_combatants_character_id_fkey"
            columns: ["character_id"]
            isOneToOne: false
            referencedRelation: "characters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "combat_combatants_combat_session_id_fkey"
            columns: ["combat_session_id"]
            isOneToOne: false
            referencedRelation: "combat_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      combat_sessions: {
        Row: {
          campaign_id: string
          created_at: string
          current_turn_index: number
          id: string
          is_active: boolean
          name: string
          round_number: number
          show_monster_hp: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          created_at?: string
          current_turn_index?: number
          id?: string
          is_active?: boolean
          name?: string
          round_number?: number
          show_monster_hp?: boolean
          updated_at?: string
        }
        Update: {
          campaign_id?: string
          created_at?: string
          current_turn_index?: number
          id?: string
          is_active?: boolean
          name?: string
          round_number?: number
          show_monster_hp?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "combat_sessions_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      currency: {
        Row: {
          character_id: string
          cp: number | null
          ep: number | null
          gp: number | null
          id: string
          pp: number | null
          sp: number | null
        }
        ComputedFields: never
        Insert: {
          character_id: string
          cp?: number | null
          ep?: number | null
          gp?: number | null
          id?: string
          pp?: number | null
          sp?: number | null
        }
        Update: {
          character_id?: string
          cp?: number | null
          ep?: number | null
          gp?: number | null
          id?: string
          pp?: number | null
          sp?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "currency_character_id_fkey"
            columns: ["character_id"]
            isOneToOne: true
            referencedRelation: "characters"
            referencedColumns: ["id"]
          },
        ]
      }
      equipment: {
        Row: {
          attuned: boolean
          character_id: string
          emoji_icon: string | null
          id: string
          name: string | null
          quantity: number | null
          rarity: string
          requires_attunement: boolean
          weight: number
        }
        ComputedFields: never
        Insert: {
          attuned?: boolean
          character_id: string
          emoji_icon?: string | null
          id?: string
          name?: string | null
          quantity?: number | null
          rarity?: string
          requires_attunement?: boolean
          weight?: number
        }
        Update: {
          attuned?: boolean
          character_id?: string
          emoji_icon?: string | null
          id?: string
          name?: string | null
          quantity?: number | null
          rarity?: string
          requires_attunement?: boolean
          weight?: number
        }
        Relationships: [
          {
            foreignKeyName: "equipment_character_id_fkey"
            columns: ["character_id"]
            isOneToOne: false
            referencedRelation: "characters"
            referencedColumns: ["id"]
          },
        ]
      }
      free_notes: {
        Row: {
          character_id: string
          content: string | null
          id: string
        }
        ComputedFields: never
        Insert: {
          character_id: string
          content?: string | null
          id?: string
        }
        Update: {
          character_id?: string
          content?: string | null
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "free_notes_character_id_fkey"
            columns: ["character_id"]
            isOneToOne: true
            referencedRelation: "characters"
            referencedColumns: ["id"]
          },
        ]
      }
      gm_notifications: {
        Row: {
          created_at: string
          from_character_id: string | null
          from_user_id: string
          gm_user_id: string
          id: string
          is_read: boolean
          message: string
          spell_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          from_character_id?: string | null
          from_user_id: string
          gm_user_id: string
          id?: string
          is_read?: boolean
          message?: string
          spell_id?: string | null
        }
        Update: {
          created_at?: string
          from_character_id?: string | null
          from_user_id?: string
          gm_user_id?: string
          id?: string
          is_read?: boolean
          message?: string
          spell_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "gm_notifications_from_character_id_fkey"
            columns: ["from_character_id"]
            isOneToOne: false
            referencedRelation: "characters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gm_notifications_spell_id_fkey"
            columns: ["spell_id"]
            isOneToOne: false
            referencedRelation: "spells"
            referencedColumns: ["id"]
          },
        ]
      }
      handouts: {
        Row: {
          campaign_id: string
          content: string | null
          created_at: string
          handout_type: string
          id: string
          image_url: string | null
          is_revealed: boolean
          revealed_at: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          content?: string | null
          created_at?: string
          handout_type: string
          id?: string
          image_url?: string | null
          is_revealed?: boolean
          revealed_at?: string | null
          title: string
        }
        Update: {
          campaign_id?: string
          content?: string | null
          created_at?: string
          handout_type?: string
          id?: string
          image_url?: string | null
          is_revealed?: boolean
          revealed_at?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "handouts_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      lore_pages: {
        Row: {
          campaign_id: string
          category: string
          content: string
          created_at: string
          id: string
          image_url: string | null
          is_visible_to_players: boolean
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          category?: string
          content?: string
          created_at?: string
          id?: string
          image_url?: string | null
          is_visible_to_players?: boolean
          title: string
          updated_at?: string
        }
        Update: {
          campaign_id?: string
          category?: string
          content?: string
          created_at?: string
          id?: string
          image_url?: string | null
          is_visible_to_players?: boolean
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lore_pages_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      map_pins: {
        Row: {
          campaign_id: string
          character_id: string | null
          created_at: string
          description: string
          id: string
          is_visible_to_players: boolean
          label: string
          map_id: string
          pin_type: string
          placed_by: string
          player_user_id: string | null
          session_id: string | null
          updated_at: string
          x_percent: number
          y_percent: number
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          character_id?: string | null
          created_at?: string
          description?: string
          id?: string
          is_visible_to_players?: boolean
          label?: string
          map_id: string
          pin_type?: string
          placed_by?: string
          player_user_id?: string | null
          session_id?: string | null
          updated_at?: string
          x_percent?: number
          y_percent?: number
        }
        Update: {
          campaign_id?: string
          character_id?: string | null
          created_at?: string
          description?: string
          id?: string
          is_visible_to_players?: boolean
          label?: string
          map_id?: string
          pin_type?: string
          placed_by?: string
          player_user_id?: string | null
          session_id?: string | null
          updated_at?: string
          x_percent?: number
          y_percent?: number
        }
        Relationships: [
          {
            foreignKeyName: "map_pins_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "map_pins_character_id_fkey"
            columns: ["character_id"]
            isOneToOne: false
            referencedRelation: "characters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "map_pins_map_id_fkey"
            columns: ["map_id"]
            isOneToOne: false
            referencedRelation: "campaign_maps"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "map_pins_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      npc_relationships: {
        Row: {
          character_id: string
          created_at: string
          id: string
          notes: string | null
          npc_id: string
          relationship_type: string
        }
        ComputedFields: never
        Insert: {
          character_id: string
          created_at?: string
          id?: string
          notes?: string | null
          npc_id: string
          relationship_type?: string
        }
        Update: {
          character_id?: string
          created_at?: string
          id?: string
          notes?: string | null
          npc_id?: string
          relationship_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "npc_relationships_character_id_fkey"
            columns: ["character_id"]
            isOneToOne: false
            referencedRelation: "characters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "npc_relationships_npc_id_fkey"
            columns: ["npc_id"]
            isOneToOne: true
            referencedRelation: "npcs"
            referencedColumns: ["id"]
          },
        ]
      }
      npcs: {
        Row: {
          character_id: string
          description: string | null
          disposition: string | null
          emoji_icon: string | null
          id: string
          name: string | null
          role: string | null
          session_id: string | null
        }
        ComputedFields: never
        Insert: {
          character_id: string
          description?: string | null
          disposition?: string | null
          emoji_icon?: string | null
          id?: string
          name?: string | null
          role?: string | null
          session_id?: string | null
        }
        Update: {
          character_id?: string
          description?: string | null
          disposition?: string | null
          emoji_icon?: string | null
          id?: string
          name?: string | null
          role?: string | null
          session_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "npcs_character_id_fkey"
            columns: ["character_id"]
            isOneToOne: false
            referencedRelation: "characters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "npcs_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      party_status: {
        Row: {
          armor_class: number
          campaign_id: string
          character_id: string
          class_level: string
          con_mod: number
          concentration_spell: string | null
          death_save_failures: number
          death_save_successes: number
          hit_dice: string
          hit_dice_total: number
          hit_dice_used: number
          hp_current: number
          hp_max: number
          image_url: string | null
          membership_id: string
          name: string
          passive_insight: number
          passive_investigation: number
          passive_perception: number
          player_user_id: string
          speed: number
          status_conditions: string[]
          temp_hp: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          armor_class?: number
          campaign_id: string
          character_id: string
          class_level?: string
          con_mod?: number
          concentration_spell?: string | null
          death_save_failures?: number
          death_save_successes?: number
          hit_dice?: string
          hit_dice_total?: number
          hit_dice_used?: number
          hp_current?: number
          hp_max?: number
          image_url?: string | null
          membership_id: string
          name?: string
          passive_insight?: number
          passive_investigation?: number
          passive_perception?: number
          player_user_id: string
          speed?: number
          status_conditions?: string[]
          temp_hp?: number
          updated_at?: string
        }
        Update: {
          armor_class?: number
          campaign_id?: string
          character_id?: string
          class_level?: string
          con_mod?: number
          concentration_spell?: string | null
          death_save_failures?: number
          death_save_successes?: number
          hit_dice?: string
          hit_dice_total?: number
          hit_dice_used?: number
          hp_current?: number
          hp_max?: number
          image_url?: string | null
          membership_id?: string
          name?: string
          passive_insight?: number
          passive_investigation?: number
          passive_perception?: number
          player_user_id?: string
          speed?: number
          status_conditions?: string[]
          temp_hp?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "party_status_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "party_status_character_id_fkey"
            columns: ["character_id"]
            isOneToOne: false
            referencedRelation: "characters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "party_status_membership_id_fkey"
            columns: ["membership_id"]
            isOneToOne: true
            referencedRelation: "campaign_members"
            referencedColumns: ["id"]
          },
        ]
      }
      player_notifications: {
        Row: {
          campaign_id: string | null
          character_id: string | null
          created_at: string
          from_user_id: string
          id: string
          is_read: boolean
          kind: string
          membership_id: string | null
          message: string
          player_user_id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          campaign_id?: string | null
          character_id?: string | null
          created_at?: string
          from_user_id: string
          id?: string
          is_read?: boolean
          kind?: string
          membership_id?: string | null
          message?: string
          player_user_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          campaign_id?: string | null
          character_id?: string | null
          created_at?: string
          from_user_id?: string
          id?: string
          is_read?: boolean
          kind?: string
          membership_id?: string | null
          message?: string
          player_user_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "player_notifications_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_notifications_character_id_fkey"
            columns: ["character_id"]
            isOneToOne: false
            referencedRelation: "characters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_notifications_membership_id_fkey"
            columns: ["membership_id"]
            isOneToOne: false
            referencedRelation: "campaign_members"
            referencedColumns: ["id"]
          },
        ]
      }
      quest_objectives: {
        Row: {
          id: string
          is_done: boolean
          quest_id: string
          sort_order: number
          text: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          is_done?: boolean
          quest_id: string
          sort_order?: number
          text: string
        }
        Update: {
          id?: string
          is_done?: boolean
          quest_id?: string
          sort_order?: number
          text?: string
        }
        Relationships: [
          {
            foreignKeyName: "quest_objectives_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      quests: {
        Row: {
          campaign_id: string
          created_at: string
          description: string
          id: string
          is_visible_to_players: boolean
          reward: string | null
          sort_order: number
          status: string
          title: string
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          created_at?: string
          description?: string
          id?: string
          is_visible_to_players?: boolean
          reward?: string | null
          sort_order?: number
          status?: string
          title: string
        }
        Update: {
          campaign_id?: string
          created_at?: string
          description?: string
          id?: string
          is_visible_to_players?: boolean
          reward?: string | null
          sort_order?: number
          status?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "quests_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      saved_encounters: {
        Row: {
          campaign_id: string
          created_at: string
          id: string
          monsters: NonNullable<Json>
          name: string
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          created_at?: string
          id?: string
          monsters?: NonNullable<Json>
          name: string
        }
        Update: {
          campaign_id?: string
          created_at?: string
          id?: string
          monsters?: NonNullable<Json>
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "saved_encounters_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      sessions: {
        Row: {
          character_id: string
          created_at: string
          date_played: string | null
          encounter_notes: string | null
          id: string
          notes: string[] | null
          session_number: number | null
          title: string | null
        }
        ComputedFields: never
        Insert: {
          character_id: string
          created_at?: string
          date_played?: string | null
          encounter_notes?: string | null
          id?: string
          notes?: string[] | null
          session_number?: number | null
          title?: string | null
        }
        Update: {
          character_id?: string
          created_at?: string
          date_played?: string | null
          encounter_notes?: string | null
          id?: string
          notes?: string[] | null
          session_number?: number | null
          title?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sessions_character_id_fkey"
            columns: ["character_id"]
            isOneToOne: false
            referencedRelation: "characters"
            referencedColumns: ["id"]
          },
        ]
      }
      skills: {
        Row: {
          character_id: string
          id: string
          kind: string | null
          modifier: number | null
          name: string
          proficient: boolean | null
        }
        ComputedFields: never
        Insert: {
          character_id: string
          id?: string
          kind?: string | null
          modifier?: number | null
          name: string
          proficient?: boolean | null
        }
        Update: {
          character_id?: string
          id?: string
          kind?: string | null
          modifier?: number | null
          name?: string
          proficient?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "skills_character_id_fkey"
            columns: ["character_id"]
            isOneToOne: false
            referencedRelation: "characters"
            referencedColumns: ["id"]
          },
        ]
      }
      spell_meta: {
        Row: {
          character_id: string
          id: string
          slot_counts: Json | null
          slots_used: Json | null
          spell_attack_bonus: number | null
          spell_save_dc: number | null
          spellcasting_ability: string | null
        }
        ComputedFields: never
        Insert: {
          character_id: string
          id?: string
          slot_counts?: Json | null
          slots_used?: Json | null
          spell_attack_bonus?: number | null
          spell_save_dc?: number | null
          spellcasting_ability?: string | null
        }
        Update: {
          character_id?: string
          id?: string
          slot_counts?: Json | null
          slots_used?: Json | null
          spell_attack_bonus?: number | null
          spell_save_dc?: number | null
          spellcasting_ability?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "spell_meta_character_id_fkey"
            columns: ["character_id"]
            isOneToOne: true
            referencedRelation: "characters"
            referencedColumns: ["id"]
          },
        ]
      }
      spells: {
        Row: {
          casting_time: string | null
          character_id: string
          components: string | null
          description: string | null
          duration: string | null
          gm_approved: boolean
          gm_denied: boolean
          id: string
          is_homebrew: boolean
          name: string | null
          range: string | null
          school: string | null
          spell_level: number | null
          upcast_note: string | null
        }
        ComputedFields: never
        Insert: {
          casting_time?: string | null
          character_id: string
          components?: string | null
          description?: string | null
          duration?: string | null
          gm_approved?: boolean
          gm_denied?: boolean
          id?: string
          is_homebrew?: boolean
          name?: string | null
          range?: string | null
          school?: string | null
          spell_level?: number | null
          upcast_note?: string | null
        }
        Update: {
          casting_time?: string | null
          character_id?: string
          components?: string | null
          description?: string | null
          duration?: string | null
          gm_approved?: boolean
          gm_denied?: boolean
          id?: string
          is_homebrew?: boolean
          name?: string | null
          range?: string | null
          school?: string | null
          spell_level?: number | null
          upcast_note?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "spells_character_id_fkey"
            columns: ["character_id"]
            isOneToOne: false
            referencedRelation: "characters"
            referencedColumns: ["id"]
          },
        ]
      }
      traits: {
        Row: {
          bond: string | null
          character_id: string
          flaw: string | null
          id: string
          ideal: string | null
          personality: string | null
        }
        ComputedFields: never
        Insert: {
          bond?: string | null
          character_id: string
          flaw?: string | null
          id?: string
          ideal?: string | null
          personality?: string | null
        }
        Update: {
          bond?: string | null
          character_id?: string
          flaw?: string | null
          id?: string
          ideal?: string | null
          personality?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "traits_character_id_fkey"
            columns: ["character_id"]
            isOneToOne: true
            referencedRelation: "characters"
            referencedColumns: ["id"]
          },
        ]
      }
      user_custom_themes: {
        Row: {
          created_at: string
          id: string
          name: string
          theme: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          theme: NonNullable<Json>
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          theme?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_preferences: {
        Row: {
          created_at: string
          is_gm: boolean
          theme: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          is_gm?: boolean
          theme?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          is_gm?: boolean
          theme?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_profiles: {
        Row: {
          created_at: string
          display_name: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          display_name?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      auth_user_for_email: {
        Args: { p_email: string }
        Returns: {
          confirmed: boolean
          user_id: string
        }[]
      }
      class_string_level: { Args: { _s: string }; Returns: number }
      consume_backstory_generation: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      consume_dm_ai_usage:
        | { Args: Record<PropertyKey, never>; Returns: number }
        | { Args: { _campaign_id: string }; Returns: number }
      dm_long_rest: { Args: { _campaign_id: string }; Returns: undefined }
      dm_set_level_up: {
        Args: { _character_id: string; _pending: boolean }
        Returns: undefined
      }
      is_campaign_dm: { Args: { _campaign_id: string }; Returns: boolean }
      is_campaign_member: { Args: { _campaign_id: string }; Returns: boolean }
      is_character_owner: { Args: { _character_id: string }; Returns: boolean }
      is_shared_with_dm: { Args: { _character_id: string }; Returns: boolean }
      join_campaign: {
        Args: { _character_id: string; _code: string }
        Returns: string
      }
      mark_whispers_read: {
        Args: { _campaign_id: string; _from?: string }
        Returns: number
      }
      party_view: {
        Args: { _campaign_id: string }
        Returns: {
          armor_class: number
          campaign_id: string
          character_id: string
          class_level: string
          con_mod: number
          concentration_spell: string | null
          death_save_failures: number
          death_save_successes: number
          hit_dice: string
          hit_dice_total: number
          hit_dice_used: number
          hp_current: number
          hp_max: number
          image_url: string | null
          membership_id: string
          name: string
          passive_insight: number
          passive_investigation: number
          passive_perception: number
          player_user_id: string
          speed: number
          status_conditions: string[]
          temp_hp: number
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "party_status"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      player_combat_view: {
        Args: { _session_id: string }
        Returns: {
          ac: number
          character_id: string
          color: string
          combatant_type: string
          concentration_spell: string
          health: string
          hp_current: number
          hp_max: number
          hp_temp: number
          id: string
          initiative_roll: number
          is_defeated: boolean
          name: string
          player_user_id: string
          status_conditions: string[]
          turn_order: number
        }[]
      }
      preview_campaign: {
        Args: { _code: string }
        Returns: {
          already_member: boolean
          description: string
          dm_display_name: string
          is_own: boolean
          name: string
        }[]
      }
      refresh_party_status: {
        Args: { _character_id: string }
        Returns: undefined
      }
      review_homebrew: {
        Args: { _approve: boolean; _spell_id: string }
        Returns: undefined
      }
    }
    Enums: {
      [_ in never]: never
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
    Enums: {},
  },
} as const
