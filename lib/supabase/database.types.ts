export type StorageSource = 'drive' | 'legacy' | 'demo';

export type ProjectStatus =
  | 'new'
  | 'in_progress'
  | 'ready_for_review'
  | 'changes_requested'
  | 'approved'
  | 'final'
  | 'archived';

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  new: 'جديد',
  in_progress: 'قيد التنفيذ',
  ready_for_review: 'جاهز للمراجعة',
  changes_requested: 'تعديلات مطلوبة',
  approved: 'معتمد',
  final: 'نهائي',
  archived: 'مؤرشف',
};

export const PROJECT_STATUS_COLORS: Record<ProjectStatus, { bg: string; text: string; border: string; badge: string; dot: string }> = {
  new: {
    bg: 'bg-sky-500/10',
    text: 'text-sky-400',
    border: 'border-sky-500/30',
    badge: 'bg-sky-950/80 text-sky-300 border-sky-500/40 hover:border-sky-400/60',
    dot: 'bg-sky-400',
  },
  in_progress: {
    bg: 'bg-amber-500/10',
    text: 'text-amber-400',
    border: 'border-amber-500/30',
    badge: 'bg-amber-950/80 text-amber-300 border-amber-500/40 hover:border-amber-400/60',
    dot: 'bg-amber-400',
  },
  ready_for_review: {
    bg: 'bg-indigo-500/10',
    text: 'text-indigo-400',
    border: 'border-indigo-500/30',
    badge: 'bg-indigo-950/80 text-indigo-300 border-indigo-500/40 hover:border-indigo-400/60',
    dot: 'bg-indigo-400',
  },
  changes_requested: {
    bg: 'bg-rose-500/10',
    text: 'text-rose-400',
    border: 'border-rose-500/30',
    badge: 'bg-rose-950/80 text-rose-300 border-rose-500/40 hover:border-rose-400/60',
    dot: 'bg-rose-400',
  },
  approved: {
    bg: 'bg-emerald-500/10',
    text: 'text-emerald-400',
    border: 'border-emerald-500/30',
    badge: 'bg-emerald-950/80 text-emerald-300 border-emerald-500/40 hover:border-emerald-400/60',
    dot: 'bg-emerald-400',
  },
  final: {
    bg: 'bg-purple-500/10',
    text: 'text-purple-400',
    border: 'border-purple-500/30',
    badge: 'bg-purple-950/80 text-purple-300 border-purple-500/40 hover:border-purple-400/60',
    dot: 'bg-purple-400',
  },
  archived: {
    bg: 'bg-zinc-500/10',
    text: 'text-zinc-400',
    border: 'border-zinc-500/30',
    badge: 'bg-zinc-900/90 text-zinc-300 border-zinc-600/40 hover:border-zinc-400/60',
    dot: 'bg-zinc-400',
  },
};

export type Project = {
  id: string;
  project_code?: string;
  status?: ProjectStatus;
  title: string;
  description: string | null;
  cover_url: string | null;
  cover_storage_path?: string | null;
  display_cover_url?: string | null;
  drive_folder_id?: string | null;
  drive_cover_file_id?: string | null;
  category: string | null;
  progress: number; // 0 to 100
  show_progress?: boolean;
  allow_feedback?: boolean;
  is_visible: boolean;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
  // Computed / joined fields
  file_count?: number;
  comments_count?: number;
  approvals_count?: number;
};

export type AssetType = 'video' | 'image' | 'file';

/** An inner card of a project: a titled group of its files (migration 015). */
export type AssetSection = {
  id: string;
  project_id: string;
  title: string;
  sort_order: number;
  /** File whose picture is the card's cover; null = the first one with a picture. */
  cover_asset_id: string | null;
  created_at: string;
};

export type Asset = {
  id: string;
  project_id: string;
  title: string;
  file_url: string;
  thumbnail_url: string | null;
  thumbnail_storage_path?: string | null;
  display_thumbnail_url?: string | null;
  file_type: AssetType;
  mime_type: string | null;
  file_size: number | null;
  duration_seconds: number | null;
  version: string | null; // e.g. 'V1', 'V2', 'Final'
  sort_order: number;
  is_visible: boolean;
  original_filename?: string | null;
  storage_path?: string | null;
  drive_file_id?: string | null;
  drive_folder_id?: string | null;
  /** Section (inner card) the file belongs to; null = directly in the project. */
  section_id?: string | null;
  source?: StorageSource;
  created_at: string;
  // Ephemeral signed URL for private storage playback/download
  playback_url?: string;
  // Joined fields
  approvals?: Approval[];
  comments?: Comment[];
};

export type AccessLink = {
  id: string;
  viewer_name: string;
  slug: string;
  password_hash: string;
  password_plain?: string | null;
  enabled: boolean;
  session_version: number;
  created_at: string;
  project_ids?: string[];
  has_password?: boolean;
  /** Page identity shown to the recipient (migration 013). Missing = 'studio'. */
  branding_mode?: BrandingMode;
  /** Display name when branding_mode = 'custom'. */
  brand_name?: string | null;
  /** Recipient never sees viewer_name (it stays an admin-only label). */
  hide_viewer_name?: boolean;
  expires_at?: string | null;
  allow_download?: boolean;
};

export type BrandingMode = 'studio' | 'neutral' | 'custom';

export type AccessLinkProject = {
  access_link_id: string;
  project_id: string;
  created_at: string;
};

export type Comment = {
  id: string;
  asset_id: string;
  access_link_id: string | null;
  author_name: string;
  body: string;
  timestamp_seconds: number | null;
  created_at: string;
};

export type Approval = {
  id: string;
  asset_id: string;
  access_link_id: string | null;
  viewer_name: string;
  approved: boolean;
  created_at: string;
  updated_at: string;
};

export type StudioNotification = {
  id: string;
  type: 'comment' | 'approval';
  project_id: string;
  project_title: string;
  project_cover_url: string | null;
  asset_id: string;
  asset_title: string;
  asset_thumbnail_url: string | null;
  client_name: string;
  content: string;
  timestamp_seconds: number | null;
  created_at: string;
};
