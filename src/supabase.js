import { createClient } from '@supabase/supabase-js'

// Javni podaci projekta. "anon" ključ smije biti u kodu: sve dozvole provodi baza (Row Level Security).
// Administratorski "service_role" ključ NIKAD ne ide ovdje.
const SUPABASE_URL = 'POSTAVI_SUPABASE_URL'
const SUPABASE_ANON_KEY = 'POSTAVI_SUPABASE_ANON_KEY'

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY)

export const IMAGE_BUCKET = 'item-images'

// Adresa aplikacije (lokalno ili GitHub Pages) za poveznice u e-mailovima i pozivnicama
export const appUrl = () => window.location.origin + import.meta.env.BASE_URL

const MESSAGES = {
  'Invalid login credentials': 'Pogrešan e-mail ili lozinka.',
  'Email not confirmed': 'E-mail još nije potvrđen. Provjerite poštu.',
  'User already registered': 'Račun s tim e-mailom već postoji.',
  'Password should be at least': 'Lozinka je prekratka.',
  'New password should be different': 'Nova lozinka mora biti različita od stare.',
  'For security purposes': 'Previše pokušaja. Pričekajte malo pa pokušajte ponovno.',
  'rate limit': 'Previše pokušaja. Pričekajte malo pa pokušajte ponovno.',
  'Failed to fetch': 'Nema veze s poslužiteljem. Provjerite internet.',
}

export function errorText(error) {
  const msg = error?.message ?? String(error)
  const hit = Object.keys(MESSAGES).find((k) => msg.includes(k))
  return hit ? MESSAGES[hit] : msg
}
