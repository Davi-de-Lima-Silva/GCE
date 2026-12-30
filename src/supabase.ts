import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
if (!url || !key) throw new Error('Configure o arquivo .env.local (veja .env.example).')

export const callback = new URLSearchParams(location.hash.slice(1))
export const supabase = createClient(url, key)
