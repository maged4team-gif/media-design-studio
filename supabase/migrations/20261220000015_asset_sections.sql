-- Migration 015: sections inside a project
-- A project (main card) can hold sections (inner cards), each with its own files and a
-- cover taken from one of them. Files without a section keep working as before.

CREATE TABLE IF NOT EXISTS public.asset_sections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
    title VARCHAR(150) NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    -- NULL = the first file with a picture is used
    cover_asset_id UUID REFERENCES public.assets(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Deleting a section never deletes its files: they return to the project itself
ALTER TABLE public.assets
    ADD COLUMN IF NOT EXISTS section_id UUID REFERENCES public.asset_sections(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_asset_sections_project ON public.asset_sections(project_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_assets_section ON public.assets(section_id) WHERE section_id IS NOT NULL;

-- Server (service_role) access only, like every other table
ALTER TABLE public.asset_sections ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.asset_sections FROM anon, authenticated;
GRANT ALL ON TABLE public.asset_sections TO service_role;

NOTIFY pgrst, 'reload schema';
